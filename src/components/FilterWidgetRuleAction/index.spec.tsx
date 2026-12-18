import { test, expect } from 'playwright/ct-test';
import { FilterWidgetRuleActionTestWrapper, type FilterWidgetRuleActionTestWrapperProps } from './FilterWidgetRuleActionTestWrapper';
import {
    complexAttrFieldDef,
    countFieldDef,
    createdAtDatetimeFieldDef,
    customAttrFieldDef,
    datesListFieldDef,
    defaultMockAvailableFilters,
    expiresAtFieldDef,
    groupsFieldDef,
    issuedOnDateFieldDef,
    issuedOnStringFieldDef,
    makeSearchFieldList,
    modeFieldDef,
    priorityEnumsHighOnly,
    priorityEnumsOverride,
    priorityListFieldDef,
    priorityStringFieldDef,
    tagsFieldDef,
    tagsFieldTwoValuesDef,
    updatedAtFieldDef,
} from './FilterWidgetRuleActionTestData';
import { AttributeContentType, FilterFieldSource } from 'types/openapi';
import type { SearchFieldListModel } from 'types/certificate';
import type { ExecutionItemModel } from 'types/rules';
import { EntityType } from 'ducks/filters';

/** Open group select and choose option by label (e.g. 'Meta'). */
async function selectFieldSource(page: import('@playwright/test').Page, optionLabel: string) {
    await page.getByTestId('select-group-trigger').click();
    await page.getByRole('option', { name: optionLabel, exact: true }).click();
}

async function selectFieldSourceMeta(page: import('@playwright/test').Page) {
    await selectFieldSource(page, 'Meta');
}

/** Open field select and choose option by label. */
async function selectFieldOption(page: import('@playwright/test').Page, optionLabel: string) {
    await page.getByTestId('select-field-trigger').click();
    await page.getByRole('option', { name: optionLabel, exact: true }).click();
}

/** Focus then fill the filter value input. */
async function fillFilterValue(page: import('@playwright/test').Page, text: string) {
    const input = page.getByPlaceholder('Enter filter value');
    await input.focus();
    await input.fill(text);
}

/**
 * Open value select dropdown and pick an option by label.
 * `nativeValue` is unused in the Radix-based Select but kept for call-site compatibility.
 */
async function selectValueOption(page: import('@playwright/test').Page, optionLabel: string, _nativeValue?: string) {
    await page.getByTestId('select-value-trigger').click();
    await page.getByRole('option', { name: optionLabel, exact: true }).click();
}

/** Click a badge by its label text, then assert Update mode and expected select values. */
async function clickBadgeAndVerifyEditMode(
    page: import('@playwright/test').Page,
    badgeLabel: string,
    expectedGroup: string,
    expectedField: string,
) {
    await page.getByText(`'${badgeLabel}'`).click();
    await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeVisible();
    await expect(page.getByTestId('select-group-input')).toHaveValue(expectedGroup);
    await expect(page.getByTestId('select-field-input')).toHaveValue(expectedField);
}

/** Get selected option values from the hidden native value <select> mirror. */
async function getSelectedNativeValues(page: import('@playwright/test').Page): Promise<string[]> {
    return page
        .getByTestId('select-value-input')
        .evaluate((el: HTMLSelectElement) => Array.from(el.selectedOptions).map((opt) => opt.value));
}

/** Add a string action via UI: select a Meta source, pick a field, fill value, click Add. */
async function addStringAction(page: import('@playwright/test').Page, fieldLabel: string, value: string) {
    await selectFieldSourceMeta(page);
    await selectFieldOption(page, fieldLabel);
    await fillFilterValue(page, value);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
}

type MountFn = (jsx: any) => Promise<any>;

interface ActionsCapture {
    current: unknown[];
}

async function mountWithActions(
    mount: MountFn,
    extraProps: Omit<FilterWidgetRuleActionTestWrapperProps, 'onActionsUpdate'> = {},
): Promise<ActionsCapture> {
    const capture: ActionsCapture = { current: [] };
    await mount(
        <FilterWidgetRuleActionTestWrapper
            {...extraProps}
            onActionsUpdate={(actions) => {
                capture.current = actions;
            }}
        />,
    );
    return capture;
}

async function mountWithExecution(
    mount: MountFn,
    opts: {
        source: FilterFieldSource;
        fieldIdentifier: string;
        data: unknown;
        fieldDef?: Record<string, unknown>;
        extraProps?: Omit<FilterWidgetRuleActionTestWrapperProps, 'availableFilters' | 'ExecutionsList'>;
    },
): Promise<void> {
    const { source, fieldIdentifier, data, fieldDef, extraProps } = opts;
    const availableFilters = fieldDef ? makeSearchFieldList(source, [fieldDef]) : undefined;
    const execution = { fieldSource: source, fieldIdentifier, data } as ExecutionItemModel;
    await mount(
        <FilterWidgetRuleActionTestWrapper
            {...(availableFilters ? { availableFilters } : {})}
            {...extraProps}
            ExecutionsList={[execution]}
        />,
    );
}

async function clickBadgeAndExpectUpdate(page: import('@playwright/test').Page, badgeLabel: string) {
    await page.getByText(`'${badgeLabel}'`).click();
    await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeVisible();
}

function firstAction(actions: unknown[]): Record<string, any> {
    return (actions as Record<string, any>[])[0];
}

async function selectTargetAndEnterMapped(page: import('@playwright/test').Page, targetFieldLabel = 'TargetStr') {
    await selectFieldSource(page, 'Custom');
    await selectFieldOption(page, targetFieldLabel);
    await page.getByLabel('Mapped from attribute').click();
}

