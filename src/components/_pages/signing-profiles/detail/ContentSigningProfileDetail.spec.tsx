import { expect, type Page, test } from '../../../../../playwright/ct-test';
import { expectOffered } from 'components/_pages/test-utils/permissionScenarioAssertions';
import { ResourceAction } from 'types/openapi';
import { contentSigningWorkflowTypes } from 'utils/signing-workflow-type';
import { ContentSigningProfileDetailTestWrapper } from './ContentSigningProfileDetailTestWrapper';
import {
    customSigningProfile,
    DOCUMENT_SIGNING_EKU,
    delegatedProfile,
    detailCore,
    ilmNativeProfile,
    memberAllowingProfile,
    namedCertificateProfile,
    noCommonNameProfile,
    otherTypeCertificateProfile,
    signedOnlyCore,
    signedProfile,
    timestampingProfile,
} from './contentSigningDetailFixtures';
import { openTab, requests, row } from './signingProfileDetailTestHelpers';

async function answers(page: Page): Promise<string[]> {
    return JSON.parse((await page.getByTestId('answers').textContent()) ?? '[]') as string[];
}

test.describe('Content-signing profile detail', () => {
    test('shows the family label and the level under the name Core gives it', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={detailCore} />);
        await openTab(page, 'Document Signing Properties');

        await expect(row(page, 'Signature Formatting Connector').getByRole('link', { name: 'PAdES Connector' })).toHaveAttribute(
            'href',
            '/connectors/detail/c-pades',
        );
        await expect(row(page, 'Signature Family').getByRole('cell').nth(1)).toHaveText('PAdES');
        await expect(row(page, 'Signature Level').getByRole('cell').nth(1)).toHaveText('PAdES-B-T');
        await expect(row(page, 'Timestamp Source').getByRole('link', { name: 'Durable TSA' })).toHaveAttribute(
            'href',
            '/signingprofiles/detail/tsa-1',
        );
        await expect(page.getByText('Signature Formatting Connector Attributes')).toBeVisible();
        await expect(page.getByText('Contract')).toBeVisible();
        expect(await requests(page)).toContainEqual({
            type: 'listSignatureFormattingConnectorDeclarations',
            payload: { connectorUuid: 'c-pades', signingProfileUuid: 'sp-pades' },
        });
    });

    test('names the workflow type of a custom-signing profile', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, profile: customSigningProfile }} />);
        await openTab(page, 'Custom Signing Properties');

        await expect(page.getByText('Custom Signing Workflow Configuration')).toBeVisible();
    });

    test('shows the saved family and level when the connector declares the family for another workflow type', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, profile: customSigningProfile }} />);
        await openTab(page, 'Custom Signing Properties');
        await expect.poll(() => answers(page)).toContain('listSignatureFormattingConnectorDeclarationsSuccess');

        await expect(row(page, 'Signature Family').getByRole('cell').nth(1)).toHaveText('pades');
        await expect(row(page, 'Signature Level').getByRole('cell').nth(1)).not.toContainText('PAdES');
    });

    test('names the allowed signing request attributes as the form does, with the saved name as the tooltip', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={detailCore} />);
        await openTab(page, 'Document Signing Properties');

        const allowed = row(page, 'Allowed Signing Request Attributes');
        await expect(allowed.getByText('Signature appearance', { exact: true })).toHaveAttribute('title', 'signature_appearance');
        await expect(allowed.getByText('Timestamp policy', { exact: true })).toHaveAttribute('title', 'timestamp-policy');
        expect(await requests(page)).toContainEqual({
            type: 'listContentSigningProfileAttributes',
            payload: { connectorUuid: 'c-pades', family: 'pades', level: 'timestamped', signingProfileUuid: 'sp-pades' },
        });
    });

    test('names a signing request attribute allowed on its own after its group and its label', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, profile: memberAllowingProfile }} />);
        await openTab(page, 'Document Signing Properties');

        const allowed = row(page, 'Allowed Signing Request Attributes');
        await expect(allowed.getByText('Signature appearance: stamp-page', { exact: true })).toHaveAttribute('title', 'stamp-page');
    });

    test('shows the saved signing request attribute names when the connector’s attributes cannot be read', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileDetailTestWrapper core={{ ...detailCore, signingRequestAttributes: { refusal: 'Connector is down' } }} />,
        );
        await openTab(page, 'Document Signing Properties');
        await expect.poll(() => answers(page)).toContain('listContentSigningProfileAttributesFailure');

        const allowed = row(page, 'Allowed Signing Request Attributes');
        await expect(allowed.getByText('signature_appearance', { exact: true })).not.toHaveAttribute('title');
        await expect(allowed.getByText('timestamp-policy', { exact: true })).toBeVisible();
    });

    test('falls back to the family code when the declarations cannot be read', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, declarations: { refusal: 'Connector is down' } }} />);
        await openTab(page, 'Document Signing Properties');
        await expect.poll(() => answers(page)).toContain('listSignatureFormattingConnectorDeclarationsFailure');

        await expect(row(page, 'Signature Family').getByRole('cell').nth(1)).toHaveText('pades');
    });

    test('shows no timestamp source at the SIGNED level', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, profile: signedProfile }} />);
        await openTab(page, 'Document Signing Properties');

        await expect(row(page, 'Signature Family')).toBeVisible();
        await expect(row(page, 'Timestamp Source')).toHaveCount(0);
        await expect(row(page, 'Allowed Signing Request Attributes')).toContainText('None');
    });

    test('shows the SIGNED level when the connector offers higher levels', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, profile: signedProfile }} />);
        await openTab(page, 'Document Signing Properties');
        await expect.poll(() => answers(page)).toContain('listSignatureFormattingConnectorDeclarationsSuccess');

        await expect(row(page, 'Signature Level').getByRole('cell').nth(1)).toHaveText('PAdES-B-B');
    });

    test('shows no level when the connector offers only SIGNED', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={signedOnlyCore} />);
        await openTab(page, 'Document Signing Properties');
        await expect.poll(() => answers(page)).toContain('listSignatureFormattingConnectorDeclarationsSuccess');

        await expect(row(page, 'Signature Family').getByRole('cell').nth(1)).toHaveText('PAdES');
        await expect(row(page, 'Signature Level')).toHaveCount(0);
    });

    test('shows the SIGNED level when the declarations cannot be read', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileDetailTestWrapper
                core={{ ...detailCore, profile: signedProfile, declarations: { refusal: 'Connector is down' } }}
            />,
        );
        await openTab(page, 'Document Signing Properties');
        await expect.poll(() => answers(page)).toContain('listSignatureFormattingConnectorDeclarationsFailure');

        await expect(row(page, 'Signature Level').getByRole('cell').nth(1)).toHaveText('signed');
    });

    test('shows a level above SIGNED when the declarations cannot be read', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, declarations: { refusal: 'Connector is down' } }} />);
        await openTab(page, 'Document Signing Properties');
        await expect.poll(() => answers(page)).toContain('listSignatureFormattingConnectorDeclarationsFailure');

        await expect(row(page, 'Signature Level').getByRole('cell').nth(1)).toHaveText('timestamped');
    });

    test('shows the certificate purpose on the Signing Scheme tab', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={detailCore} />);
        await openTab(page, 'Document Signing Properties');
        await expect(row(page, 'Signature Family')).toBeVisible();
        await expect(row(page, 'Require Non-Repudiation')).toHaveCount(0);
        await expect(row(page, 'Required Extended Key Usages')).toHaveCount(0);

        await openTab(page, 'Signing Scheme');

        await expect(row(page, 'Require Non-Repudiation')).toContainText('Enabled');
        await expect(row(page, 'Required Extended Key Usages')).toContainText(DOCUMENT_SIGNING_EKU);
    });

    test('requires no extended key usage when the profile sets none', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, profile: signedProfile }} />);
        await openTab(page, 'Signing Scheme');

        await expect(row(page, 'Required Extended Key Usages')).toContainText('None required');
    });

    test('offers ILM Native instead of the TSP protocol', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={detailCore} />);
        await openTab(page, 'Protocols');

        await expect(row(page, 'ILM Native')).toContainText('Disabled');
        await expect(page.getByText('Timestamping Protocol (TSA)')).toHaveCount(0);
        const sent = (await requests(page)).map((request) => request.type);
        expect(sent).toContain('listSupportedProtocols');
        expect(sent).not.toContain('getTspActivationDetails');
    });

    test('activates ILM Native without a confirmation', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={detailCore} />);
        await openTab(page, 'Protocols');

        await row(page, 'ILM Native').getByRole('button', { name: 'Activate', exact: true }).click();

        await expect(row(page, 'ILM Native')).toContainText('Enabled');
        expect(await requests(page)).toContainEqual({ type: 'activateIlmNative', payload: { uuid: 'sp-pades' } });
    });

    test('deactivates ILM Native once confirmed', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, profile: ilmNativeProfile }} />);
        await openTab(page, 'Protocols');

        await row(page, 'ILM Native').getByRole('button', { name: 'Deactivate', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Deactivate ILM Native Protocol' })).toBeVisible();
        expect((await requests(page)).map((request) => request.type)).not.toContain('deactivateIlmNative');

        await page.getByRole('button', { name: 'Deactivate', exact: true }).last().click();

        await expect(row(page, 'ILM Native')).toContainText('Disabled');
        expect(await requests(page)).toContainEqual({ type: 'deactivateIlmNative', payload: { uuid: 'sp-pades' } });
    });

    test('closes the ILM Native deactivation when another profile opens', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, profile: ilmNativeProfile }} />);
        await openTab(page, 'Protocols');
        await row(page, 'ILM Native').getByRole('button', { name: 'Deactivate', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Deactivate ILM Native Protocol' })).toBeVisible();

        await page.getByText('Open another profile').dispatchEvent('click');

        await expect(page.getByRole('heading', { name: 'Deactivate ILM Native Protocol' })).toHaveCount(0);
        expect((await requests(page)).map((request) => request.type)).not.toContain('deactivateIlmNative');
    });

    test('names the reason Core refuses the supported protocols', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileDetailTestWrapper core={{ ...detailCore, supportedProtocols: { refusal: 'Core unavailable' } }} />,
        );
        await openTab(page, 'Protocols');

        await expect(page.getByText('Failed to list the supported protocols: Core unavailable')).toBeVisible();
    });

    test('offers no ILM Native action to a user who may not update the profile', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={detailCore} allowedActions={[ResourceAction.Detail]} />);
        await openTab(page, 'Protocols');

        await expect(row(page, 'ILM Native')).toContainText('Disabled');
        await expect(row(page, 'ILM Native').getByRole('button', { name: 'Activate', exact: true })).toBeDisabled();
    });

    for (const workflowType of contentSigningWorkflowTypes)
        test(`offers the document signing tool for a ${workflowType} profile`, async ({ mount, page }) => {
            const profile = { ...ilmNativeProfile, workflow: { ...ilmNativeProfile.workflow, type: workflowType } };
            await mount(
                <ContentSigningProfileDetailTestWrapper
                    core={{ ...detailCore, profile }}
                    allowedActions={[ResourceAction.Detail, ResourceAction.Sign]}
                />,
            );

            await expect(page.getByTestId('signDocument-button')).toBeEnabled();
        });

    test('opens the document signing tool for an enabled profile with ILM Native active', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileDetailTestWrapper
                core={{ ...detailCore, profile: ilmNativeProfile }}
                allowedActions={[ResourceAction.Detail, ResourceAction.Sign]}
            />,
        );
        await page.getByTestId('signDocument-button').click();

        await expect(page.getByText('Sign document tool')).toBeVisible();
    });

    test('keeps the document signing tool off for a profile without ILM Native active', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileDetailTestWrapper core={detailCore} allowedActions={[ResourceAction.Detail, ResourceAction.Sign]} />,
        );

        await expect(page.getByTestId('signDocument-button')).toBeDisabled();
    });

    test('keeps the document signing tool off for a disabled profile', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileDetailTestWrapper
                core={{ ...detailCore, profile: { ...ilmNativeProfile, enabled: false } }}
                allowedActions={[ResourceAction.Detail, ResourceAction.Sign]}
            />,
        );

        await expect(page.getByTestId('signDocument-button')).toBeDisabled();
    });

    test('withholds the document signing tool from a user who may not sign with the profile', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, profile: ilmNativeProfile }} />);

        await expectOffered(page.getByTestId('signDocument-button'), false);
    });

    test('refuses ILM Native for a profile that delegates signing', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, profile: delegatedProfile }} />);
        await openTab(page, 'Protocols');

        const activate = row(page, 'ILM Native').getByRole('button', { name: 'Activate', exact: true });
        await expect(activate).toBeDisabled();
        await activate.hover();
        await expect(page.getByRole('tooltip')).toContainText('This profile delegates signing.');
    });
});

