import type { Page } from '@playwright/test';
import { expect, test } from '../../../../playwright/ct-test';
import type { CertificateListResponseModel } from 'types/certificate';
import { ResourceAction, TrustedCertificatePlatformSource } from 'types/openapi';
import TrustedCertificateAddDialogWithStore from './TrustedCertificateAddDialogWithStore';

const selfHosted = { managed: false, source: TrustedCertificatePlatformSource.None, certificates: [] };
const saas = { managed: true, source: TrustedCertificatePlatformSource.Provisioning, certificates: [], sync: { initialImportDone: true } };

const candidate = (uuid: string, subjectDn: string, issuerDn: string) =>
    ({ uuid, subjectDn, issuerDn, notAfter: '2030-01-01T00:00:00Z' }) as unknown as CertificateListResponseModel;

const candidates = [candidate('cert-a', 'CN=Root A', 'CN=Root A'), candidate('cert-b', 'CN=Issuing B', 'CN=Root A')];

async function dispatchedAdds(page: Page) {
    const recorded = JSON.parse((await page.getByTestId('dispatched').textContent()) ?? '[]') as { type: string; payload: unknown }[];
    return recorded.filter((action) => action.type === 'trustedCertificates/addTrustedCertificates').map((action) => action.payload);
}

test.describe('TrustedCertificateAddDialog', () => {
    test('adds two inventory certificates with validation only on self-hosted', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore platform={selfHosted} candidates={candidates} trustActions={[ResourceAction.Create]} />,
        );

        await page.getByTestId('trusted-certificates-candidate-cert-a').check();
        await page.getByTestId('trusted-certificates-candidate-cert-b').check();
        await expect(page.getByTestId('trusted-certificates-purposes')).toHaveCount(0);
        await page.getByRole('button', { name: 'Add 2 certificates' }).click();

        expect(await dispatchedAdds(page)).toEqual([{ request: { certificateUuids: ['cert-a', 'cert-b'], purposes: ['validation'] } }]);
    });

    test('shows the subject, issuer and expiry of each candidate', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore platform={selfHosted} candidates={candidates} trustActions={[ResourceAction.Create]} />,
        );

        const picker = page.getByTestId('trusted-certificates-candidate-picker');
        await expect(picker.getByText('CN=Issuing B')).toBeVisible();
        await expect(picker.getByText('Issuer: CN=Root A').nth(1)).toBeVisible();
        await expect(picker.getByText(/Expires/).first()).toBeVisible();
    });

    test('keeps dialog open on partial failure', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={saas}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                lastResult={{
                    items: [
                        { reference: 'cert-a', success: false, message: 'The certificate is archived' },
                        { reference: 'cert-b', uuid: 'tc-b', success: true },
                    ],
                }}
            />,
        );

        await expect(page.getByRole('dialog')).toBeVisible();
        await expect(page.getByTestId('trusted-certificates-add-result-cert-a')).toContainText('CN=Root A');
        await expect(page.getByTestId('trusted-certificates-add-result-cert-a')).toContainText('The certificate is archived');
        await expect(page.getByTestId('trusted-certificates-add-result-cert-b')).toHaveCount(0);
    });

    test('stays open on a refused item and keeps only the refused certificate selected', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={selfHosted}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                simulatedResult={{
                    items: [
                        { reference: 'cert-a', uuid: 'tc-a', success: true },
                        { reference: 'cert-b', success: false, message: 'Expired' },
                    ],
                }}
            />,
        );

        await page.getByTestId('trusted-certificates-candidate-cert-a').check();
        await page.getByTestId('trusted-certificates-candidate-cert-b').check();
        await page.getByRole('button', { name: 'Add 2 certificates' }).click();
        await page.getByTestId('simulate-add-result').dispatchEvent('click');

        await expect(page.getByTestId('closed')).toHaveText('0');
        await expect(page.getByTestId('trusted-certificates-add-result-cert-b')).toContainText('Expired');
        await expect(page.getByTestId('trusted-certificates-candidate-cert-a')).not.toBeChecked();
        await expect(page.getByTestId('trusted-certificates-candidate-cert-b')).toBeChecked();
    });

    test('closes once every certificate is added', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={selfHosted}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                simulatedResult={{ items: [{ reference: 'cert-a', uuid: 'tc-a', success: true }] }}
            />,
        );

        await page.getByTestId('trusted-certificates-candidate-cert-a').check();
        await page.getByRole('button', { name: 'Add 1 certificate' }).click();
        await page.getByTestId('simulate-add-result').dispatchEvent('click');

        await expect(page.getByTestId('closed')).toHaveText('1');
        const recorded = await page.getByTestId('dispatched').textContent();
        expect(recorded).toContain('trustedCertificates/clearLastResult');
    });

    test('hides the upload tab without certificate create', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore platform={saas} candidates={candidates} trustActions={[ResourceAction.Create]} />,
        );

        await expect(page.getByRole('tab', { name: 'From inventory' })).toBeVisible();
        await expect(page.getByRole('tab', { name: 'Upload file' })).toHaveCount(0);
        await expect(page.getByTestId('trusted-certificates-add-file')).toHaveCount(0);
    });

    test('offers the upload tab with certificate create', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={saas}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                certificateActions={[ResourceAction.Create]}
            />,
        );

        await page.getByRole('tab', { name: 'Upload file' }).click();
        await expect(page.getByTestId('trusted-certificates-add-file')).toBeVisible();
        await expect(page.getByTestId('trusted-certificates-candidate-picker')).toHaveCount(0);
        await expect(page.getByTestId('trusted-certificates-purposes')).toBeVisible();
    });

    test('shows the platform purpose with its sign-in note when managed', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore platform={saas} candidates={candidates} trustActions={[ResourceAction.Create]} />,
        );

        const purposes = page.getByTestId('trusted-certificates-purposes');
        await expect(purposes.getByText('Validation', { exact: true })).toBeVisible();
        await expect(purposes.getByText('Platform', { exact: true })).toBeVisible();
        await expect(purposes.getByText(/certificate sign-in/)).toBeVisible();
        await expect(page.getByTestId('trusted-certificates-purpose-validation')).toBeChecked();
        await expect(page.getByTestId('trusted-certificates-purpose-platform')).not.toBeChecked();
    });

    test('sends the chosen purposes when managed and refuses none', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore platform={saas} candidates={candidates} trustActions={[ResourceAction.Create]} />,
        );

        await page.getByTestId('trusted-certificates-candidate-cert-a').check();
        await page.getByTestId('trusted-certificates-purpose-validation').uncheck();
        await expect(page.getByRole('button', { name: 'Add 1 certificate' })).toBeDisabled();

        await page.getByTestId('trusted-certificates-purpose-platform').check();
        await page.getByRole('button', { name: 'Add 1 certificate' }).click();

        expect(await dispatchedAdds(page)).toEqual([{ request: { certificateUuids: ['cert-a'], purposes: ['platform'] } }]);
    });

    test('ticks the preselected certificate and searches the inventory', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={selfHosted}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                preselect="cert-b"
            />,
        );

        await expect(page.getByTestId('trusted-certificates-candidate-cert-b')).toBeChecked();
        await expect(page.getByRole('button', { name: 'Add 1 certificate' })).toBeEnabled();

        const search = page.getByTestId('trusted-certificates-candidate-search');
        await search.click();
        await search.fill('Issuing');
        await expect(page.getByTestId('dispatched')).toContainText(
            '{"type":"trustedCertificates/listCandidates","payload":{"search":"Issuing"}}',
        );
    });

    test('keeps a preselected certificate the search does not list visible and removable', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={selfHosted}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                preselect="cert-z"
            />,
        );

        const pinned = page.getByTestId('trusted-certificates-candidate-cert-z');
        await expect(pinned).toBeChecked();
        await pinned.uncheck();
        await expect(page.getByRole('button', { name: 'Add 0 certificates' })).toBeDisabled();
    });

    test('says when more certificates match than the picker shows', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={selfHosted}
                candidates={candidates}
                candidatesTruncated
                trustActions={[ResourceAction.Create]}
            />,
        );

        await expect(page.getByTestId('trusted-certificates-candidates-truncated')).toContainText('refine the search');
    });
});
