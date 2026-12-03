import type { SearchFilterModel } from 'types/certificate';
import {
    type ListViewColumnModel,
    type ListViewModel,
    type ListViewRequestModel,
    type ListViewUpdateRequestModel,
    type ResolvedView,
    type SearchSortModel,
    SortDirection,
    type ViewSlice,
} from 'types/listViews';
import {
    AttributeContentType,
    FilterFieldSource,
    ListViewFieldStatus,
    type ListViewSortRequestDto,
    type Resource,
    type SearchFieldDataByGroupDto,
} from 'types/openapi';
import type { ColumnDefinition, PickerColumn, SourcedCatalogueField } from 'types/tableColumns';
import { resolveColumns } from './columnPicker';
import { type ColumnSort, getColumnHeading, getColumnKey, getSortKey } from './tableColumns';

/**
 * The identity of the Standard tab. Standard is the platform default column set, and deliberately not
 * a stored row — which is what makes "always present and never removable" fall out of the model
 * rather than needing a protected-row rule. There is nothing to delete.
 *
 * A stored view is addressed by its UUID, so this cannot collide with one.
 */
export const STANDARD_VIEW_ID = 'standard';

/**
 * How many tabs the strip shows before the rest roll into an overflow menu. Tabs are excellent at
 * four views and unusable at twelve, and on these pages the strip competes with the filter widget for
 * vertical space.
 */
export const MAX_VISIBLE_TABS = 5;

/** One entry of the tab strip, Standard included. */
export interface ViewTab {
    /** {@link STANDARD_VIEW_ID} for Standard, otherwise the stored view's UUID. */
    id: string;
    name: string;
    isStandard: boolean;
    /** Whether this is the tab that opens on load. Standard is pinned only when no stored view is. */
    isPinned: boolean;
}

/** The tab strip split into what it shows and what its overflow menu holds. */
export interface TabSplit {
    visible: ViewTab[];
    overflow: ViewTab[];
}

/** The name Standard is offered under. Not "Default", which is kept free to mean "opens on load". */
export const STANDARD_VIEW_NAME = 'Standard';

/** The stored view that opens on load, if any. */
function findPinned(views: readonly ListViewModel[]): ListViewModel | undefined {
    return views.find((view) => view.defaultView);
}

/**
 * The tab strip: Standard first, then the stored views in the order the API returned them.
 *
 * Standard carries the pin only when no stored view does, because that is exactly when it is the view
 * that opens — `defaultView` on a stored row and "Standard opens" are one state, not two.
 */
export function toTabs(views: readonly ListViewModel[]): ViewTab[] {
    const pinned = findPinned(views);

    return [
        { id: STANDARD_VIEW_ID, name: STANDARD_VIEW_NAME, isStandard: true, isPinned: pinned === undefined },
        ...views.map((view) => ({ id: view.uuid, name: view.name, isStandard: false, isPinned: view === pinned })),
    ];
}

/**
 * The tab that opens on load: the pinned stored view, or Standard when none is pinned.
 */
export function resolveInitialViewId(views: readonly ListViewModel[]): string {
    return findPinned(views)?.uuid ?? STANDARD_VIEW_ID;
}

/**
 * The strip split at the visible cap, with the active tab always on the visible side.
 *
 * Pulling the active tab forward matters more than preserving order: selecting a view from the
 * overflow menu would otherwise leave the strip with no tab marked active, and the user looking at a
 * table that no tab claims. The tab it displaces goes to the front of the overflow rather than the
 * back, so it is the first thing found again.
 */
export function splitTabs(tabs: readonly ViewTab[], activeId: string, cap: number = MAX_VISIBLE_TABS): TabSplit {
    const limit = Math.max(1, cap);
    if (tabs.length <= limit) return { visible: [...tabs], overflow: [] };

    const visible = tabs.slice(0, limit);
    const overflow = tabs.slice(limit);

    const activeIndex = overflow.findIndex((tab) => tab.id === activeId);
    if (activeIndex === -1) return { visible, overflow };

    const displaced = visible[limit - 1];
    return {
        visible: [...visible.slice(0, limit - 1), overflow[activeIndex]],
        overflow: [displaced, ...overflow.slice(0, activeIndex), ...overflow.slice(activeIndex + 1)],
    };
}

/** The longest name Core stores for a view. */
export const MAX_VIEW_NAME_LENGTH = 255;

const COPY_SUFFIXES = /(?: \(copy\)(?: \d+)?)+$/;
const LAST_COPY_NUMBER = / \(copy\)(?: (\d+))?$/;

