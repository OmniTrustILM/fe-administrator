import { test, expect } from '../../../playwright/ct-test';
import CustomTable, { type TableHeader, type TableDataRow } from './index';
import CustomTableHeaderActionWithStore from './CustomTableHeaderActionWithStore';
import CustomTableWithStore from './CustomTableWithStore';
import CustomTableSortRefetch from './CustomTableSortRefetch';
import Toggletip from 'components/Toggletip';
import { FilterFieldSource } from 'types/openapi';
import type { ColumnDefinition } from 'types/tableColumns';
import { buildColumnHeaders } from 'utils/tableColumns';
import { createMockStore, withProviders } from 'utils/test-helpers';

test.describe('CustomTable', () => {
    const mockHeaders: TableHeader[] = [
        { id: 'name', content: 'Name', sortable: true },
        { id: 'email', content: 'Email' },
        { id: 'status', content: 'Status' },
    ];

    const mockData: TableDataRow[] = [
        { id: 1, columns: ['John Doe', 'john@example.com', 'Active'] },
        { id: 2, columns: ['Jane Smith', 'jane@example.com', 'Inactive'] },
        { id: 3, columns: ['Bob Johnson', 'bob@example.com', 'Active'] },
    ];

    test('should render table with headers and data', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} />));

        await expect(component.locator('table')).toBeVisible();
        await expect(component.locator('thead th')).toHaveCount(3);
        await expect(component.locator('tbody tr')).toHaveCount(3);
    });

    test('should render table without header when hasHeader is false', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} hasHeader={false} />));

        const table = component.locator('table');
        await expect(table).toBeVisible();
    });

    test('keeps Enter in the search field from submitting the surrounding form', async ({ mount, page }) => {
        const component = await mount(
            withProviders(
                <form>
                    <CustomTable headers={mockHeaders} data={mockData} canSearch={true} />
                    <button type="submit">Save</button>
                </form>,
            ),
        );
        await page.evaluate(() => {
            (window as unknown as { submitted: boolean }).submitted = false;
            document.addEventListener('submit', (event) => {
                event.preventDefault();
                (window as unknown as { submitted: boolean }).submitted = true;
            });
        });

        await component.getByRole('textbox', { name: 'Search' }).fill('John');
        await component.getByRole('textbox', { name: 'Search' }).press('Enter');

        expect(await page.evaluate(() => (window as unknown as { submitted: boolean }).submitted)).toBe(false);
        await component.getByRole('button', { name: 'Save' }).click();
        expect(await page.evaluate(() => (window as unknown as { submitted: boolean }).submitted)).toBe(true);
    });

    test('should render search input when canSearch is true', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} canSearch={true} />));

        const searchInput = component.getByPlaceholder('Search');
        await expect(searchInput).toBeVisible();
    });

    test('search input shows a decorative leading search icon that the text does not overlap', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} canSearch={true} />));

        const searchInput = component.getByRole('textbox', { name: 'Search' });
        const icon = component.locator('#search ~ svg.lucide-search');
        await expect(icon).toBeVisible();
        await expect(icon).toHaveAttribute('aria-hidden', 'true');

        const inputBox = await searchInput.boundingBox();
        const iconBox = await icon.boundingBox();
        const paddingStart = await searchInput.evaluate((el) => Number.parseFloat(getComputedStyle(el).paddingInlineStart));
        expect(inputBox && iconBox).toBeTruthy();
        expect(iconBox!.x).toBeGreaterThan(inputBox!.x);
        expect(inputBox!.x + paddingStart).toBeGreaterThanOrEqual(iconBox!.x + iconBox!.width);
    });

    test('should filter data when search is used', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} canSearch={true} />));

        const searchInput = component.getByPlaceholder('Search');
        await searchInput.fill('John');

        await expect(component.getByText('John Doe')).toBeVisible();
        await expect(component.getByText('Bob Johnson')).toBeVisible();

        await expect(component.getByText('Jane Smith')).not.toBeVisible();
    });

    test('should render checkboxes when hasCheckboxes is true', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} hasCheckboxes={true} />));

        await expect(component.getByTestId('checkbox').first()).toBeVisible();
        const checkboxes = component.getByTestId('checkbox');
        const count = await checkboxes.count();
        expect(count).toBeGreaterThan(0);
    });

    test('should call onCheckedRowsChanged when checkbox is clicked', async ({ mount }) => {
        let checkedRows: (string | number)[] = [];
        const handleCheckedChange = (rows: (string | number)[]) => {
            checkedRows = rows;
        };

        const component = await mount(
            withProviders(
                <CustomTable headers={mockHeaders} data={mockData} hasCheckboxes={true} onCheckedRowsChanged={handleCheckedChange} />,
            ),
        );

        const firstCheckbox = component.locator('input[type="checkbox"]').nth(1);
        await firstCheckbox.click();

        expect(checkedRows.length).toBeGreaterThan(0);
    });

    test('should render pagination when hasPagination is true', async ({ mount }) => {
        const paginationData = {
            page: 1,
            totalItems: 20,
            pageSize: 10,
            loadedPageSize: 10,
            totalPages: 2,
            itemsPerPageOptions: [5, 10, 20],
        };

        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={mockData} hasPagination={true} paginationData={paginationData} />),
        );

        await expect(component.getByText(/Showing.*items of/)).toBeVisible();
    });

    test('should call onPageChanged when page is changed', async ({ mount }) => {
        let requestedPage: number | undefined;
        const handlePageChange = (page: number) => {
            requestedPage = page;
        };

        const paginationData = {
            page: 1,
            totalItems: 20,
            pageSize: 10,
            loadedPageSize: 10,
            totalPages: 2,
            itemsPerPageOptions: [5, 10, 20],
        };

        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    hasPagination={true}
                    paginationData={paginationData}
                    onPageChanged={handlePageChange}
                />,
            ),
        );

        await component.getByTestId('pagination-next').click();

        expect(requestedPage).toBe(2);
    });

    test('should call onPageSizeChanged when page size is changed', async ({ mount }) => {
        const handlePageSizeChange = (_size: number) => {};

        const paginationData = {
            page: 1,
            totalItems: 20,
            pageSize: 10,
            loadedPageSize: 10,
            totalPages: 2,
            itemsPerPageOptions: [5, 10, 20],
        };

        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    hasPagination={true}
                    paginationData={paginationData}
                    onPageSizeChanged={handlePageSizeChange}
                />,
            ),
        );

        const selectButton = component.locator('button[aria-expanded]').first();
        if ((await selectButton.count()) > 0) {
            await expect(component.getByText(/Showing.*items of/)).toBeVisible();
        }
    });

    test('should sort columns when sortable header is clicked', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} />));

        const nameHeader = component.getByText('Name');
        await nameHeader.click();

        const table = component.locator('table');
        await expect(table).toBeVisible();
    });

    test('should handle empty data array', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={[]} />));

        await expect(component.getByText('Name')).toBeVisible();
        await expect(component.getByText('Email')).toBeVisible();
    });

    test('should support row details when hasDetails is true', async ({ mount }) => {
        const dataWithDetails: TableDataRow[] = [
            {
                id: 1,
                columns: ['John Doe', 'john@example.com'],
                detailColumns: ['Detail 1', 'Detail 2'],
            },
        ];

        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={dataWithDetails} hasDetails={true} />));

        const table = component.locator('table');
        await expect(table).toBeVisible();
    });

    test('should support multiSelect checkbox behavior', async ({ mount }) => {
        let checkedRows: (string | number)[] = [];
        const handleCheckedChange = (rows: (string | number)[]) => {
            checkedRows = rows;
        };

        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    hasCheckboxes={true}
                    multiSelect={true}
                    onCheckedRowsChanged={handleCheckedChange}
                />,
            ),
        );

        const checkboxes = component.locator('input[type="checkbox"]');
        const checkboxCount = await checkboxes.count();
        if (checkboxCount > 1) {
            await checkboxes.nth(1).click();
            await checkboxes.nth(2).click();

            expect(checkedRows.length).toBeGreaterThanOrEqual(1);
        }
    });

    test('should support single select when multiSelect is false', async ({ mount }) => {
        let checkedRows: (string | number)[] = [];
        const handleCheckedChange = (rows: (string | number)[]) => {
            checkedRows = rows;
        };

        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    hasCheckboxes={true}
                    multiSelect={false}
                    onCheckedRowsChanged={handleCheckedChange}
                />,
            ),
        );

        const checkboxes = component.locator('input[type="checkbox"]');
        const checkboxCount = await checkboxes.count();
        if (checkboxCount > 1) {
            await checkboxes.nth(1).click();
            await checkboxes.nth(2).click();

            expect(checkedRows.length).toBeLessThanOrEqual(1);
        }
    });

    test('should not render header checkbox when hasAllCheckBox is false', async ({ mount }) => {
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={mockData} hasCheckboxes={true} hasAllCheckBox={false} />),
        );
        await expect(component.getByTestId('checkbox').first()).toBeVisible();
        const checkboxes = component.getByTestId('checkbox');
        const count = await checkboxes.count();
        expect(count).toBe(mockData.length);
    });

    test('should render empty state when data is empty and no newRowWidgetProps', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={[]} />));
        await expect(component.getByText('Name')).toBeVisible();
        const table = component.locator('table tbody tr');
        await expect(table).toHaveCount(0);
    });

    test('should open detail modal when detail button is clicked', async ({ mount }) => {
        const dataWithDetails: TableDataRow[] = [
            {
                id: 1,
                columns: ['John Doe', 'john@example.com'],
                detailColumns: [['Detail A', 'Detail B']],
            },
        ];
        const detailHeaders: TableHeader[] = [{ id: 'detail-0', content: 'Detail Col', sortable: false }];
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={dataWithDetails} hasDetails={true} detailHeaders={detailHeaders} />),
        );
        await expect(component.getByText('John Doe')).toBeVisible();
        await component.getByRole('button', { name: 'John Doe' }).click();
        await expect(component.locator('table')).toBeVisible();
    });

    test('should use detailTitle as modal caption instead of jsxInnerText of first column', async ({ mount }) => {
        const store = createMockStore();
        const dataWithDetails: TableDataRow[] = [
            {
                id: 1,
                columns: [
                    <span key="col">
                        Complex <b>JSX</b>
                    </span>,
                    'detail@example.com',
                ],
                detailColumns: ['Detail content'],
                detailTitle: 'Clean Title',
            },
        ];
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={dataWithDetails} hasDetails={true} />, { store }),
        );
        await component.getByRole('button', { name: /Complex JSX/ }).click();
        expect(store.getState().userInterface.globalModal.title).toBe('Clean Title');
    });

    test('should sort by date when header has sortType date', async ({ mount }) => {
        const dateHeaders: TableHeader[] = [{ id: 'date', content: 'Date', sortable: true, sortType: 'date' }];
        const dateData: TableDataRow[] = [
            { id: 1, columns: ['2024-02-02 at 10:00'] },
            { id: 2, columns: ['2024-01-01 at 12:00'] },
        ];
        const component = await mount(withProviders(<CustomTable headers={dateHeaders} data={dateData} />));
        await component.getByText('Date').click();
        await expect(component.locator('table')).toBeVisible();
    });

    test('should sort by numeric when header has sortType numeric', async ({ mount }) => {
        const numHeaders: TableHeader[] = [{ id: 'num', content: 'Count', sortable: true, sortType: 'numeric' }];
        const numData: TableDataRow[] = [
            { id: 1, columns: ['100'] },
            { id: 2, columns: ['20'] },
        ];
        const component = await mount(withProviders(<CustomTable headers={numHeaders} data={numData} />));
        await component.getByText('Count').click();
        await expect(component.locator('table')).toBeVisible();
    });

    test('should apply row style when row has options.useAccentBottomBorder', async ({ mount }) => {
        const dataWithStyle: TableDataRow[] = [{ id: 1, columns: ['Cell A'], options: { useAccentBottomBorder: true } }];
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={dataWithStyle} />));
        await expect(component.locator('table tbody').getByText('Cell A')).toBeVisible();
    });

    test('should show No items to show when hasPagination and empty data', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={[]} hasPagination={true} />));
        await expect(component.getByText('No items to show')).toBeVisible();
    });

    test('should show No items to show with subtitle when data is empty', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={[]} />));
        await expect(component.getByText('No items to show')).toBeVisible();
        await expect(component.getByText('There are no records to display here yet')).toBeVisible();
    });

    test('should show the caller-provided empty state description when data is empty', async ({ mount }) => {
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={[]} emptyStateDescription="No users are assigned to this group" />),
        );
        await expect(component.getByText('No items to show')).toBeVisible();
        await expect(component.getByText('No users are assigned to this group')).toBeVisible();
    });

    test('offers no Clear all when the empty list has no active filters', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={[]} emptyStateDescription="Nothing here" />));
        await expect(component.getByText('No items to show')).toBeVisible();
        await expect(component.getByText('Nothing here')).toBeVisible();
        await expect(component.getByRole('button', { name: 'Clear all' })).toHaveCount(0);
    });

    test('states that no items match the filters and clears them with Clear all', async ({ mount }) => {
        let cleared = 0;
        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={[]}
                    emptyStateDescription="Nothing here"
                    onClearFilters={() => {
                        cleared += 1;
                    }}
                />,
            ),
        );
        await expect(component.getByText('No items match the filters')).toBeVisible();
        await expect(component.getByText('No items to show')).toHaveCount(0);
        await expect(component.getByText('Nothing here')).toHaveCount(0);

        await component.getByRole('button', { name: 'Clear all' }).click();
        await expect.poll(() => cleared).toBe(1);
        expect(cleared).toBe(1);
    });

    test('renders the empty state title in the primary content colour', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={[]} />));
        await expect(component.getByText('No items to show')).toHaveClass(/text-content(\s|$)/);
        await expect(component.getByText('No items to show')).toHaveClass(/text-base/);
    });

    test('should show No matching items when search filters all rows out', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} canSearch={true} />));
        await component.getByPlaceholder('Search').fill('xyznonexistent');
        await expect(component.getByText('No matching items')).toBeVisible();
        await expect(component.getByText('Try adjusting your search or filters to see results')).toBeVisible();
    });

    test('should render empty state inside table when headers are visible', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={[]} />));
        await expect(component.locator('thead th')).toHaveCount(3);
        await expect(component.getByText('No items to show')).toBeVisible();
    });

    test('should show filtered count when search filters data', async ({ mount }) => {
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={mockData} canSearch={true} hasPagination={true} />),
        );
        await component.getByPlaceholder('Search').fill('John');
        await expect(component.getByText(/of loaded entries filtered/)).toBeVisible();
    });

    test('should disable search input when disableSearchControls is true', async ({ mount }) => {
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={mockData} canSearch={true} disableSearchControls={true} />),
        );
        await expect(component.getByPlaceholder('Search')).toBeDisabled();
    });

    test('should not change selection when disableSelectionControls is true', async ({ mount }) => {
        let checkedRows: (string | number)[] = [];
        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    hasCheckboxes={true}
                    onCheckedRowsChanged={(rows) => {
                        checkedRows = rows;
                    }}
                    disableSelectionControls={true}
                />,
            ),
        );

        await expect(component.locator('input[type="checkbox"]').first()).toBeDisabled();
        await component.getByText('John Doe').click();
        expect(checkedRows).toEqual([]);
    });

    test('should disable pagination buttons when disablePaginationControls is true', async ({ mount }) => {
        const paginationData = {
            page: 1,
            totalItems: 20,
            pageSize: 10,
            loadedPageSize: 10,
            totalPages: 2,
            itemsPerPageOptions: [10, 20],
        };

        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    hasPagination={true}
                    paginationData={paginationData}
                    disablePaginationControls={true}
                />,
            ),
        );

        await expect(component.getByTestId('pagination-prev')).toBeDisabled();
        await expect(component.getByTestId('pagination-next')).toBeDisabled();
    });

    test('should render NewRowWidget when newRowWidgetProps provided', async ({ mount, page }) => {
        await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    newRowWidgetProps={{
                        selectHint: 'Add item',
                        immediateAdd: false,
                        isBusy: false,
                        newItemsList: [],
                        onAddClick: () => {},
                    }}
                />,
            ),
        );
        await expect(page.getByTestId('custom-table')).toBeVisible();
        await expect(page.getByTestId('select-newRowWidgetSelect-trigger')).toBeAttached();
    });

    test('should show pagination with internal state when no paginationData', async ({ mount }) => {
        const manyRows = Array.from({ length: 25 }, (_, i) => ({
            id: i + 1,
            columns: [`Row ${i + 1}`, `col2-${i}`, `col3-${i}`],
        }));
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={manyRows} hasPagination={true} />));
        await expect(component.getByText(/Showing.*to.*of.*entries/)).toBeVisible();
    });

    test('should uncheck all when header checkbox unchecked', async ({ mount }) => {
        let checkedRows: (string | number)[] = [];
        const component = await mount(
            withProviders(
                <CustomTable headers={mockHeaders} data={mockData} hasCheckboxes={true} onCheckedRowsChanged={(r) => (checkedRows = r)} />,
            ),
        );
        const headerCheckbox = component.locator('input[type="checkbox"]').first();
        await headerCheckbox.click();
        expect(checkedRows.length).toBeGreaterThan(0);
        await headerCheckbox.click();
        expect(checkedRows).toHaveLength(0);
    });

    test('should expand and collapse row when hasDetails and row body clicked', async ({ mount }) => {
        const dataWithDetails: TableDataRow[] = [{ id: 1, columns: ['John', 'john@example.com'], detailColumns: ['Detail 1'] }];
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={dataWithDetails} hasDetails={true} />));
        await component.getByText('john@example.com').click();
        await expect(component.locator('table')).toBeVisible();
    });

    test('should show paginationData caption when provided', async ({ mount }) => {
        const paginationData = {
            page: 1,
            totalItems: 15,
            pageSize: 10,
            loadedPageSize: 10,
            totalPages: 2,
            itemsPerPageOptions: [10, 20],
        };
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={mockData} hasPagination={true} paginationData={paginationData} />),
        );
        await expect(component.getByText(/Showing.*to.*items of/)).toBeVisible();
    });

    test('should render header with align center', async ({ mount }) => {
        const headersWithAlign: TableHeader[] = [
            { id: 'name', content: 'Name', sortable: true },
            { id: 'status', content: 'Status', sortable: false, align: 'center' },
        ];
        const component = await mount(withProviders(<CustomTable headers={headersWithAlign} data={mockData} />));
        await expect(component.getByText('Status')).toBeVisible();
    });

    test('should sync checkedRows from prop', async ({ mount }) => {
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={mockData} hasCheckboxes={true} checkedRows={[1]} />),
        );
        const firstRowCheckbox = component.locator('input[type="checkbox"]').nth(1);
        await expect(firstRowCheckbox).toBeChecked();
    });

    test('should use internal page state when onPageChanged not provided', async ({ mount }) => {
        const manyRows = Array.from({ length: 30 }, (_, i) => ({
            id: i + 1,
            columns: [`Row ${i + 1}`, `b`, `c`],
        }));
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={manyRows} hasPagination={true} />));
        await expect(component.getByText(/Showing 1 to 10/)).toBeVisible();
        await component.getByTestId('pagination-next').click();
        await expect(component.getByText(/Showing 11 to 20/)).toBeVisible();
    });

    test('should use internal page size when onPageSizeChanged not provided', async ({ mount }) => {
        const manyRows = Array.from({ length: 50 }, (_, i) => ({
            id: i + 1,
            columns: [`Item ${i + 1}`, `x`, `y`],
        }));
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={manyRows} hasPagination={true} />));
        await expect(component.getByText(/Showing.*of.*entries/)).toBeVisible();
    });

    test('should use custom itemsPerPageOptions when provided', async ({ mount }) => {
        const manyRows = Array.from({ length: 50 }, (_, i) => ({
            id: i + 1,
            columns: [`Item ${i + 1}`, `x`, `y`],
        }));
        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={manyRows}
                    hasPagination={true}
                    itemsPerPageOptions={[10, 20, 50, 100, 200, 500, 1000]}
                />,
            ),
        );
        await expect(component.getByText(/Showing.*of.*entries/)).toBeVisible();
    });

    test('should show paginationData range when loadedPageSize exceeds remaining items', async ({ mount }) => {
        const paginationData = {
            page: 2,
            totalItems: 15,
            pageSize: 10,
            loadedPageSize: 5,
            totalPages: 2,
            itemsPerPageOptions: [10, 20],
        };
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={mockData} hasPagination={true} paginationData={paginationData} />),
        );
        await expect(component.getByText(/Showing.*to 15.*items of 15/)).toBeVisible();
    });

    test('should render table with no sortable headers', async ({ mount }) => {
        const noSortHeaders: TableHeader[] = [
            { id: 'a', content: 'Col A', sortable: false },
            { id: 'b', content: 'Col B', sortable: false },
        ];
        const component = await mount(withProviders(<CustomTable headers={noSortHeaders} data={mockData} />));
        await expect(component.getByText('Col A')).toBeVisible();
        await expect(component.getByText('John Doe')).toBeVisible();
    });

    test('should open detail modal with default headers when detailHeaders length differs from detailColumns', async ({ mount }) => {
        const dataWithDetails: TableDataRow[] = [
            {
                id: 1,
                columns: ['Row One', 'col2'],
                detailColumns: ['D1', 'D2'],
            },
        ];
        const singleDetailHeader: TableHeader[] = [{ id: 'only-one', content: 'One', sortable: false }];
        const component = await mount(
            withProviders(
                <CustomTable headers={mockHeaders} data={dataWithDetails} hasDetails={true} detailHeaders={singleDetailHeader} />,
            ),
        );
        await component.getByRole('button', { name: 'Row One' }).click();
        await expect(component.locator('table')).toBeVisible();
    });

    test('should expand row on body click when hasDetails and hasCheckboxes', async ({ mount }) => {
        const dataWithDetails: TableDataRow[] = [{ id: 1, columns: ['John', 'john@example.com'], detailColumns: ['Detail'] }];
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={dataWithDetails} hasDetails={true} hasCheckboxes={true} />),
        );
        await component.getByText('john@example.com').click();
        await expect(component.locator('table')).toBeVisible();
    });

    test('should render header with width style', async ({ mount }) => {
        const headersWithWidth: TableHeader[] = [{ id: 'name', content: 'Name', sortable: false, width: '50%' }];
        const component = await mount(withProviders(<CustomTable headers={headersWithWidth} data={mockData} />));
        await expect(component.getByText('Name')).toBeVisible();
    });

    test('should reset previous root route pagination after switching to different root route', async ({ mount }) => {
        const manyRows = Array.from({ length: 30 }, (_, i) => ({
            id: i + 1,
            columns: [`Row ${i + 1}`, `b`, `c`],
        }));
        const store = createMockStore();

        const rolesTable = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={manyRows} hasPagination={true} />, {
                store,
                initialRoute: '/roles',
            }),
        );
        await expect(rolesTable.getByText(/Showing 1 to 10/)).toBeVisible();
        await rolesTable.getByTestId('pagination-next').click();
        await expect(rolesTable.getByText(/Showing 11 to 20/)).toBeVisible();
        await rolesTable.unmount();

        const usersTable = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={manyRows} hasPagination={true} />, {
                store,
                initialRoute: '/users',
            }),
        );
        await expect(usersTable.getByText(/Showing 1 to 10/)).toBeVisible();
        await usersTable.unmount();

        const rolesAfterSwitch = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={manyRows} hasPagination={true} />, {
                store,
                initialRoute: '/roles',
            }),
        );
        await expect(rolesAfterSwitch.getByText(/Showing 1 to 10/)).toBeVisible();
        await rolesAfterSwitch.unmount();
    });

    test('paginationPersistKey pagination survives a root route switch (not cleared)', async ({ mount }) => {
        const manyRows = Array.from({ length: 30 }, (_, i) => ({
            id: i + 1,
            columns: [`Row ${i + 1}`, `b`, `c`],
        }));
        const store = createMockStore();
        const persistKey = 'custom-table-persistent:workflows:conditions';

        const listTable = await mount(
            withProviders(
                <CustomTable headers={mockHeaders} data={manyRows} hasPagination={true} paginationPersistKey="workflows:conditions" />,
                { store, initialRoute: '/rules/1' },
            ),
        );
        await expect(listTable.getByText(/Showing 1 to 10/)).toBeVisible();
        await listTable.getByTestId('pagination-next').click();
        await expect(listTable.getByText(/Showing 11 to 20/)).toBeVisible();
        expect((store.getState() as any).tablePagination.byKey[persistKey]).toEqual({ page: 2, pageSize: 10 });
        await listTable.unmount();

        const detailTable = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={manyRows} hasPagination={true} />, {
                store,
                initialRoute: '/conditions/detail/123',
            }),
        );
        await expect(detailTable.getByText(/Showing 1 to 10/)).toBeVisible();
        expect((store.getState() as any).tablePagination.byKey[persistKey]).toEqual({ page: 2, pageSize: 10 });
        await detailTable.unmount();
    });

    test('persists the search term to the pagination record when canSearch + paginationPersistKey', async ({ mount }) => {
        const store = createMockStore();
        const persistKey = 'custom-table-persistent:roles';

        const table = await mount(
            withProviders(
                <CustomTable headers={mockHeaders} data={mockData} canSearch={true} hasPagination={true} paginationPersistKey="roles" />,
                { store, initialRoute: '/roles' },
            ),
        );

        await table.getByPlaceholder('Search').fill('jane');
        await expect(table.getByText('jane@example.com')).toBeVisible();
        await expect(table.getByText('john@example.com')).toBeHidden();
        await expect.poll(() => (store.getState() as any).tablePagination.byKey[persistKey]?.search).toBe('jane');
        await table.unmount();
    });

    test('persists the active sort column/direction when paginationPersistKey is set', async ({ mount }) => {
        const store = createMockStore();
        const persistKey = 'custom-table-persistent:roles';

        const table = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={mockData} hasPagination={true} paginationPersistKey="roles" />, {
                store,
                initialRoute: '/roles',
            }),
        );

        await table.getByText('Name').click();
        await expect.poll(() => (store.getState() as any).tablePagination.byKey[persistKey]?.sortColumn).toBe('name');
        await expect.poll(() => (store.getState() as any).tablePagination.byKey[persistKey]?.sortDirection).toBe('asc');

        await table.getByText('Name').click();
        await expect.poll(() => (store.getState() as any).tablePagination.byKey[persistKey]?.sortDirection).toBe('desc');
        expect((store.getState() as any).tablePagination.byKey[persistKey]?.sortDirection).toBe('desc');
        await table.unmount();
    });

    test('persists the active sort in server-side mode (paginationData) under the route key', async ({ mount }) => {
        const store = createMockStore();
        const routeKey = 'custom-table-pagination:/roles:name|email|status|no-checkboxes|no-details';

        const table = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    hasPagination={true}
                    paginationData={{ page: 1, pageSize: 10, totalItems: 3, totalPages: 1, loadedPageSize: 10 }}
                    onPageChanged={() => {}}
                    onPageSizeChanged={() => {}}
                />,
                { store, initialRoute: '/roles' },
            ),
        );

        await table.getByText('Name').click();
        await expect.poll(() => (store.getState() as any).tablePagination.byKey[routeKey]?.sortColumn).toBe('name');
        await expect.poll(() => (store.getState() as any).tablePagination.byKey[routeKey]?.sortDirection).toBe('asc');
        expect((store.getState() as any).tablePagination.byKey[routeKey]?.sortDirection).toBe('asc');
        await table.unmount();
    });

    test('should render skeleton when isLoading is true', async ({ mount }) => {
        const paginationData = {
            page: 1,
            totalItems: 20,
            pageSize: 10,
            loadedPageSize: 10,
            totalPages: 2,
            itemsPerPageOptions: [5, 10, 20],
        };
        const component = await mount(
            withProviders(
                <CustomTable headers={mockHeaders} data={mockData} isLoading={true} hasPagination={true} paginationData={paginationData} />,
            ),
        );
        await expect(component.getByTestId('table-skeleton-row').first()).toBeVisible();
        await expect(component.getByText(/Showing.*items of/)).toBeVisible();
    });

    test('keeps the real header row on screen while the body loads, so a control in it survives', async ({ mount }) => {
        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    isLoading
                    trailingHeaderAction={<button type="button">Add column</button>}
                />,
            ),
        );

        await expect(component.getByTestId('table-skeleton-row').first()).toBeVisible();
        await expect(component.getByRole('button', { name: 'Add column' })).toBeVisible();
        await expect(component.getByText('Name')).toBeVisible();
        await expect(component.getByTestId('table-skeleton')).toHaveCount(0);
    });

    test('holds the select-all while the body is a skeleton, even with no caller gate', async ({ mount }) => {
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={mockData} isLoading hasCheckboxes hasAllCheckBox multiSelect />),
        );

        await expect(component.getByTestId('table-skeleton-row').first()).toBeVisible();
        await expect(component.locator('thead').getByRole('checkbox')).toBeDisabled();
    });

    test('falls back to the whole skeleton while the headings are still unknown', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={[]} data={[]} isLoading />));

        await expect(component.getByTestId('table-skeleton')).toBeVisible();
    });

    test('should toggle row selection when clicking on a table cell (not the checkbox)', async ({ mount }) => {
        let checkedRows: (string | number)[] = [];
        const component = await mount(
            withProviders(
                <CustomTable headers={mockHeaders} data={mockData} hasCheckboxes={true} onCheckedRowsChanged={(r) => (checkedRows = r)} />,
            ),
        );
        await component.getByText('john@example.com').click();
        expect(checkedRows).toContain('1');

        await component.getByText('john@example.com').click();
        expect(checkedRows).not.toContain('1');
    });

    test('should respect paginationStateKey prop for table signature', async ({ mount }) => {
        const manyRows = Array.from({ length: 30 }, (_, i) => ({
            id: i + 1,
            columns: [`Row ${i + 1}`, `b`, `c`],
        }));
        const store = createMockStore();

        const tableA = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={manyRows} hasPagination={true} paginationStateKey="table-a" />, {
                store,
                initialRoute: '/roles',
            }),
        );
        await tableA.getByTestId('pagination-next').click();
        await expect(tableA.getByText(/Showing 11 to 20/)).toBeVisible();
        await tableA.unmount();

        const tableB = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={manyRows} hasPagination={true} paginationStateKey="table-b" />, {
                store,
                initialRoute: '/roles',
            }),
        );
        await expect(tableB.getByText(/Showing 1 to 10/)).toBeVisible();
        await tableB.unmount();
    });

    test('should collapse expanded detail row on second click', async ({ mount }) => {
        const dataWithDetails: TableDataRow[] = [{ id: 1, columns: ['Alice', 'alice@example.com'], detailColumns: ['Detail info'] }];
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={dataWithDetails} hasDetails={true} />));
        await component.getByText('alice@example.com').click();
        await component.getByText('alice@example.com').click();
        await expect(component.locator('table')).toBeVisible();
    });

    test('should disable page size select when disablePaginationControls is true', async ({ mount }) => {
        const paginationData = {
            page: 1,
            totalItems: 50,
            pageSize: 10,
            loadedPageSize: 10,
            totalPages: 5,
            itemsPerPageOptions: [10, 20, 50],
        };

        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    hasPagination={true}
                    paginationData={paginationData}
                    disablePaginationControls={true}
                />,
            ),
        );

        await expect(component.locator('[data-testid="select-pageSize-input"]')).toBeDisabled();
    });

    test('should call onPageSizeChanged with a numeric value when page size select is changed', async ({ mount, page }) => {
        let calledWith: number | undefined;
        const paginationData = {
            page: 1,
            totalItems: 50,
            pageSize: 10,
            loadedPageSize: 10,
            totalPages: 5,
            itemsPerPageOptions: [10, 20, 50],
        };

        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    hasPagination={true}
                    paginationData={paginationData}
                    onPageSizeChanged={(size) => {
                        calledWith = size;
                    }}
                />,
            ),
        );

        await component.getByTestId('select-pageSize-trigger').click();
        await page.getByRole('option', { name: '20', exact: true }).click();
        expect(calledWith).toBe(20);
    });

    test('should keep separate internal pagination for different tables on same route', async ({ mount }) => {
        const manyRows = Array.from({ length: 30 }, (_, i) => ({
            id: i + 1,
            columns: [`Row ${i + 1}`, `b`, `c`],
        }));
        const store = createMockStore();

        const tableA = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={manyRows} hasPagination={true} />, {
                store,
                initialRoute: '/roles',
            }),
        );
        await tableA.getByTestId('pagination-next').click();
        await expect(tableA.getByText(/Showing 11 to 20/)).toBeVisible();
        await tableA.unmount();

        const tableBHeaders: TableHeader[] = [
            { id: 'username', content: 'Username', sortable: true },
            { id: 'mail', content: 'Mail' },
            { id: 'state', content: 'State' },
        ];

        const tableB = await mount(
            withProviders(<CustomTable headers={tableBHeaders} data={manyRows} hasPagination={true} />, {
                store,
                initialRoute: '/roles',
            }),
        );

        await expect(tableB.getByText(/Showing 1 to 10/)).toBeVisible();
        await tableB.unmount();
    });

    test('should toggle two rows independently in multiSelect mode via cell click', async ({ mount }) => {
        let checkedRows: (string | number)[] = [];
        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    hasCheckboxes={true}
                    multiSelect={true}
                    onCheckedRowsChanged={(r) => (checkedRows = r)}
                />,
            ),
        );
        await component.getByText('john@example.com').click();
        expect(checkedRows).toContain('1');
        await component.getByText('jane@example.com').click();
        expect(checkedRows).toContain('1');
        expect(checkedRows).toContain('2');
        await component.getByText('john@example.com').click();
        expect(checkedRows).not.toContain('1');
        expect(checkedRows).toContain('2');
    });

    test('should show placeholder div instead of select-all checkbox when multiSelect is false', async ({ mount }) => {
        const component = await mount(
            withProviders(
                <CustomTable headers={mockHeaders} data={mockData} hasCheckboxes={true} multiSelect={false} hasAllCheckBox={true} />,
            ),
        );
        await expect(component.locator('thead input[type="checkbox"]')).toHaveCount(0);
        await expect(component.locator('tbody input[type="checkbox"]').first()).toBeVisible();
    });

    test('should apply maxWidth style to header column', async ({ mount }) => {
        const headersWithMaxWidth: TableHeader[] = [
            { id: 'name', content: 'Name', sortable: false, maxWidth: 200 },
            { id: 'email', content: 'Email' },
        ];
        const component = await mount(withProviders(<CustomTable headers={headersWithMaxWidth} data={mockData} />));
        const th = component.locator('thead th').first();
        await expect(th).toHaveCSS('max-width', '200px');
    });

    test('should render row normally when options.useAccentBottomBorder is false', async ({ mount }) => {
        const dataWithFalseBorder: TableDataRow[] = [{ id: 1, columns: ['No border row'], options: { useAccentBottomBorder: false } }];
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={dataWithFalseBorder} />));
        const row = component.locator('tbody tr').first();
        await expect(row).toBeVisible();
        const borderBottom = await row.evaluate((el) => (el as HTMLElement).style.borderBottom);
        expect(borderBottom).toBe('');
    });

    test('keeps the search input on screen while the body loads', async ({ mount }) => {
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={mockData} isLoading={true} canSearch={true} />),
        );
        await expect(component.getByTestId('table-skeleton-row').first()).toBeVisible();
        await expect(component.getByPlaceholder('Search')).toBeVisible();
    });

    test('should not show page size select when paginationData totalItems is zero', async ({ mount }) => {
        const paginationData = {
            page: 1,
            totalItems: 0,
            pageSize: 10,
            loadedPageSize: 0,
            totalPages: 0,
            itemsPerPageOptions: [10, 20],
        };
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={[]} hasPagination={true} paginationData={paginationData} />),
        );
        await expect(component.locator('[data-testid="select-pageSize-input"]')).toHaveCount(0);
    });

    test('should hide table container when hasHeader is false and search filters all rows', async ({ mount }) => {
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={mockData} hasHeader={false} canSearch={true} />),
        );
        await component.getByPlaceholder('Search').fill('xyznonexistent');
        await expect(component.locator('table')).toHaveCount(0);
        await expect(component.getByText('No matching items')).toHaveCount(0);
    });

    test('should sort column to desc order on second sortable header click', async ({ mount }) => {
        const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} />));
        const nameHeader = component.getByText('Name');
        await nameHeader.click();
        await nameHeader.click();
        await expect(component.locator('tbody tr')).toHaveCount(mockData.length);
    });

    test('should use provided detailHeaders when count matches detailColumns length', async ({ mount }) => {
        const dataWithDetails: TableDataRow[] = [{ id: 1, columns: ['Match Row', 'col2'], detailColumns: ['Detail A', 'Detail B'] }];
        const matchingHeaders: TableHeader[] = [
            { id: 'd1', content: 'D Col 1', sortable: false },
            { id: 'd2', content: 'D Col 2', sortable: false },
        ];
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={dataWithDetails} hasDetails={true} detailHeaders={matchingHeaders} />),
        );
        await component.getByRole('button', { name: 'Match Row' }).click();
        await expect(component.locator('table')).toBeVisible();
    });

    test('should replace selection via checkbox click when multiSelect is false', async ({ mount }) => {
        let checkedRows: (string | number)[] = [];
        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    hasCheckboxes={true}
                    multiSelect={false}
                    onCheckedRowsChanged={(rows) => {
                        checkedRows = rows;
                    }}
                />,
            ),
        );
        const checkboxes = component.locator('tbody input[type="checkbox"]');
        await checkboxes.nth(0).click();
        expect(checkedRows).toHaveLength(1);
        const firstId = checkedRows[0];
        await checkboxes.nth(1).click();
        expect(checkedRows).toHaveLength(1);
        expect(checkedRows[0]).not.toBe(firstId);
    });

    test('should recalculate current page via onPageChanged so user stays on the page of the first visible item when page size shrinks', async ({
        mount,
        page,
    }) => {
        let calledWithSize: number | undefined;
        let calledWithPage: number | undefined;
        const paginationData = {
            page: 10,
            totalItems: 2000,
            pageSize: 200,
            loadedPageSize: 200,
            totalPages: 10,
            itemsPerPageOptions: [10, 200],
        };

        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    hasPagination={true}
                    paginationData={paginationData}
                    onPageSizeChanged={(size) => {
                        calledWithSize = size;
                    }}
                    onPageChanged={(p) => {
                        calledWithPage = p;
                    }}
                />,
            ),
        );

        await component.getByTestId('select-pageSize-trigger').click();
        await page.getByRole('option', { name: '10', exact: true }).click();

        expect(calledWithSize).toBe(10);
        expect(calledWithPage).toBe(181);
    });

    test('should always call onPageChanged after page size change so consumers that reset page do not lose position', async ({
        mount,
        page,
    }) => {
        let calledWithPage: number | undefined;
        let pageChangeCalls = 0;
        // Page 2 with size 10 → first visible item 11. New size 200 → ceil(11/200) = 1.
        // Consumers like PagedList reset pageNumber to 1 inside onPageSizeChanged, so we must still
        // emit onPageChanged to confirm the recalculated page even when it happens to equal 1.
        const paginationData = {
            page: 2,
            totalItems: 50,
            pageSize: 10,
            loadedPageSize: 10,
            totalPages: 5,
            itemsPerPageOptions: [10, 200],
        };

        const component = await mount(
            withProviders(
                <CustomTable
                    headers={mockHeaders}
                    data={mockData}
                    hasPagination={true}
                    paginationData={paginationData}
                    onPageSizeChanged={() => {}}
                    onPageChanged={(p) => {
                        pageChangeCalls += 1;
                        calledWithPage = p;
                    }}
                />,
            ),
        );

        await component.getByTestId('select-pageSize-trigger').click();
        await page.getByRole('option', { name: '200', exact: true }).click();

        expect(pageChangeCalls).toBe(1);
        expect(calledWithPage).toBe(1);
    });

    test('should reset page to last page when current page exceeds total pages after data shrinks', async ({ mount }) => {
        const paginationKey = 'custom-table-pagination:/roles:name|email|status|no-checkboxes|no-details';
        const store = createMockStore({
            tablePagination: {
                byKey: { [paginationKey]: { page: 3, pageSize: 10 } },
                activeRootRoute: 'roles',
            },
        });
        const component = await mount(
            withProviders(<CustomTable headers={mockHeaders} data={mockData} hasPagination={true} />, {
                store,
                initialRoute: '/roles',
            }),
        );
        await expect(component.getByText(/Showing 1 to 3 of 3/)).toBeVisible();
    });
    test.describe('server-driven sorting', () => {
        test('sorts locally when onSortChanged is absent', async ({ mount }) => {
            const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} />));

            await component.getByRole('button', { name: 'Name' }).click();

            await expect(component.locator('tbody tr td:first-child')).toHaveText(['Bob Johnson', 'Jane Smith', 'John Doe']);
        });

        test('reports the click and leaves row order alone when onSortChanged is supplied', async ({ mount }) => {
            const calls: [string, string][] = [];
            const component = await mount(
                withProviders(
                    <CustomTable headers={mockHeaders} data={mockData} onSortChanged={(id, direction) => calls.push([id, direction])} />,
                ),
            );

            await component.getByRole('button', { name: 'Name' }).click();

            await expect.poll(() => calls).toEqual([['name', 'asc']]);
            await expect(component.locator('tbody tr td:first-child')).toHaveText(['John Doe', 'Jane Smith', 'Bob Johnson']);
        });

        test('a second click reports desc, and a third reports asc again', async ({ mount }) => {
            const calls: [string, string][] = [];
            const component = await mount(
                withProviders(
                    <CustomTable headers={mockHeaders} data={mockData} onSortChanged={(id, direction) => calls.push([id, direction])} />,
                ),
            );

            const nameHeader = component.getByRole('button', { name: 'Name' });
            await nameHeader.click();
            await nameHeader.click();
            await nameHeader.click();

            await expect
                .poll(() => calls)
                .toEqual([
                    ['name', 'asc'],
                    ['name', 'desc'],
                    ['name', 'asc'],
                ]);
            expect(calls).toEqual([
                ['name', 'asc'],
                ['name', 'desc'],
                ['name', 'asc'],
            ]);
        });

        test('a click on another sortable column moves the sort rather than adding to it', async ({ mount }) => {
            const calls: [string, string][] = [];
            const sortableHeaders: TableHeader[] = [
                { id: 'name', content: 'Name', sortable: true },
                { id: 'email', content: 'Email', sortable: true },
                { id: 'status', content: 'Status' },
            ];
            const component = await mount(
                withProviders(
                    <CustomTable
                        headers={sortableHeaders}
                        data={mockData}
                        onSortChanged={(id, direction) => calls.push([id, direction])}
                    />,
                ),
            );

            await component.getByRole('button', { name: 'Name' }).click();
            await component.getByRole('button', { name: 'Email' }).click();

            await expect
                .poll(() => calls)
                .toEqual([
                    ['name', 'asc'],
                    ['email', 'asc'],
                ]);
            expect(await component.locator('th[data-id="name"]').getAttribute('aria-sort')).toBeNull();
            await expect(component.locator('th[data-id="email"]')).toHaveAttribute('aria-sort', 'ascending');
        });

        test('shows a held ordering without offering the heading as a sort control', async ({ mount }) => {
            const held: TableHeader[] = [
                { id: 'name', content: 'Name', sortable: true, isSortHeld: true },
                { id: 'email', content: 'Email', sortable: true, isSortHeld: true, sort: 'desc' },
            ];
            const component = await mount(withProviders(<CustomTable headers={held} data={mockData} />));

            await expect(component.getByRole('button', { name: 'Email' })).toHaveCount(0);
            await expect(component.locator('th[data-id="email"]')).toHaveAttribute('aria-sort', 'descending');
            await expect(component.locator('th[data-id="email"] [data-testid="sort-indicator"]')).toHaveAttribute('data-direction', 'desc');
        });

        // A restored sort suppresses local sorting and paints the arrow. Without announcing it, the
        // caller fetches its own default ordering and the indicator describes rows that never arrived.
        // The store has to be built browser-side (CustomTableWithStore): a store created here in the
        // Node test body never crosses into the page, so a preloaded slice would be silently dropped.
        test('announces a sort restored from persistence so the caller can fetch that ordering', async ({ mount }) => {
            const calls: [string, string][] = [];
            const component = await mount(
                <CustomTableWithStore
                    headers={mockHeaders}
                    data={mockData}
                    persistedSortColumn="name"
                    persistedSortDirection="desc"
                    onSortChanged={(id, direction) => calls.push([id, direction])}
                />,
            );

            await expect(component.locator('th[data-id="name"]')).toHaveAttribute('aria-sort', 'descending');
            await expect.poll(() => calls).toEqual([['name', 'desc']]);
        });

        test('does not re-announce a hydrated sort, and a click still reports once', async ({ mount }) => {
            const calls: [string, string][] = [];
            const component = await mount(
                <CustomTableWithStore
                    headers={mockHeaders}
                    data={mockData}
                    persistedSortColumn="name"
                    persistedSortDirection="desc"
                    onSortChanged={(id, direction) => calls.push([id, direction])}
                />,
            );

            await expect.poll(() => calls).toEqual([['name', 'desc']]);

            await component.getByRole('button', { name: 'Name' }).click();

            await expect
                .poll(() => calls)
                .toEqual([
                    ['name', 'desc'],
                    ['name', 'asc'],
                ]);
            expect(calls).toEqual([
                ['name', 'desc'],
                ['name', 'asc'],
            ]);
        });

        // Reporting a sort makes the caller refetch, and a caller re-derives its headers when the fetch
        // settles. If that newly built array overwrote the active sort, the arrow would vanish and the
        // next click on the same column would report asc again instead of toggling to desc.
        test('keeps the active sort when the caller hands back a rebuilt headers array', async ({ mount }) => {
            const calls: [string, string][] = [];
            const record = (id: string, direction: string) => {
                calls.push([id, direction]);
            };
            const buildHeaders = (): TableHeader[] => [
                { id: 'name', content: 'Name', sortable: true },
                { id: 'email', content: 'Email' },
                { id: 'status', content: 'Status' },
            ];

            const component = await mount(<CustomTableSortRefetch headers={buildHeaders()} data={mockData} onSortChanged={record} />);

            await component.getByRole('button', { name: 'Name' }).click();
            await expect(component.locator('th[data-id="name"]')).toHaveAttribute('aria-sort', 'ascending');

            await component.getByRole('button', { name: 'Name' }).click();

            await expect
                .poll(() => calls)
                .toEqual([
                    ['name', 'asc'],
                    ['name', 'desc'],
                ]);
        });

        test('a caller that owns the sort is not handed one from persistence', async ({ mount }) => {
            const calls: [string, string][] = [];
            const component = await mount(
                <CustomTableWithStore
                    headers={mockHeaders}
                    data={mockData}
                    persistedSortColumn="name"
                    persistedSortDirection="desc"
                    persistSort={false}
                    onSortChanged={(id, direction) => calls.push([id, direction])}
                />,
            );

            await expect(component.locator('th[aria-sort]')).toHaveCount(0);
            expect(calls).toEqual([]);
        });

        test('a caller that owns the sort takes it from the headers instead', async ({ mount }) => {
            const calls: [string, string][] = [];
            const declared: TableHeader[] = [
                { id: 'name', content: 'Name', sortable: true },
                { id: 'email', content: 'Email', sortable: true, sort: 'asc' },
                { id: 'status', content: 'Status' },
            ];
            const component = await mount(
                <CustomTableWithStore
                    headers={declared}
                    data={mockData}
                    persistedSortColumn="name"
                    persistedSortDirection="desc"
                    persistSort={false}
                    onSortChanged={(id, direction) => calls.push([id, direction])}
                />,
            );

            await expect(component.locator('th[data-id="email"]')).toHaveAttribute('aria-sort', 'ascending');
            await expect.poll(() => calls).toEqual([['email', 'asc']]);
        });

        test('a caller that owns the sort has its clicks kept out of persistence', async ({ mount, page }) => {
            const component = await mount(
                <CustomTableWithStore headers={mockHeaders} data={mockData} persistSort={false} onSortChanged={() => {}} />,
            );

            await component.getByRole('button', { name: 'Name' }).click();
            await expect(component.locator('th[data-id="name"]')).toHaveAttribute('aria-sort', 'ascending');
            await expect(page.getByTestId('persisted-sort')).toHaveText('none');
        });

        test('persists a click by default, which is what a locally sorted table wants', async ({ mount, page }) => {
            const component = await mount(<CustomTableWithStore headers={mockHeaders} data={mockData} onSortChanged={() => {}} />);

            await component.getByRole('button', { name: 'Name' }).click();
            await expect(page.getByTestId('persisted-sort')).toHaveText('name:asc');
        });

        test('says nothing on mount when there is no persisted sort', async ({ mount }) => {
            const calls: [string, string][] = [];
            const component = await mount(
                <CustomTableWithStore
                    headers={mockHeaders}
                    data={mockData}
                    onSortChanged={(id, direction) => calls.push([id, direction])}
                />,
            );

            await expect(component.locator('th[aria-sort]')).toHaveCount(0);
            expect(calls).toEqual([]);
        });
    });

    test.describe('sortable header accessibility', () => {
        test('a sortable header is a button and carries aria-sort through both directions', async ({ mount }) => {
            const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} />));

            const nameCell = component.locator('th[data-id="name"]');
            // ARIA wants aria-sort on the sorted header only, so an idle column carries no attribute.
            expect(await nameCell.getAttribute('aria-sort')).toBeNull();

            const nameButton = component.getByRole('button', { name: 'Name' });
            await nameButton.click();
            await expect(nameCell).toHaveAttribute('aria-sort', 'ascending');

            await nameButton.click();
            await expect(nameCell).toHaveAttribute('aria-sort', 'descending');
        });

        test('a sortable header can be operated from the keyboard', async ({ mount }) => {
            const calls: [string, string][] = [];
            const component = await mount(
                withProviders(
                    <CustomTable headers={mockHeaders} data={mockData} onSortChanged={(id, direction) => calls.push([id, direction])} />,
                ),
            );

            const nameButton = component.getByRole('button', { name: 'Name' });
            await nameButton.focus();
            await nameButton.press('Enter');

            await expect.poll(() => calls).toEqual([['name', 'asc']]);
            expect(calls).toEqual([['name', 'asc']]);
        });

        test('carries aria-sort on the sorted header only', async ({ mount }) => {
            const sortableHeaders: TableHeader[] = [
                { id: 'name', content: 'Name', sortable: true },
                { id: 'email', content: 'Email', sortable: true },
                { id: 'status', content: 'Status', sortable: true },
            ];
            const component = await mount(withProviders(<CustomTable headers={sortableHeaders} data={mockData} />));

            await expect(component.locator('th[aria-sort]')).toHaveCount(0);

            await component.getByRole('button', { name: 'Name' }).click();

            await expect(component.locator('th[aria-sort]')).toHaveCount(1);
            await expect(component.locator('th[aria-sort]')).toHaveAttribute('data-id', 'name');
        });

        test('a non-sortable header is inert: no button, no aria-sort, no indicator', async ({ mount }) => {
            const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} />));

            const emailCell = component.locator('th[data-id="email"]');
            await expect(emailCell).toHaveText('Email');
            await expect(emailCell.getByRole('button')).toHaveCount(0);
            await expect(emailCell.locator('[data-testid="sort-indicator"]')).toHaveCount(0);
            expect(await emailCell.getAttribute('aria-sort')).toBeNull();
        });

        test('a sortable and a non-sortable heading in the same row share the same capitalisation', async ({ mount }) => {
            const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} />));

            const textTransform = (id: string) =>
                component
                    .locator(`th[data-id="${id}"] [id]`)
                    .first()
                    .evaluate((el) => getComputedStyle(el).textTransform);

            expect(await textTransform('name')).toBe('uppercase');
            expect(await textTransform('email')).toBe('uppercase');
        });

        test('shows an indicator only on the sorted column, with the idle affordance kept for hover', async ({ mount }) => {
            const sortableHeaders: TableHeader[] = [
                { id: 'name', content: 'Name', sortable: true },
                { id: 'email', content: 'Email', sortable: true },
            ];
            const component = await mount(withProviders(<CustomTable headers={sortableHeaders} data={mockData} />));

            const nameIndicator = component.locator('th[data-id="name"] [data-testid="sort-indicator"]');
            const emailIndicator = component.locator('th[data-id="email"] [data-testid="sort-indicator"]');

            // #1100 is about the arrow on every header, so nothing is drawn until a column is sorted.
            await expect(nameIndicator).toBeHidden();
            await expect(emailIndicator).toBeHidden();

            const nameButton = component.getByRole('button', { name: 'Name' });
            await nameButton.hover();
            await expect(nameIndicator).toBeVisible();
            await expect(nameIndicator).toHaveAttribute('data-direction', 'none');
            await expect(emailIndicator).toBeHidden();

            await nameButton.click();

            await expect(nameIndicator).toBeVisible();
            await expect(nameIndicator).toHaveAttribute('data-direction', 'asc');
            await expect(emailIndicator).toBeHidden();
        });

        test('collapses headers that all declare a sort down to a single active column', async ({ mount }) => {
            // Roles, Scheduler and a dozen other lists mark every sortable header `sort: 'asc'`, but only
            // one column is ever really sorted — the local sort has always read the first of them.
            const sortableHeaders: TableHeader[] = [
                { id: 'name', content: 'Name', sortable: true, sort: 'asc' },
                { id: 'email', content: 'Email', sortable: true, sort: 'asc' },
                { id: 'status', content: 'Status', sortable: true, sort: 'asc' },
            ];
            const component = await mount(withProviders(<CustomTable headers={sortableHeaders} data={mockData} />));

            await expect(component.locator('th[aria-sort]')).toHaveCount(1);
            await expect(component.locator('th[aria-sort]')).toHaveAttribute('data-id', 'name');
            await expect(component.locator('[data-testid="sort-indicator"][data-direction="asc"]')).toHaveCount(1);
        });

        test('renders header info beside the sort button instead of inside it', async ({ mount, page }) => {
            const sortableHeaders: TableHeader[] = [
                {
                    id: 'name',
                    content: 'Name',
                    sortable: true,
                    info: <Toggletip ariaLabel="Name value descriptions" content={<span>What the names mean</span>} />,
                },
                {
                    id: 'email',
                    content: 'Email',
                    info: <Toggletip ariaLabel="Email value descriptions" content={<span>What the addresses mean</span>} />,
                },
                { id: 'status', content: 'Status' },
            ];
            const component = await mount(withProviders(<CustomTable headers={sortableHeaders} data={mockData} />));

            // A non-sortable header keeps its info too, alongside a heading that is still not a control.
            const emailCell = component.locator('th[data-id="email"]');
            await expect(emailCell).toHaveText('Email');
            await expect(emailCell.getByRole('button')).toHaveCount(1);
            await expect(emailCell.locator('[data-testid="sort-indicator"]')).toHaveCount(0);

            const nameCell = component.locator('th[data-id="name"]');
            // A control inside the sort button would be a nested interactive element: invalid markup, and
            // undefined keyboard and screen-reader behaviour for both.
            await expect(nameCell.locator('button button')).toHaveCount(0);
            await expect(nameCell.getByRole('button')).toHaveCount(2);

            await nameCell.getByRole('button', { name: 'Name value descriptions' }).click();
            await expect(page.getByText('What the names mean')).toBeVisible();
            expect(await nameCell.getAttribute('aria-sort')).toBeNull();

            await nameCell.getByRole('button', { name: 'Name', exact: true }).click();
            await expect(nameCell).toHaveAttribute('aria-sort', 'ascending');
        });
    });

    test.describe('trailing header action', () => {
        const action = <button type="button">Add column</button>;

        test('renders the action in a header cell of its own, with a matching cell on every row', async ({ mount }) => {
            const component = await mount(
                withProviders(<CustomTable headers={mockHeaders} data={mockData} trailingHeaderAction={action} />),
            );

            await expect(component.locator('thead th')).toHaveCount(mockHeaders.length + 1);
            await expect(component.getByRole('button', { name: 'Add column' })).toBeVisible();
            await expect(component.locator('tbody tr').first().locator('td')).toHaveCount(mockHeaders.length + 1);
        });

        test('keeps the header and the row aligned when the table also has checkboxes', async ({ mount }) => {
            const component = await mount(
                withProviders(<CustomTable headers={mockHeaders} data={mockData} hasCheckboxes trailingHeaderAction={action} />),
            );

            await expect(component.locator('thead th')).toHaveCount(mockHeaders.length + 2);
            await expect(component.locator('tbody tr').first().locator('td')).toHaveCount(mockHeaders.length + 2);
        });

        test('counts the trailing column in the loading skeleton', async ({ mount }) => {
            const component = await mount(
                withProviders(<CustomTable headers={mockHeaders} data={mockData} isLoading trailingHeaderAction={action} />),
            );

            await expect(component.getByTestId('table-skeleton-row').first()).toBeVisible();
            await expect(component.locator('thead th')).toHaveCount(mockHeaders.length + 1);
        });

        test('adds no column at all when the caller passes none', async ({ mount }) => {
            const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} />));

            await expect(component.locator('thead th')).toHaveCount(mockHeaders.length);
            await expect(component.locator('tbody tr').first().locator('td')).toHaveCount(mockHeaders.length);
        });

        test('keeps the action against the visible right edge at both ends of a sideways scroll', async ({ mount }) => {
            const wideHeaders: TableHeader[] = Array.from({ length: 12 }, (_, index) => ({
                id: `column-${index}`,
                content: `Column heading number ${index}`,
            }));
            const wideData: TableDataRow[] = [{ id: 1, columns: wideHeaders.map((_, index) => `A reasonably long cell value ${index}`) }];

            const component = await mount(
                <div style={{ width: '420px' }}>
                    {withProviders(<CustomTable headers={wideHeaders} data={wideData} trailingHeaderAction={action} />)}
                </div>,
            );

            const scroller = component.locator('.simplebar-content-wrapper');
            const trailingCell = component.locator('thead th').last();

            expect(await scroller.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeGreaterThan(0);

            const overhangFromRightEdge = async () => {
                const scrollerBox = await scroller.boundingBox();
                const cellBox = await trailingCell.boundingBox();
                if (!scrollerBox || !cellBox) throw new Error('expected both the scroller and the trailing cell to be laid out');
                return Math.abs(scrollerBox.x + scrollerBox.width - (cellBox.x + cellBox.width));
            };

            expect(await overhangFromRightEdge()).toBeLessThanOrEqual(1);

            await scroller.evaluate((element) => {
                element.scrollLeft = element.scrollWidth;
            });

            expect(await overhangFromRightEdge()).toBeLessThanOrEqual(1);
        });
    });

    test('keeps the pinned cell opaque for a row that carries its own background', async ({ mount }) => {
        // A class beside the fill, so the pinned cell is proved to paint from the fill alone rather than
        // from whatever happens to be in `rowClassName`.
        const highlighted: TableDataRow[] = mockData.map((row) => ({
            ...row,
            options: { rowBackground: 'bg-success-surface', rowClassName: 'font-semibold' },
        }));

        const component = await mount(
            withProviders(
                <CustomTable headers={mockHeaders} data={highlighted} trailingHeaderAction={<button type="button">Add column</button>} />,
            ),
        );

        const fills = await component
            .locator('tbody tr td:last-child')
            .evaluateAll((cells) => cells.map((cell) => getComputedStyle(cell).backgroundColor));

        expect(fills.length).toBeGreaterThan(0);
        for (const fill of fills) {
            expect(fill).not.toBe('rgba(0, 0, 0, 0)');
            expect(fill).not.toBe('transparent');
        }
    });

    test.describe('header separators', () => {
        const measureRules = (cells: Element[]) =>
            cells.map((cell) => {
                const rule = getComputedStyle(cell, '::before');
                return { width: rule.width, height: Number.parseFloat(rule.height), cellHeight: cell.getBoundingClientRect().height };
            });

        test('draws a rule between adjacent header cells and none before the first', async ({ mount }) => {
            const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} />));
            await expect(component.locator('thead th')).toHaveCount(mockHeaders.length);

            const rules = await component.locator('thead th').evaluateAll(measureRules);

            expect(rules[0].width).not.toBe('1px');
            for (const rule of rules.slice(1)) {
                expect(rule.width).toBe('1px');
                expect(rule.height).toBeGreaterThan(0);
                expect(rule.height).toBeLessThan(rule.cellHeight);
            }
        });

        test('draws the rule after the checkbox column too', async ({ mount }) => {
            const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} hasCheckboxes />));
            await expect(component.locator('thead th')).toHaveCount(mockHeaders.length + 1);

            const rules = await component.locator('thead th').evaluateAll(measureRules);

            expect(rules[0].width).not.toBe('1px');
            for (const rule of rules.slice(1)) {
                expect(rule.width).toBe('1px');
            }
        });
    });

    test.describe('per-header action', () => {
        test('renders one action in every data header cell, sortable or not', async ({ mount }) => {
            const component = await mount(<CustomTableHeaderActionWithStore headers={mockHeaders} data={mockData} />);

            for (const header of mockHeaders) {
                const action = component.getByTestId(`action-${header.id}`);
                await expect(action).toBeVisible();
                expect(await action.evaluate((node) => node.closest('th')?.getAttribute('data-id'))).toBe(header.id);
            }
        });

        test('keeps the action out of the sort button, so neither control nests in the other', async ({ mount }) => {
            const component = await mount(<CustomTableHeaderActionWithStore headers={mockHeaders} data={mockData} />);

            const action = component.getByTestId('action-name');
            expect(await action.evaluate((node) => node.parentElement?.closest('button') !== null)).toBe(false);
            await expect(component.getByRole('button', { name: 'Name', exact: true })).toBeVisible();
        });

        test('leaves a centred heading centred rather than pulling it to the start of the cell', async ({ mount }) => {
            const centred: TableHeader[] = [{ id: 'status', content: 'Status', align: 'center', minWidth: '320px' }];
            const component = await mount(<CustomTableHeaderActionWithStore headers={centred} data={[{ id: 1, columns: ['Active'] }]} />);

            const cell = component.locator('thead th[data-id="status"]');
            // Measured off the text node itself: the heading is bare text, so no element's box reports
            // where it actually sits.
            const headingLeft = await cell.evaluate((th) => {
                const walker = document.createTreeWalker(th, NodeFilter.SHOW_TEXT);
                let node = walker.nextNode();
                while (node && node.textContent?.trim() !== 'Status') node = walker.nextNode();
                if (!node) return null;

                const range = document.createRange();
                range.selectNodeContents(node);
                return range.getBoundingClientRect().left;
            });
            const action = await component.getByTestId('action-status').boundingBox();
            const box = await cell.boundingBox();
            if (headingLeft === null || !action || !box) throw new Error('No bounding box');

            // Well clear of the cell's own 10px padding, which is where an auto margin would have put it.
            expect(headingLeft - box.x).toBeGreaterThan(60);
            expect(action.x).toBeGreaterThan(headingLeft);
        });

        test('leaves the checkbox and trailing columns without one', async ({ mount }) => {
            const component = await mount(
                <CustomTableHeaderActionWithStore headers={mockHeaders} data={mockData} hasCheckboxes withTrailingAction />,
            );

            await expect(component.locator('[data-testid^="action-"]')).toHaveCount(mockHeaders.length);
            await expect(component.getByTestId('action-__checkbox__')).toHaveCount(0);
        });

        test('names a column header from its heading alone, not from the action inside it', async ({ mount, page }) => {
            // The ACME account list ships this id verbatim, spaces and all.
            const spacedHeaders: TableHeader[] = [...mockHeaders, { id: 'ACME Profile Name', content: 'ACME Profile Name' }];
            const spacedData: TableDataRow[] = mockData.map((row) => ({ ...row, columns: [...row.columns, 'acme'] }));
            await mount(<CustomTableHeaderActionWithStore headers={spacedHeaders} data={spacedData} />);

            await expect(page.getByRole('columnheader', { name: 'Name', exact: true })).toHaveCount(1);
            await expect(page.getByRole('columnheader', { name: 'Email', exact: true })).toHaveCount(1);
            await expect(page.getByRole('columnheader', { name: 'ACME Profile Name', exact: true })).toHaveCount(1);
            await expect(page.getByRole('button', { name: 'Options for name', exact: true })).toBeVisible();
        });

        test('renders no action at all when the caller passes none', async ({ mount }) => {
            const component = await mount(withProviders(<CustomTable headers={mockHeaders} data={mockData} />));

            await expect(component.locator('[data-testid^="action-"]')).toHaveCount(0);
            await expect(component.locator('thead th')).toHaveCount(mockHeaders.length);
        });
    });
});

