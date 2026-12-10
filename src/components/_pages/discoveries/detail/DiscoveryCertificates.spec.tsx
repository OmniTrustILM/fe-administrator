import type { DiscoveryCertificateDto } from 'types/openapi';
import { test, expect } from '../../../../../playwright/ct-test';
import DiscoveryCertificatesWithStore from './DiscoveryCertificatesWithStore';

const legacyX509 = {
    uuid: 'x509-row',
    commonName: 'server.example.com',
    serialNumber: '02',
    issuerCommonName: 'Demo CA',
    notBefore: '2028-02-01T00:00:00Z',
    notAfter: '2028-03-01T00:00:00Z',
    fingerprint: 'aaaa',
    certificateContent: 'content',
    newlyDiscovered: true,
    processed: false,
} satisfies Omit<DiscoveryCertificateDto, 'certificateType'>;

test.describe('DiscoveryCertificates', () => {
    for (const [timezoneId, localExpiry] of [
        ['Europe/Prague', '2028-03-01 01:00:00'],
        ['America/Los_Angeles', '2028-02-29 16:00:00'],
    ]) {
        test.describe(timezoneId, () => {
            test.use({ timezoneId });

            test('renders mixed certificate types with their identifiers, links and validity dates', async ({ mount }) => {
                const x509 = { ...legacyX509, certificateType: 'X.509' };
                const cvc = {
                    ...x509,
                    uuid: 'cvc-row',
                    certificateType: 'CVC',
                    commonName: 'SEILMTERM00001',
                    serialNumber: 'SEILMTERM00001',
                    issuerCommonName: 'SEILMDV00001',
                    inventoryUuid: 'cvc-inventory',
                    fingerprint: 'bbbb',
                    newlyDiscovered: false,
                    processed: true,
                };
                const component = await mount(
                    <DiscoveryCertificatesWithStore certificates={{ totalItems: 2, certificates: [x509, cvc] }} />,
                );

                await expect(component.getByRole('columnheader')).toHaveText([
                    'Type',
                    'Name',
                    'Identifier',
                    'Issuer',
                    'Valid from',
                    'Valid until',
                    'Fingerprint',
                ]);
                const x509Row = component.getByRole('row').filter({ hasText: 'server.example.com' });
                await expect(x509Row.getByRole('cell', { name: 'X.509', exact: true })).toBeVisible();
                await expect(x509Row.getByRole('cell', { name: '02', exact: true })).toBeVisible();
                await expect(x509Row.getByRole('cell', { name: localExpiry, exact: true })).toBeVisible();
                await expect(x509Row.getByRole('link')).toHaveCount(0);

                const cvcRow = component.getByRole('row').filter({ hasText: 'SEILMTERM00001' });
                await expect(cvcRow.getByRole('cell')).toHaveText([
                    'CVC',
                    'SEILMTERM00001',
                    'SEILMTERM00001',
                    'SEILMDV00001',
                    '2028-02-01',
                    '2028-02-29',
                    'bbbb',
                ]);
                await expect(cvcRow.getByRole('link', { name: 'SEILMTERM00001' })).toHaveAttribute(
                    'href',
                    /\/certificates\/detail\/cvc-inventory$/,
                );
            });
        });
    }

    test('displays X.509 for an older Core response that omits the type', async ({ mount }) => {
        const certificate = { ...legacyX509, inventoryUuid: 'x509-inventory' };
        const component = await mount(<DiscoveryCertificatesWithStore certificates={{ totalItems: 1, certificates: [certificate] }} />);
        const row = component.getByRole('row').filter({ hasText: 'server.example.com' });
        await expect(row.getByRole('cell', { name: 'X.509', exact: true })).toBeVisible();
        await expect(row.getByRole('link', { name: 'server.example.com' })).toHaveAttribute(
            'href',
            /\/certificates\/detail\/x509-inventory$/,
        );
        await expect(row.getByRole('cell', { name: '02', exact: true })).toBeVisible();
        await expect(row.getByRole('cell', { name: /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/ })).toHaveCount(2);
    });

    test('requests all discovered certificates on the All tab', async ({ mount, page }) => {
        await mount(<DiscoveryCertificatesWithStore />);

        const probe = page.getByTestId('certificates-request-probe');
        await expect(probe).toHaveAttribute('data-request-count', '1');
        await expect(probe).toHaveAttribute('data-newly-discovered', 'undefined');
    });

    test('requests newly discovered certificates on the New tab', async ({ mount, page }) => {
        const component = await mount(<DiscoveryCertificatesWithStore />);

        await component.getByRole('tab', { name: 'New' }).click();

        const probe = page.getByTestId('certificates-request-probe');
        await expect(probe).toHaveAttribute('data-newly-discovered', 'true');
    });

    test('requests already existing certificates on the Existing tab', async ({ mount, page }) => {
        const component = await mount(<DiscoveryCertificatesWithStore />);

        await component.getByRole('tab', { name: 'Existing' }).click();

        const probe = page.getByTestId('certificates-request-probe');
        await expect(probe).toHaveAttribute('data-newly-discovered', 'false');
    });

    test('keeps the requested filter in sync with the active tab while switching back and forth', async ({ mount, page }) => {
        const component = await mount(<DiscoveryCertificatesWithStore />);
        const probe = page.getByTestId('certificates-request-probe');

        await component.getByRole('tab', { name: 'New' }).click();
        await expect(probe).toHaveAttribute('data-newly-discovered', 'true');

        await component.getByRole('tab', { name: 'Existing' }).click();
        await expect(probe).toHaveAttribute('data-newly-discovered', 'false');

        await component.getByRole('tab', { name: 'All' }).click();
        await expect(probe).toHaveAttribute('data-newly-discovered', 'undefined');

        await component.getByRole('tab', { name: 'New' }).click();
        await expect(probe).toHaveAttribute('data-newly-discovered', 'true');
    });

    test('activates the tab and filter matching the URL param on mount', async ({ mount, page }) => {
        const component = await mount(
            <DiscoveryCertificatesWithStore initialEntries={['/discoveries/detail/discovery-1?discoveredCerts=existing']} />,
        );

        await expect(component.getByRole('tab', { name: 'Existing' })).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByTestId('certificates-request-probe')).toHaveAttribute('data-newly-discovered', 'false');
    });

    test('falls back to the All tab and its filter for an unknown URL param value', async ({ mount, page }) => {
        const component = await mount(
            <DiscoveryCertificatesWithStore initialEntries={['/discoveries/detail/discovery-1?discoveredCerts=bogus']} />,
        );

        await expect(component.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByTestId('certificates-request-probe')).toHaveAttribute('data-newly-discovered', 'undefined');
    });

    test('renders the returned certificates and an empty table when a tab has no results', async ({ mount, page }) => {
        const populated = await mount(<DiscoveryCertificatesWithStore />);
        await expect(populated.getByRole('cell', { name: 'discovered.example.com' })).toBeVisible();
        await populated.unmount();

        await mount(<DiscoveryCertificatesWithStore certificates={{ totalItems: 0, certificates: [] }} />);
        await expect(page.getByTestId('certificates-request-probe')).toHaveAttribute('data-newly-discovered', 'undefined');
        await expect(page.locator('tbody tr')).toHaveCount(0);
    });

    test('does not carry one tab page number over to another tab', async ({ mount, page }) => {
        const component = await mount(<DiscoveryCertificatesWithStore certificates={{ totalItems: 25, certificates: [] }} />);
        const probe = page.getByTestId('certificates-request-probe');

        await page.getByTestId('pagination-next').click();
        await expect(probe).toHaveAttribute('data-page-number', '2');

        await component.getByRole('tab', { name: 'New' }).click();
        await expect(probe).toHaveAttribute('data-newly-discovered', 'true');
        await expect(probe).toHaveAttribute('data-page-number', '1');
    });

    test('shows the trigger columns only on the New tab', async ({ mount, page }) => {
        const component = await mount(<DiscoveryCertificatesWithStore />);

        await expect(page.getByRole('columnheader', { name: 'Triggers' })).toHaveCount(0);

        await component.getByRole('tab', { name: 'New' }).click();
        await expect(page.getByRole('columnheader', { name: 'Triggers' })).toBeVisible();
    });
});