/**
 * The name a duplicate is auto-named with, so duplicating never interrupts with a dialog.
 *
 * Names are unique per user and resource, so `<name> (copy)` alone would fail the second time. A
 * numeric suffix is appended rather than stacking `(copy) (copy)`, which reads as an accident, and a
 * duplicate of a duplicate joins the same series instead of copying the copy.
 */
export function duplicateName(name: string, existing: readonly string[]): string {
    const stem = name.replace(COPY_SUFFIXES, '') || name;

    // Numbering resumes at the source's own number: a shortened stem was cut for that suffix, and a lower one would cut it wider.
    const parsed = Number(LAST_COPY_NUMBER.exec(name)?.[1] ?? 1);
    const sourceSuffix = parsed >= 1 && Number.isSafeInteger(parsed) ? parsed : 1;

    const taken = new Set(existing);
    for (let suffix = sourceSuffix; ; suffix = suffix < Number.MAX_SAFE_INTEGER ? suffix + 1 : 1) {
        const ending = suffix === 1 ? ' (copy)' : ` (copy) ${suffix}`;
        const candidate = `${fitStem(stem, MAX_VIEW_NAME_LENGTH - ending.length)}${ending}`;
        if (!taken.has(candidate)) return candidate;
    }
}

export function newViewName(existing: readonly string[]): string {
    const taken = new Set(existing);
    if (!taken.has('New view')) return 'New view';

    for (let suffix = 2; ; suffix++) {
        const candidate = `New view ${suffix}`;
        if (!taken.has(candidate)) return candidate;
    }
}

// A cut can end the stem on a copy suffix that sat mid-name, which would stack a second one onto it.
function fitStem(stem: string, length: number): string {
    const cut = truncate(stem, length);
    return cut.replace(COPY_SUFFIXES, '').trimEnd() || cut;
}

