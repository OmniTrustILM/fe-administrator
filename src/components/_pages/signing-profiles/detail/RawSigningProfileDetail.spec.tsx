import { expect, test } from 'playwright/ct-test';
import { ResourceAction } from 'types/openapi';
import { ContentSigningProfileDetailTestWrapper } from './ContentSigningProfileDetailTestWrapper';
import { DOCUMENT_SIGNING_EKU, rawDetailCore, rawIlmNativeDetailCore, rawWithoutPurposeDetailCore } from './rawSigningDetailFixtures';
import { openTab, requests, row } from './signingProfileDetailTestHelpers';

test.describe('Raw-signing profile detail', () => {
    test('has no workflow tab', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={rawDetailCore} />);

        await expect(page.getByRole('tab')).toHaveText(['Details', 'Signing Scheme', 'Record Policy', 'Protocols', 'Comments']);
    });

    test('shows the raw-signing certificate purpose on the Signing Scheme tab', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={rawDetailCore} />);
        await openTab(page, 'Signing Scheme');

        await expect(row(page, 'Require Non-Repudiation')).toContainText('Enabled');
        await expect(row(page, 'Required Extended Key Usages')).toContainText(DOCUMENT_SIGNING_EKU);
        await expect(row(page, 'Signature Family')).toHaveCount(0);
    });

    test('requires no extended key usage when the profile sets none', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={rawWithoutPurposeDetailCore} />);
        await openTab(page, 'Signing Scheme');

        await expect(row(page, 'Required Extended Key Usages')).toContainText('None required');
        await expect(row(page, 'Require Non-Repudiation')).toContainText('Disabled');
    });

    test('keeps the document signing tool off for a raw-signing profile with ILM Native active', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileDetailTestWrapper
                core={rawIlmNativeDetailCore}
                allowedActions={[ResourceAction.Detail, ResourceAction.Sign]}
            />,
        );

        await expect(page.getByTestId('signDocument-button')).toBeDisabled();
    });

    test('activates ILM Native on a raw-signing profile', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={rawDetailCore} />);
        await openTab(page, 'Protocols');

        await row(page, 'ILM Native').getByRole('button', { name: 'Activate', exact: true }).click();

        await expect(row(page, 'ILM Native')).toContainText('Enabled');
        const sent = await requests(page);
        expect(sent).toContainEqual({ type: 'activateIlmNative', payload: { uuid: 'sp-pades' } });
        expect(sent.map((request) => request.type)).not.toContain('getTspActivationDetails');
    });

    test('deactivates ILM Native on a raw-signing profile once confirmed', async ({ mount, page }) => {
        await mount(<ContentSigningProfileDetailTestWrapper core={rawIlmNativeDetailCore} />);
        await openTab(page, 'Protocols');

        await row(page, 'ILM Native').getByRole('button', { name: 'Deactivate', exact: true }).click();
        await page.getByRole('button', { name: 'Deactivate', exact: true }).last().click();

        await expect(row(page, 'ILM Native')).toContainText('Disabled');
        expect(await requests(page)).toContainEqual({ type: 'deactivateIlmNative', payload: { uuid: 'sp-pades' } });
    });
});
