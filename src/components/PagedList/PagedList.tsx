import {
    type EntityType,
    type ListPaging,
    type ViewPosition,
    actions as filterActions,
    selectors as filterSelectors,
    toListScope,
} from 'ducks/filters';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { useLocation, useNavigate } from 'react-router';
import { actions as listScopeActions } from 'ducks/list-scopes';
import type { AppState } from 'ducks';

import type { ApiClients } from 'src/api';
import AddColumnMenu from 'components/AddColumnMenu';
import ColumnDragHandle from 'components/ColumnDragHandle';
import ColumnHeaderMenu from 'components/ColumnHeaderMenu';
import CustomTable, { type SortDirection, type TableDataRow, type TableHeader } from 'components/CustomTable';
import { buildTableRows, type CellRegistry } from 'components/CustomTable/columns';
import Dialog from 'components/Dialog';
import FilterWidget from 'components/FilterWidget';
import ViewTabs, { isViewStripReady, ViewStripOpeningPlaceholder } from 'components/ViewTabs';
import Widget from 'components/Widget';
import CatalogueFailedNotice, { useRetryFailedCatalogue } from './CatalogueFailedNotice';
import type { ReactNode, RefObject } from 'react';
import { selectors as listViewSelectors } from 'ducks/listViews';
import type { ViewSlice } from 'types/listViews';
import { FilterFieldSource, type Resource } from 'types/openapi';
import type { ColumnDefinition, SourcedCatalogueField } from 'types/tableColumns';
import { moveColumn, toCatalogueFields } from 'utils/columnCatalogue';
import { storableColumnTest } from 'utils/listViews';
import type { Availability } from 'utils/availability';
import {
    type ColumnSort,
    buildColumnHeaders,
    countStorableColumns,
    getColumnHeading,
    getColumnKey,
    getColumnName,
} from 'utils/tableColumns';
import {
    buildListRequest,
    getRenderableProperties,
    isSameSort,
    toColumnSortFromHeader,
    toDisplayableSort,
    renameColumn,
    toProjectedKeys,
    toggleColumn,
    withCatalogueSortability,
    withDeclaredSortability,
} from './columnState';
import PagedListSkeleton from './PagedListSkeleton';
import type { IconName } from 'types/icons';
import type { WidgetButtonProps } from 'components/WidgetButtons';
import type { PageAction } from 'components/ActionsMenu';
import PageHeader, { type PageHeaderProps } from 'components/PageHeader';
import { actions, selectors } from 'ducks/paging';
import { actions as tablePaginationActions } from 'ducks/table-pagination';
import type { Observable } from 'rxjs';
import type { SearchFieldListModel, SearchFilterModel, SearchRequestModel } from 'types/certificate';
import type { LockWidgetNameEnum } from 'types/user-interface';

/**
 * Opts a page into the column pipeline. The host then owns the applied column set and ordering, and
 * names both in the listing request; a page supplying none of this keeps passing `headers` and `data`.
 */
export interface ConfigurableColumns<TRow extends object> {
    resource: Resource;
    standardColumns: ColumnDefinition[];
    rows: TRow[];
    getRowId: (row: TRow) => string | number;
    /** Also the gate on which property columns the add-column menu offers; see `toCatalogueFields`. */
    registry?: CellRegistry<TRow>;
    rowOptions?: (row: TRow) => TableDataRow['options'];
    headerInfo?: Readonly<Record<string, ReactNode>>;
    /**
     * The ordering the page opens on. A page that sorted client-side before it was column-driven has to name it here,
     * because a column-driven table hands sorting to the server and would otherwise open in API order.
     */
    defaultSort?: ColumnSort;
}

type Props<TRow extends object> = {
    entity: EntityType;
    createRequires?: Availability;
    deleteRequires?: Availability;
    headers?: TableHeader[];
    data?: TableDataRow[];
    configurableColumns?: ConfigurableColumns<TRow>;
    isBusy?: boolean;
    multiSelect?: boolean;
    onDeleteCallback?: (uuids: string[], filters: SearchFilterModel[]) => void;
    onListCallback: (filters: SearchRequestModel) => void;
    getAvailableFiltersApi?: (apiClients: ApiClients) => Observable<Array<SearchFieldListModel>>;
    title: string;
    filterTitle?: string;
    addHidden?: boolean;
    entityNameSingular?: string;
    entityNamePlural?: string;
    additionalButtons?: WidgetButtonProps[];
    pageWidgetLockName?: LockWidgetNameEnum;
    hideWidgetButtons?: boolean;
    hasCheckboxes?: boolean;
    hasDetails?: boolean;
    columnForDetail?: string;
    extraFilterComponent?: React.ReactNode;
    /** Shown inside the widget, above the table. */
    notice?: React.ReactNode;
    /** Moves the page's actions into a page header; Create becomes its primary button and Delete a menu entry. */
    pageHeader?: Omit<PageHeaderProps, 'widgetLockName'>;
    emptyStateDescription?: string;
    /**
     * Bumped by the page to make the host re-run its own request. A request the page assembled would
     * omit the applied columns and ordering, blanking every attribute column and ignoring the sort.
     */
    refreshToken?: number;
    /** Like `refreshToken`, but for a refresh the user did not ask for, so the checked rows are kept. */
    backgroundRefreshToken?: number;
    /**
     * Orders a page that passes its own `headers` through the server: maps each sortable header's id to the property
     * field the listing orders by, and the header declaring `sort` is the opening order. Without it the table sorts
     * only the page it holds. A column-driven page takes its ordering from its columns instead.
     */
    sortFields?: Readonly<Record<string, string>>;
};

