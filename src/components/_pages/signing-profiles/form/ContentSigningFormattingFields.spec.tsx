import { test, expect } from 'playwright/ct-test';
import type { Page } from '@playwright/test';
import type { MountResult } from '@playwright/experimental-ct-react';
import type React from 'react';
import { PlatformEnum, SignatureLevel, SigningWorkflowType } from 'types/openapi';
import { ContentSigningFormattingFieldsTestWrapper, type DeclarationsByConnector } from './ContentSigningFormattingFieldsTestWrapper';

const connectors = [
    { uuid: 'c-pades', name: 'PAdES Connector' },
    { uuid: 'c-broken', name: 'Broken Connector' },
    { uuid: 'c-empty', name: 'Empty Connector' },
    { uuid: 'c-custom', name: 'Custom Connector' },
    { uuid: 'c-pades-only', name: 'PAdES-Only Connector' },
    { uuid: 'c-unnamed', name: 'Unnamed-Levels Connector' },
];

const declarationsByConnector: DeclarationsByConnector = {
    'c-pades': [
        {
            code: 'pades',
            label: 'PAdES',
            workflowType: SigningWorkflowType.DocumentSigning,
            levels: [
                { level: SignatureLevel.Signed, name: 'PAdES-B-B' },
                { level: SignatureLevel.Timestamped, name: 'PAdES-B-T' },
            ],
            transferModes: [],
        },
        {
            code: 'cades',
            label: 'CAdES',
            workflowType: SigningWorkflowType.DocumentSigning,
            levels: [{ level: SignatureLevel.Signed, name: 'CAdES-B-B' }],
            transferModes: [],
        },
    ],
    'c-broken': null,
    'c-empty': [],
    'c-custom': [
        {
            code: 'x-vendor-family',
            label: 'Vendor Family',
            workflowType: SigningWorkflowType.DocumentSigning,
            levels: [{ level: SignatureLevel.Signed, name: 'Vendor-B' }],
            transferModes: [],
        },
    ],
    'c-unnamed': [
        {
            code: 'authenticode',
            label: 'Authenticode',
            workflowType: SigningWorkflowType.DocumentSigning,
            levels: [{ level: SignatureLevel.Signed }, { level: SignatureLevel.Timestamped }],
            transferModes: [],
        },
    ],
    'c-pades-only': [
        {
            code: 'pades',
            label: 'PAdES',
            workflowType: SigningWorkflowType.DocumentSigning,
            levels: [
                { level: SignatureLevel.Signed, name: 'PAdES-B-B' },
                { level: SignatureLevel.Timestamped, name: 'PAdES-B-T' },
            ],
            transferModes: [],
        },
    ],
};

const familyOf = (workflowType: SigningWorkflowType, code: string, label: string) => ({
    code,
    label,
    workflowType,
    levels: [{ level: SignatureLevel.Signed }],
    transferModes: [],
});

const mixedDeclarations: DeclarationsByConnector = {
    'c-mixed': [
        familyOf(SigningWorkflowType.DocumentSigning, 'pades', 'PAdES'),
        familyOf(SigningWorkflowType.CustomSigning, 'mrtd-sod', 'MRTD Security Object'),
        familyOf(SigningWorkflowType.CustomSigning, 'vendor-seal', 'Vendor Seal'),
    ],
};

async function choose(page: Page, selectId: string, option: string) {
    await page.getByTestId(`select-${selectId}-trigger`).click();
    await page.getByRole('option', { name: option, exact: true }).click();
}

async function expectDraft(page: Page, draft: object) {
    await expect(page.getByTestId('draft')).toHaveText(JSON.stringify(draft));
}

/** Mounts a draft whose saved TIMESTAMPED level CAdES no longer declares, then repairs it to CAdES-B-B. */
async function mountRepairedCadesLevel(mount: (component: React.JSX.Element) => Promise<MountResult>, page: Page) {
    await mount(
        <ContentSigningFormattingFieldsTestWrapper
            connectors={connectors}
            declarationsByConnector={declarationsByConnector}
            initialDraft={{ connectorUuid: 'c-pades', familyCode: 'cades', level: SignatureLevel.Timestamped }}
        />,
    );
    await choose(page, 'signatureLevel', 'CAdES-B-B');
}