async function pickSourceFieldSource(page: import('@playwright/test').Page, optionLabel: string) {
    await page.getByTestId('select-sourceGroup-trigger').click();
    await page.getByRole('option', { name: optionLabel, exact: true }).click();
}

async function pickSourceField(page: import('@playwright/test').Page, optionLabel: string) {
    await page.getByTestId('select-sourceField-trigger').click();
    await page.getByRole('option', { name: optionLabel, exact: true }).click();
}

function buildMappedItem(overrides: Partial<ExecutionItemModel> = {}): ExecutionItemModel {
    return {
        fieldSource: FilterFieldSource.Custom,
        fieldIdentifier: 'targetStr|STRING',
        sourceFieldSource: FilterFieldSource.Data,
        sourceFieldIdentifier: 'sourceStr|STRING',
        ...overrides,
    };
}

/** A Mode action holding alpha and beta beside a Custom Attr action holding r1 and r2. */
const mountWithTwoListActions = (mount: Parameters<typeof mountWithActions>[0]) =>
    mountWithActions(mount, {
        availableFilters: [
            ...makeSearchFieldList(FilterFieldSource.Meta, [{ ...modeFieldDef, multiValue: true, value: ['alpha', 'beta', 'gamma'] }]),
            ...makeSearchFieldList(FilterFieldSource.Custom, [{ ...customAttrFieldDef, multiValue: true }]),
        ],
        ExecutionsList: [
            { fieldSource: FilterFieldSource.Meta, fieldIdentifier: 'mode', data: ['alpha', 'beta'] },
            { fieldSource: FilterFieldSource.Custom, fieldIdentifier: 'customAttr', data: ['r1', 'r2'] },
        ],
    });