test.describe('Signing profile detail — signing certificate', () => {
    for (const [name, profile, linkText] of [
        ['its display name', namedCertificateProfile, 'Qualified Cert'],
        ['its UUID when an X.509 certificate has no common name', noCommonNameProfile, 'cert-nr'],
        ['its display name when its type has no common name', otherTypeCertificateProfile, 'web-01 host key'],
    ] as const) {
        test(`links the certificate by ${name}`, async ({ mount, page }) => {
            await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, profile }} />);
            await openTab(page, 'Signing Scheme');

            const link = row(page, 'Certificate').getByRole('link');
            await expect(link).toHaveAttribute('href', '/certificates/detail/cert-nr');
            await expect(link).toHaveText(`${linkText}SN: 2`);
        });
    }
});

test.describe('Signing profile detail — certificate purpose', () => {
    test('shows no certificate purpose for a delegated scheme', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, profile: delegatedProfile }} />);
        await openTab(page, 'Signing Scheme');

        await expect(row(page, 'Signing Scheme')).toContainText('Delegated');
        await expect(row(page, 'Require Non-Repudiation')).toHaveCount(0);
        await expect(row(page, 'Required Extended Key Usages')).toHaveCount(0);
    });

    test('shows no certificate purpose for a timestamping profile', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={{ ...detailCore, profile: timestampingProfile }} />);
        await openTab(page, 'Signing Scheme');

        await expect(row(page, 'Certificate').getByRole('link')).toBeVisible();
        await expect(row(page, 'Require Non-Repudiation')).toHaveCount(0);
        await expect(row(page, 'Required Extended Key Usages')).toHaveCount(0);
    });

    test('drops the certificate purpose of the profile it leaves', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={detailCore} />);
        await openTab(page, 'Signing Scheme');
        await expect(row(page, 'Required Extended Key Usages')).toContainText(DOCUMENT_SIGNING_EKU);

        await page.getByText('Open another profile').dispatchEvent('click');
        await openTab(page, 'Signing Scheme');

        await expect(page.getByText('Signing Scheme Configuration')).toBeVisible();
        await expect(row(page, 'Required Extended Key Usages')).toHaveCount(0);
    });
});
