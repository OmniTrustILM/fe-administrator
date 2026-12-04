import type { Page } from '@playwright/test';
import type { SearchFieldListModel, SearchRequestModel } from 'types/certificate';
import type { ListViewModel } from 'types/listViews';
import { AttributeContentType, FilterFieldSource, FilterFieldType, Resource } from 'types/openapi';
import type { ColumnDefinition } from 'types/tableColumns';
import { relativeLuminance } from 'utils/contrast';
import { expect, test } from '../../../playwright/ct-test';
import PagedListColumnsWithStore, { type StubRow } from './PagedListColumnsWithStore';

const field = (identifier: string, label: string, overrides: Record<string, unknown> = {}) => ({
    fieldIdentifier: identifier,
    fieldLabel: label,
    type: FilterFieldType.String,
    conditions: [],
    displayable: true,
    sortable: true,
    ...overrides,
});

const catalogue = [
    {
        filterFieldSource: FilterFieldSource.Property,
        searchFieldData: [field('COMMON_NAME', 'Common Name'), field('NOT_AFTER', 'Expires At', { type: FilterFieldType.Datetime })],
    },
    {
        filterFieldSource: FilterFieldSource.Custom,
        // Mirrors the catalogue, which reports every attribute-sourced field unsortable.
        searchFieldData: [field('department|STRING', 'Department', { sortable: false, attributeContentType: AttributeContentType.String })],
    },
] as unknown as SearchFieldListModel[];

/** The same catalogue as a stale read reported it, before the API gained the ordering. */
const staleCatalogue = [
    {
        filterFieldSource: FilterFieldSource.Property,
        searchFieldData: [
            field('COMMON_NAME', 'Common Name'),
            field('NOT_AFTER', 'Expires At', { type: FilterFieldType.Datetime, sortable: false }),
        ],
    },
    {
        filterFieldSource: FilterFieldSource.Custom,
        searchFieldData: [field('department|STRING', 'Department', { sortable: false, attributeContentType: AttributeContentType.String })],
    },
] as unknown as SearchFieldListModel[];

const property = (identifier: string, catalogueLabel: string): ColumnDefinition => ({
    fieldSource: FilterFieldSource.Property,
    fieldIdentifier: identifier,
    catalogueLabel,
    sortable: true,
});

const department: ColumnDefinition = {
    fieldSource: FilterFieldSource.Custom,
    fieldIdentifier: 'department|STRING',
    catalogueLabel: 'Department',
    attributeContentType: AttributeContentType.String,
};

const standardColumns = [property('COMMON_NAME', 'Common Name'), property('NOT_AFTER', 'Expires At'), department];

/** As the CBOM inventory ships them: a heading the page chose, which is not what the catalogue calls the field. */
const abbreviatedColumns: ColumnDefinition[] = [
    { ...property('COMMON_NAME', 'Common Name'), label: 'Host' },
    property('NOT_AFTER', 'Expires At'),
];

/** As a page actually ships them: a static column set cannot know what the API can order by. */
const undeclaredColumns: ColumnDefinition[] = standardColumns.map(({ sortable: _sortable, ...column }) => column);

const COMMON_NAME = 'property:COMMON_NAME';
const NOT_AFTER = 'property:NOT_AFTER';
const DEPARTMENT = 'custom:department|STRING';

const rows: StubRow[] = [
    {
        uuid: 'cert-1',
        commonName: 'acme.example',
        notAfter: '2027-01-01',
        attributeValues: { [FilterFieldSource.Custom]: { 'department|STRING': [{ data: 'Platform' }] } },
    },
    { uuid: 'cert-2', commonName: 'beta.example', notAfter: '2028-06-30' },
];

const expiryWatch: ListViewModel = {
    uuid: 'view-1',
    name: 'Expiry watch',
    resource: Resource.Certificates,
    columns: [
        { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'COMMON_NAME' },
        { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'NOT_AFTER' },
        { fieldSource: FilterFieldSource.Custom, fieldIdentifier: 'department|STRING' },
    ],
    filters: [],
    defaultView: true,
};

/** A stored view whose order differs from the standard one, so applying it is visible. */
const reorderedView: ListViewModel = {
    ...expiryWatch,
    columns: [
        { fieldSource: FilterFieldSource.Custom, fieldIdentifier: 'department|STRING' },
        { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'COMMON_NAME' },
        { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'NOT_AFTER' },
    ],
};

const headings = async (page: Page): Promise<string[]> => {
    const ids = await page.locator('thead th[data-id]').evaluateAll((cells) => cells.map((cell) => cell.getAttribute('data-id') ?? ''));
    return ids.filter((id) => id !== '' && id !== '__checkbox__');
};

const lastRequest = async (page: Page): Promise<SearchRequestModel | undefined> => {
    const requests = JSON.parse((await page.getByTestId('list-requests').textContent()) ?? '[]') as SearchRequestModel[];
    return requests.at(-1);
};

const requestCount = async (page: Page): Promise<number> => {
    const requests = JSON.parse((await page.getByTestId('list-requests').textContent()) ?? '[]') as SearchRequestModel[];
    return requests.length;
};

const dispatchedTypes = async (page: Page): Promise<string[]> => {
    const dispatched = JSON.parse((await page.getByTestId('dispatched').textContent()) ?? '[]') as Array<{ type: string }>;
    return dispatched.map((action) => action.type);
};

/** WCAG contrast for two `rgb(r, g, b)` strings, as `getComputedStyle` returns them. */
const contrastOf = (foreground: string, background: string): number => {
    const toRgb = (colour: string) => {
        const [r, g, b] = colour.match(/\d+/g)?.map(Number) ?? [0, 0, 0];
        return { r, g, b };
    };

    const light = relativeLuminance(toRgb(foreground));
    const dark = relativeLuminance(toRgb(background));
    const [brighter, darker] = light > dark ? [light, dark] : [dark, light];
    return (brighter + 0.05) / (darker + 0.05);
};

const trigger = (page: Page, columnKey: string) => page.getByTestId(`column-header-menu-${columnKey}-trigger`);

const grip = (page: Page, columnKey: string) => page.getByTestId(`column-drag-handle-${columnKey}-trigger`);

const openMenu = async (page: Page, columnKey: string) => {
    await trigger(page, columnKey).click();
    await expect(page.getByTestId(`column-header-menu-${columnKey}`)).toBeVisible();
};

