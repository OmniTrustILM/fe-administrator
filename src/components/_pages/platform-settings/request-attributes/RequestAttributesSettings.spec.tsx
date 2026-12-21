import type { Page } from '@playwright/test';
import { test, expect } from '../../../../../playwright/ct-test';
import { withProviders } from 'utils/test-helpers';
import RequestAttributesSettings from './RequestAttributesSettings';
import RequestAttributesSettingsWithStore from './RequestAttributesSettingsWithStore';

type RecordedUpdate = { data: { requestAttributes: { name: string }[]; externalCsrValidationStrict?: boolean } };

const storedAttributes = [
    {
        uuid: 'u1',
        name: 'cn',
        type: 'data',
        contentType: 'string',
        version: 3,
        properties: { label: 'Common Name', visible: true, required: true, readOnly: false, list: false, multiSelect: false },
    },
];

async function updates(page: Page): Promise<RecordedUpdate[]> {
    return JSON.parse((await page.getByTestId('update-platform-default').textContent()) ?? '[]');
}

function summarize(recorded: RecordedUpdate[]) {
    return recorded.map(({ data }) => ({
        names: data.requestAttributes.map(({ name }) => name),
        strict: data.externalCsrValidationStrict,
    }));
}

test.describe('RequestAttributesSettings (platform default set)', () => {
    test('renders the default-set editor without merge mode, bindings, or a form-level Save', async ({ mount, page }) => {
        const component = await mount(withProviders(<RequestAttributesSettings />));

        await expect(page.getByText('Default Request Attributes').first()).toBeVisible();
        // Platform default set: no merge mode, no value-source bindings, starts empty.
        await expect(component.getByTestId('request-attribute-authoring-merge-mode')).toHaveCount(0);
        await expect(component.getByTestId('request-attribute-authoring-bindings')).toHaveCount(0);
        await expect(component.getByTestId('request-attribute-authoring-attributes-empty')).toBeVisible();
        // Changes auto-save through the attribute dialog — there is no separate form-level Save button.
        await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
    });

    test('saving an attribute in the dialog persists immediately without a second save', async ({ mount, page }) => {
        // Mount through the WithStore wrapper: it preloads a *defined* platform default set in the
        // browser so the component's `loaded` guard flips true (the editor is gated until a successful
        // load, and CT runs no epics to resolve the fetch).
        const component = await mount(<RequestAttributesSettingsWithStore />);

        await component.getByTestId('request-attribute-authoring-attribute-add').click();
        await page.locator('#ra-attr-name').click();
        await page.locator('#ra-attr-name').fill('environment');
        await page.locator('#ra-attr-label').click();
        await page.locator('#ra-attr-label').fill('Environment');
        // A definition must carry a mapping target; SAN/dNSName needs no OID options wired into the store.
        await page.getByTestId('select-ra-attr-mapping-0-trigger').click();
        await page.getByRole('option', { name: 'Subject Alternative Name' }).click();
        await page.getByTestId('select-ra-attr-general-name-type-0-trigger').click();
        await page.getByRole('option', { name: 'dNSName' }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();

        // The attribute is added to the list...
        await expect(component.getByTestId('request-attribute-authoring-attribute-row')).toContainText('Environment');
        // ...and that single dialog Save dispatched the platform-default update: the pending flag flips
        // true (CT runs no epics to resolve it), which disables the editor. No second Save exists.
        await expect(component.getByTestId('request-attribute-authoring-attribute-add')).toBeDisabled();
        await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
    });

    test('a rejected save rolls the list back and keeps the draft open in the dialog', async ({ mount, page }) => {
        const component = await mount(<RequestAttributesSettingsWithStore />);

        await component.getByTestId('request-attribute-authoring-attribute-add').click();
        await page.locator('#ra-attr-name').click();
        await page.locator('#ra-attr-name').fill('environment');
        await page.locator('#ra-attr-label').click();
        await page.locator('#ra-attr-label').fill('Environment');
        await page.getByTestId('select-ra-attr-mapping-0-trigger').click();
        await page.getByRole('option', { name: 'Subject Alternative Name' }).click();
        await page.getByTestId('select-ra-attr-general-name-type-0-trigger').click();
        await page.getByRole('option', { name: 'dNSName' }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();

        // Optimistically listed while the save is in flight; the dialog stays open awaiting the result.
        await expect(component.getByTestId('request-attribute-authoring-attribute-row')).toHaveCount(1);

        // The modal overlay blocks pointer events, so drive the store stand-in directly.
        await page.getByTestId('simulate-rejection').dispatchEvent('click');

        // Nothing was persisted, so the list rolls back — but the draft stays in the dialog with the
        // error, ready to be corrected and re-saved.
        await expect(page.getByTestId('request-attribute-authoring-attribute-save-error')).toContainText('Attribute definition is invalid');
        await expect(page.locator('#ra-attr-name')).toHaveValue('environment');
        await expect(component.getByTestId('request-attribute-authoring-attribute-row')).toHaveCount(0);

        await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
        await expect(component.getByTestId('request-attribute-authoring-attributes-empty')).toBeVisible();
        await expect(page.getByTestId('request-attributes-update-error')).toContainText('Attribute definition is invalid');
    });

    test('keeps the editor read-only and says why for a user who may not update settings', async ({ mount, page }) => {
        const reason = 'You need the update permission on Settings.';
        const component = await mount(
            <RequestAttributesSettingsWithStore requires={{ available: false, hidden: false, loading: false, reason }} />,
        );

        await expect(component.getByTestId('request-attribute-authoring-attribute-add')).toBeDisabled();
        await expect(component.locator('input[type="radio"]').first()).toBeDisabled();
        await expect(page.getByText(reason)).toBeVisible();
    });

    test('reflects the preloaded strict validation flag', async ({ mount, page }) => {
        const component = await mount(<RequestAttributesSettingsWithStore strict />);

        await expect(page.getByTestId('request-validation-strict')).toBeVisible();
        await expect(component.locator('input[type="radio"]').first()).toBeChecked();
        await expect(component.locator('input[type="radio"]').nth(1)).not.toBeChecked();
    });

    test('selecting Strict asks for confirmation before saving', async ({ mount, page }) => {
        const component = await mount(<RequestAttributesSettingsWithStore requestAttributes={storedAttributes} />);
        const strictRadio = component.locator('input[type="radio"]').first();

        await page.getByTestId('request-validation-strict').click();

        const confirm = page.getByRole('dialog');
        await expect(confirm).toContainText('SAN types, key usage or extended key usage, any other extension');
        await expect(confirm).toContainText('missing a required attribute');
        await expect(confirm).toContainText("whose subject RDN or SAN values fail an attribute's constraints");
        await expect(confirm).toContainText('all external CSRs');
        await expect(confirm).toContainText('While no request attributes are configured, Strict performs no request-attribute checks.');
        await expect(strictRadio).not.toBeChecked();
        await expect(strictRadio).toBeEnabled();
        expect(await updates(page)).toEqual([]);

        await confirm.getByRole('button', { name: 'Use Strict' }).click();

        await expect(confirm).toHaveCount(0);
        await expect(strictRadio).toBeChecked();
        await expect(strictRadio).toBeDisabled();
        expect(summarize(await updates(page))).toEqual([{ names: ['cn'], strict: true }]);
    });

    for (const dismissal of ['Cancel', 'Close', 'Escape'] as const) {
        test(`dismissing the Strict confirmation with ${dismissal} keeps Lenient and returns focus to it`, async ({ mount, page }) => {
            const component = await mount(<RequestAttributesSettingsWithStore requestAttributes={storedAttributes} />);
            const lenientRadio = component.locator('input[type="radio"]').nth(1);

            await page.getByTestId('request-validation-strict').click();
            const confirm = page.getByRole('dialog');
            await expect(confirm).toBeVisible();
            if (dismissal === 'Escape') {
                await page.keyboard.press('Escape');
            } else {
                await confirm.getByRole('button', { name: dismissal, exact: true }).click();
            }

            await expect(confirm).toHaveCount(0);
            await expect(lenientRadio).toBeChecked();
            await expect(lenientRadio).toBeEnabled();
            await expect(lenientRadio).toBeFocused();
            expect(await updates(page)).toEqual([]);
        });
    }

    test('selecting Lenient saves without confirmation', async ({ mount, page }) => {
        const component = await mount(<RequestAttributesSettingsWithStore strict requestAttributes={storedAttributes} />);
        const lenientRadio = component.locator('input[type="radio"]').nth(1);

        await page.getByTestId('request-validation-lenient').click();

        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(lenientRadio).toBeChecked();
        await expect(lenientRadio).toBeDisabled();
        expect(summarize(await updates(page))).toEqual([{ names: ['cn'], strict: false }]);
    });

    test('lenient is selected when the platform default is unset', async ({ mount, page }) => {
        const component = await mount(<RequestAttributesSettingsWithStore />);

        await expect(page.getByTestId('request-validation-lenient')).toBeVisible();
        await expect(component.locator('input[type="radio"]').first()).not.toBeChecked();
        await expect(component.locator('input[type="radio"]').nth(1)).toBeChecked();
    });

    test('offers a system certificate extension when no custom OIDs are registered', async ({ mount, page }) => {
        // The fresh-install case: the certificateExtension category has no custom entries at all, and
        // the only extensions available come from the backend's built-in system registry. Key Usage /
        // Extended Key Usage go through their typed mapping targets, so of the two system entries only
        // Basic Constraints may be offered on the generic Extension target.
        const component = await mount(
            <RequestAttributesSettingsWithStore
                oids={{
                    systemOids: [
                        { oid: '2.5.29.19', displayName: 'Basic Constraints', category: 'certificateExtension' },
                        { oid: '2.5.29.37', displayName: 'Extended Key Usage', category: 'certificateExtension' },
                    ],
                    systemOidsLoaded: true,
                    oidsByCategory: { certificateExtension: [] },
                    oidsByCategoryLoaded: { certificateExtension: true },
                }}
            />,
        );

        await component.getByTestId('request-attribute-authoring-attribute-add').click();
        await page.getByTestId('select-ra-attr-mapping-0-trigger').click();
        await page.getByRole('option', { name: 'Certificate extension' }).click();

        await expect(page.getByTestId('request-attribute-authoring-target-0-extension-options-empty')).toHaveCount(0);
        await page.getByTestId('select-ra-attr-extension-oid-0-trigger').click();
        await expect(page.getByRole('option', { name: 'Basic Constraints' })).toBeVisible();
        await expect(page.getByRole('option', { name: 'Extended Key Usage' })).toHaveCount(0);
    });

    test('a failed system-OID fetch surfaces its error without disabling an already-loaded custom extension list', async ({
        mount,
        page,
    }) => {
        // Partial-source failure: the system registry fetch failed, but the custom certificateExtension
        // list loaded fine. The error hint must surface without hiding or disabling the still-usable
        // custom-only dropdown — errors are additive per source, not all-or-nothing across both.
        const component = await mount(
            <RequestAttributesSettingsWithStore
                oids={{
                    systemOidsError: true,
                    oidsByCategory: {
                        certificateExtension: [
                            { oid: '1.3.6.1.4.1.99999.2', displayName: 'Internal Marker', category: 'certificateExtension' },
                        ],
                    },
                    oidsByCategoryLoaded: { certificateExtension: true },
                }}
            />,
        );

        await component.getByTestId('request-attribute-authoring-attribute-add').click();
        await page.getByTestId('select-ra-attr-mapping-0-trigger').click();
        await page.getByRole('option', { name: 'Certificate extension' }).click();

        await expect(page.getByTestId('request-attribute-authoring-target-0-extension-options-error')).toBeVisible();
        await page.getByTestId('select-ra-attr-extension-oid-0-trigger').click();
        await expect(page.getByRole('option', { name: 'Internal Marker' })).toBeVisible();
    });
});
