import type { Page } from '@playwright/test';
import { expect, test } from '../../../../../playwright/ct-test';
import { expectOnlyOffered } from 'components/_pages/test-utils/permissionScenarioAssertions';
import type { CertificateListResponseModel } from 'types/certificate';
import {
    type PlatformBundleCertificateDto,
    ResourceAction,
    TrustedCertificateApplyState,
    TrustedCertificatePlatformSource,
    TrustedCertificatePlatformState,
    TrustedCertificatePurpose,
} from 'types/openapi';
import type { TrustedCertificateModel } from 'types/trusted-certificates';
import TrustedCertificateListWithStore from './TrustedCertificateListWithStore';

const ALL = [ResourceAction.List, ResourceAction.Detail, ResourceAction.Create, ResourceAction.Update, ResourceAction.Delete];

const row = (uuid: string, overrides: Partial<TrustedCertificateModel> = {}): TrustedCertificateModel => ({
    uuid,
    certificateUuid: `cert-${uuid}`,
    subject: `CN=${uuid}`,
    issuer: 'CN=Root',
    notAfter: '2030-01-01T00:00:00Z',
    purposes: [TrustedCertificatePurpose.Validation],
    expiring: false,
    archived: false,
    ...overrides,
});

const saas = {
    managed: true,
    source: TrustedCertificatePlatformSource.Provisioning,
    certificates: [],
    sync: { initialImportDone: true, lastSuccessfulCheckAt: new Date().toISOString() },
};
const selfHosted = { managed: false, source: TrustedCertificatePlatformSource.None, certificates: [] };

const bundleCert = (subject: string, overrides: Partial<PlatformBundleCertificateDto> = {}): PlatformBundleCertificateDto => ({
    subject,
    issuer: subject,
    serialNumber: '01',
    fingerprint: `fp-${subject}`,
    notBefore: '2026-01-01T00:00:00Z',
    notAfter: '2031-01-01T00:00:00Z',
    expiring: false,
    purposes: [TrustedCertificatePurpose.Platform],
    ...overrides,
});

const deploymentWith = (...certificates: PlatformBundleCertificateDto[]) => ({
    managed: false,
    source: TrustedCertificatePlatformSource.Deployment,
    certificates,
});

const tick = (page: Page, uuid: string) => page.locator(`tr[data-id="${uuid}"]`).getByRole('checkbox').check();

async function dispatchedOf(page: Page, type: string) {
    const recorded = JSON.parse((await page.getByTestId('dispatched').textContent()) ?? '[]') as { type: string; payload: unknown }[];
    return recorded.filter((action) => action.type === `trustedCertificates/${type}`).map((action) => action.payload);
}