const centreOf = async (page: Page, selector: string) => {
    const box = await page.locator(selector).boundingBox();
    if (!box) throw new Error(`No box for ${selector}`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
};

/** Picks a column up by its grip and releases it over the named edge of another column's header. */
const dragColumn = async (page: Page, fromKey: string, toKey: string, edge: 'before' | 'after') => {
    const start = await centreOf(page, `[data-testid="column-drag-handle-${fromKey}-trigger"]`);
    const target = await centreOf(page, `thead th[data-id="${toKey}"]`);
    const dropX = edge === 'before' ? target.box.x + 2 : target.box.x + target.box.width - 2;

    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(dropX, target.y, { steps: 8 });
    await expect(page.getByTestId(`column-drag-handle-${fromKey}-drop-indicator`)).toBeVisible();
    await page.mouse.up();
};

test.describe('PagedList · column header menu', () => {
    test('gives every column of a column-driven table its own control', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);

        await expect.poll(() => headings(page)).toEqual([COMMON_NAME, NOT_AFTER, DEPARTMENT]);

        for (const key of [COMMON_NAME, NOT_AFTER, DEPARTMENT]) {
            await expect(trigger(page, key)).toBeVisible();
            expect(await trigger(page, key).evaluate((node) => node.closest('th')?.getAttribute('data-id'))).toBe(key);
        }
    });

    test('offers no control until the opening view has been applied, which would replace what it did', async ({ mount, page }) => {
        await mount(
            <PagedListColumnsWithStore
                rows={rows}
                standardColumns={standardColumns}
                catalogue={catalogue}
                views={[reorderedView]}
                withheldViews
                withViewsControl
            />,
        );
        await expect.poll(() => headings(page)).toEqual([COMMON_NAME, NOT_AFTER, DEPARTMENT]);

        await expect(page.locator('[data-testid^="column-header-menu-"]')).toHaveCount(0);

        await page.getByTestId('land-views').click();

        // The view brings its own order, which is what a move made a moment earlier would have lost.
        await expect.poll(() => headings(page)).toEqual([DEPARTMENT, COMMON_NAME, NOT_AFTER]);
        await expect(trigger(page, DEPARTMENT)).toBeVisible();

        await openMenu(page, DEPARTMENT);
        await page.getByTestId(`column-header-menu-${DEPARTMENT}-move-end`).click();
        await expect.poll(() => headings(page)).toEqual([COMMON_NAME, NOT_AFTER, DEPARTMENT]);
    });

    test('offers none while the catalogue the sort entries depend on is still in flight', async ({ mount, page }) => {
        await mount(
            <PagedListColumnsWithStore
                rows={rows}
                standardColumns={undeclaredColumns}
                catalogue={catalogue}
                withheldCatalogue
                withCatalogueControl
            />,
        );
        await expect.poll(() => headings(page)).toHaveLength(3);

        await expect(page.locator('[data-testid^="column-header-menu-"]')).toHaveCount(0);

        await page.getByTestId('land-catalogue').click();

        await expect(trigger(page, NOT_AFTER)).toBeVisible();
        await openMenu(page, NOT_AFTER);
        await expect(page.getByTestId(`column-header-menu-${NOT_AFTER}-sort-asc`)).not.toHaveAttribute('aria-disabled', 'true');
    });

    test('takes a later catalogue answer on the columns the opening view left on the table', async ({ mount, page }) => {
        // The duck keeps a resource's catalogue across visits, so a remount opens the strip on the one
        // already held while the refetch is still out — and what that opening left standing is a selection.
        await mount(
            <PagedListColumnsWithStore
                rows={rows}
                standardColumns={undeclaredColumns}
                catalogue={staleCatalogue}
                refreshedCatalogue={catalogue}
                withCatalogueControl
            />,
        );
        await expect.poll(() => headings(page)).toEqual([COMMON_NAME, NOT_AFTER, DEPARTMENT]);
        await expect(page.getByRole('button', { name: 'Expires At', exact: true })).toHaveCount(0);

        await page.getByTestId('land-catalogue').click();

        await expect(page.getByRole('button', { name: 'Expires At', exact: true })).toBeVisible();
        await openMenu(page, NOT_AFTER);
        await expect(page.getByTestId(`column-header-menu-${NOT_AFTER}-sort-asc`)).not.toHaveAttribute('aria-disabled', 'true');
        await expect(page.getByTestId(`column-header-menu-${NOT_AFTER}-sort-desc`)).not.toHaveAttribute('aria-disabled', 'true');
    });

    test('meets the 24px target size, which 4px of gap from the sort button does not excuse', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        for (const control of [trigger(page, COMMON_NAME), grip(page, COMMON_NAME)]) {
            const box = await control.boundingBox();
            expect(box?.width ?? 0).toBeGreaterThanOrEqual(24);
            expect(box?.height ?? 0).toBeGreaterThanOrEqual(24);
        }
    });

    test('names each control after the column it belongs to', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);

        await expect(page.getByRole('button', { name: 'Column options for Common Name' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Column options for Department' })).toBeVisible();
    });

    test('offers both sort directions, all four moves and the heading entries', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, NOT_AFTER);

        const menu = page.getByTestId(`column-header-menu-${NOT_AFTER}`);
        await expect(menu.getByRole('menuitem')).toHaveText([
            'Sort ascending',
            'Sort descending',
            'Move left',
            'Move right',
            'Move to the start',
            'Move to the end',
            'Rename…',
            'Reset heading',
            'Remove column',
        ]);
    });

    test('orders the whole result set through the server-side sort path', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, NOT_AFTER);
        await page.getByTestId(`column-header-menu-${NOT_AFTER}-sort-desc`).click();

        await expect
            .poll(async () => (await lastRequest(page))?.sort)
            .toEqual({ fieldSource: 'property', fieldIdentifier: 'NOT_AFTER', direction: 'desc' });
        await expect(page.locator(`thead th[data-id="${NOT_AFTER}"]`)).toHaveAttribute('aria-sort', 'descending');
        await expect(page.locator(`thead th[data-id="${NOT_AFTER}"]`).getByTestId('sort-indicator')).toHaveAttribute(
            'data-direction',
            'desc',
        );

        // The other direction from an ordering already on the column: an explicit direction is not the
        // header click's toggle, so choosing it has to reach the request rather than turn it around.
        await openMenu(page, NOT_AFTER);
        await page.getByTestId(`column-header-menu-${NOT_AFTER}-sort-asc`).click();

        await expect.poll(async () => (await lastRequest(page))?.sort?.direction).toBe('asc');
        await expect(page.locator(`thead th[data-id="${NOT_AFTER}"]`)).toHaveAttribute('aria-sort', 'ascending');
    });

    test('takes the sort directions away on a column the catalogue cannot order by', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, DEPARTMENT);

        const menu = page.getByTestId(`column-header-menu-${DEPARTMENT}`);
        await expect(menu.getByTestId(`column-header-menu-${DEPARTMENT}-sort-asc`)).toHaveAttribute('aria-disabled', 'true');
        await expect(menu.getByTestId(`column-header-menu-${DEPARTMENT}-sort-desc`)).toHaveAttribute('aria-disabled', 'true');
        await expect(menu.getByTestId(`column-header-menu-${DEPARTMENT}-sort-unavailable`)).toBeVisible();

        await menu.getByTestId(`column-header-menu-${DEPARTMENT}-sort-asc`).dispatchEvent('click');
        const settled = await lastRequest(page);
        expect(settled).toBeDefined();
        expect(settled?.sort).toBeUndefined();
        // Inert rather than dismissed: a disabled entry that closed the menu would read as having acted.
        await expect(menu).toBeVisible();
    });

    test('keeps the unavailable entries reachable, and says why where a reader will meet it', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, DEPARTMENT);
        const menu = page.getByTestId(`column-header-menu-${DEPARTMENT}`);
        const reason = menu.getByTestId(`column-header-menu-${DEPARTMENT}-sort-unavailable`);

        const reasonId = await reason.getAttribute('id');
        expect(reasonId).toBeTruthy();
        await expect(menu).toHaveAttribute('aria-describedby', reasonId ?? '');
        await expect(menu.getByTestId(`column-header-menu-${DEPARTMENT}-sort-asc`)).toHaveAttribute('aria-describedby', reasonId ?? '');
        await expect(menu.getByTestId(`column-header-menu-${DEPARTMENT}-sort-desc`)).toHaveAttribute('aria-describedby', reasonId ?? '');

        await expect(reason).not.toHaveAttribute('aria-hidden', 'true');
        await expect(reason).toHaveText('This field cannot be used for ordering.');
    });

    test('opens focus onto the unavailable entry rather than stepping over it', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await trigger(page, DEPARTMENT).focus();
        await page.keyboard.press('Enter');
        await expect(page.getByTestId(`column-header-menu-${DEPARTMENT}`)).toBeVisible();

        // See MenuItem: aria-disabled keeps the entry in the roving focus.
        const entry = page.getByTestId(`column-header-menu-${DEPARTMENT}-sort-asc`);
        await expect(entry).toBeFocused();

        // Focused is not the same as looking focused: keeping the entry in the roving focus is only
        // worth anything if landing on it is visible, and readable once it is.
        const resting = page.getByTestId(`column-header-menu-${DEPARTMENT}-move-right`);
        for (const theme of ['light', 'dark'] as const) {
            await page.evaluate((mode) => document.documentElement.classList.toggle('dark', mode === 'dark'), theme);

            const focused = await entry.evaluate((node) => {
                const style = getComputedStyle(node);
                return { background: style.backgroundColor, color: style.color };
            });
            const unfocused = await resting.evaluate((node) => {
                const style = getComputedStyle(node);
                return { background: style.backgroundColor, color: style.color };
            });

            expect(focused.background, theme).not.toBe(unfocused.background);
            expect(focused.background, theme).not.toBe('rgba(0, 0, 0, 0)');
            // The ratio rather than a difference: the defect this guards was 4.28:1, and any other
            // distinct token would satisfy "the colour changed" while failing AA just the same.
            expect(contrastOf(focused.color, focused.background), theme).toBeGreaterThanOrEqual(4.5);
        }
    });

    test('says the catalogue could not be read rather than that the field cannot be ordered', async ({ mount, page }) => {
        await mount(
            <PagedListColumnsWithStore
                rows={rows}
                standardColumns={standardColumns}
                catalogue={catalogue}
                withheldCatalogue
                withCatalogueFailureControl
            />,
        );
        await expect.poll(() => headings(page)).toHaveLength(3);

        await page.getByTestId('fail-catalogue').click();

        // A failed read settles with no fields behind it, so every column reads unsortable — which is
        // the state, not an answer about the field.
        await expect(trigger(page, NOT_AFTER)).toBeVisible();
        await openMenu(page, NOT_AFTER);
        await expect(page.getByTestId(`column-header-menu-${NOT_AFTER}-sort-unavailable`)).toHaveText(
            'Could not load which fields can be ordered.',
        );
    });

    test('reads the catalogue again from the refresh beside the title, once, and unlocks the columns when it answers', async ({
        mount,
        page,
    }) => {
        await mount(
            <PagedListColumnsWithStore
                rows={rows}
                standardColumns={standardColumns}
                catalogue={catalogue}
                withheldCatalogue
                withCatalogueFailureControl
                withCatalogueControl
                holdsCatalogueReads
            />,
        );
        await expect.poll(() => headings(page)).toHaveLength(3);

        await page.getByTestId('fail-catalogue').click();
        await expect(page.getByTestId('paged-list-catalogue-failed')).toHaveText(/Fields failed to load/);
        const readsBefore = Number(await page.getByTestId('catalogue-reads').textContent());
        const requestsBefore = await requestCount(page);

        await page.getByTestId('refresh-icon').click();
        await expect(page.getByTestId('catalogue-reads')).toHaveText(String(readsBefore + 1));
        await expect.poll(() => requestCount(page)).toBe(requestsBefore + 1);

        await page.getByTestId('refresh-icon').click();
        await expect.poll(() => requestCount(page)).toBe(requestsBefore + 2);
        await expect(page.getByTestId('catalogue-reads')).toHaveText(String(readsBefore + 1));

        await page.getByTestId('land-catalogue').click();
        await expect(page.getByTestId('paged-list-catalogue-failed')).toHaveCount(0);
        await expect(grip(page, NOT_AFTER)).toBeVisible();
        await expect(page.getByTestId('paged-list-catalogue-status')).toHaveText(/Columns and sorting can be changed again/);
    });

    test('locks the columns again when a reread fails after the strip opened', async ({ mount, page }) => {
        await mount(
            <PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} withCatalogueFailureControl />,
        );
        await expect(grip(page, NOT_AFTER)).toBeVisible();

        await page.getByTestId('fail-catalogue').click();

        await expect(page.getByTestId('paged-list-catalogue-failed')).toBeVisible();
        await expect(grip(page, NOT_AFTER)).toHaveCount(0);
        await page.getByTestId('add-column-menu-trigger').click();
        await expect(page.getByTestId(`add-column-menu-field-${COMMON_NAME}`)).toBeDisabled();
        await expect(page.getByTestId('add-column-menu-reset')).toHaveCount(0);
    });

    test('announces the columns coming back while the rows are still locked', async ({ mount, page }) => {
        await mount(
            <PagedListColumnsWithStore
                rows={rows}
                standardColumns={standardColumns}
                catalogue={catalogue}
                failsCatalogueOnMount
                withCatalogueControl
                holdsCatalogueReads
                lockedRows
            />,
        );
        await expect(page.getByTestId('paged-list-catalogue-failed')).toBeVisible();

        await expect(page.getByTestId('refresh-icon')).toBeEnabled();
        await page.getByTestId('refresh-icon').click();
        await page.getByTestId('land-catalogue').click();

        await expect(page.getByTestId('paged-list-catalogue-status')).toHaveText(/Columns and sorting can be changed again/);
    });

    test('reloads only the rows on a page turn after the catalogue read failed', async ({ mount, page }) => {
        await mount(
            <PagedListColumnsWithStore
                rows={rows}
                standardColumns={standardColumns}
                catalogue={catalogue}
                withheldCatalogue
                withCatalogueFailureControl
                withPagingControl
            />,
        );
        await expect.poll(() => headings(page)).toHaveLength(3);

        await page.getByTestId('fail-catalogue').click();
        await expect(page.getByTestId('paged-list-catalogue-failed')).toBeVisible();
        const readsBefore = Number(await page.getByTestId('catalogue-reads').textContent());

        await page.getByTestId('go-to-page-two').click();

        await expect.poll(async () => (await lastRequest(page))?.pageNumber).toBe(2);
        await expect(page.getByTestId('catalogue-reads')).toHaveText(String(readsBefore));
    });

    test('reads no catalogue from the refresh after a read that succeeded', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);
        const readsBefore = Number(await page.getByTestId('catalogue-reads').textContent());
        const requestsBefore = await requestCount(page);

        await page.getByTestId('refresh-icon').click();

        await expect.poll(() => requestCount(page)).toBe(requestsBefore + 1);
        await expect(page.getByTestId('catalogue-reads')).toHaveText(String(readsBefore));
    });

    test('reads no catalogue from the refresh before the first read has answered', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} withheldCatalogue />);
        await expect.poll(() => headings(page)).toHaveLength(3);
        const readsBefore = Number(await page.getByTestId('catalogue-reads').textContent());
        const requestsBefore = await requestCount(page);

        await page.getByTestId('refresh-icon').click();

        await expect.poll(() => requestCount(page)).toBe(requestsBefore + 1);
        await expect(page.getByTestId('catalogue-reads')).toHaveText(String(readsBefore));
    });

    test('reads no catalogue from the refresh on a page with no catalogue API', async ({ mount, page }) => {
        await mount(
            <PagedListColumnsWithStore
                rows={rows}
                standardColumns={standardColumns}
                catalogue={catalogue}
                failedCatalogue
                withoutCatalogueApi
            />,
        );
        await expect.poll(() => headings(page)).toHaveLength(3);
        const requestsBefore = await requestCount(page);

        await page.getByTestId('refresh-icon').click();

        await expect.poll(() => requestCount(page)).toBe(requestsBefore + 1);
        await expect(page.getByTestId('catalogue-reads')).toHaveText('0');
    });

    test('locks the add-column menu after a failed read and names the refresh that retries it', async ({ mount, page }) => {
        await mount(
            <PagedListColumnsWithStore
                rows={rows}
                standardColumns={standardColumns}
                catalogue={catalogue}
                failsCatalogueOnMount
                withCatalogueControl
            />,
        );
        await expect.poll(() => headings(page)).toHaveLength(3);
        await expect(page.getByTestId('paged-list-catalogue-failed')).toBeVisible();

        await page.getByTestId('add-column-menu-trigger').click();
        await expect(page.getByTestId(`add-column-menu-field-${COMMON_NAME}`)).toBeDisabled();
        await expect(page.getByTestId('add-column-menu-hint')).toHaveText(/Refresh to try again/);
        await expect(page.getByTestId('add-column-menu-reset')).toHaveCount(0);
    });

    test('keeps the columns uneditable until the catalogue answers, so the opening view cannot wipe an edit', async ({ mount, page }) => {
        await mount(
            <PagedListColumnsWithStore
                rows={rows}
                standardColumns={standardColumns}
                catalogue={catalogue}
                withheldCatalogue
                withCatalogueFailureControl
                withCatalogueControl
            />,
        );
        await expect.poll(() => headings(page)).toHaveLength(3);

        await page.getByTestId('fail-catalogue').click();
        await expect(trigger(page, NOT_AFTER)).toBeVisible();
        await expect(grip(page, NOT_AFTER)).toHaveCount(0);

        await expect(page.getByTestId('paged-list-catalogue-failed')).toBeVisible();
        await openMenu(page, NOT_AFTER);
        for (const entry of ['move-start', 'rename', 'remove']) {
            await expect(page.getByTestId(`column-header-menu-${NOT_AFTER}-${entry}`)).toHaveAttribute('aria-disabled', 'true');
        }
        await page.keyboard.press('Escape');

        await page.getByTestId('land-catalogue').click();
        await expect(grip(page, NOT_AFTER)).toBeVisible();
        await openMenu(page, NOT_AFTER);
        for (const entry of ['move-start', 'rename', 'remove']) {
            await expect(page.getByTestId(`column-header-menu-${NOT_AFTER}-${entry}`)).not.toHaveAttribute('aria-disabled', 'true');
        }
    });

    test('keeps the columns uneditable on a return visit whose catalogue read fails before the strip opens', async ({ mount, page }) => {
        await mount(
            <PagedListColumnsWithStore
                rows={rows}
                standardColumns={standardColumns}
                catalogue={catalogue}
                failsCatalogueOnMount
                withCatalogueControl
            />,
        );
        await expect.poll(() => headings(page)).toHaveLength(3);
        await expect(trigger(page, NOT_AFTER)).toBeVisible();

        await expect(grip(page, NOT_AFTER)).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Expires At', exact: true })).toHaveCount(0);
        await openMenu(page, NOT_AFTER);
        for (const entry of ['sort-asc', 'move-start', 'rename', 'remove']) {
            await expect(page.getByTestId(`column-header-menu-${NOT_AFTER}-${entry}`)).toHaveAttribute('aria-disabled', 'true');
        }
        await page.keyboard.press('Escape');

        await page.getByTestId('land-catalogue').click();
        await expect(grip(page, NOT_AFTER)).toBeVisible();
        await expect(page.getByRole('button', { name: 'Expires At', exact: true })).toBeVisible();
    });

    test('shows no catalogue warning when the catalogue answered', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, DEPARTMENT);

        await expect(page.getByTestId(`column-header-menu-${DEPARTMENT}-sort-unavailable`)).toHaveText(
            'This field cannot be used for ordering.',
        );
        await expect(page.getByTestId('paged-list-catalogue-failed')).toHaveCount(0);
    });

    test('closes again when the control is pressed a second time', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, COMMON_NAME);

        // Pressed through the modal layer Radix puts over the page, which is what a second press on
        // the trigger actually meets.
        const spot = await centreOf(page, `[data-testid="column-header-menu-${COMMON_NAME}-trigger"]`);
        await page.mouse.click(spot.x, spot.y);

        await expect(page.getByTestId(`column-header-menu-${COMMON_NAME}`)).toHaveCount(0);
    });

    test('takes a column off the table from its own menu', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toEqual([COMMON_NAME, NOT_AFTER, DEPARTMENT]);

        await openMenu(page, NOT_AFTER);
        await page.getByTestId(`column-header-menu-${NOT_AFTER}-remove`).click();

        await expect.poll(() => headings(page)).toEqual([COMMON_NAME, DEPARTMENT]);
    });

    test('will not remove the last column standing, and says why', async ({ mount, page }) => {
        await mount(
            <PagedListColumnsWithStore rows={rows} standardColumns={[property('COMMON_NAME', 'Common Name')]} catalogue={catalogue} />,
        );
        await expect.poll(() => headings(page)).toEqual([COMMON_NAME]);

        await openMenu(page, COMMON_NAME);

        await expect(page.getByTestId(`column-header-menu-${COMMON_NAME}-remove`)).toHaveAttribute('aria-disabled', 'true');
        await expect(page.getByTestId(`column-header-menu-${COMMON_NAME}-remove-unavailable`)).toBeVisible();
    });

    test('resets a heading to the one the page ships, not to what the catalogue calls the field', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={abbreviatedColumns} catalogue={catalogue} />);
        await expect(page.getByRole('button', { name: 'Host', exact: true })).toBeVisible();

        // The shipped heading is not a rename, so there is nothing for Reset to undo yet.
        await openMenu(page, COMMON_NAME);
        await expect(page.getByTestId(`column-header-menu-${COMMON_NAME}-reset-heading`)).toHaveAttribute('aria-disabled', 'true');

        await page.getByTestId(`column-header-menu-${COMMON_NAME}-rename`).click();
        const field = page.getByTestId(`column-header-menu-${COMMON_NAME}-rename-field`);
        await field.fill('Machine');
        await page.getByRole('button', { name: 'Rename', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Machine', exact: true })).toBeVisible();

        await openMenu(page, COMMON_NAME);
        await page.getByTestId(`column-header-menu-${COMMON_NAME}-reset-heading`).click();

        await expect(page.getByRole('button', { name: 'Host', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Common Name', exact: true })).toHaveCount(0);
    });

    test('clears the heading when the rename field is emptied, still naming the column by its catalogue label', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={abbreviatedColumns} catalogue={catalogue} />);
        await expect(page.getByRole('button', { name: 'Host', exact: true })).toBeVisible();

        await openMenu(page, COMMON_NAME);
        await page.getByTestId(`column-header-menu-${COMMON_NAME}-rename`).click();
        await page.getByTestId(`column-header-menu-${COMMON_NAME}-rename-field`).fill('');
        await page.getByRole('button', { name: 'Rename', exact: true }).click();

        const cell = page.locator(`thead th[data-id="${COMMON_NAME}"]`);
        await expect(cell.getByText('Host', { exact: true })).toHaveCount(0);
        await expect(cell.getByText('Common Name', { exact: true })).toHaveClass('sr-only');
        await expect(cell).toHaveAccessibleName('Common Name');
        await expect(page.getByRole('button', { name: 'Common Name', exact: true })).toBeVisible();
        await expect(trigger(page, COMMON_NAME)).toHaveAccessibleName('Column options for Common Name');
        await expect(grip(page, COMMON_NAME)).toHaveAttribute('title', 'Reorder Common Name');
    });

    test('keeps the source in the name of a cleared attribute heading', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, DEPARTMENT);
        await page.getByTestId(`column-header-menu-${DEPARTMENT}-rename`).click();
        await page.getByTestId(`column-header-menu-${DEPARTMENT}-rename-field`).fill('');
        await page.getByRole('button', { name: 'Rename', exact: true }).click();

        const cell = page.locator(`thead th[data-id="${DEPARTMENT}"]`);
        await expect(cell).toHaveAccessibleName('Custom attribute Department');
        await expect(cell.locator('span.sr-only').filter({ has: page.getByTestId('source-badge') })).toHaveCount(1);
        await expect(cell.getByText('Department', { exact: true })).toHaveCount(0);
        await expect(trigger(page, DEPARTMENT)).toHaveAccessibleName('Column options for Department');
    });

    test('resets a cleared heading to the one the page ships', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={abbreviatedColumns} catalogue={catalogue} />);
        await expect(page.getByRole('button', { name: 'Host', exact: true })).toBeVisible();

        await openMenu(page, COMMON_NAME);
        await page.getByTestId(`column-header-menu-${COMMON_NAME}-rename`).click();
        await page.getByTestId(`column-header-menu-${COMMON_NAME}-rename-field`).fill('');
        await page.getByRole('button', { name: 'Rename', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Common Name', exact: true })).toBeVisible();

        await openMenu(page, COMMON_NAME);
        await page.getByTestId(`column-header-menu-${COMMON_NAME}-reset-heading`).click();

        await expect(page.getByRole('button', { name: 'Host', exact: true })).toBeVisible();
        await expect(page.getByTestId('view-tabs-summary-unsaved')).toHaveCount(0);
    });

    test('opens a view holding a cleared heading as saved, and saves a newly cleared one empty', async ({ mount, page }) => {
        const cleared: ListViewModel = {
            ...expiryWatch,
            columns: [{ ...expiryWatch.columns[0], label: '' }, expiryWatch.columns[1], expiryWatch.columns[2]],
        };
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} views={[cleared]} />);
        await expect(page.getByTestId('view-tabs-tab-view-1')).toBeVisible();
        await expect.poll(() => headings(page)).toHaveLength(3);

        await expect(page.locator(`thead th[data-id="${COMMON_NAME}"]`)).toHaveAccessibleName('Common Name');
        await expect(page.locator(`thead th[data-id="${COMMON_NAME}"]`).getByText('Common Name')).toHaveClass('sr-only');
        await expect(page.getByTestId('view-tabs-summary-unsaved')).toHaveCount(0);

        await openMenu(page, NOT_AFTER);
        await page.getByTestId(`column-header-menu-${NOT_AFTER}-rename`).click();
        await page.getByTestId(`column-header-menu-${NOT_AFTER}-rename-field`).fill('');
        await page.getByRole('button', { name: 'Rename', exact: true }).click();
        await page.getByTestId('view-tabs-summary-save').click();

        const updates = async () =>
            (
                JSON.parse((await page.getByTestId('dispatched').textContent()) ?? '[]') as Array<{
                    type: string;
                    payload: { view: { columns?: ListViewModel['columns'] } };
                }>
            ).filter((action) => action.type === 'listViews/updateView');
        await expect
            .poll(async () => (await updates()).at(-1)?.payload.view.columns?.map((column) => column.label))
            .toEqual(['', '', undefined]);
    });

    test('opens the rename dialog with the field focused, and commits on Enter', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, COMMON_NAME);
        await page.getByTestId(`column-header-menu-${COMMON_NAME}-rename`).click();

        const field = page.getByTestId(`column-header-menu-${COMMON_NAME}-rename-field`);
        await expect(field).toBeFocused();

        await field.fill('Host');
        await field.press('Enter');

        await expect(page.getByRole('button', { name: 'Host', exact: true })).toBeVisible();
    });

    test('renames a column heading from the menu, and resets it back to the catalogue name', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, COMMON_NAME);
        await page.getByTestId(`column-header-menu-${COMMON_NAME}-rename`).click();

        const field = page.getByTestId(`column-header-menu-${COMMON_NAME}-rename-field`);
        await field.fill('Host');
        await page.getByRole('button', { name: 'Rename', exact: true }).click();

        await expect(page.getByRole('button', { name: 'Host', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Common Name', exact: true })).toHaveCount(0);

        await openMenu(page, COMMON_NAME);
        await page.getByTestId(`column-header-menu-${COMMON_NAME}-reset-heading`).click();

        await expect(page.getByRole('button', { name: 'Common Name', exact: true })).toBeVisible();
    });

    test('offers no reset until the heading actually carries an override', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, COMMON_NAME);

        await expect(page.getByTestId(`column-header-menu-${COMMON_NAME}-reset-heading`)).toHaveAttribute('aria-disabled', 'true');
    });

    test('renames without listing again, because a heading is not something the server answers', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);
        const before = await requestCount(page);

        await openMenu(page, COMMON_NAME);
        await page.getByTestId(`column-header-menu-${COMMON_NAME}-rename`).click();

        const field = page.getByTestId(`column-header-menu-${COMMON_NAME}-rename-field`);
        await field.fill('Host');
        await page.getByRole('button', { name: 'Rename', exact: true }).click();

        await expect(page.getByRole('button', { name: 'Host', exact: true })).toBeVisible();
        expect(await requestCount(page)).toBe(before);
    });

    test('shifts a column one position either way', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, NOT_AFTER);
        await page.getByTestId(`column-header-menu-${NOT_AFTER}-move-left`).click();
        await expect.poll(() => headings(page)).toEqual([NOT_AFTER, COMMON_NAME, DEPARTMENT]);

        await openMenu(page, NOT_AFTER);
        await page.getByTestId(`column-header-menu-${NOT_AFTER}-move-right`).click();
        await expect.poll(() => headings(page)).toEqual([COMMON_NAME, NOT_AFTER, DEPARTMENT]);
    });

    test('sends a column to either end in one action', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, DEPARTMENT);
        await page.getByTestId(`column-header-menu-${DEPARTMENT}-move-start`).click();
        await expect.poll(() => headings(page)).toEqual([DEPARTMENT, COMMON_NAME, NOT_AFTER]);

        await openMenu(page, DEPARTMENT);
        await page.getByTestId(`column-header-menu-${DEPARTMENT}-move-end`).click();
        await expect.poll(() => headings(page)).toEqual([COMMON_NAME, NOT_AFTER, DEPARTMENT]);
    });

    test('offers no move to a column already at the end the entry names', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, COMMON_NAME);
        const first = page.getByTestId(`column-header-menu-${COMMON_NAME}`);
        await expect(first.getByTestId(`column-header-menu-${COMMON_NAME}-move-left`)).toHaveAttribute('aria-disabled', 'true');
        await expect(first.getByTestId(`column-header-menu-${COMMON_NAME}-move-start`)).toHaveAttribute('aria-disabled', 'true');
        await expect(first.getByTestId(`column-header-menu-${COMMON_NAME}-move-right`)).not.toHaveAttribute('aria-disabled', 'true');
        await page.keyboard.press('Escape');

        await openMenu(page, DEPARTMENT);
        const last = page.getByTestId(`column-header-menu-${DEPARTMENT}`);
        await expect(last.getByTestId(`column-header-menu-${DEPARTMENT}-move-right`)).toHaveAttribute('aria-disabled', 'true');
        await expect(last.getByTestId(`column-header-menu-${DEPARTMENT}-move-end`)).toHaveAttribute('aria-disabled', 'true');
        await expect(last.getByTestId(`column-header-menu-${DEPARTMENT}-move-left`)).not.toHaveAttribute('aria-disabled', 'true');
    });

    test('gives every column a grip of its own, separate from the menu control', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);

        await expect.poll(() => headings(page)).toEqual([COMMON_NAME, NOT_AFTER, DEPARTMENT]);

        for (const key of [COMMON_NAME, NOT_AFTER, DEPARTMENT]) {
            await expect(grip(page, key)).toBeVisible();
            expect(await grip(page, key).evaluate((node) => node.closest('th')?.getAttribute('data-id'))).toBe(key);
        }
    });

    test('moves nothing and opens no menu when a press on the grip stays within the threshold', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        const start = await centreOf(page, `[data-testid="column-drag-handle-${COMMON_NAME}-trigger"]`);
        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(start.x + 2, start.y + 1);
        await page.mouse.up();

        await expect(page.getByTestId(`column-header-menu-${COMMON_NAME}`)).toHaveCount(0);
        expect(await headings(page)).toEqual([COMMON_NAME, NOT_AFTER, DEPARTMENT]);
    });

    test('opens the menu on a plain press of the three-dot control, which never drags', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        const start = await centreOf(page, `[data-testid="column-header-menu-${COMMON_NAME}-trigger"]`);
        const target = await centreOf(page, `thead th[data-id="${DEPARTMENT}"]`);

        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(target.box.x + target.box.width - 2, target.y, { steps: 8 });
        await page.mouse.up();

        await expect(page.getByTestId(`column-header-menu-${COMMON_NAME}`)).toBeVisible();
        await expect(page.getByTestId(`column-drag-handle-${COMMON_NAME}-drop-indicator`)).toHaveCount(0);
        expect(await headings(page)).toEqual([COMMON_NAME, NOT_AFTER, DEPARTMENT]);
    });

    test('picks the column up instead once the press travels past the threshold', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await dragColumn(page, COMMON_NAME, DEPARTMENT, 'after');

        await expect(page.getByTestId(`column-header-menu-${COMMON_NAME}`)).toHaveCount(0);
        await expect.poll(() => headings(page)).toEqual([NOT_AFTER, DEPARTMENT, COMMON_NAME]);
    });

    test('drops a column onto the position the indicator marked', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await dragColumn(page, DEPARTMENT, COMMON_NAME, 'before');
        await expect.poll(() => headings(page)).toEqual([DEPARTMENT, COMMON_NAME, NOT_AFTER]);

        await dragColumn(page, DEPARTMENT, NOT_AFTER, 'before');
        await expect.poll(() => headings(page)).toEqual([COMMON_NAME, DEPARTMENT, NOT_AFTER]);
    });

    test('leaves the header click sorting the column as it always has', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await page.getByRole('button', { name: 'Expires At', exact: true }).click();
        await expect.poll(async () => (await lastRequest(page))?.sort?.direction).toBe('asc');

        await page.getByRole('button', { name: 'Expires At', exact: true }).click();
        await expect.poll(async () => (await lastRequest(page))?.sort?.direction).toBe('desc');
        expect((await lastRequest(page))?.sort?.direction).toBe('desc');
    });

    test('re-lists nothing for a reorder, so the rows the user ticked survive it', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        const before = await requestCount(page);
        await page.locator('tbody tr').first().getByRole('checkbox').check();

        await openMenu(page, DEPARTMENT);
        await page.getByTestId(`column-header-menu-${DEPARTMENT}-move-start`).click();
        await expect.poll(() => headings(page)).toEqual([DEPARTMENT, COMMON_NAME, NOT_AFTER]);

        expect(await requestCount(page)).toBe(before);
        await expect(page.locator('tbody tr').first().getByRole('checkbox')).toBeChecked();
    });

    test('abandons a drag on Escape, leaving the column where it was', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        const start = await centreOf(page, `[data-testid="column-drag-handle-${COMMON_NAME}-trigger"]`);
        const target = await centreOf(page, `thead th[data-id="${DEPARTMENT}"]`);

        await page.mouse.move(start.x, start.y);
        await page.mouse.down();
        await page.mouse.move(target.box.x + target.box.width - 2, target.y, { steps: 8 });
        await expect(page.getByTestId(`column-drag-handle-${COMMON_NAME}-drop-indicator`)).toBeVisible();

        await page.keyboard.press('Escape');
        await expect(page.getByTestId(`column-drag-handle-${COMMON_NAME}-drop-indicator`)).toHaveCount(0);
        await page.mouse.up();

        expect(await headings(page)).toEqual([COMMON_NAME, NOT_AFTER, DEPARTMENT]);
        await expect(page.getByTestId(`column-header-menu-${COMMON_NAME}`)).toHaveCount(0);
    });

    test('keeps the ordering on the column when it is moved somewhere else', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, NOT_AFTER);
        await page.getByTestId(`column-header-menu-${NOT_AFTER}-sort-desc`).click();
        await expect.poll(async () => (await lastRequest(page))?.sort?.direction).toBe('desc');

        await openMenu(page, NOT_AFTER);
        await page.getByTestId(`column-header-menu-${NOT_AFTER}-move-start`).click();

        await expect.poll(() => headings(page)).toEqual([NOT_AFTER, COMMON_NAME, DEPARTMENT]);
        await expect(page.locator(`thead th[data-id="${NOT_AFTER}"]`)).toHaveAttribute('aria-sort', 'descending');
        expect((await lastRequest(page))?.sort?.fieldIdentifier).toBe('NOT_AFTER');
    });

    test('stores nothing, leaving the reorder for the summary bar to save', async ({ mount, page }) => {
        await mount(
            <PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} views={[expiryWatch]} />,
        );
        await expect(page.getByTestId('view-tabs-tab-view-1')).toBeVisible();
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, DEPARTMENT);
        await page.getByTestId(`column-header-menu-${DEPARTMENT}-move-start`).click();
        await expect.poll(() => headings(page)).toEqual([DEPARTMENT, COMMON_NAME, NOT_AFTER]);

        await expect(page.getByTestId('view-tabs-summary-unsaved')).toBeVisible();
        await expect(page.getByTestId('view-tabs-summary-save')).toHaveText('Save to view');
        expect(await dispatchedTypes(page)).toEqual(['listViews/listViews']);
    });

    test('stores nothing on Standard either, and reports no unsaved change for a sort', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, COMMON_NAME);
        await page.getByTestId(`column-header-menu-${COMMON_NAME}-sort-desc`).click();

        await expect.poll(async () => (await lastRequest(page))?.sort?.direction).toBe('desc');
        await expect(page.getByTestId('view-tabs-summary-sort')).toContainText('Sorted by Common Name');
        await expect(page.getByTestId('view-tabs-summary-unsaved')).toHaveCount(0);
        expect(await dispatchedTypes(page)).toEqual(['listViews/listViews']);
    });

    test('reports no unsaved change for a sort on a view, and saves it with a reorder made after it', async ({ mount, page }) => {
        await mount(
            <PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} views={[expiryWatch]} />,
        );
        await expect(page.getByTestId('view-tabs-tab-view-1')).toBeVisible();
        await expect.poll(() => headings(page)).toHaveLength(3);

        await openMenu(page, COMMON_NAME);
        await page.getByTestId(`column-header-menu-${COMMON_NAME}-sort-desc`).click();
        await expect.poll(async () => (await lastRequest(page))?.sort?.direction).toBe('desc');
        await expect(page.getByTestId('view-tabs-summary-unsaved')).toHaveCount(0);

        await openMenu(page, DEPARTMENT);
        await page.getByTestId(`column-header-menu-${DEPARTMENT}-move-start`).click();
        await expect(page.getByTestId('view-tabs-summary-unsaved')).toBeVisible();

        await page.getByTestId('view-tabs-summary-save').click();

        await expect.poll(() => dispatchedTypes(page)).toContain('listViews/updateView');
        const dispatched = JSON.parse((await page.getByTestId('dispatched').textContent()) ?? '[]') as Array<{
            type: string;
            payload?: { view?: Pick<ListViewModel, 'columns' | 'sort'> };
        }>;
        const view = dispatched.findLast((action) => action.type === 'listViews/updateView')?.payload?.view;
        expect(view?.columns).toEqual([
            { fieldSource: FilterFieldSource.Custom, fieldIdentifier: 'department|STRING' },
            { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'COMMON_NAME' },
            { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'NOT_AFTER' },
        ]);
        expect(view?.sort).toMatchObject({ fieldSource: FilterFieldSource.Property, fieldIdentifier: 'COMMON_NAME', direction: 'desc' });
    });

    test('opens from the keyboard and hands focus back to the control on dismissal', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await trigger(page, COMMON_NAME).focus();
        await page.keyboard.press('Enter');

        const menu = page.getByTestId(`column-header-menu-${COMMON_NAME}`);
        await expect(menu).toBeVisible();
        await expect(menu.getByRole('menuitem').first()).toBeFocused();

        await page.keyboard.press('Escape');
        await expect(menu).toHaveCount(0);
        await expect(trigger(page, COMMON_NAME)).toBeFocused();
    });

    test('reorders from the keyboard alone', async ({ mount, page }) => {
        await mount(<PagedListColumnsWithStore rows={rows} standardColumns={standardColumns} catalogue={catalogue} />);
        await expect.poll(() => headings(page)).toHaveLength(3);

        await trigger(page, DEPARTMENT).focus();
        await page.keyboard.press('Enter');
        await expect(page.getByTestId(`column-header-menu-${DEPARTMENT}`)).toBeVisible();

        // Arrowed to rather than focused directly: the roving focus is the mechanism the whole
        // aria-disabled-instead-of-disabled design exists to keep, so reaching the entry is the claim.
        // Stepped one assertion at a time because Radix drops presses that arrive before it has
        // handled the one before, which reads as the traversal stalling.
        await expect(page.getByTestId(`column-header-menu-${DEPARTMENT}-sort-asc`)).toBeFocused();
        for (const entry of ['sort-desc', 'move-left', 'move-right', 'move-start']) {
            await page.keyboard.press('ArrowDown');
            await expect(page.getByTestId(`column-header-menu-${DEPARTMENT}-${entry}`)).toBeFocused();
        }

        await page.keyboard.press('Enter');

        await expect.poll(() => headings(page)).toEqual([DEPARTMENT, COMMON_NAME, NOT_AFTER]);
    });

    test.describe('a heading wider than its column', () => {
        const LONG_LABEL = 'A connector supplied metadata field with a very long name';

        const propertyFlag = (catalogueLabel: string): ColumnDefinition => ({
            ...property('PRIVATE_KEY', catalogueLabel),
            type: FilterFieldType.Boolean,
            align: 'center',
        });
        const customFlag = (catalogueLabel: string): ColumnDefinition => ({
            fieldSource: FilterFieldSource.Custom,
            fieldIdentifier: 'hasKey|BOOLEAN',
            catalogueLabel,
            attributeContentType: AttributeContentType.Boolean,
            sortable: true,
            align: 'center',
        });

        const catalogueFor = (columns: ColumnDefinition[]) =>
            [FilterFieldSource.Property, FilterFieldSource.Custom].map((source) => ({
                filterFieldSource: source,
                searchFieldData: columns
                    .filter((column) => column.fieldSource === source)
                    .map((column) =>
                        field(column.fieldIdentifier, column.catalogueLabel, {
                            type: column.type ?? FilterFieldType.Boolean,
                            attributeContentType: column.attributeContentType,
                        }),
                    ),
            })) as unknown as SearchFieldListModel[];

        // Enough neighbours that the table has no spare width to hand the column beyond its own cap.
        const crowdedColumns = (first: ColumnDefinition) => [
            first,
            ...Array.from({ length: 10 }, (_, i) => property(`FIELD_${i}`, `Neighbouring field ${i}`)),
        ];

        const crowdedList = (first: ColumnDefinition) => {
            const columns = crowdedColumns(first);
            return <PagedListColumnsWithStore rows={rows} standardColumns={columns} catalogue={catalogueFor(columns)} />;
        };

        const controlIsOnTop = (page: Page, testId: string) =>
            page.getByTestId(testId).evaluate((control) => {
                const box = control.getBoundingClientRect();
                return control.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
            });

        for (const [name, column] of [
            ['a shipped heading', propertyFlag('Has private key')],
            ['a heading too long for any column', propertyFlag(LONG_LABEL)],
            ['an attribute heading too long for any column', customFlag(LONG_LABEL)],
        ] as const) {
            test(`keeps the grip and the menu reachable under ${name}`, async ({ mount, page }) => {
                await mount(crowdedList(column));

                const key = `${column.fieldSource}:${column.fieldIdentifier}`;
                await expect(page.getByTestId(`column-drag-handle-${key}-trigger`)).toBeVisible();

                expect(await controlIsOnTop(page, `column-drag-handle-${key}-trigger`)).toBe(true);
                expect(await controlIsOnTop(page, `column-header-menu-${key}-trigger`)).toBe(true);
            });
        }

        test('reads a shipped heading in full beside the controls', async ({ mount, page }) => {
            await mount(crowdedList(propertyFlag('Has private key')));

            const heading = page.locator('th[data-id="property:PRIVATE_KEY"] span[id]');
            await expect(heading).toHaveText('Has private key');

            expect(await heading.evaluate((span) => span.scrollWidth <= span.clientWidth)).toBe(true);
        });

        test('ends a cut attribute heading in an ellipsis, so it does not read as complete', async ({ mount, page }) => {
            await mount(crowdedList(customFlag(LONG_LABEL)));

            const heading = page.locator('th[data-id="custom:hasKey|BOOLEAN"] span[id]');
            await expect(heading).toContainText(LONG_LABEL);

            const holder = await heading.evaluate((span, label) => {
                const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
                let node = walker.nextNode();
                while (node && node.textContent !== label) node = walker.nextNode();
                const element = node?.parentElement;
                if (!element) return undefined;
                return { textOverflow: getComputedStyle(element).textOverflow, isCut: element.scrollWidth > element.clientWidth };
            }, LONG_LABEL);
            expect(holder).toEqual({ textOverflow: 'ellipsis', isCut: true });
        });
    });
});
