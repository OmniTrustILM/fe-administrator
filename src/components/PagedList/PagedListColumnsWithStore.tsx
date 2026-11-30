import type { CellRegistry } from 'components/CustomTable/columns';
import { type FiltersTestState, type ListViewsTestState, testInitialState, testReducers } from 'ducks/test-reducers';
import { actions as filterActions, EntityType } from 'ducks/filters';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Provider, useDispatch, useSelector } from 'react-redux';
import { actions as pagingActions } from 'ducks/paging';
import { MemoryRouter } from 'react-router';
import { of } from 'rxjs';
import type { SearchFieldListModel, SearchFilterModel, SearchRequestModel } from 'types/certificate';
import type { ListViewModel } from 'types/listViews';
import { FilterFieldSource, Resource } from 'types/openapi';
import { LockTypeEnum, LockWidgetNameEnum } from 'types/user-interface';
import type { ColumnDefinition } from 'types/tableColumns';
import type { Availability } from 'utils/availability';
import type { ColumnSort } from 'utils/tableColumns';
import { createRecordingStore } from 'utils/test-helpers';
import PagedList from './PagedList';

export type StubRow = {
    uuid: string;
    commonName: string;
    notAfter: string;
    serialNumber?: string;
    associations?: number;
    attributeValues?: Record<string, Record<string, unknown[]>>;
};

type Props = Readonly<{
    rows: StubRow[];
    standardColumns: ColumnDefinition[];
    catalogue: SearchFieldListModel[];
    views?: ListViewModel[];
    /** The ordering the page declares as its own, as the connector and discovery inventories do. */
    defaultSort?: ColumnSort;
    withheldCatalogue?: boolean;
    /** Preloads a catalogue from an earlier visit with the read that replaces it still in flight. */
    isRefetchingCatalogue?: boolean;
    /** Preloads a catalogue from an earlier visit whose read again has since failed. */
    failedCatalogue?: boolean;
    /** Preloads the view list as still in flight, which is the other half of what the strip waits for. */
    withheldViews?: boolean;
    /** Filters already in the duck when the host mounts, as an earlier visit leaves them. */
    initialFilters?: SearchFilterModel[];
    /** Filters a Dashboard drill-down left pending in the duck when the host mounts. */
    drillDownFilters?: SearchFilterModel[];
    /** Renders a control that unmounts the host and mounts it again, as leaving the page and returning does. */
    withRemountControl?: boolean;
    withRefreshControl?: boolean;
    /**
     * Renders a control that moves to page 2 with a row selected. Preloading the duck proves nothing:
     * applying the opening view is itself a reset, and runs before a test can act.
     */
    withPagingControl?: boolean;
    /** Mounts the host with a page header, a Create route and a Delete handler. */
    withPageHeader?: boolean;
    createRequires?: Availability;
    deleteRequires?: Availability;
    /** Supplies the column configuration a tick after mount, as a page still fetching its catalogue does. */
    withDeferredConfig?: boolean;
    /** Renders a control that lands the catalogue, so a test can act on the table before it arrives. */
    withCatalogueControl?: boolean;
    /** What that control lands instead, as a remount's refetch answers over the one already in the duck. */
    refreshedCatalogue?: SearchFieldListModel[];
    /** Renders a control that fails the catalogue read, which settles it with no fields behind it. */
    withCatalogueFailureControl?: boolean;
    /** Fails the catalogue read as the page mounts over a catalogue an earlier visit read successfully. */
    failsCatalogueOnMount?: boolean;
    /** Renders a control that lands the withheld view list, so a test can act before the strip is up. */
    withViewsControl?: boolean;
    /** Renders a control that blanks the rows and puts a list request in flight, as a listing duck does. */
    withListInFlightControl?: boolean;
    /** Holds the first page in flight until a control lands it, so the host shows its skeleton meanwhile. */
    withFirstPageControl?: boolean;
    /** Renders a control that sets these filters, as a user typing into the filter widget does. */
    typedFilters?: SearchFilterModel[];
    /** Renders a second such control, for a user typing a different set of filters afterwards. */
    retypedFilters?: SearchFilterModel[];
    /** Marks a catalogue read as in flight until it is answered, as the real reducer does; no epic answers it here. */
    holdsCatalogueReads?: boolean;
    /** Mounts the host with no catalogue API, as a page without a filter widget does. */
    withoutCatalogueApi?: boolean;
    /** Preloads the lock a failed row read leaves on the list widget. */
    lockedRows?: boolean;
}>;

