import { test, expect } from '../../../playwright/ct-test';
import FilterWidgetTestWrapper from './FilterWidgetTestWrapper';
import { EntityType } from 'ducks/filters';
import { FilterConditionOperator, FilterFieldSource, FilterFieldType } from 'types/openapi';
import type { SearchFieldListModel, SearchFilterModel } from 'types/certificate';

const listConditions = [
    FilterConditionOperator.Equals,
    FilterConditionOperator.NotEquals,
    FilterConditionOperator.Empty,
    FilterConditionOperator.NotEmpty,
];

const keySizeAsTypedInput: SearchFieldListModel[] = [
    {
        filterFieldSource: FilterFieldSource.Meta,
        searchFieldData: [
            {
                fieldIdentifier: 'KEY_SIZE',
                fieldLabel: 'Key Size',
                type: FilterFieldType.Number,
                conditions: listConditions,
                multiValue: false,
            },
            {
                fieldIdentifier: 'SIGNATURE_ALGORITHM',
                fieldLabel: 'Signature Algorithm',
                type: FilterFieldType.String,
                conditions: listConditions,
                multiValue: false,
            },
        ],
    },
];

const groupAsTypedInput: SearchFieldListModel[] = [
    {
        filterFieldSource: FilterFieldSource.Meta,
        searchFieldData: [
            {
                fieldIdentifier: 'GROUP_NAME',
                fieldLabel: 'Group',
                type: FilterFieldType.String,
                conditions: [
                    ...listConditions,
                    FilterConditionOperator.CountEqual,
                    FilterConditionOperator.CountNotEqual,
                    FilterConditionOperator.CountGreaterThan,
                    FilterConditionOperator.CountLessThan,
                ],
                multiValue: false,
            },
        ],
    },
];

const keySizeAsMultiSelect: SearchFieldListModel[] = [
    {
        filterFieldSource: FilterFieldSource.Meta,
        searchFieldData: [
            {
                fieldIdentifier: 'KEY_SIZE',
                fieldLabel: 'Key Size',
                type: FilterFieldType.List,
                conditions: listConditions,
                multiValue: true,
                value: [2048, 4096],
            },
        ],
    },
];

const auditResourceName: SearchFieldListModel[] = [
    {
        filterFieldSource: FilterFieldSource.Meta,
        searchFieldData: [
            {
                fieldIdentifier: 'AUDIT_LOG_RESOURCE_NAME',
                fieldLabel: 'Resource Name',
                type: FilterFieldType.String,
                conditions: listConditions,
                multiValue: false,
            },
        ],
    },
];

function keySizeFilter(value: SearchFilterModel['value']): SearchFilterModel {
    return { fieldSource: FilterFieldSource.Meta, fieldIdentifier: 'KEY_SIZE', condition: FilterConditionOperator.Equals, value };
}

async function chooseSelectOption(page: import('@playwright/test').Page, triggerTestId: string, optionLabel: string) {
    await page.getByTestId(triggerTestId).click();
    await page.getByRole('option', { name: optionLabel, exact: true }).click();
}

async function chooseGroupMeta(page: import('@playwright/test').Page) {
    await chooseSelectOption(page, 'select-group-trigger', 'Meta');
}

async function chooseField(page: import('@playwright/test').Page, label: string, _value: string) {
    await chooseSelectOption(page, 'select-field-trigger', label);
}

async function chooseCondition(page: import('@playwright/test').Page, label: string, _value: string) {
    await chooseSelectOption(page, 'select-conditions-trigger', label);
}

async function fillEditableInput(page: import('@playwright/test').Page, placeholder: string, value: string) {
    const input = page.getByPlaceholder(placeholder);
    await input.focus();
    await input.fill(value);
}

async function configureMetaFilter(
    page: import('@playwright/test').Page,
    fieldLabel: string,
    fieldValue: string,
    conditionLabel: string,
    conditionValue: string,
) {
    await chooseGroupMeta(page);
    await chooseField(page, fieldLabel, fieldValue);
    await chooseCondition(page, conditionLabel, conditionValue);
}