function declaredHeaderSort(headers: TableHeader[] | undefined, sortFields: Readonly<Record<string, string>>): ColumnSort | undefined {
    const header = headers?.find((candidate) => candidate.sortable && candidate.sort && sortFields[candidate.id]);
    if (!header?.sort) return undefined;
    return { fieldSource: FilterFieldSource.Property, fieldIdentifier: sortFields[header.id], direction: header.sort };
}

const EMPTY_HEADERS: TableHeader[] = [];
const EMPTY_ROWS: TableDataRow[] = [];
/** Joins projected column keys into one comparable value; no key can contain it. */
const PROJECTION_SEPARATOR = '\u0000';

const NO_COLUMNS: ColumnDefinition[] = [];

/**
 * The rows last answered for, held while the next answer is out.
 *
 * A listing duck empties its array as the request goes out, so without this the table blanks on
 * every page, ordering and filter change — and a column added to a table with nothing on it would
 * take the header down with it, closing the menu the change was made from. They are held as the
 * answered rows rather than as built cells, so the held page rebuilds against the columns now on
 * the table: a newly added attribute column reads empty until its values arrive, under the busy
 * overlay that says so.
 */
function useHeldRows<TRow>(columnsRows: TRow[] | undefined, isFetchingList: boolean, projectedKeys: RefObject<string[]>) {
    const wasFetchingList = useRef(false);
    const lastAnsweredRows = useRef(columnsRows);
    if (!isFetchingList) lastAnsweredRows.current = columnsRows;

    // A request that ended with nothing projected nothing, so the cache gives its claim back — otherwise
    // a failed listing would leave it insisting the attributes it asked for had arrived, and taking such
    // a column away and putting it back would suppress the one request able to fetch them. Only on the
    // way out of a fetch: a page that is simply empty needs no request when its projection shrinks.
    if (wasFetchingList.current && !isFetchingList && (columnsRows?.length ?? 0) === 0) projectedKeys.current = [];
    wasFetchingList.current = isFetchingList;
    return isFetchingList && (columnsRows?.length ?? 0) === 0 ? lastAnsweredRows.current : columnsRows;
}

function estimateButtonCount(addHidden: boolean | undefined, hasDelete: boolean, additionalButtons: WidgetButtonProps[] | undefined) {
    return (addHidden ? 0 : 1) + (hasDelete ? 1 : 0) + (additionalButtons?.length ?? 0);
}

