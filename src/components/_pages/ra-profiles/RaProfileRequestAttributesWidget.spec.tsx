import type { Page } from '@playwright/test';
import { test, expect } from '../../../../playwright/ct-test';
import type { RaProfileCertificateRequestAttributesDto } from 'types/openapi';
import { AttributeSetMergeMode, ValueSourceType } from 'types/openapi';
import { RaProfileRequestAttributesWidgetTestWrapper } from './RaProfileRequestAttributesWidgetTestWrapper';

type CapturedAction = { type: string; payload?: Record<string, unknown> };

async function updatePatches(page: Page): Promise<CapturedAction[]> {
    return page.evaluate(() =>
        ((globalThis as unknown as { __raProfileWidgetActions__: CapturedAction[] }).__raProfileWidgetActions__ ?? []).filter(
            (a) => a.type === 'raProfileRequestAttributes/updateRaProfileRequestAttributes',
        ),
    );
}

/** Author a minimal valid attribute through the dialog; SAN/dNSName needs no OID options wired in. */
async function authorSanAttribute(page: Page) {
    await page.getByTestId('request-attribute-authoring-attribute-add').click();
    await page.locator('#ra-attr-name').click();
    await page.locator('#ra-attr-name').fill('commonName');
    await page.locator('#ra-attr-label').click();
    await page.locator('#ra-attr-label').fill('Common Name');
    await page.getByTestId('select-ra-attr-mapping-0-trigger').click();
    await page.getByRole('option', { name: 'Subject Alternative Name' }).click();
    await page.getByTestId('select-ra-attr-general-name-type-0-trigger').click();
    await page.getByRole('option', { name: 'dNSName' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
}

const authoredSet = {
    requestAttributes: [
        {
            uuid: 'u1',
            name: 'cn',
            type: 'data',
            contentType: 'string',
            version: 3,
            properties: { label: 'Common Name', visible: true, required: true, readOnly: false, list: false, multiSelect: false },
        },
    ],
} as unknown as RaProfileCertificateRequestAttributesDto;

/** A profile that combines the connector set with a binding onto one of its attributes. */
const mergedSet: RaProfileCertificateRequestAttributesDto = {
    requestAttributes: [],
    mergeMode: AttributeSetMergeMode.Merge,
    valueSourceBindings: [{ attributeUuid: 'attr-1', attributeName: 'commonName', valueSourceType: ValueSourceType.None }],
};

const RESOLVED_SET_STATE = {
    certificates: {
        csrAttributeDescriptors: [
            {
                uuid: 'r1',
                name: 'cn',
                type: 'data',
                contentType: 'string',
                content: [],
                properties: {
                    label: 'Common Name',
                    visible: true,
                    required: true,
                    readOnly: false,
                    list: false,
                    multiSelect: false,
                },
                fieldMapping: { objectType: 'x509Certificate', fields: [{ fieldType: 'keyUsage' }] },
            },
        ],
    } as never,
};

test.describe('RaProfileRequestAttributesWidget', () => {
    test('with no authored set, the note links to platform settings and previews the resolved set', async ({ mount, page }) => {
        await mount(<RaProfileRequestAttributesWidgetTestWrapper preloadedState={RESOLVED_SET_STATE} />);

        const note = page.getByTestId('request-attributes-platform-default-note');
        await expect(note).toBeVisible();
        await expect(note.getByRole('link', { name: 'platform settings' })).toHaveAttribute('href', '/settings?tab=request-attributes');
        await expect(page.getByTestId('resolved-set-row')).toHaveCount(1);
        await expect(page.getByTestId('resolved-set-row')).toContainText('Common Name');
        await expect(page.getByTestId('resolved-set-row').getByTestId('request-attribute-mapping-badge')).toContainText('Key Usage');
    });

    test('an RA profile that issues only CVC shows the fixed-attributes note and no editor or resolved set', async ({ mount, page }) => {
        await mount(<RaProfileRequestAttributesWidgetTestWrapper issuesOnlyCvc />);

        await expect(page.getByTestId('request-attributes-fixed-note')).toBeVisible();
        await expect(page.getByTestId('request-attribute-authoring-attribute-add')).toHaveCount(0);
        await expect(page.getByTestId('request-attributes-platform-default-note')).toHaveCount(0);
        const actions = await page.evaluate(
            () => (globalThis as unknown as { __raProfileWidgetActions__: { type: string }[] }).__raProfileWidgetActions__,
        );
        expect(actions.some((a) => a.type === 'certificates/getCsrAttributes')).toBe(false);
    });

    test('while the certificate types are being read it shows neither the editor nor the note and never asks for the resolved set', async ({
        mount,
        page,
    }) => {
        await mount(<RaProfileRequestAttributesWidgetTestWrapper certificateTypesPending />);

        await expect(page.getByTestId('ra-profile-request-attributes-widget')).toHaveAttribute('aria-busy', 'true');
        await expect(page.getByTestId('request-attribute-authoring-attribute-add')).toHaveCount(0);
        await expect(page.getByTestId('request-attributes-fixed-note')).toHaveCount(0);
        const actions = await page.evaluate(
            () => (globalThis as unknown as { __raProfileWidgetActions__: { type: string }[] }).__raProfileWidgetActions__,
        );
        expect(actions.some((a) => a.type === 'certificates/getCsrAttributes')).toBe(false);
    });

    const csrAttributeRequests = (page: Page) =>
        page.evaluate(
            () =>
                ((globalThis as unknown as { __raProfileWidgetActions__: CapturedAction[] }).__raProfileWidgetActions__ ?? []).filter(
                    (a) => a.type === 'certificates/getCsrAttributes',
                ).length,
        );

    test('with no authored set, an enabled profile requests the resolved set', async ({ mount, page }) => {
        await mount(<RaProfileRequestAttributesWidgetTestWrapper />);

        await expect(page.getByTestId('request-attributes-platform-default-note')).toBeVisible();
        expect(await csrAttributeRequests(page)).toBe(1);
    });

    test('with no authored set, a disabled profile requests nothing and says the set shows once it is enabled', async ({ mount, page }) => {
        await mount(<RaProfileRequestAttributesWidgetTestWrapper raProfileEnabled={false} preloadedState={RESOLVED_SET_STATE} />);

        await expect(page.getByTestId('resolved-set-row')).toHaveCount(0);
        const note = page.getByTestId('request-attributes-platform-default-note');
        await expect(note).toBeVisible();
        await expect(note).not.toContainText('resolving to');
        await expect(page.getByTestId('request-attributes-disabled-profile-note')).toHaveText(
            'The resolved set is shown once the RA profile is enabled.',
        );
        expect(await csrAttributeRequests(page)).toBe(0);
    });

    test('a profile enabled while the widget is open requests the resolved set once', async ({ mount, page }) => {
        const component = await mount(<RaProfileRequestAttributesWidgetTestWrapper raProfileEnabled={false} />);
        await expect(page.getByTestId('request-attributes-disabled-profile-note')).toBeVisible();
        expect(await csrAttributeRequests(page)).toBe(0);

        await component.update(<RaProfileRequestAttributesWidgetTestWrapper raProfileEnabled />);

        await expect(page.getByTestId('request-attributes-platform-default-note')).toContainText('resolving to');
        expect(await csrAttributeRequests(page)).toBe(1);
    });

    test('with an authored set, the platform-default note and preview stay hidden', async ({ mount, page }) => {
        await mount(<RaProfileRequestAttributesWidgetTestWrapper certificateRequestAttributes={authoredSet} />);

        await expect(page.getByTestId('ra-profile-request-attributes-widget')).toBeVisible();
        await expect(page.getByTestId('request-attributes-platform-default-note')).toHaveCount(0);
        await expect(page.getByTestId('resolved-set-preview')).toHaveCount(0);
    });

    test('absent connector: an empty resolved set is reported as empty, not as an error', async ({ mount, page }) => {
        await mount(<RaProfileRequestAttributesWidgetTestWrapper />);

        await expect(page.getByTestId('request-attributes-platform-default-note')).toBeVisible();
        await expect(page.getByTestId('resolved-set-empty')).toBeVisible();
        await expect(page.getByTestId('resolved-set-error')).toHaveCount(0);
        await expect(page.getByTestId('request-attributes-update-error')).toHaveCount(0);
    });

    test('static only: a profile without a merge mode seeds Static only and shows no bindings section', async ({ mount, page }) => {
        await mount(<RaProfileRequestAttributesWidgetTestWrapper certificateRequestAttributes={authoredSet} />);

        const mergeMode = page.getByTestId('request-attribute-authoring-merge-mode');
        await expect(mergeMode).toBeVisible();
        await expect(mergeMode.getByRole('radio', { name: /Static only/ })).toBeChecked();
        await expect(page.getByTestId('request-attribute-authoring-bindings')).toHaveCount(0);
    });

    test('connector-provided: a merged profile seeds its merge mode and counts as authored without listing its bindings', async ({
        mount,
        page,
    }) => {
        await mount(<RaProfileRequestAttributesWidgetTestWrapper certificateRequestAttributes={mergedSet} />);

        const mergeMode = page.getByTestId('request-attribute-authoring-merge-mode');
        await expect(mergeMode.getByRole('radio', { name: /^Merge/ })).toBeChecked();
        await expect(page.getByTestId('request-attribute-authoring-binding-row')).toHaveCount(0);
        await expect(page.getByTestId('request-attributes-platform-default-note')).toHaveCount(0);
    });

    test('changing the merge mode saves immediately and round-trips the existing bindings', async ({ mount, page }) => {
        await mount(<RaProfileRequestAttributesWidgetTestWrapper certificateRequestAttributes={mergedSet} />);

        await page.getByTestId('request-attribute-authoring-merge-connectorOnly').click();

        await expect.poll(() => updatePatches(page)).toHaveLength(1);
        const [patch] = await updatePatches(page);
        expect(patch.payload).toMatchObject({
            authorityUuid: 'auth-1',
            raProfileUuid: 'ra-1',
            data: {
                mergeMode: 'connectorOnly',
                valueSourceBindings: [{ attributeUuid: 'attr-1', attributeName: 'commonName', valueSourceType: 'none' }],
            },
        });
    });

    test('offers no control to add, edit or remove a stored binding, and sends nothing on its own', async ({ mount, page }) => {
        await mount(<RaProfileRequestAttributesWidgetTestWrapper certificateRequestAttributes={mergedSet} />);

        await expect(page.getByTestId('request-attribute-authoring-merge-mode')).toBeVisible();
        await expect(page.getByTestId('request-attribute-authoring-binding-add')).toHaveCount(0);
        await expect(page.getByTestId('request-attribute-authoring-binding-edit')).toHaveCount(0);
        await expect(page.getByTestId('request-attribute-authoring-binding-remove')).toHaveCount(0);
        expect(await updatePatches(page)).toHaveLength(0);
    });

    test('renders no widget-level Save button', async ({ mount, page }) => {
        await mount(<RaProfileRequestAttributesWidgetTestWrapper />);
        await expect(page.getByTestId('ra-profile-request-attributes-widget')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
    });

    test('saving in the dialog adds the request attribute to the list immediately', async ({ mount, page }) => {
        await mount(<RaProfileRequestAttributesWidgetTestWrapper />);

        await expect(page.getByTestId('request-attribute-authoring-attribute-row')).toHaveCount(0);
        await authorSanAttribute(page);

        await expect(page.getByTestId('request-attribute-authoring-attribute-row')).toHaveCount(1);
    });

    test('a rejected save rolls the list back and keeps the draft open in the dialog', async ({ mount, page }) => {
        await mount(<RaProfileRequestAttributesWidgetTestWrapper />);

        await authorSanAttribute(page);

        // Optimistically listed while the save is in flight; the dialog stays open awaiting the result.
        await expect(page.getByTestId('request-attribute-authoring-attribute-row')).toHaveCount(1);

        // The modal overlay blocks pointer events, so drive the store stand-in directly.
        await page.getByTestId('simulate-rejection').dispatchEvent('click');

        // Nothing was persisted, so the list rolls back — but the draft stays in the dialog with the
        // error, ready to be corrected and re-saved.
        await expect(page.getByTestId('request-attribute-authoring-attribute-save-error')).toContainText('Attribute definition is invalid');
        await expect(page.locator('#ra-attr-name')).toHaveValue('commonName');
        await expect(page.getByTestId('request-attribute-authoring-attribute-row')).toHaveCount(0);

        await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
        await expect(page.getByTestId('request-attributes-platform-default-note')).toBeVisible();
        await expect(page.getByTestId('request-attributes-update-error')).toContainText('Attribute definition is invalid');
    });
});