test.describe('ContentSigningFormattingFields', () => {
    test('offers the families and levels the selected connector declares, under their own names', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper connectors={connectors} declarationsByConnector={declarationsByConnector} />,
        );

        await choose(page, 'contentSigningFormattingConnector', 'PAdES Connector');
        await page.getByTestId('select-signatureFamily-trigger').click();
        await expect(page.getByRole('option')).toHaveText(['PAdES', 'CAdES']);
        await page.getByRole('option', { name: 'PAdES', exact: true }).click();

        await page.getByTestId('select-signatureLevel-trigger').click();
        await expect(page.getByRole('option')).toHaveText(['PAdES-B-B', 'PAdES-B-T']);
        await page.getByRole('option', { name: 'PAdES-B-T', exact: true }).click();

        await expectDraft(page, { connectorUuid: 'c-pades', familyCode: 'pades', level: SignatureLevel.Timestamped });
    });

    test('shows the family picker once the connector offers a choice, and the level picker once the family does', async ({
        mount,
        page,
    }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper connectors={connectors} declarationsByConnector={declarationsByConnector} />,
        );
        await expect(page.getByTestId('select-contentSigningFormattingConnector-trigger')).toBeVisible();
        await expect(page.getByTestId('select-signatureFamily-trigger')).toBeHidden();
        await expect(page.getByTestId('select-signatureLevel-trigger')).toBeHidden();

        await choose(page, 'contentSigningFormattingConnector', 'PAdES Connector');
        await expect(page.getByTestId('select-signatureFamily-trigger')).toBeVisible();
        await expect(page.getByTestId('select-signatureLevel-trigger')).toBeHidden();

        await choose(page, 'signatureFamily', 'PAdES');
        await expect(page.getByTestId('select-signatureLevel-trigger')).toBeVisible();
    });

    const documentAndCustomConnectors = [
        { uuid: 'c-pades', name: 'PAdES Connector' },
        { uuid: 'c-mrtd', name: 'MRTD Connector' },
        { uuid: 'c-both', name: 'Multi-Type Connector' },
    ];
    const documentAndCustomTypes = {
        'c-pades': [SigningWorkflowType.DocumentSigning],
        'c-mrtd': [SigningWorkflowType.CustomSigning],
        'c-both': [SigningWorkflowType.DocumentSigning, SigningWorkflowType.CustomSigning],
    };

    for (const { workflowType, offered } of [
        { workflowType: SigningWorkflowType.DocumentSigning, offered: ['PAdES Connector', 'Multi-Type Connector'] },
        { workflowType: SigningWorkflowType.CustomSigning, offered: ['MRTD Connector', 'Multi-Type Connector'] },
    ] as const)
        test(`offers the connectors that declare ${workflowType}`, async ({ mount, page }) => {
            await mount(
                <ContentSigningFormattingFieldsTestWrapper
                    connectors={documentAndCustomConnectors}
                    declarationsByConnector={declarationsByConnector}
                    declaredWorkflowTypesByConnector={documentAndCustomTypes}
                    workflowType={workflowType}
                />,
            );

            await page.getByTestId('select-contentSigningFormattingConnector-trigger').click();

            await expect(page.getByRole('option')).toHaveText([...offered]);
        });

    test('offers a connector whose declarations could not be read', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={documentAndCustomConnectors}
                declarationsByConnector={declarationsByConnector}
                declaredWorkflowTypesByConnector={{ 'c-mrtd': [SigningWorkflowType.CustomSigning] }}
            />,
        );

        await page.getByTestId('select-contentSigningFormattingConnector-trigger').click();

        await expect(page.getByRole('option')).toHaveText(['PAdES Connector', 'Multi-Type Connector']);
    });

    test('names the saved connector when it no longer declares the workflow type', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={connectors}
                declarationsByConnector={declarationsByConnector}
                declaredWorkflowTypesByConnector={{ 'c-empty': [] }}
                initialDraft={{ connectorUuid: 'c-empty', familyCode: 'pades', level: SignatureLevel.Signed }}
            />,
        );

        await expect(page.getByTestId('select-contentSigningFormattingConnector-trigger')).toContainText('Empty Connector');
    });

    test('says when no connector declares the workflow type', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={documentAndCustomConnectors}
                declarationsByConnector={declarationsByConnector}
                declaredWorkflowTypesByConnector={documentAndCustomTypes}
                workflowType={SigningWorkflowType.CodeSigning}
            />,
        );

        await expect(page.getByTestId('select-contentSigningFormattingConnector-trigger')).toContainText(
            'No connector declares Code Signing.',
        );
    });

    test('offers no connector until the declared workflow types are known', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={documentAndCustomConnectors}
                declarationsByConnector={declarationsByConnector}
                isFetchingDeclaredWorkflowTypes
            />,
        );

        await expect(page.getByTestId('select-contentSigningFormattingConnector-trigger')).toBeDisabled();
    });

    test('clears the level on a family change and both on a connector change', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper connectors={connectors} declarationsByConnector={declarationsByConnector} />,
        );
        await choose(page, 'contentSigningFormattingConnector', 'PAdES Connector');
        await choose(page, 'signatureFamily', 'PAdES');
        await choose(page, 'signatureLevel', 'PAdES-B-T');

        await choose(page, 'signatureFamily', 'CAdES');
        await expectDraft(page, { connectorUuid: 'c-pades', familyCode: 'cades', level: SignatureLevel.Signed });
        await choose(page, 'signatureFamily', 'PAdES');
        await expectDraft(page, { connectorUuid: 'c-pades', familyCode: 'pades' });

        await choose(page, 'contentSigningFormattingConnector', 'Empty Connector');
        await expectDraft(page, { connectorUuid: 'c-empty' });
    });

    test('names the connector whose declarations cannot be read and keeps the others selectable', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper connectors={connectors} declarationsByConnector={declarationsByConnector} />,
        );

        await choose(page, 'contentSigningFormattingConnector', 'Broken Connector');
        await expect(page.getByText('The declarations of Broken Connector could not be read. Connector unreachable')).toBeVisible();
        await expect(page.getByTestId('select-signatureFamily-trigger')).toBeHidden();
        await expect(page.getByTestId('select-signatureLevel-trigger')).toBeHidden();

        await choose(page, 'contentSigningFormattingConnector', 'PAdES Connector');
        await expect(page.getByText('The declarations of Broken Connector could not be read.')).toBeHidden();
        await choose(page, 'signatureFamily', 'PAdES');
        await expectDraft(page, { connectorUuid: 'c-pades', familyCode: 'pades' });
    });

    test('says when a connector declares no signature family', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper connectors={connectors} declarationsByConnector={declarationsByConnector} />,
        );

        await choose(page, 'contentSigningFormattingConnector', 'Empty Connector');

        await expect(
            page.getByText('Empty Connector does not declare Document Signing. Select the correct signing workflow.'),
        ).toBeVisible();
    });

    test('keeps the family and level of a profile being edited', async ({ mount, page }) => {
        const initialDraft = { connectorUuid: 'c-pades', familyCode: 'pades', level: SignatureLevel.Signed };
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={connectors}
                declarationsByConnector={declarationsByConnector}
                initialDraft={initialDraft}
            />,
        );

        await expect(page.getByTestId('select-signatureLevel-trigger')).toContainText('PAdES-B-B');
        await expectDraft(page, initialDraft);
    });

    test('authorizes the declarations fetch against the profile being edited', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={connectors}
                declarationsByConnector={declarationsByConnector}
                initialDraft={{ connectorUuid: 'c-pades' }}
                signingProfileUuid="sp-1"
            />,
        );

        await expect(page.getByTestId('declarations-requests')).toHaveText(
            JSON.stringify([{ connectorUuid: 'c-pades', signingProfileUuid: 'sp-1' }]),
        );
    });

    test('takes the sole family and level without showing their pickers, even a family code only the connector knows', async ({
        mount,
        page,
    }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper connectors={connectors} declarationsByConnector={declarationsByConnector} />,
        );

        await choose(page, 'contentSigningFormattingConnector', 'Custom Connector');

        await expectDraft(page, { connectorUuid: 'c-custom', familyCode: 'x-vendor-family', level: SignatureLevel.Signed });
        await expect(page.getByTestId('select-signatureFamily-trigger')).toBeHidden();
        await expect(page.getByTestId('select-signatureLevel-trigger')).toBeHidden();
    });

    test('chooses the sole family and leaves the choice of its two levels open', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper connectors={connectors} declarationsByConnector={declarationsByConnector} />,
        );

        await choose(page, 'contentSigningFormattingConnector', 'PAdES-Only Connector');

        await expectDraft(page, { connectorUuid: 'c-pades-only', familyCode: 'pades' });
        await expect(page.getByTestId('select-signatureFamily-trigger')).toBeHidden();
        await page.getByTestId('select-signatureLevel-trigger').click();
        await expect(page.getByRole('option')).toHaveText(['PAdES-B-B', 'PAdES-B-T']);
    });

    test('chooses the sole level of the chosen family', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper connectors={connectors} declarationsByConnector={declarationsByConnector} />,
        );
        await choose(page, 'contentSigningFormattingConnector', 'PAdES Connector');

        await choose(page, 'signatureFamily', 'CAdES');

        await expectDraft(page, { connectorUuid: 'c-pades', familyCode: 'cades', level: SignatureLevel.Signed });
        await expect(page.getByTestId('select-signatureLevel-trigger')).toBeHidden();
    });

    test('clears the family and level when another connector replaces a complete choice', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper connectors={connectors} declarationsByConnector={declarationsByConnector} />,
        );
        await choose(page, 'contentSigningFormattingConnector', 'PAdES Connector');
        await choose(page, 'signatureFamily', 'CAdES');
        await expectDraft(page, { connectorUuid: 'c-pades', familyCode: 'cades', level: SignatureLevel.Signed });

        await choose(page, 'contentSigningFormattingConnector', 'Empty Connector');

        await expectDraft(page, { connectorUuid: 'c-empty' });
    });

    test('keeps the family and level when the same connector and family are chosen again', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper connectors={connectors} declarationsByConnector={declarationsByConnector} />,
        );
        await choose(page, 'contentSigningFormattingConnector', 'PAdES Connector');
        await choose(page, 'signatureFamily', 'PAdES');
        await choose(page, 'signatureLevel', 'PAdES-B-T');

        await choose(page, 'signatureFamily', 'PAdES');
        await choose(page, 'contentSigningFormattingConnector', 'PAdES Connector');

        await expectDraft(page, { connectorUuid: 'c-pades', familyCode: 'pades', level: SignatureLevel.Timestamped });
    });

    test('clearing the connector unsets the family and level too', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={connectors}
                declarationsByConnector={declarationsByConnector}
                initialDraft={{ connectorUuid: 'c-pades', familyCode: 'pades', level: SignatureLevel.Signed }}
            />,
        );
        await expect(page.getByTestId('select-signatureLevel-trigger')).toContainText('PAdES-B-B');

        await page.getByTestId('select-contentSigningFormattingConnector-clear').click();

        await expectDraft(page, {});
    });

    test('offers only the families of the workflow type', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={[{ uuid: 'c-mixed', name: 'Mixed Connector' }]}
                declarationsByConnector={mixedDeclarations}
                workflowType={SigningWorkflowType.CustomSigning}
                initialDraft={{ connectorUuid: 'c-mixed' }}
            />,
        );

        await page.getByTestId('select-signatureFamily-trigger').click();

        await expect(page.getByRole('option')).toHaveText(['MRTD Security Object', 'Vendor Seal']);
    });

    test('says when a connector declares families of other workflow types alone', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={[{ uuid: 'c-mixed', name: 'Mixed Connector' }]}
                declarationsByConnector={mixedDeclarations}
                workflowType={SigningWorkflowType.CodeSigning}
                initialDraft={{ connectorUuid: 'c-mixed' }}
            />,
        );

        await expect(page.getByText('Mixed Connector does not declare Code Signing. Select the correct signing workflow.')).toBeVisible();
    });

    test('names a saved family the connector no longer declares', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={connectors}
                declarationsByConnector={declarationsByConnector}
                initialDraft={{ connectorUuid: 'c-pades', familyCode: 'xades', level: SignatureLevel.Signed }}
            />,
        );
        await expect(page.getByText('PAdES Connector no longer declares the Document Signing family xades.')).toBeVisible();

        await choose(page, 'signatureFamily', 'CAdES');
        await expectDraft(page, { connectorUuid: 'c-pades', familyCode: 'cades', level: SignatureLevel.Signed });
    });

    test('names a saved level the family no longer declares', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={connectors}
                declarationsByConnector={declarationsByConnector}
                initialDraft={{ connectorUuid: 'c-pades', familyCode: 'cades', level: SignatureLevel.Timestamped }}
            />,
        );

        await expect(page.getByText(`CAdES of PAdES Connector no longer declares the level ${SignatureLevel.Timestamped}.`)).toBeVisible();
        await expect(page.getByTestId('select-signatureLevel-trigger')).toBeVisible();
    });

    test('shows the picker of a saved family that a sole-family connector no longer declares', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={connectors}
                declarationsByConnector={declarationsByConnector}
                initialDraft={{ connectorUuid: 'c-pades-only', familyCode: 'xades' }}
            />,
        );

        await expect(page.getByText('PAdES-Only Connector no longer declares the Document Signing family xades.')).toBeVisible();
        await expect(page.getByTestId('select-signatureFamily-trigger')).toBeVisible();
    });

    test('keeps the family picker where the user repaired a saved family', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={connectors}
                declarationsByConnector={declarationsByConnector}
                initialDraft={{ connectorUuid: 'c-pades-only', familyCode: 'xades' }}
            />,
        );

        await choose(page, 'signatureFamily', 'PAdES');

        await expectDraft(page, { connectorUuid: 'c-pades-only', familyCode: 'pades' });
        await expect(page.getByTestId('select-signatureFamily-trigger')).toBeFocused();
    });

    test('keeps the level picker where the user repaired a saved level', async ({ mount, page }) => {
        await mountRepairedCadesLevel(mount, page);

        await expectDraft(page, { connectorUuid: 'c-pades', familyCode: 'cades', level: SignatureLevel.Signed });
        await expect(page.getByTestId('select-signatureLevel-trigger')).toBeFocused();
    });

    test('hides a repaired picker again once the form puts another connector in place', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={connectors}
                declarationsByConnector={declarationsByConnector}
                initialDraft={{ connectorUuid: 'c-pades-only', familyCode: 'xades' }}
                replacementDrafts={[{ connectorUuid: 'c-custom' }]}
            />,
        );
        await choose(page, 'signatureFamily', 'PAdES');

        await page.getByRole('button', { name: 'Replace draft with c-custom' }).click();

        await expectDraft(page, { connectorUuid: 'c-custom', familyCode: 'x-vendor-family', level: SignatureLevel.Signed });
        await expect(page.getByTestId('select-signatureFamily-trigger')).toBeHidden();
    });

    test('hides a repaired picker when the form puts its connector back in place', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={connectors}
                declarationsByConnector={declarationsByConnector}
                initialDraft={{ connectorUuid: 'c-pades-only', familyCode: 'xades' }}
                replacementDrafts={[{ connectorUuid: 'c-custom' }, { connectorUuid: 'c-pades-only' }]}
            />,
        );
        await choose(page, 'signatureFamily', 'PAdES');
        await page.getByRole('button', { name: 'Replace draft with c-custom' }).click();
        await expectDraft(page, { connectorUuid: 'c-custom', familyCode: 'x-vendor-family', level: SignatureLevel.Signed });

        await page.getByRole('button', { name: 'Replace draft with c-pades-only' }).click();

        await expectDraft(page, { connectorUuid: 'c-pades-only', familyCode: 'pades' });
        await expect(page.getByTestId('select-signatureFamily-trigger')).toBeHidden();
    });

    test('offers an unnamed level under its platform label', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={connectors}
                declarationsByConnector={declarationsByConnector}
                initialDraft={{ connectorUuid: 'c-unnamed' }}
                platformEnums={{
                    [PlatformEnum.SignatureLevel]: {
                        [SignatureLevel.Signed]: { code: SignatureLevel.Signed, label: 'Signed' },
                        [SignatureLevel.Timestamped]: { code: SignatureLevel.Timestamped, label: 'Timestamped' },
                    },
                }}
            />,
        );

        await page.getByTestId('select-signatureLevel-trigger').click();

        await expect(page.getByRole('option', { name: 'Timestamped', exact: true })).toBeVisible();
    });

    test('hides a repaired picker again once another connector is chosen', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={connectors}
                declarationsByConnector={declarationsByConnector}
                initialDraft={{ connectorUuid: 'c-pades-only', familyCode: 'xades' }}
            />,
        );
        await choose(page, 'signatureFamily', 'PAdES');

        await choose(page, 'contentSigningFormattingConnector', 'Custom Connector');

        await expect(page.getByTestId('select-signatureFamily-trigger')).toBeHidden();
    });

    test('hides a repaired level picker again once the user leaves its family and comes back', async ({ mount, page }) => {
        await mountRepairedCadesLevel(mount, page);
        await choose(page, 'signatureFamily', 'PAdES');

        await choose(page, 'signatureFamily', 'CAdES');

        await expectDraft(page, { connectorUuid: 'c-pades', familyCode: 'cades', level: SignatureLevel.Signed });
        await expect(page.getByTestId('select-signatureLevel-trigger')).toBeHidden();
    });

    test('hides a repaired level picker again once another connector is chosen', async ({ mount, page }) => {
        await mountRepairedCadesLevel(mount, page);

        await choose(page, 'contentSigningFormattingConnector', 'Custom Connector');

        await expectDraft(page, { connectorUuid: 'c-custom', familyCode: 'x-vendor-family', level: SignatureLevel.Signed });
        await expect(page.getByTestId('select-signatureLevel-trigger')).toBeHidden();
    });

    test('keeps a saved connector that the search no longer returns, so it can be cleared', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={[]}
                declarationsByConnector={declarationsByConnector}
                initialDraft={{ connectorUuid: 'c-pades', familyCode: 'pades' }}
            />,
        );
        await expect(page.getByTestId('select-contentSigningFormattingConnector-trigger')).toContainText('c-pades');

        await page.getByTestId('select-contentSigningFormattingConnector-clear').click();

        await expectDraft(page, {});
    });

    test('names a saved family when the connector now declares none', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={connectors}
                declarationsByConnector={declarationsByConnector}
                initialDraft={{ connectorUuid: 'c-empty', familyCode: 'pades' }}
            />,
        );

        await expect(
            page.getByText('Empty Connector does not declare Document Signing. Select the correct signing workflow.'),
        ).toBeVisible();
        await expect(page.getByText('Empty Connector no longer declares the Document Signing family pades.')).toBeVisible();
    });

    test('keeps the list failure beside the saved connector declarations failure', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={[]}
                declarationsByConnector={declarationsByConnector}
                initialDraft={{ connectorUuid: 'c-broken' }}
                failedConnectorsFetch={{ reason: 'Core unreachable' }}
            />,
        );

        await expect(
            page.getByText(
                'The Signature Formatting Connectors could not be listed. Core unreachable The declarations of c-broken could not be read. Connector unreachable',
            ),
        ).toBeVisible();
    });

    test('says why the connector list is empty when the search failed', async ({ mount, page }) => {
        await mount(
            <ContentSigningFormattingFieldsTestWrapper
                connectors={[]}
                declarationsByConnector={declarationsByConnector}
                failedConnectorsFetch={{ reason: 'Core unreachable' }}
            />,
        );

        await expect(page.getByText('The Signature Formatting Connectors could not be listed. Core unreachable')).toBeVisible();
    });
});