test.describe('FilterWidgetRuleAction', () => {
    test('renders Widget with title and Field Source / Field / Value controls', async ({ mount, page }) => {
        await mount(<FilterWidgetRuleActionTestWrapper title="Rule actions" />);
        await expect(page.getByText('Rule actions')).toBeVisible({ timeout: 10000 });
        await expect(page.getByTestId('select-group')).toBeVisible();
        await expect(page.getByTestId('select-field')).toBeVisible();
        await expect(page.getByPlaceholder('Enter filter value')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeVisible();
    });

    test('Add button is disabled when nothing selected', async ({ mount, page }) => {
        await mount(<FilterWidgetRuleActionTestWrapper />);
        await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
    });

    test('selecting Field Source enables Field dropdown and shows options', async ({ mount, page }) => {
        await mount(<FilterWidgetRuleActionTestWrapper />);
        await selectFieldSourceMeta(page);
        await expect(page.getByTestId('select-field')).toBeEnabled();
        await selectFieldOption(page, 'Status');
        await expect(page.getByPlaceholder('Enter filter value')).toBeVisible();
    });

    test('selecting Field Source and Field enables value input and Add', async ({ mount, page }) => {
        await mount(<FilterWidgetRuleActionTestWrapper />);
        await selectFieldSourceMeta(page);
        await selectFieldOption(page, 'Status');
        await fillFilterValue(page, 'active');
        await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeEnabled();
    });

    test('value input accepts spaces typed via keyboard', async ({ mount, page }) => {
        await mount(<FilterWidgetRuleActionTestWrapper />);
        await selectFieldSourceMeta(page);
        await selectFieldOption(page, 'Status');
        const input = page.getByPlaceholder('Enter filter value');
        // The input is readOnly until focused (autofill guard); typing must wait for the
        // focus handler's re-render or early keystrokes are dropped.
        await input.click();
        await expect(input).toBeEditable();
        await page.keyboard.type('hello world');
        await expect(input).toHaveValue('hello world');
    });

    test('Add creates a badge and calls onActionsUpdate', async ({ mount, page }) => {
        const actions = await mountWithActions(mount);
        await addStringAction(page, 'Status', 'active');

        await expect(page.getByText("'Status'")).toBeVisible();
        await expect(page.getByText('active')).toBeVisible();
        expect(actions.current).toHaveLength(1);
        expect(firstAction(actions.current)).toMatchObject({ fieldSource: 'meta', fieldIdentifier: 'status', data: 'active' });
    });

    test('Boolean field shows True/False select', async ({ mount, page }) => {
        await mount(<FilterWidgetRuleActionTestWrapper />);
        await selectFieldSourceMeta(page);
        await selectFieldOption(page, 'Enabled');
        await expect(page.getByTestId('select-value')).toBeVisible();
        await page.getByTestId('select-value-trigger').click();
        await expect(page.getByRole('option', { name: 'True', exact: true })).toBeVisible();
        await expect(page.getByRole('option', { name: 'False', exact: true })).toBeVisible();
    });

    test('List field shows object value selector', async ({ mount, page }) => {
        await mount(<FilterWidgetRuleActionTestWrapper />);
        await selectFieldSourceMeta(page);
        await selectFieldOption(page, 'Kind');
        await expect(page.getByTestId('select-value')).toBeVisible();
    });

    test('clicking badge selects filter and shows Update button', async ({ mount, page }) => {
        await mount(<FilterWidgetRuleActionTestWrapper onActionsUpdate={() => {}} />);
        await addStringAction(page, 'Status', 'active');

        await expect(page.getByRole('button', { name: 'Update', exact: true })).not.toBeVisible();
        await page.getByText("'Status'").click();
        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeVisible();
    });

    test('editing selected badge and Update calls onActionsUpdate', async ({ mount, page }) => {
        const actions = await mountWithActions(mount);
        await addStringAction(page, 'Status', 'draft');

        await page.getByText("'Status'").click();
        await fillFilterValue(page, 'published');
        await page.getByRole('button', { name: 'Update', exact: true }).click();

        expect(actions.current).toHaveLength(1);
        const action = firstAction(actions.current);
        expect(action.data).toBe('published');
        expect(action.fieldIdentifier === 'status' || action.fieldIdentifier?.value === 'status').toBe(true);
    });

    test('remove badge via × removes action and calls onActionsUpdate', async ({ mount, page }) => {
        const actions = await mountWithActions(mount);
        await addStringAction(page, 'Status', 'x');

        await expect(page.getByText("'Status'")).toBeVisible();
        await page.getByText('×').click();
        await expect(page.getByText("'Status'")).not.toBeVisible();
        expect(actions.current).toHaveLength(0);
    });

    for (const key of ['Enter', 'Space'] as const) {
        test(`remove badge via keyboard ${key} triggers remove`, async ({ mount, page }) => {
            const actions = await mountWithActions(mount);
            await addStringAction(page, 'Status', key);

            await page.getByText('×').focus();
            await page.keyboard.press(key);
            await expect(page.getByText("'Status'")).not.toBeVisible();
            expect(actions.current).toHaveLength(0);
        });
    }

    test('disableBadgeRemove hides remove control in badge', async ({ mount, page }) => {
        await mount(<FilterWidgetRuleActionTestWrapper disableBadgeRemove onActionsUpdate={() => {}} />);
        await addStringAction(page, 'Status', 'z');

        await expect(page.getByText("'Status'")).toBeVisible();
        await expect(page.getByText('×')).not.toBeVisible();
    });

    test('busyBadges hides badge content', async ({ mount, page }) => {
        await mount(<FilterWidgetRuleActionTestWrapper busyBadges onActionsUpdate={() => {}} />);
        await addStringAction(page, 'Status', 'busy');

        const badge = page.getByTestId('badge').first();
        await expect(badge).toBeVisible();
        await expect(badge.getByText("'Status'")).not.toBeVisible();
    });

    test('ExecutionsList syncs actions into badges', async ({ mount, page }) => {
        await mountWithExecution(mount, { source: FilterFieldSource.Meta, fieldIdentifier: 'status', data: 'synced' });
        await expect(page.getByText("'Status'")).toBeVisible();
        await expect(page.getByText('synced')).toBeVisible();
    });

    test('clicking existing execution item badge hydrates Field and Value inputs', async ({ mount, page }) => {
        await mountWithExecution(mount, { source: FilterFieldSource.Meta, fieldIdentifier: 'status', data: 'synced' });
        await clickBadgeAndVerifyEditMode(page, 'Status', 'meta', 'status');
        await expect(page.getByPlaceholder('Enter filter value')).toHaveValue('synced');
    });

    test('clicking existing select execution item hydrates selected option', async ({ mount, page }) => {
        await mountWithExecution(mount, { source: FilterFieldSource.Meta, fieldIdentifier: 'kind', data: 'k2' });
        await clickBadgeAndVerifyEditMode(page, 'Kind', 'meta', 'kind');
        await expect(page.getByTestId('select-value-input')).toHaveValue('k2');
    });

    test('edit mode keeps current selected option in value dropdown', async ({ mount, page }) => {
        await mountWithExecution(mount, { source: FilterFieldSource.Meta, fieldIdentifier: 'kind', data: 'k2' });
        await page.getByText("'Kind'").click();
        await expect(page.getByTestId('select-value-input')).toHaveValue('k2');

        await page.getByTestId('select-value-trigger').click();
        await expect(page.getByRole('option', { name: 'Kind Two', exact: true })).toBeVisible();
    });

    test('clicking existing select execution item hydrates from object data', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Meta,
            fieldIdentifier: 'kind',
            data: { uuid: 'k1', name: 'Kind One' },
        });
        await clickBadgeAndVerifyEditMode(page, 'Kind', 'meta', 'kind');
        await expect(page.getByTestId('select-value-input')).toHaveValue('k1');
    });

    test('multi value field hydrates on first click even when execution data has a single string', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Property,
            fieldDef: groupsFieldDef,
            fieldIdentifier: 'groups',
            data: 'g1',
        });

        await clickBadgeAndExpectUpdate(page, 'Groups');
        await expect(page.getByTestId('select-group-input')).toHaveValue('property');
        await expect(page.getByTestId('select-field-input')).toHaveValue('groups');

        const selectedValues = await getSelectedNativeValues(page);
        expect(selectedValues).toContain('g1');
    });

    test('custom attribute option with reference/data hydrates selected value', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Custom,
            fieldDef: customAttrFieldDef,
            fieldIdentifier: 'customAttr',
            data: { name: 'Option One' },
        });
        await clickBadgeAndVerifyEditMode(page, 'Custom Attr', 'custom', 'customAttr');
        await expect(page.getByTestId('select-value-input')).toHaveValue('r1');
    });

    test('boolean execution item hydrates value when backend sends string', async ({ mount, page }) => {
        await mountWithExecution(mount, { source: FilterFieldSource.Meta, fieldIdentifier: 'enabled', data: 'FALSE' });
        await clickBadgeAndVerifyEditMode(page, 'Enabled', 'meta', 'enabled');
        await expect(page.getByTestId('select-value-input')).toHaveValue('false');
    });

    test('boolean selector allows selecting false and persists boolean false on Add', async ({ mount, page }) => {
        const actions = await mountWithActions(mount);

        await selectFieldSourceMeta(page);
        await selectFieldOption(page, 'Enabled');
        await selectValueOption(page, 'False', 'false');

        await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeEnabled();
        await page.getByRole('button', { name: 'Add', exact: true }).click();

        expect(actions.current).toHaveLength(1);
        expect(firstAction(actions.current)).toMatchObject({ fieldSource: 'meta', fieldIdentifier: 'enabled', data: false });
    });

    test('date list execution item hydrates multi values and update maps them to UTC strings', async ({ mount, page }) => {
        const actions = await mountWithActions(mount, {
            availableFilters: makeSearchFieldList(FilterFieldSource.Meta, [expiresAtFieldDef]),
            ExecutionsList: [{ fieldSource: FilterFieldSource.Meta, fieldIdentifier: 'expiresAt', data: ['2026-03-01T10:00:00Z'] }],
        });

        await clickBadgeAndExpectUpdate(page, 'Expires At');

        const selectedValues = await getSelectedNativeValues(page);
        expect(selectedValues).toContain('2026-03-01T10:00:00Z');

        await page.getByRole('button', { name: 'Update', exact: true }).click();
        expect(actions.current).toHaveLength(1);
        expect(Array.isArray(firstAction(actions.current).data)).toBe(true);
        expect(firstAction(actions.current).data[0]).toContain('2026-03-01T10:00:00');
    });

    test('date list execution item with plain-date data pre-selects matching ISO option', async ({ mount, page }) => {
        const actions = await mountWithActions(mount, {
            availableFilters: makeSearchFieldList(FilterFieldSource.Custom, [datesListFieldDef]),
            ExecutionsList: [{ fieldSource: FilterFieldSource.Custom, fieldIdentifier: 'customDates', data: ['2026-03-29'] }],
        });

        await clickBadgeAndExpectUpdate(page, 'Custom Dates');

        const selectedValues = await getSelectedNativeValues(page);
        expect(selectedValues).toContain('2026-03-29T00:00:00Z');

        await page.getByRole('button', { name: 'Update', exact: true }).click();
        expect(Array.isArray(firstAction(actions.current).data)).toBe(true);
        expect(firstAction(actions.current).data[0]).toBe('2026-03-29');
    });

    test('date list scalar execution item wraps value for multi-select and pre-selects', async ({ mount, page }) => {
        await mountWithActions(mount, {
            availableFilters: makeSearchFieldList(FilterFieldSource.Custom, [datesListFieldDef]),
            ExecutionsList: [{ fieldSource: FilterFieldSource.Custom, fieldIdentifier: 'customDates', data: '2026-03-29' }],
        });

        await clickBadgeAndExpectUpdate(page, 'Custom Dates');

        const selectedValues = await getSelectedNativeValues(page);
        expect(selectedValues).toContain('2026-03-29T00:00:00Z');
    });

    test('date scalar execution item hydrates formatted date input and keeps update enabled', async ({ mount, page }) => {
        const actions = await mountWithActions(mount, {
            availableFilters: makeSearchFieldList(FilterFieldSource.Meta, [issuedOnDateFieldDef]),
            ExecutionsList: [{ fieldSource: FilterFieldSource.Meta, fieldIdentifier: 'issuedOn', data: '2026-03-03T00:00:00Z' }],
        });

        await clickBadgeAndExpectUpdate(page, 'Issued On');
        await expect(page.locator('#valueSelect')).toHaveValue(/2026/);

        await page.getByRole('button', { name: 'Update', exact: true }).click();
        expect(actions.current).toHaveLength(1);
        expect(Array.isArray(firstAction(actions.current).data)).toBe(true);
    });

    test('string options list keeps selected primitive value in edit mode', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Meta,
            fieldDef: modeFieldDef,
            fieldIdentifier: 'mode',
            data: 'beta',
        });
        await page.getByText("'Mode'").click();
        await expect(page.getByTestId('select-value-input')).toHaveValue('beta');
    });

    test('object execution data with nested value.data.uuid hydrates single select value', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Custom,
            fieldDef: complexAttrFieldDef,
            fieldIdentifier: 'complexAttr',
            data: { value: { data: { uuid: 'cx2', name: 'Complex Two' } } },
        });
        await clickBadgeAndVerifyEditMode(page, 'Complex Attr', 'custom', 'complexAttr');
        await expect(page.getByTestId('select-value-input')).toHaveValue('cx2');
    });

    test('clearing Field Source clears Field and Value', async ({ mount, page }) => {
        await mount(<FilterWidgetRuleActionTestWrapper />);
        await selectFieldSourceMeta(page);
        await selectFieldOption(page, 'Status');
        await fillFilterValue(page, 'clear');
        await page.getByTestId('select-group-clear').click();
        await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
    });

    test('single non-array datetime in list-type field hydrates label/value pair', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Meta,
            fieldDef: createdAtDatetimeFieldDef,
            fieldIdentifier: 'createdAt',
            data: '2026-04-01T08:00:00Z',
        });
        await clickBadgeAndExpectUpdate(page, 'Created At');
    });

    test('selecting a value from single-select list and adding it calls onActionsUpdate', async ({ mount, page }) => {
        const actions = await mountWithActions(mount);

        await selectFieldSourceMeta(page);
        await selectFieldOption(page, 'Kind');
        await selectValueOption(page, 'Kind One', 'k1');

        await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeEnabled();
        await page.getByRole('button', { name: 'Add', exact: true }).click();

        expect(actions.current).toHaveLength(1);
        expect(firstAction(actions.current)).toMatchObject({ fieldSource: 'meta', fieldIdentifier: 'kind' });
    });

    test('selecting values in multi-select list and adding calls onActionsUpdate', async ({ mount, page }) => {
        const actions = await mountWithActions(mount, {
            availableFilters: makeSearchFieldList(FilterFieldSource.Property, [groupsFieldDef]),
        });

        await selectFieldSource(page, 'Property');
        await selectFieldOption(page, 'Groups');
        await selectValueOption(page, 'Group One', 'g1');

        await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeEnabled();
        await page.getByRole('button', { name: 'Add', exact: true }).click();

        expect(actions.current).toHaveLength(1);
        expect(firstAction(actions.current).fieldIdentifier).toBe('groups');
    });

    test('toggling selected badge deselects it and resets to Add', async ({ mount, page }) => {
        await mountWithExecution(mount, { source: FilterFieldSource.Meta, fieldIdentifier: 'status', data: 'val' });
        await clickBadgeAndExpectUpdate(page, 'Status');

        await page.getByText("'Status'").click();
        await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeVisible();
    });

    test('ExecutionsList with non-multiValue array data unwraps to single value', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Meta,
            fieldDef: { ...defaultMockAvailableFilters[0].searchFieldData![2], multiValue: false },
            fieldIdentifier: 'kind',
            data: [{ uuid: 'k1', name: 'Kind One' }],
        });
        await clickBadgeAndExpectUpdate(page, 'Kind');
        await expect(page.getByTestId('select-value-input')).toHaveValue('k1');
    });

    test('badge displays platformEnum label when field has platformEnum', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Meta,
            fieldDef: priorityListFieldDef,
            fieldIdentifier: 'priority',
            data: 'high',
            extraProps: { platformEnumsOverride: priorityEnumsOverride },
        });
        await expect(page.getByText('High Priority')).toBeVisible();
    });

    test('number field execution item hydrates value and renders number input', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Meta,
            fieldDef: countFieldDef,
            fieldIdentifier: 'count',
            data: 42,
        });
        await clickBadgeAndExpectUpdate(page, 'Count');
        await expect(page.locator('#valueSelect')).toHaveValue('42');
    });

    test('updating an existing list field execution item via Update button', async ({ mount, page }) => {
        const actions = await mountWithActions(mount, {
            ExecutionsList: [{ fieldSource: FilterFieldSource.Meta, fieldIdentifier: 'kind', data: 'k1' }],
        });
        await clickBadgeAndExpectUpdate(page, 'Kind');
        await expect(page.getByTestId('select-value-input')).toHaveValue('k1');

        await selectValueOption(page, 'Kind Two', 'k2');
        await page.getByRole('button', { name: 'Update', exact: true }).click();
        expect(actions.current).toHaveLength(1);
    });

    test('renders each value of a multi-value action as its own chip and removes one at a time', async ({ mount, page }) => {
        const updates: unknown[][] = [];
        await mountWithExecution(mount, {
            source: FilterFieldSource.Property,
            fieldDef: tagsFieldDef,
            fieldIdentifier: 'tags',
            data: [
                { uuid: 't1', name: 'Tag One' },
                { uuid: 't2', name: 'Tag Two' },
            ],
            extraProps: { onActionsUpdate: (actions) => updates.push(actions) },
        });
        const chips = page.getByTestId('filter-value-chip');
        await expect(chips).toHaveText(['Tag One', 'Tag Two']);
        await expect(page.locator('button button, button [tabindex]')).toHaveCount(0);

        await page.getByRole('button', { name: 'Remove Tag One from Tags', exact: true }).click();

        await expect(chips).toHaveText(['Tag Two']);
        await expect.poll(() => updates.length).toBeGreaterThan(0);
        const last = JSON.stringify(updates.at(-1));
        expect(last).not.toContain('t1');
        expect(last).toContain('t2');
    });

    test('emits the remaining identifiers when a value is removed from a saved string list', async ({ mount, page }) => {
        const updates: unknown[][] = [];
        await mountWithExecution(mount, {
            source: FilterFieldSource.Meta,
            fieldDef: { ...modeFieldDef, multiValue: true, value: ['alpha', 'beta', 'gamma'] },
            fieldIdentifier: 'mode',
            data: ['alpha', 'beta'],
            extraProps: { onActionsUpdate: (actions) => updates.push(actions) },
        });

        await page.getByRole('button', { name: 'Remove alpha from Mode', exact: true }).click();

        await expect.poll(() => updates.length).toBeGreaterThan(0);
        expect(firstAction(updates.at(-1)!).data).toEqual(['beta']);
    });

    test('keeps a saved multi-value custom action that holds one value as a removable chip', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Custom,
            fieldDef: { ...customAttrFieldDef, multiValue: true },
            fieldIdentifier: 'customAttr',
            data: 'r1',
        });

        await expect(page.getByTestId('filter-value-chip')).toHaveText(['Option One']);
        await expect(page.getByRole('button', { name: 'Remove Option One from Custom Attr', exact: true })).toBeVisible();
    });

    test('names the value of a saved one-value custom action in the editor', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Custom,
            fieldDef: { ...customAttrFieldDef, multiValue: true },
            fieldIdentifier: 'customAttr',
            data: 'r1',
        });

        await clickBadgeAndExpectUpdate(page, 'Custom Attr');

        await expect(page.getByRole('button', { name: 'Remove Option One', exact: true })).toBeVisible();
        await expect(page.getByText('[object Object]')).toHaveCount(0);
    });

    test('names a saved custom value by its identifier in the editor when its option has an empty name', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Custom,
            fieldDef: {
                ...customAttrFieldDef,
                multiValue: true,
                value: [
                    { reference: 'r1', name: '' },
                    { reference: 'r2', data: 'Option Two' },
                ],
            },
            fieldIdentifier: 'customAttr',
            data: 'r1',
        });

        await clickBadgeAndExpectUpdate(page, 'Custom Attr');

        await expect(page.getByRole('button', { name: 'Remove r1', exact: true })).toBeVisible();
        await expect(page.getByText('[object Object]')).toHaveCount(0);
    });

    test('names both values of a saved two-value custom action in the editor', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Custom,
            fieldDef: { ...customAttrFieldDef, multiValue: true },
            fieldIdentifier: 'customAttr',
            data: ['r1', 'r2'],
        });

        await clickBadgeAndExpectUpdate(page, 'Custom Attr');

        await expect(page.getByRole('button', { name: 'Remove Option One', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Remove Option Two', exact: true })).toBeVisible();
        await expect(page.getByText('[object Object]')).toHaveCount(0);
    });

    test('leaves a scalar on a multi-value property action as it is, since Core only collapses custom attributes', async ({
        mount,
        page,
    }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Property,
            fieldDef: groupsFieldDef,
            fieldIdentifier: 'groups',
            data: 'g1',
        });

        await expect(page.getByTestId('badge').filter({ hasText: 'Groups' })).toBeVisible();
        await expect(page.getByTestId('filter-value-chip')).toHaveCount(0);
    });

    test('emits the remaining references when a value is removed from a saved reference list', async ({ mount, page }) => {
        const updates: unknown[][] = [];
        await mountWithExecution(mount, {
            source: FilterFieldSource.Custom,
            fieldDef: { ...customAttrFieldDef, multiValue: true },
            fieldIdentifier: 'customAttr',
            data: ['r1', 'r2'],
            extraProps: { onActionsUpdate: (actions) => updates.push(actions) },
        });

        await expect(page.getByTestId('filter-value-chip')).toHaveText(['Option One', 'Option Two']);
        await page.getByRole('button', { name: 'Remove Option One from Custom Attr', exact: true }).click();

        await expect.poll(() => updates.length).toBeGreaterThan(0);
        expect(firstAction(updates.at(-1)!).data).toEqual(['r2']);
    });

    test('names a saved value by its identifier when its matched option carries no readable label', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Custom,
            fieldDef: {
                ...customAttrFieldDef,
                multiValue: true,
                value: [
                    { reference: 'r1', data: { code: 1 } },
                    { reference: 'r2', data: { code: 2 } },
                ],
            },
            fieldIdentifier: 'customAttr',
            data: ['r1', 'r2'],
        });

        await expect(page.getByTestId('filter-value-chip')).toHaveText(['r1', 'r2']);
        await expect(page.getByRole('button', { name: 'Remove r1 from Custom Attr', exact: true })).toBeVisible();
    });

    test('drops the action when its last value is removed, and keeps focus on the action list', async ({ mount, page }) => {
        const actions = await mountWithTwoListActions(mount);

        await page.getByRole('button', { name: 'Remove alpha from Mode', exact: true }).focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('button', { name: 'Remove beta from Mode', exact: true })).toBeFocused();
        await page.keyboard.press('Enter');

        await expect(page.getByTestId('badge').filter({ hasText: 'Mode' })).toHaveCount(0);
        await expect(page.getByRole('group', { name: 'Applied actions' })).toBeFocused();
        await expect.poll(() => actions.current.length).toBe(1);
        expect((actions.current as Record<string, unknown>[]).map((a) => a.fieldIdentifier)).toEqual(['customAttr']);
    });

    test('emits the identifiers of every other saved list action when a value is removed', async ({ mount, page }) => {
        const actions = await mountWithTwoListActions(mount);

        await page.getByRole('button', { name: 'Remove alpha from Mode', exact: true }).click();

        await expect.poll(() => actions.current.length).toBe(2);
        expect((actions.current as Record<string, unknown>[]).map((a) => a.data)).toEqual([['beta'], ['r1', 'r2']]);
    });

    test('offers no per-value removal on a read-only action badge', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Property,
            fieldDef: tagsFieldDef,
            fieldIdentifier: 'tags',
            data: [
                { uuid: 't1', name: 'Tag One' },
                { uuid: 't2', name: 'Tag Two' },
            ],
            extraProps: { disableBadgeRemove: true },
        });
        await expect(page.getByTestId('filter-value-chip')).toHaveText(['Tag One', 'Tag Two']);
        await expect(page.getByRole('button', { name: /^Remove Tag/ })).toHaveCount(0);
    });

    test('multi-value list execution item with array of objects hydrates as array', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Property,
            fieldDef: tagsFieldDef,
            fieldIdentifier: 'tags',
            data: [
                { uuid: 't1', name: 'Tag One' },
                { uuid: 't2', name: 'Tag Two' },
            ],
        });
        await clickBadgeAndExpectUpdate(page, 'Tags');

        const selectedValues = await getSelectedNativeValues(page);
        expect(selectedValues.length).toBeGreaterThanOrEqual(1);
    });

    test('badge with platformEnum falls back to string when enum entry missing', async ({ mount, page }) => {
        await mountWithExecution(mount, {
            source: FilterFieldSource.Meta,
            fieldDef: priorityStringFieldDef,
            fieldIdentifier: 'priority',
            data: 'unknown_value',
            extraProps: { platformEnumsOverride: priorityEnumsHighOnly },
        });
        await expect(page.getByText('unknown_value')).toBeVisible();
    });

    for (const scenario of [
        {
            title: 'datetime scalar data formats the date',
            fieldDef: updatedAtFieldDef,
            fieldIdentifier: 'updatedAt',
            data: '2026-05-15T14:30:00Z',
            label: 'Updated At',
        },
        {
            title: 'date scalar data formats as date',
            fieldDef: issuedOnStringFieldDef,
            fieldIdentifier: 'issuedOn',
            data: '2026-06-01',
            label: 'Issued On',
        },
    ]) {
        test(`badge with ${scenario.title}`, async ({ mount, page }) => {
            await mountWithExecution(mount, {
                source: FilterFieldSource.Meta,
                fieldDef: scenario.fieldDef,
                fieldIdentifier: scenario.fieldIdentifier,
                data: scenario.data,
            });
            await expect(page.getByText(`'${scenario.label}'`)).toBeVisible();
            await expect(page.getByText(/2026/)).toBeVisible();
        });
    }

    test('changing field clears value and disables Add', async ({ mount, page }) => {
        await mount(<FilterWidgetRuleActionTestWrapper />);
        await selectFieldSourceMeta(page);
        await selectFieldOption(page, 'Status');
        await fillFilterValue(page, 'test');
        await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeEnabled();

        await selectFieldOption(page, 'Enabled');
        await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
    });

    for (const key of ['Enter', 'Space'] as const) {
        test(`the selected badge's own button deselects it with ${key}`, async ({ mount, page }) => {
            await mount(<FilterWidgetRuleActionTestWrapper onActionsUpdate={() => {}} />);
            await addStringAction(page, 'Status', key);
            await page.getByText("'Status'").click();
            await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeVisible();
            await page.getByTestId('badge').filter({ hasText: 'Status' }).getByRole('button').first().focus();
            await page.keyboard.press(key);
            await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeVisible();
        });
    }

    for (const data of ['true', true] as const) {
        test(`boolean execution item hydrates true when backend sends ${typeof data} true`, async ({ mount, page }) => {
            await mountWithExecution(mount, { source: FilterFieldSource.Meta, fieldIdentifier: 'enabled', data });
            await clickBadgeAndVerifyEditMode(page, 'Enabled', 'meta', 'enabled');
            await expect(page.getByTestId('select-value-input')).toHaveValue('true');
        });
    }

    test('remove badge triggers uuid extraction for multi-value object array data', async ({ mount, page }) => {
        const actions = await mountWithActions(mount, {
            availableFilters: [...defaultMockAvailableFilters, ...makeSearchFieldList(FilterFieldSource.Property, [tagsFieldTwoValuesDef])],
            ExecutionsList: [
                { fieldSource: FilterFieldSource.Meta, fieldIdentifier: 'status', data: 'val' },
                { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'tags', data: [{ uuid: 't1', name: 'Tag One' }] as any },
            ],
        });

        const statusBadge = page.getByTestId('badge').filter({ hasText: 'Status' });
        await statusBadge.getByRole('button', { name: 'Remove filter' }).click();
        expect(actions.current).toHaveLength(1);
        expect(firstAction(actions.current).fieldIdentifier).toBe('tags');
        expect(firstAction(actions.current).data[0]).toBe('t1');
    });

    test('badge with object data shows name property', async ({ mount, page }) => {
        await mountWithExecution(mount, { source: FilterFieldSource.Meta, fieldIdentifier: 'kind', data: { name: 'Kind One' } });
        await expect(page.getByText('Kind One')).toBeVisible();
    });

    test.describe('Static / Mapped mode', () => {
        const buildTargetField = (id: string, label: string, type: string, contentType?: AttributeContentType) => ({
            fieldIdentifier: id,
            fieldLabel: label,
            type,
            ...(contentType ? { attributeContentType: contentType } : {}),
            conditions: [],
        });

        const customTargetFilters: SearchFieldListModel[] = [
            {
                filterFieldSource: FilterFieldSource.Custom,
                searchFieldData: [
                    buildTargetField('targetStr|STRING', 'TargetStr', 'string', AttributeContentType.String),
                    buildTargetField('targetDate|DATE', 'TargetDate', 'date', AttributeContentType.Date),
                ],
            } as any,
        ];

        const sourceFilters: SearchFieldListModel[] = [
            {
                filterFieldSource: FilterFieldSource.Data,
                searchFieldData: [
                    buildTargetField('sourceStr|STRING', 'SourceStr', 'string', AttributeContentType.String),
                    buildTargetField('sourceDate|DATE', 'SourceDate', 'date', AttributeContentType.Date),
                ],
            } as any,
            {
                filterFieldSource: FilterFieldSource.Property,
                searchFieldData: [buildTargetField('propStr', 'PropStr', 'string')],
            } as any,
        ];

        const baseMappedProps = {
            availableFilters: customTargetFilters,
            sourceEntity: EntityType.ACTIONS_SOURCE,
            sourceAvailableFilters: sourceFilters,
        };

        const filtersWithMetaAndCustom: SearchFieldListModel[] = [
            ...customTargetFilters,
            ...makeSearchFieldList(FilterFieldSource.Meta, [{ fieldIdentifier: 'metaField', fieldLabel: 'MetaField', type: 'string' }]),
        ];

        test('radio is hidden when sourceEntity is not provided', async ({ mount, page }) => {
            await mount(<FilterWidgetRuleActionTestWrapper availableFilters={customTargetFilters} />);
            await expect(page.getByLabel('Static value')).not.toBeVisible();
            await expect(page.getByLabel('Mapped from attribute')).not.toBeVisible();
        });

        test('radio appears only when target Field Source is CUSTOM', async ({ mount, page }) => {
            await mount(<FilterWidgetRuleActionTestWrapper {...baseMappedProps} availableFilters={filtersWithMetaAndCustom} />);

            await expect(page.getByLabel('Mapped from attribute')).not.toBeVisible();

            await selectFieldSource(page, 'Meta');
            await expect(page.getByLabel('Mapped from attribute')).not.toBeVisible();

            await selectFieldSource(page, 'Custom');
            await expect(page.getByLabel('Static value')).toBeVisible();
            await expect(page.getByLabel('Mapped from attribute')).toBeVisible();
        });

        test('switching to Mapped replaces Value with Source Field Source and Source Field selects', async ({ mount, page }) => {
            await mount(<FilterWidgetRuleActionTestWrapper {...baseMappedProps} />);
            await selectTargetAndEnterMapped(page);

            await expect(page.getByPlaceholder('Enter filter value')).not.toBeVisible();
            await expect(page.getByTestId('select-sourceGroup')).toBeVisible();
            await expect(page.getByTestId('select-sourceField')).toBeVisible();
        });

        test('source Field Source dropdown filters out PROPERTY', async ({ mount, page }) => {
            await mount(<FilterWidgetRuleActionTestWrapper {...baseMappedProps} />);
            await selectTargetAndEnterMapped(page);

            await page.getByTestId('select-sourceGroup-trigger').click();
            await expect(page.getByRole('option', { name: 'Data', exact: true })).toBeVisible();
            await expect(page.getByRole('option', { name: 'Property', exact: true })).not.toBeVisible();
        });

        test('source Field options are restricted to target content type', async ({ mount, page }) => {
            await mount(<FilterWidgetRuleActionTestWrapper {...baseMappedProps} />);
            // Target is DATE → only sourceDate must appear
            await selectTargetAndEnterMapped(page, 'TargetDate');
            await pickSourceFieldSource(page, 'Data');

            await page.getByTestId('select-sourceField-trigger').click();
            await expect(page.getByRole('option', { name: 'SourceDate', exact: true })).toBeVisible();
            await expect(page.getByRole('option', { name: 'SourceStr', exact: true })).not.toBeVisible();
        });

        test('Add disabled until both source fields picked', async ({ mount, page }) => {
            await mount(<FilterWidgetRuleActionTestWrapper {...baseMappedProps} />);
            const addBtn = page.getByRole('button', { name: 'Add', exact: true });

            await selectTargetAndEnterMapped(page);
            await expect(addBtn).toBeDisabled();

            await pickSourceFieldSource(page, 'Data');
            await expect(addBtn).toBeDisabled();

            await pickSourceField(page, 'SourceStr');
            await expect(addBtn).toBeEnabled();
        });

        test('Add emits ExecutionItem with source fields and without data', async ({ mount, page }) => {
            const capture = await mountWithActions(mount, baseMappedProps);

            await selectTargetAndEnterMapped(page);
            await pickSourceFieldSource(page, 'Data');
            await pickSourceField(page, 'SourceStr');
            await page.getByRole('button', { name: 'Add', exact: true }).click();

            expect(capture.current).toHaveLength(1);
            const item = firstAction(capture.current);
            expect(item).toMatchObject({
                fieldSource: 'custom',
                fieldIdentifier: 'targetStr|STRING',
                sourceFieldSource: 'data',
                sourceFieldIdentifier: 'sourceStr|STRING',
            });
            expect(item.data).toBeUndefined();
        });

        test('existing mapped execution hydrates radio into Mapped and populates source selects', async ({ mount, page }) => {
            await mount(<FilterWidgetRuleActionTestWrapper {...baseMappedProps} ExecutionsList={[buildMappedItem()]} />);

            await page.getByText("'TargetStr'").click();
            await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeVisible();
            await expect(page.getByLabel('Mapped from attribute')).toBeChecked();
            await expect(page.getByTestId('select-sourceGroup-input')).toHaveValue('data');
            await expect(page.getByTestId('select-sourceField-input')).toHaveValue('sourceStr|STRING');
        });

        test('badge for mapped item renders source attribute reference, not literal value', async ({ mount, page }) => {
            await mount(<FilterWidgetRuleActionTestWrapper {...baseMappedProps} ExecutionsList={[buildMappedItem()]} />);

            const badge = page.getByTestId('badge').first();
            await expect(badge).toContainText("'TargetStr'");
            await expect(badge).toContainText("'SourceStr'");
            await expect(badge).toContainText('Data');
        });

        test('switching target away from CUSTOM resets mapped mode back to static', async ({ mount, page }) => {
            await mount(<FilterWidgetRuleActionTestWrapper {...baseMappedProps} availableFilters={filtersWithMetaAndCustom} />);

            await selectTargetAndEnterMapped(page);
            await expect(page.getByTestId('select-sourceGroup')).toBeVisible();

            await page.getByTestId('select-group-clear').click();
            await selectFieldSource(page, 'Meta');

            await expect(page.getByLabel('Mapped from attribute')).not.toBeVisible();
            await expect(page.getByPlaceholder('Enter filter value')).toBeVisible();
        });

        test('round-trip: saved mapped item switched back to static drops source fields on Update', async ({ mount, page }) => {
            const capture = await mountWithActions(mount, { ...baseMappedProps, ExecutionsList: [buildMappedItem()] });

            // Enter edit mode for the saved mapped item.
            await page.getByText("'TargetStr'").click();
            await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeVisible();
            await expect(page.getByLabel('Mapped from attribute')).toBeChecked();

            // Switch back to Static and supply a literal value.
            await page.getByLabel('Static value').click();
            await expect(page.getByPlaceholder('Enter filter value')).toBeVisible();
            await fillFilterValue(page, 'literal-value');
            await page.getByRole('button', { name: 'Update', exact: true }).click();

            expect(capture.current).toHaveLength(1);
            const item = firstAction(capture.current);
            expect(item).toMatchObject({
                fieldSource: 'custom',
                fieldIdentifier: 'targetStr|STRING',
                data: 'literal-value',
            });
            expect(item.sourceFieldSource).toBeUndefined();
            expect(item.sourceFieldIdentifier).toBeUndefined();
        });
    });
});