function PagedList<TRow extends object>({
    headers,
    data,
    configurableColumns,
    filterTitle,
    addHidden,
    entity,
    createRequires,
    deleteRequires,
    title,
    isBusy = false,
    multiSelect = true,
    onDeleteCallback,
    getAvailableFiltersApi,
    onListCallback,
    entityNamePlural,
    entityNameSingular,
    additionalButtons,
    pageWidgetLockName,
    hideWidgetButtons = false,
    hasCheckboxes = true,
    hasDetails = false,
    columnForDetail,
    extraFilterComponent,
    notice,
    pageHeader,
    emptyStateDescription,
    refreshToken,
    backgroundRefreshToken,
    sortFields,
}: Readonly<Props<TRow>>) {
    const dispatch = useDispatch();
    const store = useStore<AppState>();
    const navigate = useNavigate();
    const location = useLocation();

    useEffect(() => {
        const segment = location.pathname.split('/')[1] ?? '';
        if (!segment) {
            return;
        }
        dispatch(listScopeActions.registerScope({ entity, prefix: `/${segment}` }));
    }, [dispatch, entity, location.pathname]);

    const currentFilters = useSelector(filterSelectors.currentFilters(entity));

    // `hasLoadedFilters` rather than `!isFetchingFilters`, which is also false before the first read.
    const catalogue = useSelector(filterSelectors.availableFilters(entity));
    const hasLoadedCatalogue = useSelector(filterSelectors.hasLoadedFilters(entity));
    const hasCatalogueFailed = useSelector(filterSelectors.hasFailedFilters(entity));
    const isFetchingCatalogue = useSelector(filterSelectors.isFetchingFilters(entity));
    // A page opened again still holds the catalogue it read last time, and the strip must not open on that copy.
    const hasSettledCatalogue = hasLoadedCatalogue && !isFetchingCatalogue;
    // Nor on one a failed read left behind: stored columns would resolve against stale or no fields, and writes send them on.
    const hasCatalogueForViews = hasSettledCatalogue && !hasCatalogueFailed;
    const isCatalogueFailed = hasCatalogueFailed && !isFetchingCatalogue;
    const hasFilterWidget = Boolean(getAvailableFiltersApi) && Boolean(filterTitle);

    // Taken apart rather than depended on whole: an unmemoised config would rebuild `getFreshData`
    // every render, and the effect watching it would refetch forever.
    const isColumnDriven = configurableColumns !== undefined;

    // Read when the list unmounts, which the effect below cannot depend on without recording a leave on every re-sort or page turn.
    const appliedSortRef = useRef<ColumnSort | undefined>(undefined);
    const pagingRef = useRef<ListPaging | undefined>(undefined);

    // Only a list with a view strip records and takes a return: a picker over the same entity never takes one.
    useEffect(() => {
        if (!isColumnDriven) return;
        const path = location.pathname;
        dispatch(filterActions.returnToList({ entity, path }));
        return () => {
            dispatch(
                filterActions.leaveList({
                    entity,
                    path,
                    scope: toListScope(path),
                    sort: appliedSortRef.current,
                    paging: pagingRef.current,
                }),
            );
        };
    }, [dispatch, entity, isColumnDriven, location.pathname]);
    const {
        resource: columnsResource,
        standardColumns,
        rows: columnsRows,
        getRowId,
        registry,
        rowOptions,
        headerInfo,
        defaultSort,
    } = configurableColumns ?? ({} as Partial<ConfigurableColumns<TRow>>);

    const [columnSelection, setColumnSelection] = useState<ColumnDefinition[]>(NO_COLUMNS);
    const [sortSelection, setSortSelection] = useState<ColumnSort | undefined>(defaultSort);

    const renderableProperties = useMemo(() => getRenderableProperties(registry), [registry]);

    /**
     * Sortability merged in, from the catalogue once it has answered and from the page's own declared
     * ordering until then. Applied to whatever set is on the table rather than to the standard one
     * alone: a selection replaces that set, and the catalogue can still answer after one was taken —
     * the duck keeps a resource's fields across visits, so the held answer is merged until the refetch
     * lands, and merging only into the standard set would freeze a selection on it.
     */
    const withSortability = useCallback(
        (columns: ColumnDefinition[]) =>
            hasLoadedCatalogue ? withCatalogueSortability(columns, catalogue) : withDeclaredSortability(columns, defaultSort),
        [hasLoadedCatalogue, catalogue, defaultSort],
    );

    const sortableStandardColumns = useMemo(() => withSortability(standardColumns ?? NO_COLUMNS), [withSortability, standardColumns]);
    const isStorable = useMemo(
        () => storableColumnTest({ catalogue, standardColumns: sortableStandardColumns }),
        [catalogue, sortableStandardColumns],
    );

    // Holds only the deviation and falls back, so a config arriving after the first render cannot
    // leave the table with no columns at all.
    const appliedColumns = useMemo(
        () => (columnSelection.length > 0 ? withSortability(columnSelection) : sortableStandardColumns),
        [withSortability, columnSelection, sortableStandardColumns],
    );

    const appliedSort = useMemo(() => toDisplayableSort(sortSelection, appliedColumns), [sortSelection, appliedColumns]);
    appliedSortRef.current = appliedSort;

    // Taken from the headers once: a page re-derives them after every listing, and the table holds the arrow itself.
    const [headerSort, setHeaderSort] = useState<ColumnSort | undefined>(() =>
        sortFields && !isColumnDriven ? declaredHeaderSort(headers, sortFields) : undefined,
    );
    const isHeaderSorted = sortFields !== undefined && !isColumnDriven;
    const requestSort = isColumnDriven ? appliedSort : headerSort;

    const catalogueFields = useMemo(() => toCatalogueFields(catalogue, renderableProperties), [catalogue, renderableProperties]);

    const selectHasLoadedViews = useMemo(
        () => (columnsResource ? listViewSelectors.hasLoaded(columnsResource) : () => false),
        [columnsResource],
    );
    const selectIsFetchingViews = useMemo(
        () => (columnsResource ? listViewSelectors.isFetching(columnsResource) : () => false),
        [columnsResource],
    );
    const selectIsStaleViews = useMemo(
        () => (columnsResource ? listViewSelectors.isStale(columnsResource) : () => false),
        [columnsResource],
    );
    const hasLoadedViews = useSelector(selectHasLoadedViews);
    const isFetchingViews = useSelector(selectIsFetchingViews);
    const isStaleViews = useSelector(selectIsStaleViews);
    const hasFreshViews = hasLoadedViews && !isFetchingViews && !isStaleViews;
    const isStripReady = isViewStripReady(hasFreshViews, hasSettledCatalogue);
    // Applying the opening view replaces the columns and the ordering, so an edit made before the strip opens is lost.
    const [openedResource, setOpenedResource] = useState<Resource | undefined>(undefined);
    // Not on fields a failed read left behind, which a reread after the strip opened would otherwise keep editable.
    const canEditColumns = isStripReady && hasCatalogueForViews && openedResource === columnsResource;

    const totalItems = useSelector(selectors.totalItems(entity));
    const checkedRows = useSelector(selectors.checkedRows(entity));
    const isFetchingList = useSelector(selectors.isFetchingList(entity));
    const pageNumber = useSelector(selectors.pageNumber(entity));
    const pageSize = useSelector(selectors.pageSize(entity));
    pagingRef.current = { pageNumber, pageSize, totalItems };
    const listedFiltersSnapshot = useSelector(selectors.filtersSnapshot(entity));

    /**
     * Applies a column set to the table and nowhere else; the summary bar's Save is what stores it.
     *
     * An ordering the new set cannot paint is dropped rather than merely hidden: kept, it would come
     * back on its own the moment the column was added again, which is not what taking the column away
     * asked for. Page 4 of one ordering is not page 4 of another, so a dropped ordering also sends the
     * listing back to the first page.
     */
    const applyColumns = useCallback(
        (next: ColumnDefinition[]) => {
            if (next === appliedColumns) return;

            const nextSort = toDisplayableSort(sortSelection, next);

            setColumnSelection(next);
            setSortSelection(nextSort);
            if (!isSameSort(nextSort, appliedSort)) {
                dispatch(actions.setPagination({ entity, pageSize, pageNumber: 1 }));
            }
        },
        [appliedColumns, appliedSort, sortSelection, dispatch, entity, pageSize],
    );

    const onResetColumns = useCallback(() => applyColumns(sortableStandardColumns), [applyColumns, sortableStandardColumns]);

    const onRenameColumn = useCallback(
        (key: string, label: string | undefined) => applyColumns(renameColumn(appliedColumns, key, label)),
        [applyColumns, appliedColumns],
    );

    const onRemoveColumn = useCallback(
        (key: string) => {
            // An empty selection reads as "back to Standard", so the last column standing holds here as
            // it does in the menu, rather than resetting the table to a set nobody asked for.
            const target = appliedColumns.find((column) => getColumnKey(column) === key);
            if ((target === undefined || isStorable(target)) && countStorableColumns(appliedColumns, isStorable) === 1) return;
            applyColumns(appliedColumns.filter((column) => getColumnKey(column) !== key));
        },
        [applyColumns, appliedColumns, isStorable],
    );

    const onToggleColumn = useCallback(
        (field: SourcedCatalogueField) => applyColumns(toggleColumn(appliedColumns, field, sortableStandardColumns, isStorable)),
        [applyColumns, appliedColumns, sortableStandardColumns, isStorable],
    );

    const addColumnMenu = useMemo(
        () =>
            isColumnDriven ? (
                <AddColumnMenu
                    fields={catalogueFields}
                    isCatalogueLoaded={hasLoadedCatalogue}
                    columns={appliedColumns}
                    shippedColumns={sortableStandardColumns}
                    // Both withheld until the strip is up: applying the opening view replaces the column
                    // set wholesale, so a change made before that would be wiped without a trace.
                    onToggle={canEditColumns ? onToggleColumn : undefined}
                    onReset={canEditColumns ? onResetColumns : undefined}
                    isCatalogueFailed={isCatalogueFailed}
                    isStorable={isStorable}
                />
            ) : undefined,
        [
            isColumnDriven,
            catalogueFields,
            hasLoadedCatalogue,
            isCatalogueFailed,
            appliedColumns,
            sortableStandardColumns,
            onToggleColumn,
            onResetColumns,
            canEditColumns,
            isStorable,
        ],
    );

    const currentFiltersSnapshot = useMemo(() => JSON.stringify(currentFilters ?? []), [currentFilters]);

    const isPageStaleForFilters = listedFiltersSnapshot !== undefined && listedFiltersSnapshot !== currentFiltersSnapshot;
    const effectivePageNumber = isPageStaleForFilters ? 1 : pageNumber;

    const [confirmDelete, setConfirmDelete] = useState(false);
    const hasLoadedOnce = useRef(false);
    const hasFetchStarted = useRef(false);
    // State rather than a ref like its neighbours above: releasing the skeleton has to re-render, and
    // a page whose request never reaches the paging duck would otherwise sit on it for good.
    const [hasSentFirstRequest, setHasSentFirstRequest] = useState(false);

    const onCheckedRowsChanged = useCallback(
        (rows: (string | number)[]) => {
            dispatch(actions.setCheckedRows({ entity, checkedRows: rows as string[] }));
        },
        [dispatch, entity],
    );

    const listRequest = useMemo(
        () =>
            buildListRequest(
                { itemsPerPage: pageSize, pageNumber: effectivePageNumber, filters: currentFilters },
                isColumnDriven ? appliedColumns : undefined,
                requestSort,
            ),
        [currentFilters, pageSize, effectivePageNumber, isColumnDriven, appliedColumns, requestSort],
    );

    /**
     * The attribute columns the rows on screen were fetched with, and the ones the table wants now.
     * Columns are keyed out of the request snapshot and compared as these two instead; which column
     * changes need a request, and why, is written at {@link toProjectedKeys}.
     */
    const projectedKeys = useRef<string[]>([]);
    const wantedProjection = useMemo(() => toProjectedKeys(listRequest.columns).join(PROJECTION_SEPARATOR), [listRequest.columns]);

    /**
     * The fetch is keyed on the request it will send rather than on the values it was built from.
     * Merging the catalogue's sort capability rebuilds the column objects without changing a byte of
     * the request — `toRequestColumns` carries only the source and identifier — so depending on the
     * columns would list a second time for the same request. `listRequestRef` holds the value the
     * snapshot stands for, and `refreshToken` is read for its identity alone: a change to it means
     * the page asked to send this same request again.
     */
    const listRequestSnapshot = useMemo(() => {
        const { columns, ...rest } = listRequest;
        return JSON.stringify(rest);
    }, [listRequest]);
    const listRequestRef = useRef(listRequest);
    listRequestRef.current = listRequest;

    /** What the last request actually stood for, so the one effect below cannot send it twice. */
    const lastSent = useRef<
        { request: string; refreshToken: unknown; backgroundRefreshToken: unknown; onList: typeof onListCallback } | undefined
    >(undefined);

    const requestList = useCallback(() => {
        // What this request asks to be projected is what the rows will carry, so a column dropped since
        // the last fetch stops counting as available and asks for a new one if it comes back. A request
        // that fails leaves no rows, and the effect below takes the claim back.
        projectedKeys.current = toProjectedKeys(listRequestRef.current.columns);
        onListCallback(listRequestRef.current);
    }, [onListCallback]);

    const retryFailedCatalogue = useRetryFailedCatalogue(entity, getAvailableFiltersApi);

    const getFreshData = useCallback(() => {
        requestList();
        onCheckedRowsChanged([]);
    }, [requestList, onCheckedRowsChanged]);

    // Only the refresh button retries the catalogue: `getFreshData` also runs on every page turn and filter edit.
    const isAwaitingCatalogueRetry = useRef(false);
    const [catalogueStatus, setCatalogueStatus] = useState('');
    const onRefresh = useCallback(() => {
        if (retryFailedCatalogue()) {
            isAwaitingCatalogueRetry.current = true;
            setCatalogueStatus('');
        }
        getFreshData();
    }, [retryFailedCatalogue, getFreshData]);

    // The warning leaves as the retry starts, so the controls coming back is announced rather than left silent.
    useEffect(() => {
        if (!isAwaitingCatalogueRetry.current) return;
        if (isCatalogueFailed) {
            isAwaitingCatalogueRetry.current = false;
        } else if (canEditColumns) {
            isAwaitingCatalogueRetry.current = false;
            setCatalogueStatus('Fields loaded. Columns and sorting can be changed again.');
        }
    }, [canEditColumns, isCatalogueFailed]);

    // Page 4 of one ordering is not page 4 of another, so a new ordering lists from the first page. The table also
    // announces the ordering it opens on, which is the one already requested.
    const onHeaderSortChanged = useCallback(
        (headerId: string, direction: SortDirection) => {
            const fieldIdentifier = sortFields?.[headerId];
            if (!fieldIdentifier) return;
            const next: ColumnSort = { fieldSource: FilterFieldSource.Property, fieldIdentifier, direction };
            if (isSameSort(next, headerSort)) return;

            setHeaderSort(next);
            dispatch(actions.setPagination({ entity, pageSize, pageNumber: 1 }));
        },
        [sortFields, headerSort, dispatch, entity, pageSize],
    );

    const onPageSizeChanged = useCallback(
        (pageSize: number) => {
            dispatch(
                actions.setPagination({
                    entity,
                    pageSize,
                    pageNumber: 1,
                }),
            );
        },
        [dispatch, entity],
    );

    const onPageNumberChanged = useCallback(
        (nextPageNumber: number) => {
            const latestPageSize = selectors.pageSize(entity)(store.getState());
            dispatch(
                actions.setPagination({
                    entity,
                    pageSize: latestPageSize,
                    pageNumber: nextPageNumber,
                }),
            );
        },
        [dispatch, entity, store],
    );

    const onDeleteConfirmed = useCallback(() => {
        setConfirmDelete(false);
        onDeleteCallback!(checkedRows, currentFilters);
        onCheckedRowsChanged([]);
        getFreshData();
    }, [checkedRows, onDeleteCallback, currentFilters, onCheckedRowsChanged, getFreshData]);

    /**
     * Applies a view's columns, filters and ordering together. The strip opens on handed-in filters by
     * handing them back, and this is where they are taken, so the next visit opens on the view's filters
     * instead of on whatever the duck still holds.
     *
     * The ordering is put through the same sieve as `applyColumns`: this is the path the column
     * dialog comes back on, and it hands back the ordering the table was listing under before it.
     *
     * Any other view lists from its first page, except the tab a return from a detail page reopens under
     * the ordering the list was left listing: that puts the list back on the page it was left on. A return
     * that cannot reopen both starts from the first page. Either way a return takes back the page size it
     * was left with, as a picker over the same entity may have changed the live one meanwhile.
     */
    const handedIn = useSelector(filterSelectors.handedInFilters(entity));
    const onApplyView = useCallback(
        (slice: ViewSlice, reopensLeftPosition?: boolean) => {
            const nextSort = toDisplayableSort(slice.sort, slice.columns);
            setColumnSelection(slice.columns);
            setSortSelection(nextSort);
            dispatch(filterActions.setCurrentFilters({ entity, currentFilters: slice.filters }));

            const left = handedIn?.source === 'return' ? handedIn : undefined;
            const leftPaging = left?.paging;
            const keepsPage = reopensLeftPosition === true && leftPaging !== undefined && isSameSort(nextSort, left?.sort);
            if (keepsPage) {
                // The total and snapshot too: a picker's narrower ones would clamp the page or reset it to the first.
                dispatch(actions.restorePaging({ entity, ...leftPaging, filtersSnapshot: JSON.stringify(slice.filters) }));
            } else {
                dispatch(actions.setPagination({ entity, pageSize: leftPaging?.pageSize ?? pageSize, pageNumber: 1 }));
            }
            onCheckedRowsChanged([]);
        },
        [dispatch, entity, pageSize, handedIn, onCheckedRowsChanged],
    );

    const onViewPositionChange = useCallback(
        (position: ViewPosition) => dispatch(filterActions.setViewPosition({ entity, position })),
        [dispatch, entity],
    );

    const onSortChanged = useCallback(
        (key: string, direction: SortDirection) => {
            const next = toColumnSortFromHeader(key, direction, appliedColumns);
            // The table echoes the ordering its headers declare on mount; treating that as a change
            // would refetch, rebuild the headers and echo again.
            if (isSameSort(next, appliedSort)) return;

            setSortSelection(next);
            // Page 2 of one ordering is not page 2 of another.
            dispatch(actions.setPagination({ entity, pageSize, pageNumber: 1 }));
        },
        [appliedColumns, appliedSort, dispatch, entity, pageSize],
    );

    /** Goes through `applyColumns` like adding a column does; `listRequestSnapshot` keys order out, so a reorder neither re-lists nor leaves the page. */
    const onMoveColumn = useCallback(
        (from: number, to: number) => applyColumns(moveColumn(appliedColumns, from, to)),
        [applyColumns, appliedColumns],
    );

    const columnKeys = useMemo(() => appliedColumns.map(getColumnKey), [appliedColumns]);

    /**
     * The heading each column carries before anyone renames it. A page may ship a heading of its own —
     * the CBOM inventory abbreviates several — so resetting to what the catalogue calls the field would
     * replace a deliberate choice with a name the page never used.
     */
    const shippedHeadings = useMemo(
        () => new Map(sortableStandardColumns.map((column) => [getColumnKey(column), getColumnHeading(column)])),
        [sortableStandardColumns],
    );

    const renderHeaderAction = useCallback(
        (header: TableHeader) => {
            // Withheld until the strip is up: the opening view replaces the columns and the ordering when
            // it lands, so a move or a sort made before then is applied and then silently undone.
            if (!isStripReady) return undefined;

            const column = appliedColumns.find((candidate) => getColumnKey(candidate) === header.id);
            if (!column) return undefined;

            return (
                <ColumnHeaderMenu
                    columnKey={header.id}
                    label={getColumnName(column)}
                    heading={getColumnHeading(column)}
                    columnKeys={columnKeys}
                    sortable={canEditColumns && column.sortable === true}
                    canEdit={canEditColumns}
                    hasCatalogueFailed={hasCatalogueFailed}
                    onSort={(direction) => onSortChanged(header.id, direction)}
                    onMove={onMoveColumn}
                    onRename={(next) => onRenameColumn(header.id, next)}
                    defaultHeading={shippedHeadings.get(header.id) ?? column.catalogueLabel}
                    onRemove={() => onRemoveColumn(header.id)}
                    isLastColumn={isStorable(column) && countStorableColumns(appliedColumns, isStorable) === 1}
                    dataTestId={`column-header-menu-${header.id}`}
                />
            );
        },
        [
            isStripReady,
            canEditColumns,
            appliedColumns,
            columnKeys,
            hasCatalogueFailed,
            onSortChanged,
            onMoveColumn,
            onRenameColumn,
            onRemoveColumn,
            shippedHeadings,
            isStorable,
        ],
    );

    const renderHeaderLead = useCallback(
        (header: TableHeader) => {
            if (!canEditColumns) return undefined;

            const column = appliedColumns.find((candidate) => getColumnKey(candidate) === header.id);
            if (!column) return undefined;

            return (
                <ColumnDragHandle
                    columnKey={header.id}
                    label={getColumnName(column)}
                    columnKeys={columnKeys}
                    onMove={onMoveColumn}
                    dataTestId={`column-drag-handle-${header.id}`}
                />
            );
        },
        [canEditColumns, appliedColumns, columnKeys, onMoveColumn],
    );

    const columnHeaders = useMemo(() => {
        if (!isColumnDriven) return headers ?? EMPTY_HEADERS;
        const built = buildColumnHeaders(appliedColumns, { sort: appliedSort, info: headerInfo });
        return canEditColumns ? built : built.map((header) => ({ ...header, isSortHeld: true }));
    }, [isColumnDriven, canEditColumns, appliedColumns, appliedSort, headerInfo, headers]);

    const heldRows = useHeldRows(columnsRows, isFetchingList, projectedKeys);

    const columnRows = useMemo(
        () =>
            isColumnDriven && heldRows && getRowId
                ? buildTableRows(heldRows, appliedColumns, { getRowId, registry, rowOptions })
                : (data ?? EMPTY_ROWS),
        [isColumnDriven, heldRows, getRowId, registry, rowOptions, appliedColumns, data],
    );

    if (isFetchingList) hasFetchStarted.current = true;

    // A finished fetch counts as loaded even when it returned nothing: an empty list that fell back to
    // the skeleton on every fetch would unmount the filter widget, whose remount re-reads the
    // catalogue and lists again, and the page would never settle.
    if (!isFetchingList && (columnRows.length > 0 || hasFetchStarted.current)) hasLoadedOnce.current = true;

    // Read from the store, not the render: a view the strip applied earlier in this commit may have restored the paging already.
    // biome-ignore lint/correctness/useExhaustiveDependencies: the selected snapshot is only the trigger; its value is read from the store.
    useEffect(() => {
        const latest = store.getState();
        const latestSnapshot = selectors.filtersSnapshot(entity)(latest);
        if (latestSnapshot === currentFiltersSnapshot) return;

        if (latestSnapshot !== undefined) {
            dispatch(
                actions.setPagination({
                    entity,
                    pageSize: selectors.pageSize(entity)(latest),
                    pageNumber: 1,
                }),
            );
        }

        dispatch(actions.setFiltersSnapshot({ entity, filtersSnapshot: currentFiltersSnapshot }));
    }, [currentFiltersSnapshot, listedFiltersSnapshot, dispatch, entity, store]);

    /**
     * A list that shrank under the current page -- a row the action just taken filtered out of the set, a bulk delete
     * taking the last page's only row -- leaves the page number past the end. The server answers such a page with
     * nothing and the pager hides itself once a single page is left, so there would be no way back from it. Settled
     * totals only: a total read mid-fetch still belongs to the previous request, and a total of zero is a list that is
     * genuinely empty rather than a page that ran off the end.
     */
    useEffect(() => {
        if (isFetchingList || totalItems === 0) return;

        const lastPage = Math.ceil(totalItems / pageSize);
        if (effectivePageNumber > lastPage) {
            dispatch(actions.setPagination({ entity, pageSize, pageNumber: lastPage }));
        }
    }, [isFetchingList, totalItems, pageSize, effectivePageNumber, dispatch, entity]);

    /**
     * One trigger, not two: a single action can move the request and the wanted projection together —
     * applying a view sets an ordering and brings in an attribute column at once — and two effects
     * racing for that would list the same page twice. What was last sent is recorded here, so a change
     * that only shrinks the projection sends nothing at all.
     */
    useEffect(() => {
        const wanted = wantedProjection === '' ? [] : wantedProjection.split(PROJECTION_SEPARATOR);
        const needsProjection = wanted.some((key) => !projectedKeys.current.includes(key));
        const sent = lastSent.current;
        const onlyBackgroundMoved =
            !needsProjection &&
            sent?.request === listRequestSnapshot &&
            sent.refreshToken === refreshToken &&
            sent.onList === onListCallback;

        if (onlyBackgroundMoved && sent.backgroundRefreshToken === backgroundRefreshToken) {
            return;
        }

        lastSent.current = { request: listRequestSnapshot, refreshToken, backgroundRefreshToken, onList: onListCallback };
        if (onlyBackgroundMoved) {
            requestList();
        } else {
            getFreshData();
        }
        setHasSentFirstRequest(true);
    }, [getFreshData, requestList, wantedProjection, listRequestSnapshot, refreshToken, backgroundRefreshToken, onListCallback]);

    const buttons: WidgetButtonProps[] = useMemo(() => {
        const result = [];
        if (!addHidden) {
            result.push({
                id: 'create',
                icon: 'plus' as IconName,
                disabled: false,
                requires: createRequires,
                tooltip: 'Create',
                onClick: () => navigate(`./add`),
            });
        }
        if (onDeleteCallback) {
            result.push({
                id: 'delete',
                icon: 'trash' as IconName,
                disabled: checkedRows.length === 0,
                requires: deleteRequires,
                tooltip: 'Delete',
                onClick: () => setConfirmDelete(true),
            });
        }
        if (additionalButtons) {
            result.push(...additionalButtons);
        }
        return result.sort((a, b) => (a.icon === 'plus' ? -1 : 1));
    }, [checkedRows, additionalButtons, navigate, addHidden, onDeleteCallback, createRequires, deleteRequires]);

    const header = useMemo(() => {
        if (!pageHeader) return null;
        const primaryAction: PageAction | undefined =
            pageHeader.primaryAction ??
            (addHidden
                ? undefined
                : { id: 'create', label: 'Create', icon: 'plus', requires: createRequires, onClick: () => navigate('./add') });
        const deleteActions: PageAction[] = onDeleteCallback
            ? [
                  {
                      id: 'delete',
                      label: 'Delete',
                      icon: 'trash',
                      destructive: true,
                      disabled: checkedRows.length === 0,
                      disabledReason: `Select one or more ${(entityNamePlural ?? 'items').toLowerCase()}`,
                      requires: deleteRequires,
                      onClick: () => setConfirmDelete(true),
                  },
              ]
            : [];
        return (
            <PageHeader
                breadcrumbs={pageHeader.breadcrumbs}
                title={pageHeader.title}
                widgetLockName={pageWidgetLockName}
                primaryAction={primaryAction}
                actions={[...(pageHeader.actions ?? []), ...deleteActions]}
            />
        );
    }, [
        pageHeader,
        addHidden,
        navigate,
        onDeleteCallback,
        checkedRows.length,
        entityNamePlural,
        pageWidgetLockName,
        createRequires,
        deleteRequires,
    ]);

    // An ordering the page did not declare counts, or there would be no way back from it. Measured
    // against `defaultSort` rather than against no ordering at all, so a page that opens sorted is not
    // permanently offering to reset itself to the state it is already in.
    const hasNonDefaultViewState = currentFilters.length > 0 || pageNumber > 1 || pageSize !== 10 || !isSameSort(appliedSort, defaultSort);

    const onResetView = useCallback(() => {
        dispatch(filterActions.setCurrentFilters({ entity, currentFilters: [] }));
        dispatch(actions.resetPaging({ entity }));
        // The columns stay: they belong to the tab the strip is on, and the strip offers Revert.
        setSortSelection(defaultSort);
        const rootRoute = location.pathname.split('/')[1] ?? '';
        if (rootRoute) {
            dispatch(tablePaginationActions.clearPaginationByRootRoute({ rootRoute }));
        }
    }, [dispatch, entity, location.pathname, defaultSort]);

    const onClearFilters = useCallback(() => {
        dispatch(filterActions.setCurrentFilters({ entity, currentFilters: [] }));
    }, [dispatch, entity]);

    const paginationData = useMemo(
        () => ({
            page: effectivePageNumber,
            totalItems: totalItems,
            pageSize: pageSize,
            loadedPageSize: pageSize,
            totalPages: Math.ceil(totalItems / pageSize),
        }),
        [effectivePageNumber, totalItems, pageSize],
    );

    // Holds the skeleton over the render that precedes the listing effect. Painting the real page
    // there mounts the filter widget, and the request that effect sends unmounts it again — the
    // remount re-read described in the note on `hasLoadedOnce`. Mounting once instead delays the
    // widget's catalogue read and the view strip's `listViews` read by a round trip, accepted at the
    // cost of a pinned view reaching the table a paint after the standard columns.
    const isAwaitingFirstPage = columnRows.length === 0 && !hasLoadedOnce.current && (isFetchingList || !hasSentFirstRequest);

    if (isAwaitingFirstPage) {
        const estimatedButtonCount = pageHeader ? 0 : estimateButtonCount(addHidden, !!onDeleteCallback, additionalButtons);
        return (
            <>
                {header}
                <PagedListSkeleton
                    hasFilter={hasFilterWidget}
                    filterTitle={filterTitle}
                    buttonsCount={estimatedButtonCount}
                    columnsCount={columnHeaders.length + (isColumnDriven ? 1 : 0)}
                    hasCheckboxes={hasCheckboxes}
                    hasExtraFilter={Boolean(extraFilterComponent)}
                    viewStrip={
                        columnsResource &&
                        standardColumns &&
                        // The filter widget re-reads the catalogue on mount, so a past failure drops the strip only where none mounts.
                        !(isCatalogueFailed && !hasFilterWidget) && (
                            <ViewStripOpeningPlaceholder
                                resource={columnsResource}
                                handedIn={handedIn}
                                catalogue={catalogue}
                                columns={appliedColumns}
                                filters={currentFilters}
                                sort={appliedSort}
                                dataTestId="paged-list-skeleton-view-strip"
                            />
                        )
                    }
                />
            </>
        );
    }

    const deletedEntityName = checkedRows.length > 1 ? entityNamePlural : entityNameSingular;

    return (
        <>
            {header}
            <div className="flex flex-col gap-4 md:gap-8">
                {/* Above the filter widget: a view carries its own filters, so a tab contains the filter. */}
                {columnsResource && standardColumns && (
                    <ViewTabs
                        resource={columnsResource}
                        catalogue={catalogue}
                        isCatalogueLoaded={hasCatalogueForViews}
                        isCatalogueFailed={isCatalogueFailed}
                        standardColumns={sortableStandardColumns}
                        standardSort={defaultSort}
                        renderableProperties={renderableProperties}
                        columns={appliedColumns}
                        filters={currentFilters}
                        sort={appliedSort}
                        handedIn={handedIn}
                        onPositionChange={onViewPositionChange}
                        onApply={onApplyView}
                        onOpened={setOpenedResource}
                    />
                )}

                {getAvailableFiltersApi && filterTitle && (
                    <FilterWidget
                        entity={entity}
                        title={filterTitle}
                        getAvailableFiltersApi={getAvailableFiltersApi}
                        extraFilterComponent={extraFilterComponent}
                    />
                )}

                <Widget
                    title={title}
                    busy={isBusy || (isFetchingList && columnRows.length > 0)}
                    disableRefresh={isBusy || isFetchingList}
                    enableBusyOverlay
                    widgetLockName={pageWidgetLockName}
                    refreshAction={onRefresh}
                    refreshThroughLock={isColumnDriven && isCatalogueFailed}
                    // In the title bar, which a widget lock leaves in place, so the announcement still lands under one.
                    titleNotice={
                        isColumnDriven && (
                            <>
                                {isCatalogueFailed && <CatalogueFailedNotice />}
                                <output className="sr-only" data-testid="paged-list-catalogue-status">
                                    {catalogueStatus}
                                </output>
                            </>
                        )
                    }
                    resetViewAction={hasNonDefaultViewState ? onResetView : undefined}
                    widgetButtons={buttons}
                    titleSize="large"
                    hideWidgetButtons={hideWidgetButtons || !!pageHeader}
                >
                    {notice}
                    <CustomTable
                        headers={columnHeaders}
                        data={columnRows}
                        {...(isColumnDriven ? { onSortChanged, persistSort: false, renderHeaderAction, renderHeaderLead } : {})}
                        {...(isHeaderSorted ? { onSortChanged: onHeaderSortChanged, persistSort: false } : {})}
                        hasCheckboxes={hasCheckboxes}
                        hasDetails={hasDetails}
                        columnForDetail={columnForDetail}
                        hasPagination
                        multiSelect={multiSelect}
                        paginationData={paginationData}
                        onPageChanged={onPageNumberChanged}
                        // The store's selection is what the buttons act on; a refresh clears it, and the ticks have to follow.
                        checkedRows={checkedRows}
                        onCheckedRowsChanged={onCheckedRowsChanged}
                        onPageSizeChanged={onPageSizeChanged}
                        isLoading={isFetchingList && columnRows.length === 0}
                        disablePaginationControls={isBusy || isFetchingList}
                        disableSelectionControls={isBusy || isFetchingList}
                        disableSearchControls={isBusy || isFetchingList}
                        trailingHeaderAction={addColumnMenu}
                        emptyStateDescription={emptyStateDescription}
                        onClearFilters={currentFilters.length > 0 ? onClearFilters : undefined}
                    />
                </Widget>
                {onDeleteCallback && (
                    <Dialog
                        isOpen={confirmDelete}
                        caption={`Delete ${deletedEntityName}`}
                        body={`You are about to delete ${deletedEntityName}. Is this what you want to do?`}
                        toggle={() => setConfirmDelete(false)}
                        icon="delete"
                        buttons={[
                            { color: 'secondary', variant: 'outline', onClick: () => setConfirmDelete(false), body: 'Cancel' },
                            { color: 'danger', onClick: onDeleteConfirmed, body: 'Delete' },
                        ]}
                    />
                )}
            </div>
        </>
    );
}

export default PagedList;