const PAGE_HEADER = { breadcrumbs: [{ label: 'Certificates Inventory' }] };
const noop = () => {};

const holdingCatalogueReads: typeof testReducers = (state, action) => {
    const next = testReducers(state, action);
    if (!filterActions.getAvailableFilters.match(action)) return next;
    return {
        ...next,
        filters: {
            filters: next.filters.filters.map((entry) =>
                entry.entity === action.payload.entity ? { ...entry, filter: { ...entry.filter, isFetchingFilters: true } } : entry,
            ),
        },
    };
};

const registry: CellRegistry<StubRow> = {
    'property:COMMON_NAME': (row) => row.commonName,
    'property:NOT_AFTER': (row) => row.notAfter,
    'property:SERIAL_NUMBER': (row) => row.serialNumber,
    'property:ASSOCIATIONS': (row) => row.associations?.toString(),
};

function ListInFlightControl({ onBlank }: Readonly<{ onBlank: () => void }>) {
    const dispatch = useDispatch();

    return (
        <button
            type="button"
            data-testid="start-list-fetch"
            onClick={() => {
                onBlank();
                dispatch({ type: 'pagings/list', payload: EntityType.CERTIFICATE });
            }}
        >
            Start fetch
        </button>
    );
}

function FirstPageControl({ onLand }: Readonly<{ onLand: () => void }>) {
    const dispatch = useDispatch();

    return (
        <button
            type="button"
            data-testid="land-first-page"
            onClick={() => {
                onLand();
                dispatch(pagingActions.listSuccess({ entity: EntityType.CERTIFICATE, totalItems: 1 }));
            }}
        >
            Land first page
        </button>
    );
}

function ListRequests({ requests }: Readonly<{ requests: SearchRequestModel[] }>) {
    return <div data-testid="list-requests">{JSON.stringify(requests)}</div>;
}

function CurrentFilters() {
    const filters = useSelector(
        (state: { filters: FiltersTestState }) =>
            state.filters.filters.find((entry) => entry.entity === EntityType.CERTIFICATE)?.filter.currentFilters ?? [],
    );

    return <div data-testid="current-filters">{JSON.stringify(filters)}</div>;
}

function HandedIn() {
    const handedIn = useSelector(
        (state: { filters: FiltersTestState }) =>
            state.filters.filters.find((entry) => entry.entity === EntityType.CERTIFICATE)?.filter.handedIn,
    );

    return <div data-testid="handed-in">{handedIn ? handedIn.source : 'none'}</div>;
}

function PagingControl() {
    const dispatch = useDispatch();

    return (
        <button
            type="button"
            data-testid="go-to-page-two"
            onClick={() => {
                // A total with a second page in it. The host steps back onto the last page when the page it is on ran
                // off the end of the list, so a page 2 the totals do not support would be corrected straight away.
                dispatch(pagingActions.listSuccess({ entity: EntityType.CERTIFICATE, totalItems: 20 }));
                dispatch(pagingActions.setPagination({ entity: EntityType.CERTIFICATE, pageNumber: 2, pageSize: 10 }));
                dispatch(pagingActions.setCheckedRows({ entity: EntityType.CERTIFICATE, checkedRows: ['cert-1'] }));
            }}
        >
            Page 2
        </button>
    );
}

/**
 * Lands the catalogue after mount, which is what a real page does — the filter widget that reads it
 * only mounts once the first page is in, so the table paints before sortability is known.
 */
function CatalogueControl({ catalogue }: Readonly<{ catalogue: SearchFieldListModel[] }>) {
    const dispatch = useDispatch();

    return (
        <button
            type="button"
            data-testid="land-catalogue"
            onClick={() =>
                dispatch({
                    type: 'filters/getAvailableFiltersSuccess',
                    payload: { entity: EntityType.CERTIFICATE, availableFilters: catalogue },
                })
            }
        >
            Land catalogue
        </button>
    );
}