// Core counts UTF-16 code units, so the cut is by unit, backed off a unit rather than split a surrogate pair.
function truncate(text: string, length: number): string {
    const cut = text.slice(0, length);
    return (/[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut).trimEnd();
}

/** A stored sort as the table expresses one. */
export function toColumnSort(sort: SearchSortModel | undefined): ColumnSort | undefined {
    if (!sort) return undefined;
    return {
        fieldSource: sort.fieldSource,
        fieldIdentifier: sort.fieldIdentifier,
        direction: sort.direction === SortDirection.Desc ? 'desc' : 'asc',
    };
}

/** The table's sort in the shape a view stores. */
export function toStoredSort(sort: ColumnSort | undefined): SearchSortModel | undefined {
    if (!sort) return undefined;
    return {
        fieldSource: sort.fieldSource,
        fieldIdentifier: sort.fieldIdentifier,
        direction: sort.direction === 'desc' ? SortDirection.Desc : SortDirection.Asc,
    };
}

/**
 * A column list in the shape a view stores: source, identifier and the heading override, and nothing
 * else. Everything the catalogue supplies is resolved on read, so storing it would only let a stored
 * view drift from a field that was relabelled since.
 */
export function toStoredColumns(columns: readonly ColumnDefinition[]): ListViewColumnModel[] {
    return columns.map((column) => ({
        fieldSource: column.fieldSource,
        fieldIdentifier: column.fieldIdentifier,
        ...(column.label === undefined ? {} : { label: column.label }),
    }));
}

/** Whether a filter carries a value at all, as opposed to testing only for presence or emptiness. */
function carriesValue(filter: SearchFilterModel): boolean {
    if (filter.value === undefined || filter.value === null || filter.value === '') return false;
    return !(Array.isArray(filter.value) && filter.value.length === 0);
}

/**
 * The `(source, identifier)` keys of the catalogue fields whose content the platform holds as a
 * secret.
 *
 * Read from the raw groups rather than from {@link toCatalogueFields}, which keeps only the
 * displayable ones: `displayable` is the flag that keeps secret content out of a column, so a secret
 * field is exactly what that subset no longer contains — while the filter widget still offers it.
 */
function secretFieldKeys(catalogue: readonly SearchFieldDataByGroupDto[]): Set<string> {
    const keys = new Set<string>();

    for (const group of catalogue) {
        for (const field of group.searchFieldData ?? []) {
            if (field.attributeContentType === AttributeContentType.Secret) {
                keys.add(getColumnKey({ fieldSource: group.filterFieldSource, fieldIdentifier: field.fieldIdentifier }));
            }
        }
    }

    return keys;
}

/**
 * The filters a view is allowed to store: every live filter except one carrying a value typed against
 * a field whose content is a secret.
 *
 * A saved view is held verbatim by Core and read back by every client that opens it, so such a value
 * would become a durable plaintext copy of secret material outside the storage that protects it. The
 * filter still applies to the table in front of the user; it is only kept out of what is written
 * back. A presence-only condition on the same field survives, because it carries nothing to leak.
 *
 * It also drops the filters {@link withoutMissingFieldFilters} drops, which Core refuses unless the stored
 * row already holds that exact filter. A held filter on an attribute that has left the catalogue keeps only a
 * presence-only condition: with the field gone nothing says whether its content was a secret, so a value on
 * it is treated as one.
 */
export function toStorableFilters(
    filters: readonly SearchFilterModel[],
    catalogue: readonly SearchFieldDataByGroupDto[],
    held: readonly SearchFilterModel[],
): SearchFilterModel[] {
    const secret = secretFieldKeys(catalogue);
    const published = catalogueKeys(catalogue);
    const mayBeSecret = (filter: SearchFilterModel) => {
        const key = getColumnKey(filter);
        const isGone = published.size > 0 && filter.fieldSource !== FilterFieldSource.Property && !published.has(key);
        return secret.has(key) || isGone;
    };

    return withoutMissingFieldFilters(filters, catalogue, held).filter((filter) => !(mayBeSecret(filter) && carriesValue(filter)));
}

/**
 * The filters minus any on an attribute that has left the catalogue, such as a deleted custom attribute,
 * unless `held`, the stored row's filters, has that exact filter. Core exempts only the filter as stored, so
 * a changed condition or value on such a field is refused like a new one. A property filter is kept: Core
 * checks it against every field the resource defines, which the published catalogue need not list. An empty
 * catalogue is read as "has not arrived", so nothing is dropped.
 */
export function withoutMissingFieldFilters(
    filters: readonly SearchFilterModel[],
    catalogue: readonly SearchFieldDataByGroupDto[],
    held: readonly SearchFilterModel[] = [],
): SearchFilterModel[] {
    const published = catalogueKeys(catalogue);
    if (published.size === 0) return [...filters];

    const carried = new Set(held.map(getFilterKey));

    return filters.filter(
        (filter) =>
            filter.fieldSource === FilterFieldSource.Property || published.has(getColumnKey(filter)) || carried.has(getFilterKey(filter)),
    );
}

/** A filter reduced to the four fields a view stores, so two can be compared whatever their key order. */
export function getFilterKey(filter: SearchFilterModel): string {
    return JSON.stringify([filter.fieldSource, filter.fieldIdentifier, filter.condition, filter.value ?? null]);
}

/**
 * A column the stored row already holds. Core lets an update keep such a column after its field has left the
 * catalogue, but not introduce one, and a create carries nothing already, so it passes none.
 */
export type StoredField = Pick<ListViewColumnModel, 'fieldSource' | 'fieldIdentifier'>;

/** The column key of every field the catalogue publishes, whether or not the listing can display it. */
export function catalogueKeys(catalogue: readonly SearchFieldDataByGroupDto[]): Set<string> {
    const keys = new Set<string>();

    for (const group of catalogue) {
        for (const field of group.searchFieldData ?? []) {
            keys.add(getColumnKey({ fieldSource: group.filterFieldSource, fieldIdentifier: field.fieldIdentifier }));
        }
    }

    return keys;
}

/** Whether the catalogue publishes the ordering's field as sortable, which Core requires of every view it stores. */
export function canOrderBy(
    catalogue: readonly SearchFieldDataByGroupDto[],
    sort: Pick<ColumnSort, 'fieldSource' | 'fieldIdentifier'>,
): boolean {
    return catalogue.some(
        (group) =>
            group.filterFieldSource === sort.fieldSource &&
            (group.searchFieldData ?? []).some((field) => field.fieldIdentifier === sort.fieldIdentifier && field.sortable === true),
    );
}

/**
 * The column keys of a view's columns and filters that Core reports as replaced: their identifier is now backed by an
 * attribute definition other than the one they were added for, so they stay off the table until the user confirms them.
 */
export function heldKeys(view: Pick<ListViewModel, 'columns' | 'filters'>): Set<string> {
    return new Set(
        [...view.columns, ...(view.filters ?? [])].filter((entry) => entry.status === ListViewFieldStatus.Replaced).map(getColumnKey),
    );
}

function settleStatuses<T extends { status?: ListViewFieldStatus; rebind?: boolean }>(
    written: readonly T[] | undefined,
    previous: readonly T[] | undefined,
    keyOf: (entry: T) => string,
): T[] | undefined {
    if (!written) return written;
    const statuses = new Map((previous ?? []).map((entry) => [keyOf(entry), entry.status]));

    return written.map(({ rebind, status, ...entry }) => {
        const settled = rebind ? ListViewFieldStatus.Available : (statuses.get(keyOf(entry as T)) ?? status);
        return (settled ? { ...entry, status: settled } : entry) as T;
    });
}

/**
 * The update as the row will read back once Core accepts it, for an optimistic write: a column or filter sent with
 * `rebind` is confirmed, and every other one keeps the status the row gave it. Without this the request's columns,
 * which carry no status, would show a held-back column for as long as the write is out.
 */
export function withWrittenStatuses(
    previous: Pick<ListViewModel, 'columns' | 'filters'>,
    written: ListViewUpdateRequestModel,
): ListViewUpdateRequestModel {
    const { rebind, ...sort } = written.sort ?? {};
    return {
        ...written,
        columns: settleStatuses(written.columns, previous.columns, getColumnKey) ?? [],
        filters: settleStatuses(written.filters, previous.filters, getFilterKey),
        sort: written.sort && (sort as ListViewSortRequestDto),
    };
}

/** What a write is checked against: the live column catalogue and the page's own platform column set. */
export interface ViewSchema {
    catalogue: readonly SearchFieldDataByGroupDto[];
    standardColumns: readonly ColumnDefinition[];
}

/**
 * The columns a view is allowed to store.
 *
 * A display-only platform column is always dropped, because no field resolves it and Core refuses it. Any
 * other platform column is always kept: Core validates against every field the resource defines, and the
 * published catalogue can leave out one the listing still shows.
 *
 * A column that is neither published nor a platform column has a field that is gone, such as a deleted
 * attribute. It is kept when `held` names it, so the column comes back when the field does, and dropped
 * otherwise. See {@link StoredField}.
 *
 * An empty catalogue is read as "has not arrived", so a failed read does not empty every view. The raw
 * groups are read rather than {@link toCatalogueFields}, because a column the listing cannot display is
 * still one the API accepts. See {@link toStoredColumnsKeepingUnavailable}.
 */
export function toStorableColumns(
    columns: readonly ListViewColumnModel[],
    schema: ViewSchema,
    held: readonly StoredField[],
): ListViewColumnModel[] {
    const carried = new Set(held.map(getColumnKey));
    const isStorable = storableColumnTest(schema, carried);

    return columns.filter(isStorable);
}

/**
 * Whether a create would store the column, by the rules of {@link toStorableColumns}. What the table's
 * last-column lock counts, so the column it keeps is one a new view can hold.
 */
export function storableColumnTest(
    schema: ViewSchema,
    carried: ReadonlySet<string> = new Set(),
): (column: Pick<ColumnDefinition, 'fieldSource' | 'fieldIdentifier'>) => boolean {
    const platform = new Map(schema.standardColumns.map((column) => [getColumnKey(column), column]));
    const published = catalogueKeys(schema.catalogue);

    return (column) => {
        const key = getColumnKey(column);
        const standard = platform.get(key);
        if (standard) return !standard.displayOnly;

        return published.size === 0 || published.has(key) || carried.has(key);
    };
}

/**
 * A stored view's columns resolved against the live catalogue. The authoritative statement of how a
 * stored view is read; everything downstream — {@link ResolvedView}, the notice, the table — states
 * only what it does with the result.
 *
 * A view names `(fieldSource, fieldIdentifier)` pairs, and a stored pair can fail to resolve in two
 * ways. Its field can be gone — a deleted attribute — or the *listing* can be unable to display it — a
 * secret's content, an encrypted value. Either way it arrives intact and is kept in place, marked
 * unavailable rather than dropped, so it can be named and reviewed instead of vanishing. A view whose
 * every column is unavailable is the case `fellBackToStandard` exists for.
 *
 * @param standardColumns the platform default set, which both supplies columns the filter-field
 * catalogue does not publish and is what an entirely unresolved view falls back to.
 */
export function resolveView(
    stored: readonly ListViewColumnModel[],
    fields: readonly SourcedCatalogueField[],
    standardColumns: readonly ColumnDefinition[],
): ResolvedView {
    const asDefinitions = stored.map((column) => ({
        fieldSource: column.fieldSource,
        fieldIdentifier: column.fieldIdentifier,
        // A stand-in until the catalogue answers. An unresolved column shows its identifier instead,
        // which is what tells an administrator what the column used to be.
        catalogueLabel: column.label?.trim() ? column.label : column.fieldIdentifier,
        // Null means absent just as a missing key does; only a string, empty included, is an override.
        ...(column.label == null ? {} : { label: column.label }),
    }));

    const columns = resolveColumns(asDefinitions, [...fields], standardColumns);
    const available = columns.filter((column) => column.available);

    // Nothing renderable falls back to the platform set rather than to a table with no columns at all.
    const fellBackToStandard = available.length === 0;

    return {
        columns,
        renderable: fellBackToStandard ? [...standardColumns] : available.map(toDefinition),
        fellBackToStandard,
    };
}

/** A resolved column without the availability marker, which the table has no use for. */
function toDefinition({ available, ...definition }: PickerColumn): ColumnDefinition {
    return definition;
}

/** A stored filter as the listing takes it, without the binding Core reports beside it. */
export function toTableFilter({ fieldSource, fieldIdentifier, condition, value }: SearchFilterModel): SearchFilterModel {
    return { fieldSource, fieldIdentifier, condition, value };
}

/** The slice a stored view describes, resolved against the live catalogue. */
export function toViewSlice(
    view: ListViewModel,
    fields: readonly SourcedCatalogueField[],
    standardColumns: readonly ColumnDefinition[],
): ViewSlice {
    return {
        columns: resolveView(view.columns, fields, standardColumns).renderable,
        filters: (view.filters ?? []).map(toTableFilter),
        sort: toColumnSort(view.sort),
    };
}

/**
 * The Standard tab's own slice: the platform columns, no filters, and the ordering the page declares
 * as its default.
 *
 * The ordering belongs to Standard rather than being an opening value the first render happens to
 * hold. Applying Standard is what a page load, a tab switch back and a reset all go through, so an
 * ordering held anywhere else is cleared by the first of them and never comes back.
 */
export function toStandardSlice(standardColumns: readonly ColumnDefinition[], sort?: ColumnSort): ViewSlice {
    return { columns: [...standardColumns], filters: [], sort };
}

/** A column list reduced to what a view actually stores, so two can be compared for equality. */
function columnSignature(columns: readonly ColumnDefinition[]): string {
    return JSON.stringify(columns.map((column) => [getColumnKey(column), getColumnHeading(column)]));
}

function filterSignature(filters: readonly SearchFilterModel[]): string {
    return JSON.stringify(filters.map(getFilterKey));
}

/** Whether two filter lists differ in the way {@link isSliceDirty} counts as drift. */
export function areFiltersDifferent(stored: readonly SearchFilterModel[], current: readonly SearchFilterModel[]): boolean {
    return filterSignature(stored) !== filterSignature(current);
}

function sortSignature(sort: ColumnSort | undefined): string {
    return sort ? `${getSortKey(sort)}:${sort.direction}` : '';
}

/** Whether the table is ordered differently from the view, which {@link isSliceDirty} leaves out. */
export function isSortDifferent(stored: ColumnSort | undefined, current: ColumnSort | undefined): boolean {
    return sortSignature(stored) !== sortSignature(current);
}

/**
 * Whether the table has drifted from the view behind the active tab.
 *
 * Column and filter changes are edits to the view, so both mark the tab and offer Revert / Save to view.
 * Never autosaved: a view is the thing a user comes back to, and a stray click on a header should not
 * quietly redefine "Expiry watch".
 *
 * The ordering is left out. Sorting is how a list is read, mostly for a moment, and reporting every
 * header click as unsaved work buries the offer when it matters. A view still carries its ordering:
 * any save writes the current one, and applying the view puts its own back.
 *
 * Against a stored view, display-only columns are left out on both sides: the view never stores one, so a
 * save could neither keep nor take it away, and a view that fell back to the platform set shows them too.
 * Against Standard they count, because Standard ships them.
 */
export function isSliceDirty(stored: ViewSlice, current: ViewSlice, against: 'standard' | 'view'): boolean {
    const storable = (columns: readonly ColumnDefinition[]) =>
        against === 'view' ? columns.filter((column) => !column.displayOnly) : columns;

    return (
        columnSignature(storable(stored.columns)) !== columnSignature(storable(current.columns)) ||
        areFiltersDifferent(stored.filters, current.filters)
    );
}

/**
 * The stored column list a full-row save carries: what the table renders, with the stored columns it
 * cannot render put back at the positions they were stored at.
 *
 * Saving an ordering or a filter must not drop a column the listing cannot display. The table never
 * showed it, so the user was never offered the choice — the notice that names it is the one place such a
 * column is removed, because it is the one place it is shown.
 *
 * A column may be unrenderable because the catalogue marks it undisplayable, because the page has no
 * cell renderer for it, or because its field is gone. All three are kept; see {@link toStorableColumns}.
 */
export function toStoredColumnsKeepingUnavailable(
    rendered: readonly ColumnDefinition[],
    resolved: readonly PickerColumn[],
): ListViewColumnModel[] {
    const stored = toStoredColumns(rendered);
    const renderedKeys = new Set(rendered.map(getColumnKey));

    resolved.forEach((column, index) => {
        if (column.available || renderedKeys.has(getColumnKey(column))) return;
        stored.splice(Math.min(index, stored.length), 0, ...toStoredColumns([column]));
    });

    return stored;
}

/**
 * A create request for a new view holding the given slice. The schema is required because both sieves
 * run on every write. See {@link toStorableColumns} and {@link toStorableFilters}.
 */
export function toCreateRequest(
    name: string,
    resource: Resource,
    slice: ViewSlice,
    schema: ViewSchema,
    defaultView = false,
): ListViewRequestModel {
    return {
        name,
        resource,
        columns: toStorableColumns(toStoredColumns(slice.columns), schema, []),
        filters: toStorableFilters(slice.filters, schema.catalogue, []),
        sort: toStoredSort(slice.sort),
        defaultView,
    };
}

function withRebind<T extends StoredField>(entries: T[], rebind: ReadonlySet<string>): T[] {
    return rebind.size === 0 ? entries : entries.map((entry) => (rebind.has(getColumnKey(entry)) ? { ...entry, rebind: true } : entry));
}

/**
 * An update request for a stored view.
 *
 * The API replaces the whole row, so every field it does not mean to change has to be sent back as it
 * stands. A rename that omitted the columns would empty the view.
 *
 * Which is why the schema is required rather than optional: a rename, a pin or a column edit sends
 * the stored filters back untouched, and a view that arrived carrying a secret-valued filter — written
 * by a client that predates this rule, or by one that does not apply it — would have that plaintext
 * rewritten on every one of them. The whole row is filtered on the way out, the patch included, so
 * there is no update path left that can carry such a value. See {@link toStorableFilters}.
 *
 * The columns go through {@link toStorableColumns} for a different reason: a display-only column, or a
 * field that is gone and that the stored row does not already hold, makes the API reject the whole request.
 *
 * `rebind` names the column keys the user has confirmed: their columns and filters are bound to the attribute
 * definitions now behind them. Every other one keeps the binding Core holds, so a replacement never takes it over.
 */
export function toUpdateRequest(
    view: ListViewModel,
    schema: ViewSchema,
    patch: Partial<ListViewUpdateRequestModel> = {},
    rebind: ReadonlySet<string> = new Set(),
): ListViewUpdateRequestModel {
    const row: ListViewUpdateRequestModel = {
        name: view.name,
        columns: view.columns,
        filters: view.filters,
        sort: view.sort,
        defaultView: view.defaultView,
        ...patch,
    };

    return {
        ...row,
        columns: withRebind(toStorableColumns(row.columns ?? [], schema, view.columns), rebind),
        filters: withRebind(toStorableFilters(row.filters ?? [], schema.catalogue, view.filters ?? []), rebind),
        // Core refuses the whole update over an ordering it cannot apply, which a stored one becomes once its field goes.
        sort: row.sort && canOrderBy(schema.catalogue, row.sort) ? withSortRebind(row.sort, view.sort) : undefined,
    };
}

/**
 * The ordering with `rebind` set when it is not the one the view read back. Core hides a stored ordering whose attribute
 * was replaced, and carries one sent unchanged over on its old binding, so a user choosing that same ordering again
 * would see it vanish on every save unless the write says it is chosen now.
 */
function withSortRebind(sort: SearchSortModel, stored: SearchSortModel | undefined): ListViewSortRequestDto {
    const isStored =
        stored?.fieldSource === sort.fieldSource && stored.fieldIdentifier === sort.fieldIdentifier && stored.direction === sort.direction;
    return isStored ? sort : { ...sort, rebind: true };
}