test.describe('TrustedCertificatesList', () => {
    test('renders SaaS list with purpose, serial, status and state columns and enabled actions', async ({ mount, page }) => {
        const applied = row('tc-1', {
            purposes: [TrustedCertificatePurpose.Validation, TrustedCertificatePurpose.Platform],
            platformState: TrustedCertificatePlatformState.Applied,
            platformStateCheckedAt: new Date().toISOString(),
        });
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[applied]} trustActions={ALL} />);

        await expect(page.getByRole('columnheader', { name: 'Trusted for' })).toBeVisible();
        await expect(page.getByRole('columnheader', { name: 'Serial number' })).toBeVisible();
        await expect(page.getByRole('columnheader', { name: 'Status' })).toBeVisible();
        await expect(page.getByRole('columnheader', { name: 'Platform state' })).toBeVisible();
        await expect(page.locator('tr[data-id="tc-1"]')).toContainText('Applied');
        await expect(page.locator('tr[data-id="tc-1"]')).toContainText('Validation');
        await expect(page.getByTestId('trusted-certificates-subject-tc-1')).toHaveAttribute('href', '/certificates/detail/cert-tc-1');
        await expect(page.getByText(/Platform state checked/)).toBeVisible();
        await expect(page.getByText(/Serial number and fingerprint/)).toHaveCount(0);
        await expect(page.getByText('Trusted Certificates Filter')).toBeVisible();
        await expect(page.getByTestId('trusted-certificates-last-deployment')).toHaveCount(0);

        await expect(page.getByTestId('trusted-certificates-update-button')).toBeDisabled();
        await tick(page, 'tc-1');
        await expectOnlyOffered(
            page.locator('body'),
            ['trusted-certificates-add', 'trusted-certificates-update', 'trusted-certificates-remove'],
            ['trusted-certificates-add', 'trusted-certificates-update', 'trusted-certificates-remove'],
        );
        expect(await dispatchedOf(page, 'getPlatformTrust')).toHaveLength(1);
        expect(await dispatchedOf(page, 'listTrustedCertificates')).toHaveLength(1);
    });

    test('renders self-hosted without bundle', async ({ mount, page }) => {
        await mount(<TrustedCertificateListWithStore platform={selfHosted} rows={[row('tc-1')]} trustActions={ALL} />);

        await expect(page.getByRole('columnheader', { name: 'Expires' })).toBeVisible();
        await expect(page.getByRole('columnheader', { name: 'Trusted for' })).toBeVisible();
        await expect(page.locator('tr[data-id="tc-1"]')).toContainText('Validation');
        await expect(page.getByRole('columnheader', { name: 'Platform state' })).toHaveCount(0);
        await expect(page.getByText('Every certificate here is a validation trust anchor.')).toHaveCount(0);
        await expect(page.getByTestId('trusted-certificates-update-button')).toHaveCount(0);
        await expect(page.getByTestId('trusted-certificates-bundle')).toHaveCount(0);
        await expect(page.getByText(/Platform state checked/)).toHaveCount(0);
    });

    test('renders self-hosted with the bundle widget', async ({ mount, page }) => {
        const deployment = {
            managed: false,
            source: TrustedCertificatePlatformSource.Deployment,
            certificates: [bundleCert('CN=Bundle One'), bundleCert('CN=Bundle Two')],
        };
        await mount(<TrustedCertificateListWithStore platform={deployment} rows={[row('tc-1')]} trustActions={ALL} />);

        const bundle = page.getByTestId('trusted-certificates-bundle');
        await expect(bundle).toContainText('Trusted by the platform (deployment bundle)');
        await expect(bundle.locator('tbody tr')).toHaveCount(2);
        await expect(bundle).toContainText('CN=Bundle Two');
        await expect(bundle).toContainText('Change the bundle in your Helm values or the Platform resource');
        await expect(page.getByText('Platform trust comes from the deployment bundle below and cannot be changed here.')).toBeVisible();
    });

    test('links a bundle certificate to its inventory certificate and shows what each is trusted for', async ({ mount, page }) => {
        const deployment = deploymentWith(
            bundleCert('CN=In Inventory', {
                fingerprint: 'fp-in',
                certificateUuid: 'cert-in',
                purposes: [TrustedCertificatePurpose.Validation, TrustedCertificatePurpose.Platform],
            }),
            bundleCert('CN=Bundle Only', { fingerprint: 'fp-out' }),
        );
        await mount(<TrustedCertificateListWithStore platform={deployment} rows={[row('tc-1')]} trustActions={ALL} />);

        const bundle = page.getByTestId('trusted-certificates-bundle');
        await expect(bundle.getByRole('columnheader', { name: 'Trusted for' })).toBeVisible();
        const link = page.getByTestId('trusted-certificates-bundle-link-fp-in');
        await expect(link).toHaveText('CN=In Inventory');
        await expect(link).toHaveAttribute('href', '/certificates/detail/cert-in');
        const inInventory = bundle.locator('tr[data-id="fp-in"]');
        await expect(inInventory).toContainText('Validation');
        await expect(inInventory).toContainText('Platform');

        const bundleOnly = bundle.locator('tr[data-id="fp-out"]');
        await expect(bundleOnly).toContainText('CN=Bundle Only');
        await expect(bundleOnly.getByRole('link')).toHaveCount(0);
        await expect(bundleOnly).toContainText('Platform');
        await expect(bundleOnly).not.toContainText('Validation');
    });

    test('keeps the inventory link clickable when the bundle certificate has an empty subject', async ({ mount, page }) => {
        const deployment = deploymentWith(bundleCert('', { fingerprint: 'fp-empty', certificateUuid: 'cert-empty' }));
        await mount(<TrustedCertificateListWithStore platform={deployment} rows={[row('tc-1')]} trustActions={ALL} />);

        const link = page.getByTestId('trusted-certificates-bundle-link-fp-empty');
        await expect(link).toHaveText('<empty>');
        await expect(link).toHaveAttribute('href', '/certificates/detail/cert-empty');
    });

    test('shows the list placeholder for an empty bundle issuer', async ({ mount, page }) => {
        const deployment = deploymentWith(bundleCert('CN=Leaf', { fingerprint: 'fp-no-issuer', issuer: '' }));
        await mount(<TrustedCertificateListWithStore platform={deployment} rows={[row('tc-1')]} trustActions={ALL} />);

        await expect(page.getByTestId('trusted-certificates-bundle-issuer-fp-no-issuer')).toHaveText('-');
    });

    test('shows a bundle certificate serial number shortened, with the full value on hover and copy', async ({ mount, page }) => {
        const serial = '7c1e3a5f6b8c9d0e1f2a3b4c5d6e7f804f2a9c0b';
        await page.evaluate(() => {
            const copied: string[] = [];
            Object.assign(window, { copied });
            navigator.clipboard.writeText = (text: string) => {
                copied.push(text);
                return Promise.resolve();
            };
        });
        const deployment = deploymentWith(bundleCert('CN=Bundle One', { fingerprint: 'fp-1', serialNumber: serial }));
        await mount(<TrustedCertificateListWithStore platform={deployment} rows={[row('tc-1')]} trustActions={ALL} />);

        await expect(page.getByTestId('trusted-certificates-bundle').getByRole('columnheader', { name: 'Serial number' })).toBeVisible();
        const value = page.getByTestId('trusted-certificates-serial-bundle-fp-1');
        await expect(value).toHaveText(serial);
        await expect(value).toHaveAttribute('title', serial);
        expect(await value.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);

        await page.getByTestId('trusted-certificates-serial-copy-bundle-fp-1').click();
        expect(await page.evaluate(() => (window as unknown as { copied: string[] }).copied)).toEqual([serial]);
    });

    test('shows the expiry badge in the Status column of a bundle certificate Core marks as expiring', async ({ mount, page }) => {
        const inTenDays = new Date(Date.now() + 10 * 24 * 3600_000 - 60_000).toISOString();
        const deployment = deploymentWith(bundleCert('CN=Expiring', { fingerprint: 'fp-exp', notAfter: inTenDays, expiring: true }));
        await mount(<TrustedCertificateListWithStore platform={deployment} rows={[row('tc-1')]} trustActions={ALL} />);

        await expect(page.getByTestId('trusted-certificates-bundle').getByRole('columnheader', { name: 'Status' })).toBeVisible();
        await expect(
            page.getByTestId('trusted-certificates-bundle-status-fp-exp').getByTestId('trusted-certificates-bundle-expiry-fp-exp'),
        ).toHaveText('Expires in 10 days');
    });

    test('marks a passed bundle expiry as expired though Core also flags it as expiring', async ({ mount, page }) => {
        const yesterday = new Date(Date.now() - 24 * 3600_000).toISOString();
        const deployment = deploymentWith(bundleCert('CN=Expired', { fingerprint: 'fp-old', notAfter: yesterday, expiring: true }));
        await mount(<TrustedCertificateListWithStore platform={deployment} rows={[row('tc-1')]} trustActions={ALL} />);

        await expect(
            page.getByTestId('trusted-certificates-bundle-status-fp-old').getByTestId('trusted-certificates-bundle-expiry-fp-old'),
        ).toHaveText('Expired');
    });

    test('hides actions without permissions', async ({ mount, page }) => {
        const failed = row('tc-1', {
            purposes: [TrustedCertificatePurpose.Platform],
            platformState: TrustedCertificatePlatformState.Failed,
            platformStateMessage: 'The platform deployment failed',
        });
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[failed]} trustActions={[ResourceAction.List]} />);

        await tick(page, 'tc-1');
        await expectOnlyOffered(
            page.locator('body'),
            ['trusted-certificates-add', 'trusted-certificates-update', 'trusted-certificates-remove'],
            [],
        );
        await expect(page.locator('tr[data-id="tc-1"]')).toContainText('Failed');
        await expect(page.getByTestId('trusted-certificates-reapply-tc-1')).toHaveCount(0);
    });

    test('shows the not-loaded banner', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateListWithStore platform={{ ...saas, sync: { initialImportDone: false } }} rows={[]} trustActions={ALL} />,
        );

        await expect(page.getByTestId('trusted-certificates-platform-banner')).toContainText('Platform trust not loaded yet');
    });

    test('shows the unreachable banner while the last check failed', async ({ mount, page }) => {
        const unreachable = {
            ...saas,
            sync: {
                initialImportDone: true,
                lastSuccessfulCheckAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
                lastError: 'timeout',
            },
        };
        await mount(<TrustedCertificateListWithStore platform={unreachable} rows={[]} trustActions={ALL} />);

        await expect(page.getByTestId('trusted-certificates-platform-banner')).toContainText('Platform unreachable since');
    });

    test('shows Retry on a removal-failed row without purposes', async ({ mount, page }) => {
        const removalFailed = row('tc-1', {
            purposes: [],
            platformState: TrustedCertificatePlatformState.RemovalFailed,
            platformStateMessage: 'The platform removal failed',
        });
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[removalFailed]} trustActions={[ResourceAction.Update]} />);

        await expect(page.locator('tr[data-id="tc-1"]')).toContainText('Removal failed');
        await expect(page.getByTestId('trusted-certificates-platform-reason-tc-1')).toHaveText('The platform removal failed');
        await page.getByTestId('trusted-certificates-retry-tc-1').click();

        expect(await dispatchedOf(page, 'applyTrustedCertificates')).toEqual([{ request: { uuids: ['tc-1'] } }]);
    });

    test('shows Re-apply on a failed row and the expiry warning Core asks for', async ({ mount, page }) => {
        const failed = row('tc-1', {
            purposes: [TrustedCertificatePurpose.Platform],
            platformState: TrustedCertificatePlatformState.Failed,
            notAfter: new Date(Date.now() + 10 * 24 * 3600_000).toISOString(),
            expiring: true,
        });
        const missing = row('tc-2', {
            purposes: [TrustedCertificatePurpose.Platform],
            platformState: TrustedCertificatePlatformState.Missing,
        });
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[failed, missing]} trustActions={ALL} />);

        await expect(page.getByTestId('trusted-certificates-status-tc-1').getByTestId('trusted-certificates-expiry-tc-1')).toHaveText(
            'Expires in 10 days',
        );
        await expect(page.getByTestId('trusted-certificates-expiry-tc-2')).toHaveCount(0);
        await expect(page.getByTestId('trusted-certificates-reapply-tc-2')).toBeVisible();
        await page.getByTestId('trusted-certificates-reapply-tc-1').click();

        expect(await dispatchedOf(page, 'applyTrustedCertificates')).toEqual([{ request: { uuids: ['tc-1'] } }]);
    });

    test('shows the platform failure reason on the row, with or without the right to re-apply', async ({ mount, page }) => {
        const failed = row('tc-1', {
            purposes: [TrustedCertificatePurpose.Platform],
            platformState: TrustedCertificatePlatformState.Failed,
            platformStateMessage: 'Deployment 42 failed: the trust bundle was rejected',
        });
        const missing = row('tc-2', {
            purposes: [TrustedCertificatePurpose.Platform],
            platformState: TrustedCertificatePlatformState.Missing,
            platformStateMessage: 'The platform no longer lists the certificate',
        });
        const unknown = row('tc-3', {
            purposes: [TrustedCertificatePurpose.Platform],
            platformState: TrustedCertificatePlatformState.Unknown,
            platformStateMessage: 'The platform reports no state',
        });
        await mount(
            <TrustedCertificateListWithStore platform={saas} rows={[failed, missing, unknown]} trustActions={[ResourceAction.List]} />,
        );

        await expect(page.getByTestId('trusted-certificates-platform-reason-tc-1')).toHaveText(
            'Deployment 42 failed: the trust bundle was rejected',
        );
        await expect(page.getByTestId('trusted-certificates-platform-reason-tc-2')).toHaveText(
            'The platform no longer lists the certificate',
        );
        await expect(page.getByTestId('trusted-certificates-reapply-tc-1')).toHaveCount(0);
        // An unknown state is no failure: the banner says why, and its message stays on hover.
        await expect(page.getByTestId('trusted-certificates-platform-reason-tc-3')).toHaveCount(0);
        await expect(page.getByTestId('trusted-certificates-platform-state-tc-3')).toHaveAttribute(
            'title',
            'The platform reports no state',
        );
    });

    test('says the platform reports no state', async ({ mount, page }) => {
        const unknown = row('tc-1', {
            purposes: [TrustedCertificatePurpose.Platform],
            platformState: TrustedCertificatePlatformState.Unknown,
        });
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[unknown]} trustActions={ALL} />);

        const banner = page.getByTestId('trusted-certificates-platform-banner');
        await expect(banner).toContainText('The platform does not report the state of trusted certificates yet');
        await expect(banner).not.toContainText('unreachable');
    });

    test('warns and still lists the purposes when the platform read failed', async ({ mount, page }) => {
        await mount(<TrustedCertificateListWithStore platformUnavailable rows={[row('tc-1')]} trustActions={ALL} />);

        await expect(page.getByTestId('trusted-certificates-platform-unavailable')).toContainText('Platform trust state is unavailable');
        await expect(page.getByRole('columnheader', { name: 'Trusted for' })).toBeVisible();
        await expect(page.locator('tr[data-id="tc-1"]')).toContainText('Validation');
        await expect(page.getByRole('columnheader', { name: 'Platform state' })).toHaveCount(0);
    });

    test('marks an archived row', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateListWithStore
                platform={saas}
                rows={[row('tc-1', { archived: true })]}
                trustActions={[ResourceAction.Delete]}
            />,
        );

        await expect(page.getByTestId('trusted-certificates-status-tc-1').getByTestId('trusted-certificates-archived-tc-1')).toHaveText(
            'Archived',
        );
        await tick(page, 'tc-1');
        await expect(page.getByTestId('trusted-certificates-remove-button')).toBeEnabled();
    });

    test('removes trust from the selected rows after confirmation', async ({ mount, page }) => {
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[row('tc-1'), row('tc-2')]} trustActions={ALL} />);

        await tick(page, 'tc-1');
        await tick(page, 'tc-2');
        await page.getByTestId('trusted-certificates-remove-button').click();
        const dialog = page.getByTestId('trusted-certificates-remove-dialog');
        await expect(dialog).toContainText('The certificates stay in the inventory');
        await expect(dialog).toContainText('CN=tc-2');
        await dialog.getByRole('button', { name: 'Remove' }).click();

        expect(await dispatchedOf(page, 'removeTrustedCertificates')).toEqual([{ request: { uuids: ['tc-1', 'tc-2'] } }]);
    });

    test('updates the purposes of the selected rows and refuses none', async ({ mount, page }) => {
        const both = row('tc-1', { purposes: [TrustedCertificatePurpose.Validation, TrustedCertificatePurpose.Platform] });
        const validationOnly = row('tc-2');
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[both, validationOnly]} trustActions={ALL} />);

        await tick(page, 'tc-1');
        await tick(page, 'tc-2');
        await page.getByTestId('trusted-certificates-update-button').click();
        const dialog = page.getByTestId('trusted-certificates-update-dialog');
        await expect(dialog).toContainText('Unticking both is refused: use Remove');
        await expect(dialog.getByTestId('trusted-certificates-purpose-validation')).toBeChecked();
        await expect(dialog.getByTestId('trusted-certificates-purpose-platform')).not.toBeChecked();

        await dialog.getByTestId('trusted-certificates-purpose-validation').uncheck();
        await expect(dialog.getByRole('button', { name: 'Update 2 certificates' })).toBeDisabled();
        await dialog.getByTestId('trusted-certificates-purpose-platform').check();
        await dialog.getByRole('button', { name: 'Update 2 certificates' }).click();

        expect(await dispatchedOf(page, 'updateTrustedCertificates')).toEqual([
            { request: { uuids: ['tc-1', 'tc-2'], purposes: ['platform'] } },
        ]);
    });

    test('opens Add with the certificate the query names', async ({ mount, page }) => {
        const candidate = {
            uuid: 'cert-x',
            subjectDn: 'CN=X',
            issuerDn: 'CN=X',
            notAfter: '2030-01-01T00:00:00Z',
        } as unknown as CertificateListResponseModel;
        await mount(
            <TrustedCertificateListWithStore
                platform={saas}
                rows={[]}
                candidates={[candidate]}
                trustActions={ALL}
                initialRoute="/trustedcertificates?add=cert-x"
            />,
        );

        await expect(page.getByTestId('trusted-certificates-add-dialog')).toBeVisible();
        await expect(page.getByTestId('trusted-certificates-candidate-cert-x')).toBeChecked();
    });

    test('lists what an update refused', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateListWithStore
                platform={saas}
                rows={[row('tc-1')]}
                trustActions={ALL}
                lastResult={{ items: [{ reference: 'tc-1', success: false, message: 'The certificate is archived' }] }}
            />,
        );

        await expect(page.getByTestId('trusted-certificates-result-tc-1')).toContainText('CN=tc-1');
        await expect(page.getByTestId('trusted-certificates-result-tc-1')).toContainText('The certificate is archived');
        await expect(page.getByTestId('trusted-certificates-results')).toHaveAttribute('role', 'alert');
    });

    test('says the platform was checked just now when the check is under a second old', async ({ mount, page }) => {
        // The page renders the moment the check was made, which mounting would otherwise push past a second.
        const justNow = '2026-12-03T10:00:00.000Z';
        await page.clock.setFixedTime(justNow);
        await mount(
            <TrustedCertificateListWithStore
                platform={{ ...saas, sync: { initialImportDone: true, lastSuccessfulCheckAt: justNow } }}
                rows={[row('tc-1')]}
                trustActions={ALL}
            />,
        );

        await expect(page.getByText('Platform state checked just now.')).toBeVisible();
    });

    test('says the platform has been unreachable since just now when the last check is under a second old', async ({ mount, page }) => {
        const justNow = '2026-12-03T10:00:00.000Z';
        await page.clock.setFixedTime(justNow);
        await mount(
            <TrustedCertificateListWithStore
                platform={{ ...saas, sync: { initialImportDone: true, lastSuccessfulCheckAt: justNow, lastError: 'timeout' } }}
                rows={[row('tc-1')]}
                trustActions={ALL}
            />,
        );

        await expect(page.getByTestId('trusted-certificates-platform-banner')).toContainText('(just now)');
        await expect(page.getByTestId('trusted-certificates-platform-banner')).not.toContainText('undefined');
    });

    // The buttons act on the selected rows on the page; an id a background refresh kept selects nothing once its row is gone.
    test('offers no Update or Remove once the selected row leaves the page', async ({ mount, page }) => {
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[row('tc-1')]} trustActions={ALL} />);

        await tick(page, 'tc-1');
        await page.getByTestId('simulate-apply-success').dispatchEvent('click');
        await page.getByTestId('simulate-relist-empty').dispatchEvent('click');

        await expect(page.locator('tr[data-id="tc-1"]')).toHaveCount(0);
        await expect(page.getByTestId('trusted-certificates-update-button')).toBeDisabled();
        await expect(page.getByTestId('trusted-certificates-remove-button')).toBeDisabled();
    });

    test('offers no Re-apply while another write runs', async ({ mount, page }) => {
        const failed = row('tc-1', {
            purposes: [TrustedCertificatePurpose.Platform],
            platformState: TrustedCertificatePlatformState.Failed,
        });
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[failed]} trustActions={ALL} isRemoving />);

        await expect(page.getByTestId('trusted-certificates-reapply-tc-1')).toBeDisabled();
    });

    test('keeps an Update draft when the list answers again with the same rows', async ({ mount, page }) => {
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[row('tc-1')]} trustActions={ALL} />);

        await tick(page, 'tc-1');
        await page.getByTestId('trusted-certificates-update-button').click();
        await page.getByTestId('trusted-certificates-purpose-platform').check();
        await page.getByTestId('simulate-relist').dispatchEvent('click');

        await expect(page.getByTestId('trusted-certificates-purpose-platform')).toBeChecked();
    });

    test('hides Retry from a user who may not update, and still shows why the removal failed', async ({ mount, page }) => {
        const removalFailed = row('tc-1', {
            purposes: [],
            platformState: TrustedCertificatePlatformState.RemovalFailed,
            platformStateMessage: 'The platform kept the certificate',
        });
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[removalFailed]} trustActions={[ResourceAction.List]} />);

        await expect(page.getByTestId('trusted-certificates-platform-reason-tc-1')).toHaveText('The platform kept the certificate');
        await expect(page.getByTestId('trusted-certificates-retry-tc-1')).toHaveCount(0);
    });

    test('opens no Add dialog from the query for a user who may only list', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateListWithStore
                platform={saas}
                rows={[row('tc-1')]}
                trustActions={[ResourceAction.List]}
                initialRoute="/trustedcertificates?add=cert-1"
            />,
        );

        await expect(page.locator('tr[data-id="tc-1"]')).toBeVisible();
        await expect(page.getByTestId('trusted-certificates-add-dialog')).toHaveCount(0);
    });

    test('offers no Update or Remove once a Re-apply starts after the rows were ticked', async ({ mount, page }) => {
        const failed = row('tc-1', {
            purposes: [TrustedCertificatePurpose.Platform],
            platformState: TrustedCertificatePlatformState.Failed,
        });
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[failed]} trustActions={ALL} />);

        await tick(page, 'tc-1');
        await expect(page.getByTestId('trusted-certificates-update-button')).toBeEnabled();
        await expect(page.getByTestId('trusted-certificates-remove-button')).toBeEnabled();
        await page.getByTestId('trusted-certificates-reapply-tc-1').click();

        await expect(page.getByTestId('trusted-certificates-update-button')).toBeDisabled();
        await expect(page.getByTestId('trusted-certificates-remove-button')).toBeDisabled();
    });

    // A write that acts on the selection lists again and clears it; a Re-apply lists again and keeps it.
    test('lists again after every write, clearing the ticks only after one that acted on them', async ({ mount, page }) => {
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[row('tc-1')]} trustActions={ALL} />);
        const listings = async () => (await dispatchedOf(page, 'listTrustedCertificates')).length;
        const box = page.locator('tr[data-id="tc-1"]').getByRole('checkbox');

        await tick(page, 'tc-1');
        const before = await listings();
        await page.getByTestId('simulate-apply-success').dispatchEvent('click');
        await expect.poll(listings).toBe(before + 1);
        await expect(box).toBeChecked();

        await page.getByTestId('simulate-update-success').dispatchEvent('click');
        await expect.poll(listings).toBe(before + 2);
        await expect(box).not.toBeChecked();
    });

    test('claims nothing about platform trust while the platform read failed', async ({ mount, page }) => {
        await mount(<TrustedCertificateListWithStore platformUnavailable rows={[row('tc-1')]} trustActions={ALL} />);

        await expect(page.getByText('Every certificate here is a validation trust anchor.')).toHaveCount(0);
        await tick(page, 'tc-1');
        await page.getByTestId('trusted-certificates-remove-button').click();
        await expect(page.getByTestId('trusted-certificates-remove-dialog')).toContainText(
            'Platform trust, where the certificate has it, ends when the platform applies the change.',
        );
    });

    test('asks for a change before updating a selection with different purposes', async ({ mount, page }) => {
        const both = row('tc-1', { purposes: [TrustedCertificatePurpose.Validation, TrustedCertificatePurpose.Platform] });
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[both, row('tc-2')]} trustActions={ALL} />);

        await tick(page, 'tc-1');
        await tick(page, 'tc-2');
        await page.getByTestId('trusted-certificates-update-button').click();
        const dialog = page.getByTestId('trusted-certificates-update-dialog');
        await expect(dialog.getByTestId('trusted-certificates-update-mixed')).toContainText('different purposes');
        await expect(dialog.getByRole('button', { name: 'Update 2 certificates' })).toBeDisabled();

        await dialog.getByTestId('trusted-certificates-purpose-platform').check();
        await dialog.getByRole('button', { name: 'Update 2 certificates' }).click();

        expect(await dispatchedOf(page, 'updateTrustedCertificates')).toEqual([
            { request: { uuids: ['tc-1', 'tc-2'], purposes: ['validation', 'platform'] } },
        ]);
    });

    test('offers no update that changes nothing', async ({ mount, page }) => {
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[row('tc-1')]} trustActions={ALL} />);

        await tick(page, 'tc-1');
        await page.getByTestId('trusted-certificates-update-button').click();
        const dialog = page.getByTestId('trusted-certificates-update-dialog');
        await expect(dialog).toContainText('Sets the ticked purposes on every selected certificate.');
        await expect(dialog.getByRole('button', { name: 'Update 1 certificate' })).toBeDisabled();

        await dialog.getByTestId('trusted-certificates-purpose-platform').check();
        await expect(dialog.getByRole('button', { name: 'Update 1 certificate' })).toBeEnabled();
    });

    test('offers Re-apply and Retry again only once the running apply returns', async ({ mount, page }) => {
        const failed = row('tc-1', {
            purposes: [TrustedCertificatePurpose.Platform],
            platformState: TrustedCertificatePlatformState.Failed,
        });
        const removalFailed = row('tc-2', { purposes: [], platformState: TrustedCertificatePlatformState.RemovalFailed });
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[failed, removalFailed]} trustActions={ALL} isApplying />);

        await expect(page.getByTestId('trusted-certificates-reapply-tc-1')).toBeDisabled();
        await expect(page.getByTestId('trusted-certificates-retry-tc-2')).toBeDisabled();
    });

    // A refresh, and the re-list after every write, clears the selection the buttons act on, so the ticks go with it.
    test('clears the ticks along with the selection when the list is refreshed', async ({ mount, page }) => {
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[row('tc-1')]} trustActions={ALL} />);

        await tick(page, 'tc-1');
        await expect(page.getByTestId('trusted-certificates-update-button')).toBeEnabled();
        await page.getByTestId('refresh-icon').click();

        await expect(page.locator('tr[data-id="tc-1"]').getByRole('checkbox')).not.toBeChecked();
        await expect(page.getByTestId('trusted-certificates-update-button')).toBeDisabled();
    });

    // A dialog opened now would take the running operation's result for its own.
    test('offers no Add, Update or Remove while a bulk operation runs', async ({ mount, page }) => {
        await mount(
            <TrustedCertificateListWithStore platform={saas} rows={[row('tc-1')]} checked={['tc-1']} trustActions={ALL} isApplying />,
        );

        await expect(page.getByTestId('trusted-certificates-add-button')).toBeDisabled();
        await expect(page.getByTestId('trusted-certificates-update-button')).toBeDisabled();
        await expect(page.getByTestId('trusted-certificates-remove-button')).toBeDisabled();
    });

    test('says when the platform was checked though no row on the page has a platform state', async ({ mount, page }) => {
        const checkedAt = new Date(Date.now() - 5 * 60_000).toISOString();
        await mount(
            <TrustedCertificateListWithStore
                platform={{ ...saas, sync: { initialImportDone: true, lastSuccessfulCheckAt: checkedAt } }}
                rows={[row('tc-1')]}
                trustActions={ALL}
            />,
        );

        await expect(page.getByText('Platform state checked 5 minutes ago.')).toBeVisible();
    });

    test('marks a passed expiry as expired though Core also flags it as expiring', async ({ mount, page }) => {
        const expired = row('tc-1', { notAfter: new Date(Date.now() - 24 * 3600_000).toISOString(), expiring: true, archived: true });
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[expired]} trustActions={ALL} />);

        const status = page.getByTestId('trusted-certificates-status-tc-1');
        await expect(status.getByTestId('trusted-certificates-expiry-tc-1')).toHaveText('Expired');
        await expect(status.getByTestId('trusted-certificates-archived-tc-1')).toHaveText('Archived');
    });

    test('shows the serial number shortened, with the full value on hover and copy', async ({ mount, page }) => {
        const serial = '4f2a9c0b7d1e3a5f6b8c9d0e1f2a3b4c5d6e7f80';
        await page.evaluate(() => {
            const copied: string[] = [];
            Object.assign(window, { copied });
            navigator.clipboard.writeText = (text: string) => {
                copied.push(text);
                return Promise.resolve();
            };
        });
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[row('tc-1', { serialNumber: serial })]} trustActions={ALL} />);

        const value = page.getByTestId('trusted-certificates-serial-tc-1');
        await expect(value).toHaveText(serial);
        await expect(value).toHaveAttribute('title', serial);
        expect(await value.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);

        await page.getByTestId('trusted-certificates-serial-copy-tc-1').click();
        expect(await page.evaluate(() => (window as unknown as { copied: string[] }).copied)).toEqual([serial]);
    });

    test('cuts long DNs short with the full value on hover', async ({ mount, page }) => {
        const dn = 'CN=Example Issuing CA 2026,OU=PKI Operations,O=Example Organization,L=Prague,C=CZ';
        await mount(
            <TrustedCertificateListWithStore platform={saas} rows={[row('tc-1', { subject: dn, issuer: dn })]} trustActions={ALL} />,
        );

        for (const testId of ['trusted-certificates-subject-tc-1', 'trusted-certificates-issuer-tc-1']) {
            const value = page.getByTestId(testId);
            await expect(value).toHaveText(dn);
            await expect(value).toHaveAttribute('title', dn);
            const cell = value.locator('xpath=ancestor::td/div');
            expect(await cell.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
        }
    });

    test('asks Core for each page in the order a header names, subject ascending first', async ({ mount, page }) => {
        const rows = Array.from({ length: 10 }, (_, index) => row(`tc-${index + 1}`));
        await mount(<TrustedCertificateListWithStore platform={saas} rows={rows} totalItems={25} trustActions={ALL} />);

        await expect(page.locator('tbody tr[data-id]')).toHaveCount(10);
        // No search box: the filter widget filters through Core, across every page.
        await expect(page.getByRole('textbox', { name: 'Search' })).toHaveCount(0);
        const bySubject = { fieldSource: 'property', fieldIdentifier: 'TRUSTED_CERTIFICATE_SUBJECT_DN', direction: 'asc' };
        expect(await dispatchedOf(page, 'listTrustedCertificates')).toEqual([
            { itemsPerPage: 10, pageNumber: 1, filters: [], sort: bySubject },
        ]);

        await page.getByRole('button', { name: 'Next' }).click();
        await expect
            .poll(async () => (await dispatchedOf(page, 'listTrustedCertificates')).at(-1))
            .toEqual({
                itemsPerPage: 10,
                pageNumber: 2,
                filters: [],
                sort: bySubject,
            });

        for (const [header, fieldIdentifier] of [
            ['Expires', 'TRUSTED_CERTIFICATE_EXPIRES'],
            ['Issuer DN', 'TRUSTED_CERTIFICATE_ISSUER_DN'],
            ['Serial number', 'TRUSTED_CERTIFICATE_SERIAL_NUMBER'],
        ]) {
            await page.getByRole('columnheader', { name: header }).click();
            await expect
                .poll(async () => (await dispatchedOf(page, 'listTrustedCertificates')).at(-1))
                .toEqual({
                    itemsPerPage: 10,
                    pageNumber: 1,
                    filters: [],
                    sort: { fieldSource: 'property', fieldIdentifier, direction: 'asc' },
                });
        }
    });

    test('shows a failed last platform deployment above the list, with its ID, state and times', async ({ mount, page }) => {
        const failedDeployment = {
            ...saas,
            sync: {
                ...saas.sync,
                lastApply: {
                    deploymentId: 'dep-4711',
                    state: TrustedCertificateApplyState.Failed,
                    startedAt: '2026-11-30T10:00:00Z',
                    finishedAt: '2026-11-30T10:05:00Z',
                },
            },
        };
        await mount(<TrustedCertificateListWithStore platform={failedDeployment} rows={[row('tc-1')]} trustActions={ALL} />);

        const deployment = page.getByTestId('trusted-certificates-last-deployment');
        await expect(deployment).toContainText('Last platform deployment dep-4711: Failed, started');
        await expect(deployment).toContainText(', finished');
        await expect(deployment).toContainText('Quote the deployment ID when you contact support.');
        const deploymentTop = (await deployment.boundingBox())?.y ?? 0;
        const tableTop = (await page.locator('table').first().boundingBox())?.y ?? 0;
        expect(deploymentTop).toBeLessThan(tableTop);
    });

    test('notes a running or succeeded last platform deployment under the list, and nothing without one', async ({ mount, page }) => {
        const running = {
            ...saas,
            sync: {
                ...saas.sync,
                lastApply: { deploymentId: 'dep-4712', state: TrustedCertificateApplyState.InProgress, startedAt: '2026-11-30T10:00:00Z' },
            },
        };
        const component = await mount(<TrustedCertificateListWithStore platform={running} rows={[row('tc-1')]} trustActions={ALL} />);

        const deployment = page.getByTestId('trusted-certificates-last-deployment');
        await expect(deployment).toContainText('Last platform deployment dep-4712: In Progress, started');
        await expect(deployment).not.toContainText('finished');
        await expect(deployment).not.toContainText('support');

        await component.update(<TrustedCertificateListWithStore platform={selfHosted} rows={[row('tc-1')]} trustActions={ALL} />);
        await expect(page.getByTestId('trusted-certificates-last-deployment')).toHaveCount(0);
    });

    test('offers no sorting on the Platform state column', async ({ mount, page }) => {
        const applied = row('tc-1', {
            purposes: [TrustedCertificatePurpose.Platform],
            platformState: TrustedCertificatePlatformState.Applied,
        });
        await mount(<TrustedCertificateListWithStore platform={saas} rows={[applied]} trustActions={ALL} />);

        await expect(page.getByRole('columnheader', { name: 'Platform state' }).getByTestId('sort-indicator')).toHaveCount(0);
        await expect(page.getByRole('columnheader', { name: 'Trusted for' }).getByTestId('sort-indicator')).toHaveCount(0);
        for (const name of ['Subject DN', 'Issuer DN', 'Serial number', 'Expires']) {
            await expect(page.getByRole('columnheader', { name }).getByTestId('sort-indicator')).toHaveCount(1);
        }
    });
});