const catalogueFailure = {
    type: 'filters/getAvailableFiltersFailure',
    payload: { entity: EntityType.CERTIFICATE, error: 'Catalogue unavailable' },
};

/** Fails the catalogue read in the mount commit, before the strip can open on the copy an earlier visit left. */
function CatalogueFailureOnMount() {
    const dispatch = useDispatch();
    useEffect(() => {
        dispatch(catalogueFailure);
    }, [dispatch]);
    return null;
}

function CatalogueFailureControl() {
    const dispatch = useDispatch();

    return (
        <button type="button" data-testid="fail-catalogue" onClick={() => dispatch(catalogueFailure)}>
            Fail catalogue
        </button>
    );
}

function ViewsControl({ views }: Readonly<{ views: ListViewModel[] }>) {
    const dispatch = useDispatch();

    return (
        <button
            type="button"
            data-testid="land-views"
            onClick={() => dispatch({ type: 'listViews/listViewsSuccess', payload: { resource: Resource.Certificates, views } })}
        >
            Land views
        </button>
    );
}

function TypeFiltersControl({ filters, testId }: Readonly<{ filters: SearchFilterModel[]; testId: string }>) {
    const dispatch = useDispatch();

    return (
        <button
            type="button"
            data-testid={testId}
            onClick={() => dispatch(filterActions.setCurrentFilters({ entity: EntityType.CERTIFICATE, currentFilters: filters }))}
        >
            Type filters
        </button>
    );
}

function DispatchedActions() {
    const dispatched = useSelector((state: { listViews: ListViewsTestState }) => state.listViews.dispatched);

    return <div data-testid="dispatched">{JSON.stringify(dispatched)}</div>;
}

/**
 * Mounts {@link PagedList} in configurable-column mode with a store built browser-side: only
 * serializable props cross into the page, so a store built in the test body arrives with no state.
 */