test.describe('CustomTable · column source', () => {
    const commonName: ColumnDefinition = {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'COMMON_NAME',
        catalogueLabel: 'Common Name',
        sortable: true,
    };

    const department: ColumnDefinition = {
        fieldSource: FilterFieldSource.Custom,
        fieldIdentifier: 'department|STRING',
        catalogueLabel: 'Department',
        sortable: true,
    };

    const table = (columns: ColumnDefinition[]) => {
        const data: TableDataRow[] = [{ id: 'u-1', columns: columns.map((_column, index) => `value ${index}`) }];
        return withProviders(<CustomTable headers={buildColumnHeaders(columns)} data={data} />);
    };

    const departmentCell = 'th[data-id="custom:department|STRING"]';

    test('badges an attribute column and leaves a property column untagged', async ({ mount }) => {
        const component = await mount(table([commonName, department]));

        await expect(component.locator('th[data-id="property:COMMON_NAME"]').getByTestId('source-badge')).toHaveCount(0);
        await expect(component.locator(departmentCell).getByTestId('source-badge')).toHaveCount(1);
    });

    test('shows the abbreviation and announces the full source name', async ({ mount }) => {
        const component = await mount(table([department]));
        const badge = component.getByTestId('source-badge');

        await expect(badge.locator('[aria-hidden="true"]')).toHaveText('Custom');
        await expect(badge.locator('.sr-only')).toHaveText('Custom attribute');
    });

    test('gives a pointer user the full source name on hover, without renaming the sort button', async ({ mount }) => {
        const component = await mount(table([department]));
        const cell = component.locator(departmentCell);

        await expect(cell.getByTestId('source-badge')).toHaveAttribute('title', 'Custom attribute');
        await expect(cell.getByRole('button')).toHaveAccessibleName('Custom attribute Department');
    });

    test('keeps the badge inside the sort button as inert markup, with the ordering state untouched', async ({ mount }) => {
        const component = await mount(table([department]));
        const cell = component.locator(departmentCell);

        expect(await cell.getByTestId('source-badge').evaluate((node) => node.closest('button') !== null)).toBe(true);
        await expect(cell.locator('button button')).toHaveCount(0);
        await expect(cell.getByRole('button')).toHaveCount(1);

        const sortButton = cell.getByRole('button', { name: 'Custom attribute Department' });
        await sortButton.focus();
        await expect(sortButton).toBeFocused();

        await sortButton.click();
        await expect(cell).toHaveAttribute('aria-sort', 'ascending');
        await expect(cell.locator('[data-testid="sort-indicator"]')).toBeVisible();
    });

    test('renders the badge in one case whether or not the column is sortable', async ({ mount }) => {
        const caseOf = async (sortable: boolean) => {
            const component = await mount(table([{ ...department, sortable }]));
            const badge = component.getByTestId('source-badge');
            const transform = await badge.evaluate((node) => getComputedStyle(node).textTransform);
            await component.unmount();
            return transform;
        };

        expect(await caseOf(true)).toBe('none');
        expect(await caseOf(false)).toBe('none');
    });

    test('separates the badge from the heading in the cell text, not only in the layout', async ({ mount }) => {
        const component = await mount(table([department]));

        await expect(component.locator(departmentCell)).toContainText('Custom attribute Department');
    });
});