test.describe('FilterWidget', () => {
    test('renders controls and Apply disabled by default', async ({ mount, page }) => {
        await mount(<FilterWidgetTestWrapper title="Filter widget" />);
        await expect(page.getByText('Filter widget')).toBeVisible();
        await expect(page.getByTestId('select-group')).toBeVisible();
        await expect(page.getByTestId('select-field')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeDisabled();
    });

    test('adds text filter and shows badge content', async ({ mount, page }) => {
        let updated: any[] = [];
        await mount(
            <FilterWidgetTestWrapper
                onFilterUpdate={(filters) => {
                    updated = filters;
                }}
            />,
        );
        await configureMetaFilter(page, 'Status', 'status', 'Contains', FilterConditionOperator.Contains);
        await fillEditableInput(page, 'Enter filter value', 'active');
        await page.getByRole('button', { name: 'Apply', exact: true }).click();

        const firstBadge = page.getByTestId('badge').first();
        await expect(firstBadge).toContainText("'Status'");
        await expect(firstBadge).toContainText('Contains');
        expect(updated).toHaveLength(1);
        expect(updated[0]).toMatchObject({
            fieldSource: FilterFieldSource.Meta,
            fieldIdentifier: 'status',
            condition: FilterConditionOperator.Contains,
            value: 'active',
        });
    });

    test('duplicate filter combination is not added second time', async ({ mount, page }) => {
        await mount(<FilterWidgetTestWrapper onFilterUpdate={() => {}} />);
        await configureMetaFilter(page, 'Status', 'status', 'Contains', FilterConditionOperator.Contains);
        await fillEditableInput(page, 'Enter filter value', 'one');
        await page.getByRole('button', { name: 'Apply', exact: true }).click();

        await configureMetaFilter(page, 'Status', 'status', 'Contains', FilterConditionOperator.Contains);
        await fillEditableInput(page, 'Enter filter value', 'two');
        await page.getByRole('button', { name: 'Apply', exact: true }).click();

        await expect(page.getByTestId('badge')).toHaveCount(1);
    });

    test('selecting badge enters update mode and can update value', async ({ mount, page }) => {
        let updated: any[] = [];
        await mount(
            <FilterWidgetTestWrapper
                onFilterUpdate={(filters) => {
                    updated = filters;
                }}
            />,
        );
        await configureMetaFilter(page, 'Status', 'status', 'Contains', FilterConditionOperator.Contains);
        await fillEditableInput(page, 'Enter filter value', 'old');
        await page.getByRole('button', { name: 'Apply', exact: true }).click();

        await page.getByText("'Status'").click();
        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeVisible();
        await fillEditableInput(page, 'Enter filter value', 'new');
        await page.getByRole('button', { name: 'Update', exact: true }).click();
        expect(updated[0]?.value).toBe('new');
    });

    test('empty condition can be added without value', async ({ mount, page }) => {
        await mount(<FilterWidgetTestWrapper onFilterUpdate={() => {}} />);
        await configureMetaFilter(page, 'Custom Date', 'customDate', 'Empty', FilterConditionOperator.Empty);
        await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeEnabled();
        await page.getByRole('button', { name: 'Apply', exact: true }).click();
        await expect(page.getByText("'Custom Date'")).toBeVisible();
    });

    test('regex validation disables add and shows error', async ({ mount, page }) => {
        await mount(<FilterWidgetTestWrapper />);
        await configureMetaFilter(page, 'Status', 'status', 'Matches', FilterConditionOperator.Matches);
        await fillEditableInput(page, 'Enter regex value', '(');
        await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeDisabled();
        await expect(page.locator('p.text-danger')).toBeVisible();
    });

    test('interval condition renders duration input helper', async ({ mount, page }) => {
        await mount(<FilterWidgetTestWrapper />);
        await configureMetaFilter(page, 'Created', 'created', 'In past', FilterConditionOperator.InPast);
        await expect(page.getByPlaceholder('eg. 2d 30m')).toBeVisible();
    });

    test('count condition uses numeric input and blocks non-digit typing', async ({ mount, page }) => {
        await mount(<FilterWidgetTestWrapper />);
        await configureMetaFilter(page, 'Items Count', 'itemsCount', 'Count equal', FilterConditionOperator.CountEqual);
        const valueInput = page.locator('#valueSelect');
        await valueInput.evaluate((element) => {
            (element as HTMLInputElement).removeAttribute('readonly');
        });
        await valueInput.focus();
        await valueInput.fill('12');
        await expect(valueInput).toHaveValue('12');
        await valueInput.press('x');
        await expect
            .poll(async () => {
                const current = await valueInput.inputValue();
                return current.includes('x');
            })
            .toBe(false);
    });

    test('remove badge deletes selected filter', async ({ mount, page }) => {
        let updated: any[] = [];
        await mount(
            <FilterWidgetTestWrapper
                onFilterUpdate={(filters) => {
                    updated = filters;
                }}
            />,
        );
        await configureMetaFilter(page, 'Status', 'status', 'Contains', FilterConditionOperator.Contains);
        await fillEditableInput(page, 'Enter filter value', 'x');
        await page.getByRole('button', { name: 'Apply', exact: true }).click();
        await expect(page.getByText("'Status'")).toBeVisible();
        await page.getByTestId('badge').first().getByRole('button', { name: 'Remove badge' }).click();
        await expect.poll(() => updated.length).toBe(0);
    });

    for (const { kind, fieldLabel, fieldValue, optionLabel } of [
        { kind: 'list', fieldLabel: 'Severity', fieldValue: 'severity', optionLabel: 'High' },
        { kind: 'boolean', fieldLabel: 'Enabled', fieldValue: 'enabled', optionLabel: 'True' },
    ]) {
        test(`${kind} field renders a value select and applies the chosen option`, async ({ mount, page }) => {
            await mount(<FilterWidgetTestWrapper />);
            await configureMetaFilter(page, fieldLabel, fieldValue, 'Equals', FilterConditionOperator.Equals);
            await expect(page.getByTestId('select-valueSelect')).toBeVisible();
            await chooseSelectOption(page, 'select-valueSelect-trigger', optionLabel);
            await page.getByRole('button', { name: 'Apply', exact: true }).click();
            await expect(page.getByText(`'${fieldLabel}'`)).toBeVisible();
        });
    }

    test('clicking preloaded badges hydrates edit state for mixed value types', async ({ mount, page }) => {
        await mount(
            <FilterWidgetTestWrapper
                initialCurrentFilters={[
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'customDate',
                        condition: FilterConditionOperator.Equals,
                        value: '2024-01-01',
                    },
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'expires',
                        condition: FilterConditionOperator.InNext,
                        value: 'P2D',
                    },
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'expires',
                        condition: FilterConditionOperator.Equals,
                        value: '2024-05-01T10:20:30Z',
                    },
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'enabled',
                        condition: FilterConditionOperator.Equals,
                        value: true,
                    },
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'severity',
                        condition: FilterConditionOperator.Equals,
                        value: 'high',
                    },
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'owners',
                        condition: FilterConditionOperator.Equals,
                        value: ['u1', { name: 'Alice' }] as any,
                    },
                ]}
            />,
        );

        const badges = page.getByTestId('badge');
        const count = await badges.count();
        for (let i = 0; i < count; i += 1) {
            await badges.nth(i).getByRole('button').first().click();
            await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeVisible();
        }
    });

    test('disableBadgeRemove and busyBadges affect badge rendering', async ({ mount, page }) => {
        await mount(
            <FilterWidgetTestWrapper
                disableBadgeRemove
                busyBadges
                initialCurrentFilters={[
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'status',
                        condition: FilterConditionOperator.Equals,
                        value: 'queued',
                    },
                ]}
            />,
        );
        await expect(page.getByTestId('badge').first()).toBeVisible();
        await expect(page.getByText('×')).not.toBeVisible();
        await expect(page.getByText("'Status'")).not.toBeVisible();
    });

    test('offers no remove control on a badge whose removal is disabled', async ({ mount, page }) => {
        await mount(
            <FilterWidgetTestWrapper
                disableBadgeRemove
                initialCurrentFilters={[
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'status',
                        condition: FilterConditionOperator.Equals,
                        value: 'queued',
                    },
                ]}
            />,
        );
        await expect(page.getByTestId('badge').first()).toBeVisible();
        await expect(page.getByRole('button', { name: 'Remove badge' })).toHaveCount(0);
    });

    test('extra component and two-column layout render', async ({ mount, page }) => {
        await mount(
            <FilterWidgetTestWrapper filterGridCols={2} extraFilterComponent={<div data-testid="extra-filter-content">Extra area</div>} />,
        );
        await expect(page.getByTestId('extra-filter-content')).toBeVisible();
        await expect(page.locator('.grid-cols-2')).toBeVisible();
    });

    test('renders each value of a multi-value filter as its own chip and removes one at a time', async ({ mount, page }) => {
        const updates: unknown[][] = [];
        await mount(
            <FilterWidgetTestWrapper
                onFilterUpdate={(filters) => updates.push(filters)}
                initialCurrentFilters={[
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'owners',
                        condition: FilterConditionOperator.Equals,
                        value: [{ name: 'Alice' }, { name: 'Bob' }],
                    },
                ]}
            />,
        );
        const chips = page.getByTestId('filter-value-chip');
        await expect(chips).toHaveText(['Alice', 'Bob']);
        await expect(page.getByText(/OR/)).toHaveCount(0);
        await expect(page.locator('button button, button [tabindex]')).toHaveCount(0);

        await page.getByRole('button', { name: 'Remove Alice from Owners', exact: true }).click();

        await expect(chips).toHaveText(['Bob']);
        await expect.poll(() => updates.length).toBe(1);
        expect(updates[0]).toEqual([
            { fieldSource: FilterFieldSource.Meta, fieldIdentifier: 'owners', condition: FilterConditionOperator.Equals, value: ['Bob'] },
        ]);

        await page.getByRole('button', { name: 'Remove Bob from Owners', exact: true }).click();
        await expect(page.getByText("'Owners'")).toHaveCount(0);
        await expect.poll(() => updates.length).toBe(2);
        expect(updates[1]).toEqual([]);
    });

    test('keeps keyboard focus on a surviving chip, then on the filter list, as values are removed', async ({ mount, page }) => {
        await mount(
            <FilterWidgetTestWrapper
                onFilterUpdate={() => {}}
                initialCurrentFilters={[
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'owners',
                        condition: FilterConditionOperator.Equals,
                        value: [{ name: 'Alice' }, { name: 'Bob' }],
                    },
                ]}
            />,
        );

        await page.getByRole('button', { name: 'Remove Bob from Owners', exact: true }).focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('button', { name: 'Remove Alice from Owners', exact: true })).toBeFocused();

        await page.keyboard.press('Enter');
        await expect(page.getByRole('group', { name: 'Applied filters' })).toBeFocused();
    });

    test('puts focus on the surviving chip once a save that hid the badges finishes', async ({ mount, page }) => {
        await mount(
            <FilterWidgetTestWrapper
                busyWhileSaving
                initialCurrentFilters={[
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'owners',
                        condition: FilterConditionOperator.Equals,
                        value: [{ name: 'Alice' }, { name: 'Bob' }],
                    },
                ]}
            />,
        );

        await page.getByRole('button', { name: 'Remove Bob from Owners', exact: true }).focus();
        await page.keyboard.press('Enter');
        await expect(page.getByTestId('filter-value-chip')).toHaveCount(0);

        await page.getByTestId('finish-save').evaluate((button: HTMLButtonElement) => button.click());

        await expect(page.getByRole('button', { name: 'Remove Alice from Owners', exact: true })).toBeFocused();
    });

    test('offers no per-value removal when badge removal is disabled', async ({ mount, page }) => {
        await mount(
            <FilterWidgetTestWrapper
                disableBadgeRemove
                initialCurrentFilters={[
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'owners',
                        condition: FilterConditionOperator.Equals,
                        value: [{ name: 'Alice' }, { name: 'Bob' }],
                    },
                ]}
            />,
        );
        await expect(page.getByTestId('filter-value-chip')).toHaveText(['Alice', 'Bob']);
        await expect(page.getByRole('button', { name: /^Remove (Alice|Bob) from Owners$/ })).toHaveCount(0);
    });

    test('preloaded date/datetime/list values render in badges', async ({ mount, page }) => {
        await mount(
            <FilterWidgetTestWrapper
                initialCurrentFilters={[
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'created',
                        condition: FilterConditionOperator.Equals,
                        value: '2024-01-01T00:00:00Z',
                    },
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'expires',
                        condition: FilterConditionOperator.Equals,
                        value: '2024-01-02T10:11:12Z',
                    },
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'severity',
                        condition: FilterConditionOperator.Equals,
                        value: 'high',
                    },
                    {
                        fieldSource: FilterFieldSource.Meta,
                        fieldIdentifier: 'owners',
                        condition: FilterConditionOperator.Equals,
                        value: [{ name: 'Alice' }, { name: 'Bob' }] as any,
                    },
                ]}
            />,
        );
        await expect(page.getByText("'Created'")).toBeVisible();
        await expect(page.getByText("'Expires'")).toBeVisible();
        await expect(page.getByText("'Severity'")).toBeVisible();
        await expect(page.getByText("'Owners'")).toBeVisible();
    });

    test('leaves out a field the catalogue publishes for ordering alone, which no filter can use', async ({ mount, page }) => {
        await mount(
            <FilterWidgetTestWrapper
                availableFilters={[
                    {
                        filterFieldSource: FilterFieldSource.Property,
                        searchFieldData: [
                            {
                                fieldIdentifier: 'SERIAL_NUMBER',
                                fieldLabel: 'Serial Number',
                                type: FilterFieldType.String,
                                conditions: [FilterConditionOperator.Equals],
                                sortable: true,
                            },
                            {
                                fieldIdentifier: 'LAST_ATTEMPT_AT',
                                fieldLabel: 'Last Attempt',
                                type: FilterFieldType.Datetime,
                                conditions: [],
                                sortable: true,
                            },
                        ],
                    },
                ]}
            />,
        );

        await chooseSelectOption(page, 'select-group-trigger', 'Property');
        await page.getByTestId('select-field-trigger').click();

        await expect(page.getByRole('option', { name: 'Serial Number', exact: true })).toBeVisible();
        await expect(page.getByRole('option', { name: 'Last Attempt', exact: true })).toHaveCount(0);
    });

    test('applies the crypto asset observation catalogue with text fallback and a numeric port', async ({ mount, page }) => {
        const equals = FilterConditionOperator.Equals;
        let updated: SearchFilterModel[] = [];
        await mount(
            <FilterWidgetTestWrapper
                entity={EntityType.CRYPTO_ASSET}
                availableFilters={[
                    {
                        filterFieldSource: FilterFieldSource.Property,
                        searchFieldData: [
                            {
                                fieldIdentifier: 'CBOM_ASSET_APPLICATION',
                                fieldLabel: 'Application',
                                type: FilterFieldType.List,
                                conditions: [equals],
                                multiValue: true,
                                value: ['payments-app'],
                            },
                            {
                                fieldIdentifier: 'CBOM_ASSET_PRODUCER_HOST',
                                fieldLabel: 'Producer Host',
                                type: FilterFieldType.String,
                                conditions: [equals],
                                multiValue: false,
                            },
                            {
                                fieldIdentifier: 'CBOM_ASSET_SERVICE',
                                fieldLabel: 'Observed Service',
                                type: FilterFieldType.List,
                                conditions: [equals],
                                multiValue: true,
                                value: ['payments-tls'],
                            },
                            {
                                fieldIdentifier: 'CBOM_ASSET_PORT',
                                fieldLabel: 'Observed Port',
                                type: FilterFieldType.Number,
                                conditions: [equals],
                                multiValue: false,
                            },
                        ],
                    },
                ]}
                onFilterUpdate={(filters) => {
                    updated = filters;
                }}
            />,
        );

        for (const [label, value, suggested] of [
            ['Application', 'payments-app', true],
            ['Producer Host', 'scanner.test', false],
            ['Observed Service', 'payments-tls', true],
            ['Observed Port', '8443', false],
        ] as const) {
            await chooseSelectOption(page, 'select-group-trigger', 'Property');
            await chooseSelectOption(page, 'select-field-trigger', label);
            await chooseSelectOption(page, 'select-conditions-trigger', 'Equals');
            if (suggested) {
                await chooseSelectOption(page, 'select-valueSelect-trigger', value);
            } else {
                await fillEditableInput(page, 'Enter filter value', value);
            }
            await page.getByRole('button', { name: 'Apply', exact: true }).click();
        }

        expect(updated).toEqual(
            [
                { fieldIdentifier: 'CBOM_ASSET_APPLICATION', value: ['payments-app'] },
                { fieldIdentifier: 'CBOM_ASSET_PRODUCER_HOST', value: 'scanner.test' },
                { fieldIdentifier: 'CBOM_ASSET_SERVICE', value: ['payments-tls'] },
                { fieldIdentifier: 'CBOM_ASSET_PORT', value: 8443 },
            ].map((filter) => ({ fieldSource: FilterFieldSource.Property, condition: equals, ...filter })),
        );
    });

    test.describe('list field offered as typed input', () => {
        async function addTypedEntry(page: import('@playwright/test').Page, value: string) {
            await fillEditableInput(page, 'Enter filter value', value);
            await page.locator('#valueSelect').press('Enter');
        }

        function savedFilterWidget(filter: SearchFilterModel, availableFilters: SearchFieldListModel[] = keySizeAsTypedInput) {
            const result: { updated: SearchFilterModel[] } = { updated: [] };
            const widget = (
                <FilterWidgetTestWrapper
                    availableFilters={availableFilters}
                    initialCurrentFilters={[filter]}
                    onFilterUpdate={(filters) => {
                        result.updated = filters;
                    }}
                />
            );
            return { widget, result };
        }

        async function openAndUpdate(page: import('@playwright/test').Page, fieldLabel: string) {
            await page.getByText(`'${fieldLabel}'`).click();
            await page.getByRole('button', { name: 'Update', exact: true }).click();
        }

        test('keeps a saved list condition intact when it is opened and updated', async ({ mount, page }) => {
            let updated: SearchFilterModel[] = [];
            await mount(
                <FilterWidgetTestWrapper
                    availableFilters={keySizeAsTypedInput}
                    initialCurrentFilters={[keySizeFilter([2048, 4096])]}
                    onFilterUpdate={(filters) => {
                        updated = filters;
                    }}
                />,
            );

            await page.getByText("'Key Size'").click();
            await expect(page.locator('div:has(> #valueSelectHelp)').getByTestId('filter-value-chip')).toHaveText(['2048', '4096']);
            await page.getByRole('button', { name: 'Update', exact: true }).click();

            expect(updated[0]?.value).toEqual([2048, 4096]);
        });

        test('applies the edited entries of a saved list condition on Update', async ({ mount, page }) => {
            const { widget, result } = savedFilterWidget(keySizeFilter([2048, 4096]));
            await mount(widget);
            await page.getByText("'Key Size'").click();

            const editor = page.locator('div:has(> #valueSelectHelp)');
            await editor.getByRole('button', { name: 'Remove 2048 from Key Size' }).click();
            await addTypedEntry(page, '1024');
            await page.getByRole('button', { name: 'Update', exact: true }).click();

            expect(result.updated[0]?.value).toEqual([4096, 1024]);
        });

        test('writes back an untouched saved value in the form it was stored', async ({ mount, page }) => {
            const { widget, result } = savedFilterWidget(keySizeFilter('2048'));
            await mount(widget);
            await openAndUpdate(page, 'Key Size');

            expect(result.updated[0]?.value).toBe('2048');
        });

        test('writes back an untouched saved one-entry list as a list', async ({ mount, page }) => {
            const { widget, result } = savedFilterWidget(keySizeFilter([2048]));
            await mount(widget);
            await openAndUpdate(page, 'Key Size');

            expect(result.updated[0]?.value).toEqual([2048]);
        });

        test('keeps a saved entry containing a comma as one value', async ({ mount, page }) => {
            const { widget, result } = savedFilterWidget(
                {
                    fieldSource: FilterFieldSource.Meta,
                    fieldIdentifier: 'GROUP_NAME',
                    condition: FilterConditionOperator.Equals,
                    value: ['Ops, EU', 'Dev'],
                },
                groupAsTypedInput,
            );
            await mount(widget);
            await openAndUpdate(page, 'Group');

            expect(result.updated[0]?.value).toEqual(['Ops, EU', 'Dev']);
        });

        test('opens a saved key size of -1 with Update enabled', async ({ mount, page }) => {
            const { widget, result } = savedFilterWidget(keySizeFilter([-1, 2048]));
            await mount(widget);
            await openAndUpdate(page, 'Key Size');

            expect(result.updated[0]?.value).toEqual([-1, 2048]);
        });

        test('keeps a saved key size outside the 32-bit range with Update enabled', async ({ mount, page }) => {
            const { widget, result } = savedFilterWidget(keySizeFilter('2147483648'));
            await mount(widget);
            await openAndUpdate(page, 'Key Size');

            expect(result.updated[0]?.value).toBe('2147483648');
        });

        test('keeps a saved operand as stored when a typed entry is added beside it', async ({ mount, page }) => {
            const { widget, result } = savedFilterWidget(keySizeFilter('2147483648'));
            await mount(widget);
            await page.getByText("'Key Size'").click();
            await addTypedEntry(page, '2048');
            await page.getByRole('button', { name: 'Update', exact: true }).click();

            expect(result.updated[0]?.value).toEqual(['2147483648', 2048]);
        });

        test('accepts a saved operand typed back in after its chip is removed', async ({ mount, page }) => {
            const { widget, result } = savedFilterWidget(keySizeFilter(['2147483648', 2048]));
            await mount(widget);
            await page.getByText("'Key Size'").click();

            const editor = page.locator('div:has(> #valueSelectHelp)');
            await editor.getByRole('button', { name: 'Remove 2147483648 from Key Size' }).click();
            await addTypedEntry(page, '2147483648');
            await expect(page.getByRole('alert')).toHaveCount(0);
            await expect(editor.getByTestId('filter-value-chip')).toHaveText(['2048', '2147483648']);
            await page.getByRole('button', { name: 'Update', exact: true }).click();

            expect(result.updated[0]?.value).toEqual([2048, '2147483648']);
        });

        test('applies several typed entries as a list and a single entry as one value', async ({ mount, page }) => {
            let updated: SearchFilterModel[] = [];
            await mount(
                <FilterWidgetTestWrapper
                    availableFilters={keySizeAsTypedInput}
                    onFilterUpdate={(filters) => {
                        updated = filters;
                    }}
                />,
            );

            await configureMetaFilter(page, 'Key Size', 'KEY_SIZE', 'Equals', FilterConditionOperator.Equals);
            await addTypedEntry(page, '2048');
            await fillEditableInput(page, 'Enter filter value', ' 4096 ');
            await page.getByRole('button', { name: 'Apply', exact: true }).click();
            expect(updated[0]?.value).toEqual([2048, 4096]);

            await configureMetaFilter(page, 'Signature Algorithm', 'SIGNATURE_ALGORITHM', 'Equals', FilterConditionOperator.Equals);
            await fillEditableInput(page, 'Enter filter value', 'SHA256withRSA');
            await page.getByRole('button', { name: 'Apply', exact: true }).click();
            expect(updated[1]?.value).toBe('SHA256withRSA');
        });

        test('keeps the surrounding whitespace of a text entry', async ({ mount, page }) => {
            let updated: SearchFilterModel[] = [];
            await mount(
                <FilterWidgetTestWrapper
                    availableFilters={groupAsTypedInput}
                    onFilterUpdate={(filters) => {
                        updated = filters;
                    }}
                />,
            );

            await configureMetaFilter(page, 'Group', 'GROUP_NAME', 'Equals', FilterConditionOperator.Equals);
            await addTypedEntry(page, 'Ops ');
            await fillEditableInput(page, 'Enter filter value', ' Dev');
            await page.getByRole('button', { name: 'Apply', exact: true }).click();

            expect(updated[0]?.value).toEqual(['Ops ', ' Dev']);
        });

        test('applies several typed entries under Not Equals', async ({ mount, page }) => {
            let updated: SearchFilterModel[] = [];
            await mount(
                <FilterWidgetTestWrapper
                    availableFilters={groupAsTypedInput}
                    onFilterUpdate={(filters) => {
                        updated = filters;
                    }}
                />,
            );

            await configureMetaFilter(page, 'Group', 'GROUP_NAME', 'Not equals', FilterConditionOperator.NotEquals);
            await addTypedEntry(page, 'Ops');
            await addTypedEntry(page, 'Dev');
            await page.getByRole('button', { name: 'Apply', exact: true }).click();

            expect(updated[0]).toMatchObject({ condition: FilterConditionOperator.NotEquals, value: ['Ops', 'Dev'] });
        });

        test('applies Empty without a value', async ({ mount, page }) => {
            let updated: SearchFilterModel[] = [];
            await mount(
                <FilterWidgetTestWrapper
                    availableFilters={groupAsTypedInput}
                    onFilterUpdate={(filters) => {
                        updated = filters;
                    }}
                />,
            );

            await configureMetaFilter(page, 'Group', 'GROUP_NAME', 'Empty', FilterConditionOperator.Empty);
            await expect(page.getByRole('button', { name: 'Add', exact: true })).toHaveCount(0);
            await page.getByRole('button', { name: 'Apply', exact: true }).click();

            expect(updated[0]).toMatchObject({ condition: FilterConditionOperator.Empty });
            expect(updated[0]?.value).toBeUndefined();
        });

        test('adds the typed entry with the Add button and keeps focus in the input', async ({ mount, page }) => {
            await mount(<FilterWidgetTestWrapper availableFilters={keySizeAsTypedInput} />);

            await configureMetaFilter(page, 'Key Size', 'KEY_SIZE', 'Equals', FilterConditionOperator.Equals);
            await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
            await fillEditableInput(page, 'Enter filter value', '2048');
            await page.getByRole('button', { name: 'Add', exact: true }).click();

            await expect(page.getByTestId('filter-value-chip')).toHaveText(['2048']);
            await expect(page.locator('#valueSelect')).toHaveValue('');
            await expect(page.locator('#valueSelect')).toBeFocused();
        });

        test('does not add an entry on Enter while an input method is composing', async ({ mount, page }) => {
            await mount(<FilterWidgetTestWrapper availableFilters={groupAsTypedInput} />);

            await configureMetaFilter(page, 'Group', 'GROUP_NAME', 'Equals', FilterConditionOperator.Equals);
            await fillEditableInput(page, 'Enter filter value', 'Ops');
            await page.locator('#valueSelect').dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });

            await expect(page.getByTestId('filter-value-chip')).toHaveCount(0);
            await expect(page.locator('#valueSelect')).toHaveValue('Ops');
        });

        test('refuses a typed entry that is not a whole number on a number field', async ({ mount, page }) => {
            await mount(<FilterWidgetTestWrapper availableFilters={keySizeAsTypedInput} />);

            await configureMetaFilter(page, 'Key Size', 'KEY_SIZE', 'Equals', FilterConditionOperator.Equals);
            await addTypedEntry(page, '2048');
            await addTypedEntry(page, '20.5');

            await expect(page.getByRole('alert')).toHaveText('Enter a whole number from -2147483648 to 2147483647');
            await expect(page.locator('#valueSelect')).toHaveValue('20.5');
            await expect(page.getByTestId('filter-value-chip')).toHaveText(['2048']);
            await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
            await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeDisabled();
        });

        test('refuses a number outside the 32-bit range and accepts a negative one', async ({ mount, page }) => {
            let updated: SearchFilterModel[] = [];
            await mount(
                <FilterWidgetTestWrapper
                    availableFilters={keySizeAsTypedInput}
                    onFilterUpdate={(filters) => {
                        updated = filters;
                    }}
                />,
            );

            await configureMetaFilter(page, 'Key Size', 'KEY_SIZE', 'Equals', FilterConditionOperator.Equals);
            await addTypedEntry(page, '-1');
            await fillEditableInput(page, 'Enter filter value', '2147483648');
            await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeDisabled();

            await addTypedEntry(page, '2147483647');
            await fillEditableInput(page, 'Enter filter value', '+2048');
            await page.getByRole('button', { name: 'Apply', exact: true }).click();
            expect(updated[0]?.value).toEqual([-1, 2147483647, 2048]);
        });

        test('returns focus to the value input when typed entries are removed with the keyboard', async ({ mount, page }) => {
            await mount(<FilterWidgetTestWrapper availableFilters={keySizeAsTypedInput} />);

            await configureMetaFilter(page, 'Key Size', 'KEY_SIZE', 'Equals', FilterConditionOperator.Equals);
            await addTypedEntry(page, '2048');
            await addTypedEntry(page, '4096');

            await page.getByRole('button', { name: 'Remove 2048 from Key Size' }).press('Enter');
            await expect(page.getByTestId('filter-value-chip')).toHaveText(['4096']);
            await expect(page.locator('#valueSelect')).toBeFocused();
            await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeEnabled();

            await page.getByRole('button', { name: 'Remove 4096 from Key Size' }).press('Enter');
            await expect(page.getByTestId('filter-value-chip')).toHaveCount(0);
            await expect(page.locator('#valueSelect')).toBeFocused();
            await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeDisabled();
        });

        test('keeps the date input for a date attribute whose conditions are all list conditions', async ({ mount, page }) => {
            await mount(<FilterWidgetTestWrapper />);

            await configureMetaFilter(page, 'Custom Date', 'customDate', 'Equals', FilterConditionOperator.Equals);

            await expect(page.getByRole('button', { name: 'Add', exact: true })).toHaveCount(0);
            await expect(page.getByPlaceholder('Enter filter value')).toHaveCount(0);
        });

        test('keeps a single text value for an audit log resource name', async ({ mount, page }) => {
            let updated: SearchFilterModel[] = [];
            await mount(
                <FilterWidgetTestWrapper
                    availableFilters={auditResourceName}
                    onFilterUpdate={(filters) => {
                        updated = filters;
                    }}
                />,
            );

            await configureMetaFilter(page, 'Resource Name', 'AUDIT_LOG_RESOURCE_NAME', 'Equals', FilterConditionOperator.Equals);
            await fillEditableInput(page, 'Enter filter value', 'ca-a');
            await page.locator('#valueSelect').press('Enter');
            await expect(page.getByTestId('filter-value-chip')).toHaveCount(0);
            await expect(page.locator('#valueSelect')).toHaveValue('ca-a');
            await page.getByRole('button', { name: 'Apply', exact: true }).click();

            expect(updated[0]?.value).toBe('ca-a');
        });
    });

    test('keeps a plain text input and a single value for an ordinary text field under Equals', async ({ mount, page }) => {
        let updated: SearchFilterModel[] = [];
        await mount(
            <FilterWidgetTestWrapper
                onFilterUpdate={(filters) => {
                    updated = filters;
                }}
            />,
        );

        await configureMetaFilter(page, 'Status', 'status', 'Equals', FilterConditionOperator.Equals);
        await expect(page.getByRole('button', { name: 'Add', exact: true })).toHaveCount(0);
        await fillEditableInput(page, 'Enter filter value', 'active');
        await page.getByRole('button', { name: 'Apply', exact: true }).click();

        expect(updated[0]?.value).toBe('active');
    });

    test('opens a saved single-value condition with that value selected in a multi-select', async ({ mount, page }) => {
        let updated: SearchFilterModel[] = [];
        await mount(
            <FilterWidgetTestWrapper
                availableFilters={keySizeAsMultiSelect}
                initialCurrentFilters={[keySizeFilter(2048)]}
                onFilterUpdate={(filters) => {
                    updated = filters;
                }}
            />,
        );

        await page.getByText("'Key Size'").click();
        await expect(page.getByTestId('select-valueSelect-trigger')).toContainText('2048');
        await page.getByRole('button', { name: 'Update', exact: true }).click();

        expect(updated[0]?.value).toEqual([2048]);
    });

    test('keeps a saved value outside the offered options in a multi-select', async ({ mount, page }) => {
        let updated: SearchFilterModel[] = [];
        await mount(
            <FilterWidgetTestWrapper
                availableFilters={keySizeAsMultiSelect}
                initialCurrentFilters={[keySizeFilter('8192')]}
                onFilterUpdate={(filters) => {
                    updated = filters;
                }}
            />,
        );

        await page.getByText("'Key Size'").click();
        await expect(page.getByTestId('select-valueSelect-trigger')).toContainText('8192');
        await page.getByRole('button', { name: 'Update', exact: true }).click();

        expect(updated[0]?.value).toEqual([8192]);
    });

    for (const savedText of ['2147483648', '12345678901234567890']) {
        test(`keeps the saved text ${savedText} unchanged in a numeric multi-select`, async ({ mount, page }) => {
            let updated: SearchFilterModel[] = [];
            await mount(
                <FilterWidgetTestWrapper
                    availableFilters={keySizeAsMultiSelect}
                    initialCurrentFilters={[keySizeFilter(savedText)]}
                    onFilterUpdate={(filters) => {
                        updated = filters;
                    }}
                />,
            );

            await page.getByText("'Key Size'").click();
            await expect(page.getByTestId('select-valueSelect-trigger')).toContainText(savedText);
            await page.getByRole('button', { name: 'Update', exact: true }).click();

            expect(updated[0]?.value).toEqual([savedText]);
        });
    }

    for (const savedText of ['08192', '+8192']) {
        test(`reads the saved text ${savedText} as the number core parses it to in a numeric multi-select`, async ({ mount, page }) => {
            let updated: SearchFilterModel[] = [];
            await mount(
                <FilterWidgetTestWrapper
                    availableFilters={keySizeAsMultiSelect}
                    initialCurrentFilters={[keySizeFilter(savedText)]}
                    onFilterUpdate={(filters) => {
                        updated = filters;
                    }}
                />,
            );

            await page.getByText("'Key Size'").click();
            await page.getByRole('button', { name: 'Update', exact: true }).click();

            expect(updated[0]?.value).toEqual([8192]);
        });
    }

    test('opens a saved numeric string with the matching number option selected in a multi-select', async ({ mount, page }) => {
        let updated: SearchFilterModel[] = [];
        await mount(
            <FilterWidgetTestWrapper
                availableFilters={keySizeAsMultiSelect}
                initialCurrentFilters={[keySizeFilter('2048')]}
                onFilterUpdate={(filters) => {
                    updated = filters;
                }}
            />,
        );

        await page.getByText("'Key Size'").click();
        await page.getByRole('button', { name: 'Update', exact: true }).click();

        expect(updated[0]?.value).toEqual([2048]);
    });
});