export default function PagedListColumnsWithStore({
    rows,
    standardColumns,
    catalogue,
    views = [],
    defaultSort,
    withheldCatalogue = false,
    isRefetchingCatalogue = false,
    failedCatalogue = false,
    withheldViews = false,
    initialFilters = [],
    drillDownFilters,
    withRemountControl = false,
    withRefreshControl = false,
    withPagingControl = false,
    withPageHeader = false,
    createRequires,
    deleteRequires,
    withDeferredConfig = false,
    withCatalogueControl = false,
    refreshedCatalogue,
    withCatalogueFailureControl = false,
    failsCatalogueOnMount = false,
    withViewsControl = false,
    withListInFlightControl = false,
    withFirstPageControl = false,
    typedFilters,
    retypedFilters,
    holdsCatalogueReads = false,
    withoutCatalogueApi = false,
    lockedRows = false,
}: Props) {
    const [catalogueReads, setCatalogueReads] = useState(0);
    const [store] = useState(() =>
        createRecordingStore(
            {
                userInterface: {
                    ...testInitialState.userInterface,
                    widgetLocks: lockedRows
                        ? [
                              {
                                  widgetName: LockWidgetNameEnum.ListOfCertificates,
                                  lockTitle: 'Service unavailable',
                                  lockText: 'Try again later',
                                  lockType: LockTypeEnum.GENERIC,
                              },
                          ]
                        : [],
                },
                listViews: {
                    byResource: {
                        [Resource.Certificates]: { views, isFetching: withheldViews, hasLoaded: !withheldViews, isMutating: false },
                    },
                    dispatched: [],
                },
                filters: {
                    filters: [
                        {
                            entity: EntityType.CERTIFICATE,
                            filter: {
                                availableFilters: withheldCatalogue ? [] : catalogue,
                                currentFilters: drillDownFilters ?? initialFilters,
                                handedIn: drillDownFilters ? { source: 'drill-down' as const, scope: '/certificates' } : undefined,
                                isFetchingFilters: withheldCatalogue || isRefetchingCatalogue,
                                hasLoadedFilters: !withheldCatalogue,
                                hasFailedFilters: failedCatalogue,
                            },
                        },
                    ],
                },
                pagings: {
                    pagings: [
                        {
                            entity: EntityType.CERTIFICATE,
                            paging: {
                                totalItems: rows.length,
                                checkedRows: [],
                                isFetchingList: withFirstPageControl,
                                pageNumber: 1,
                                pageSize: 10,
                            },
                        },
                    ],
                },
            },
            ({ type }) => {
                if (type === filterActions.getAvailableFilters.type) setCatalogueReads((count) => count + 1);
            },
            holdsCatalogueReads ? holdingCatalogueReads : testReducers,
        ),
    );

    const [answeredRows, setAnsweredRows] = useState(withFirstPageControl ? [] : rows);
    const [requests, setRequests] = useState<SearchRequestModel[]>([]);
    const [refreshToken, setRefreshToken] = useState(0);
    const [isMounted, setIsMounted] = useState(true);

    // Stabilised as a real page's are: the host refetches when its list callback changes identity.
    const onListCallback = useCallback((request: SearchRequestModel) => setRequests((current) => [...current, request]), []);
    const getAvailableFiltersApi = useCallback(() => of(catalogue), [catalogue]);

    const [configReady, setConfigReady] = useState(!withDeferredConfig);

    useEffect(() => {
        if (withDeferredConfig) setConfigReady(true);
    }, [withDeferredConfig]);

    const config = useMemo(
        () =>
            configReady
                ? {
                      resource: Resource.Certificates,
                      standardColumns,
                      rows: answeredRows,
                      getRowId: (row: StubRow) => row.uuid,
                      registry,
                      headerInfo: { [`${FilterFieldSource.Property}:COMMON_NAME`]: <span data-testid="cn-legend">legend</span> },
                      defaultSort,
                  }
                : undefined,
        [configReady, standardColumns, answeredRows, defaultSort],
    );

    return (
        <Provider store={store}>
            <MemoryRouter initialEntries={['/certificates/list']}>
                {isMounted && (
                    <PagedList
                        entity={EntityType.CERTIFICATE}
                        title="List of Certificates"
                        filterTitle="Certificate Inventory Filter"
                        getAvailableFiltersApi={withoutCatalogueApi ? undefined : getAvailableFiltersApi}
                        onListCallback={onListCallback}
                        addHidden={!withPageHeader}
                        pageHeader={withPageHeader ? PAGE_HEADER : undefined}
                        onDeleteCallback={withPageHeader ? noop : undefined}
                        createRequires={createRequires}
                        deleteRequires={deleteRequires}
                        entityNamePlural={withPageHeader ? 'Certificates' : undefined}
                        configurableColumns={config}
                        refreshToken={refreshToken}
                        pageWidgetLockName={LockWidgetNameEnum.ListOfCertificates}
                    />
                )}

                {withRemountControl && (
                    <button type="button" data-testid="remount-list" onClick={() => setIsMounted((mounted) => !mounted)}>
                        Toggle list
                    </button>
                )}

                {withFirstPageControl && <FirstPageControl onLand={() => setAnsweredRows(rows)} />}

                {withCatalogueControl && <CatalogueControl catalogue={refreshedCatalogue ?? catalogue} />}

                {withCatalogueFailureControl && <CatalogueFailureControl />}

                {failsCatalogueOnMount && <CatalogueFailureOnMount />}

                {withViewsControl && <ViewsControl views={views} />}

                {withListInFlightControl && <ListInFlightControl onBlank={() => setAnsweredRows([])} />}

                {withPagingControl && <PagingControl />}

                {typedFilters && <TypeFiltersControl filters={typedFilters} testId="type-filters" />}

                {retypedFilters && <TypeFiltersControl filters={retypedFilters} testId="retype-filters" />}

                {withRefreshControl && (
                    <button type="button" data-testid="page-refresh" onClick={() => setRefreshToken((token) => token + 1)}>
                        Refresh
                    </button>
                )}

                <div data-testid="catalogue-reads">{catalogueReads}</div>
                <ListRequests requests={requests} />
                <CurrentFilters />
                <HandedIn />
                <DispatchedActions />
            </MemoryRouter>
        </Provider>
    );
}
