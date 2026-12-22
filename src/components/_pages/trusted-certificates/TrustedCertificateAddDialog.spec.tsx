import type { Page } from '@playwright/test';
import { expect, test } from '../../../../playwright/ct-test';
import type { CertificateListResponseModel } from 'types/certificate';
import { ResourceAction, TrustedCertificatePlatformSource } from 'types/openapi';
import TrustedCertificateAddDialogWithStore from './TrustedCertificateAddDialogWithStore';

const selfHosted = { managed: false, source: TrustedCertificatePlatformSource.None };
const saas = { managed: true, source: TrustedCertificatePlatformSource.Provisioning, sync: { initialImportDone: true } };

const candidate = (uuid: string, subjectDn: string, issuerDn: string) =>
    ({ uuid, subjectDn, issuerDn, notAfter: '2030-01-01T00:00:00Z' }) as unknown as CertificateListResponseModel;

const PEM = '-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIUQ2FUZXN0Um9vdA==\n-----END CERTIFICATE-----\n';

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

    test('lists each refused item with its certificate subject', async ({ mount, page }) => {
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

    test('keeps dialog open on partial failure', async ({ mount, page }) => {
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
        await expect(page.getByTestId('trusted-certificates-add-results')).toHaveAttribute('role', 'alert');
        await expect(page.getByTestId('trusted-certificates-candidate-cert-a')).not.toBeChecked();
        await expect(page.getByTestId('trusted-certificates-candidate-cert-b')).toBeChecked();
        // The added certificate is trusted now, so the inventory is searched again rather than filtered here.
        const searches = async () =>
            (JSON.parse((await page.getByTestId('dispatched').textContent()) ?? '[]') as { type: string }[]).filter(
                (action) => action.type === 'trustedCertificates/listCandidates',
            ).length;
        await expect.poll(searches).toBe(2);
    });

    // Core keeps the trust when the platform refuses it, so the add succeeds with a message the admin has to see.
    test('stays open to show a message on a certificate that was added', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={saas}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                simulatedResult={{
                    items: [{ reference: 'cert-a', uuid: 'tc-a', success: true, message: 'The platform refused the certificate' }],
                }}
            />,
        );

        await page.getByTestId('trusted-certificates-candidate-cert-a').check();
        await page.getByRole('button', { name: 'Add 1 certificate' }).click();
        await page.getByTestId('simulate-add-result').dispatchEvent('click');

        await expect(page.getByTestId('closed')).toHaveText('0');
        await expect(page.getByTestId('trusted-certificates-add-notes')).toContainText('Added, with a note:');
        await expect(page.getByTestId('trusted-certificates-add-note-cert-a')).toHaveText(
            'CN=Root A: The platform refused the certificate',
        );
        await expect(page.getByTestId('trusted-certificates-add-results')).toHaveCount(0);
        await expect(page.getByTestId('trusted-certificates-candidate-cert-a')).not.toBeChecked();
    });

    // The add trusted the certificate, so the search the picker runs next no longer lists it.
    test('keeps naming a noted certificate once the search no longer lists it', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={saas}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                simulatedResult={{
                    items: [{ reference: 'cert-a', uuid: 'tc-a', success: true, message: 'The platform refused the certificate' }],
                }}
            />,
        );

        await page.getByTestId('trusted-certificates-candidate-cert-a').check();
        await page.getByRole('button', { name: 'Add 1 certificate' }).click();
        await page.getByTestId('simulate-add-result').dispatchEvent('click');
        await page.getByTestId('simulate-empty-search').dispatchEvent('click');

        await expect(page.getByTestId('trusted-certificates-candidate-cert-a')).toHaveCount(0);
        await expect(page.getByTestId('trusted-certificates-add-note-cert-a')).toHaveText(
            'CN=Root A: The platform refused the certificate',
        );
    });

    // A retry sends only what was refused, and the note on what was added stays on screen until the retry answers.
    test('keeps naming an earlier note while a retry of the refused certificate runs', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={saas}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                simulatedResult={{
                    items: [
                        { reference: 'cert-a', success: false, message: 'Expired' },
                        { reference: 'cert-b', uuid: 'tc-b', success: true, message: 'The platform refused the certificate' },
                    ],
                }}
            />,
        );

        await page.getByTestId('trusted-certificates-candidate-cert-a').check();
        await page.getByTestId('trusted-certificates-candidate-cert-b').check();
        await page.getByRole('button', { name: 'Add 2 certificates' }).click();
        await page.getByTestId('simulate-add-result').dispatchEvent('click');
        await page.getByTestId('simulate-empty-search').dispatchEvent('click');
        await page.getByRole('button', { name: 'Add 1 certificate' }).click();

        await expect(page.getByTestId('trusted-certificates-add-note-cert-b')).toHaveText(
            'CN=Issuing B: The platform refused the certificate',
        );
    });

    // Every write reports into the one result the dialog reads, so an add sent beside another write could take its result.
    test('adds nothing while another write runs, however the dialog was opened', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={selfHosted}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                certificateActions={[ResourceAction.Create]}
                preselect="cert-a"
                isApplying
            />,
        );

        await expect(page.getByTestId('trusted-certificates-candidate-cert-a')).toBeChecked();
        await expect(page.getByRole('button', { name: 'Add 1 certificate' })).toBeDisabled();

        await page.getByRole('tab', { name: 'Upload file' }).click();
        await page
            .getByTestId('trusted-certificates-add-file')
            .locator('input[type="file"]')
            .setInputFiles({ name: 'root.pem', mimeType: 'application/x-pem-file', buffer: Buffer.from(PEM) });
        await page.getByRole('button', { name: 'Upload and add' }).click();

        expect(await dispatchedAdds(page)).toEqual([]);
    });

    test('offers no change to the selection while an add runs', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={selfHosted}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                isAdding
            />,
        );

        await expect(page.getByTestId('trusted-certificates-candidate-cert-a')).toBeDisabled();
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
            '{"type":"trustedCertificates/listCandidates","payload":{"search":"Issuing","pageNumber":1}}',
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

    test('pages through every certificate the search matched', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={selfHosted}
                candidates={candidates}
                candidatesTotal={45}
                trustActions={[ResourceAction.Create]}
            />,
        );

        const range = page.getByTestId('trusted-certificates-candidates-range');
        await expect(range).toHaveText('1–20 of 45');
        await expect(page.getByTestId('trusted-certificates-candidates-previous')).toBeDisabled();

        await page.getByTestId('trusted-certificates-candidates-next').click();
        await expect(range).toHaveText('21–40 of 45');
        await expect(page.getByTestId('dispatched')).toContainText(
            '{"type":"trustedCertificates/listCandidates","payload":{"search":"","pageNumber":2}}',
        );
        await page.getByTestId('trusted-certificates-candidates-next').click();
        await expect(range).toHaveText('41–45 of 45');
        await expect(page.getByTestId('trusted-certificates-candidates-next')).toBeDisabled();
    });

    test('shows no pages when one page holds every match', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore platform={selfHosted} candidates={candidates} trustActions={[ResourceAction.Create]} />,
        );

        await expect(page.getByTestId('trusted-certificates-candidate-cert-a')).toBeVisible();
        await expect(page.getByTestId('trusted-certificates-candidates-range')).toHaveCount(0);
    });

    test('settles when the preselected certificate is also on the page', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={selfHosted}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                preselect="cert-a"
                preselectedCandidate={candidate('cert-a', 'CN=Root A', 'CN=Root A')}
            />,
        );

        await expect(page.getByTestId('trusted-certificates-candidate-cert-a')).toBeChecked();
        // React schedules every render through a message channel, so a dialog that keeps re-rendering keeps posting to it.
        await page.addScriptTag({
            content: `window.__scheduled = 0;
                const post = MessagePort.prototype.postMessage;
                MessagePort.prototype.postMessage = function (...args) { window.__scheduled++; return post.apply(this, args); };`,
        });
        await page.waitForTimeout(500); // NOSONAR(S2925): proving the dialog stops re-rendering needs time to pass
        expect(await page.evaluate(() => (window as unknown as { __scheduled: number }).__scheduled)).toBeLessThan(10);
    });

    test('names a refused preselected certificate the search does not list', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={selfHosted}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                preselect="cert-z"
                preselectedCandidate={candidate('cert-z', 'CN=Zeta Root', 'CN=Zeta Root')}
                simulatedResult={{ items: [{ reference: 'cert-z', success: false, message: 'Expired' }] }}
            />,
        );

        await page.getByRole('button', { name: 'Add 1 certificate' }).click();
        await page.getByTestId('simulate-add-result').dispatchEvent('click');

        await expect(page.getByTestId('trusted-certificates-add-result-cert-z')).toHaveText('CN=Zeta Root: Expired');
    });

    test('names a preselected certificate the search does not list', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={selfHosted}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                preselect="cert-z"
                preselectedCandidate={candidate('cert-z', 'CN=Zeta Root', 'CN=Zeta Root')}
            />,
        );

        const picker = page.getByTestId('trusted-certificates-candidate-picker');
        await expect(page.getByTestId('trusted-certificates-candidate-cert-z')).toBeChecked();
        await expect(picker.getByText('CN=Zeta Root', { exact: true })).toBeVisible();
        await expect(picker.getByText('Selected certificate cert-z')).toHaveCount(0);
        await expect(page.getByTestId('dispatched')).toContainText(
            '{"type":"trustedCertificates/getPreselectedCandidate","payload":{"uuid":"cert-z"}}',
        );
    });

    test('keeps an unticked preselect unticked after visiting the upload tab', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={selfHosted}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                certificateActions={[ResourceAction.Create]}
                preselect="cert-b"
            />,
        );

        await page.getByTestId('trusted-certificates-candidate-cert-b').uncheck();
        await page.getByRole('tab', { name: 'Upload file' }).click();
        await page.getByRole('tab', { name: 'From inventory' }).click();

        await expect(page.getByTestId('trusted-certificates-candidate-cert-b')).not.toBeChecked();
        await expect(page.getByRole('button', { name: 'Add 0 certificates' })).toBeDisabled();
    });

    test('labels a refused upload as the uploaded file', async ({ mount, page }) => {
        const fingerprint = 'ab'.repeat(32);
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={selfHosted}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                lastResult={{ items: [{ reference: fingerprint, success: false, message: 'Not a CA certificate' }] }}
            />,
        );

        await expect(page.getByTestId(`trusted-certificates-add-result-${fingerprint}`)).toHaveText('Uploaded file: Not a CA certificate');
    });

    test('adds an uploaded file with the chosen purposes', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={saas}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                certificateActions={[ResourceAction.Create]}
            />,
        );

        await page.getByRole('tab', { name: 'Upload file' }).click();
        await page.getByTestId('trusted-certificates-purpose-platform').check();
        await page
            .getByTestId('trusted-certificates-add-file')
            .locator('input[type="file"]')
            .setInputFiles({ name: 'root.pem', mimeType: 'application/x-pem-file', buffer: Buffer.from(PEM) });
        await page.getByRole('button', { name: 'Upload and add' }).click();

        expect(await dispatchedAdds(page)).toEqual([
            { request: { certificateContent: Buffer.from(PEM).toString('base64'), purposes: ['validation', 'platform'] } },
        ]);
    });

    // Without the platform read it is unknown which purposes apply, so adding would guess them.
    test('adds nothing while the platform state is unknown, and says why', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                certificateActions={[ResourceAction.Create]}
                platformUnavailable
            />,
        );

        await page.getByTestId('trusted-certificates-candidate-cert-a').check();
        await expect(page.getByTestId('trusted-certificates-add-platform-unknown')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Add 1 certificate' })).toBeDisabled();

        await page.getByRole('tab', { name: 'Upload file' }).click();
        await page
            .getByTestId('trusted-certificates-add-file')
            .locator('input[type="file"]')
            .setInputFiles({ name: 'root.pem', mimeType: 'application/x-pem-file', buffer: Buffer.from(PEM) });
        await page.getByRole('button', { name: 'Upload and add' }).click();

        expect(await dispatchedAdds(page)).toEqual([]);
    });

    test('keeps the chosen purposes while a platform read fails, and adds with them once it answers', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore platform={saas} candidates={candidates} trustActions={[ResourceAction.Create]} />,
        );

        await page.getByTestId('trusted-certificates-candidate-cert-a').check();
        await page.getByTestId('trusted-certificates-purpose-platform').check();
        await page.getByTestId('trusted-certificates-purpose-validation').uncheck();
        await page.getByTestId('simulate-platform-failure').dispatchEvent('click');

        await expect(page.getByTestId('trusted-certificates-add-platform-unknown')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Add 1 certificate' })).toBeDisabled();

        await page.getByTestId('simulate-platform-success').dispatchEvent('click');
        await expect(page.getByTestId('trusted-certificates-add-platform-unknown')).toHaveCount(0);
        await expect(page.getByTestId('trusted-certificates-purpose-validation')).not.toBeChecked();
        await page.getByRole('button', { name: 'Add 1 certificate' }).click();

        expect(await dispatchedAdds(page)).toEqual([{ request: { certificateUuids: ['cert-a'], purposes: ['platform'] } }]);
    });

    test('sends no second upload while an add is in flight', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateAddDialogWithStore
                platform={selfHosted}
                candidates={candidates}
                trustActions={[ResourceAction.Create]}
                certificateActions={[ResourceAction.Create]}
                isAdding
            />,
        );

        await page.getByRole('tab', { name: 'Upload file' }).click();
        await page
            .getByTestId('trusted-certificates-add-file')
            .locator('input[type="file"]')
            .setInputFiles({ name: 'root.pem', mimeType: 'application/x-pem-file', buffer: Buffer.from(PEM) });
        await page.getByRole('button', { name: 'Upload and add' }).click();

        expect(await dispatchedAdds(page)).toEqual([]);
    });
});
