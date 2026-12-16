import type { Page } from '@playwright/test';
import { EntityType } from 'ducks/filters';
import {
    CertificateState,
    CertificateSubjectType,
    CertificateType,
    FilterConditionOperator,
    ResourceAction,
    TrustedCertificatePlatformState,
    TrustedCertificatePurpose,
} from 'types/openapi';
import { expect, test } from '../../../../../playwright/ct-test';
import { CertificateDetailsContentTestWrapper } from './CertificateDetailsContentTestWrapper';

type RecordedAction = { type: string; payload?: Record<string, any> };

const dispatched = async (page: Page): Promise<RecordedAction[]> =>
    JSON.parse((await page.getByTestId('dispatched').textContent()) ?? '[]');

const lastOfType = async (page: Page, type: string) => (await dispatched(page)).findLast((a) => a.type === type);

test.describe('CertificateDetailsContent — operations by permission', () => {
    const readOnly = [ResourceAction.List, ResourceAction.Detail];
    const owned = [
        ResourceAction.Detail,
        ResourceAction.Update,
        ResourceAction.Delete,
        ResourceAction.Renew,
        ResourceAction.Revoke,
        ResourceAction.Archive,
    ];

    test('disables owner update for a read-only user', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper allowedActions={readOnly} />);
        await expect(page.getByRole('button', { name: 'Update Owner' })).toBeDisabled();
    });

    test('offers owner update when the certificate answer allows it', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper allowedActions={owned} />);
        await expect(page.getByRole('button', { name: 'Update Owner' })).toBeEnabled();
    });

    test('follows the certificate answer for a pending revocation', async ({ mount, page }) => {
        const pendingRevoke = { state: CertificateState.PendingRevoke };
        const denied = await mount(<CertificateDetailsContentTestWrapper allowedActions={readOnly} certificateOverrides={pendingRevoke} />);
        await expect(page.getByTestId('confirm-revoke-button')).toBeDisabled();
        await denied.unmount();

        await mount(<CertificateDetailsContentTestWrapper allowedActions={owned} certificateOverrides={pendingRevoke} />);
        await expect(page.getByTestId('confirm-revoke-button')).toBeEnabled();
    });
});

test.describe('CertificateDetailsContent — parts by certificate type', () => {
    const content = { certificateContent: 'MIIB', subjectAlternativeNames: { dNSName: ['app.example'] } };

    test('shows the X.509 parts of an X.509 certificate', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper certificateOverrides={content} />);

        await expect(page.getByText('Subject Alternative Names')).toBeVisible();
        await expect(page.getByText('ASN.1 Structure')).toBeVisible();
        await expect(page.getByText('Key Usage', { exact: true })).toBeVisible();
    });

    for (const [name, certificateType] of [
        ['another known type', CertificateType.Ssh],
        ['a type this version does not know', 'FUTURE' as CertificateType],
    ] as const) {
        test(`shows only the shared properties for ${name}`, async ({ mount, page }) => {
            await mount(<CertificateDetailsContentTestWrapper certificateOverrides={{ ...content, certificateType }} />);

            await expect(page.getByText('Serial Number')).toBeVisible();
            await expect(page.getByText('Subject Alternative Names')).toHaveCount(0);
            await expect(page.getByText('ASN.1 Structure')).toHaveCount(0);
            await expect(page.getByText('Key Usage', { exact: true })).toHaveCount(0);
        });
    }
});

test.describe('CertificateDetailsContent — trust row', () => {
    const trustedFor = (purposes: TrustedCertificatePurpose[], platformState?: TrustedCertificatePlatformState) => ({
        trust: { trustedCertificateUuid: 'tc-1', purposes, platformState },
    });
    const rootCa = { subjectType: CertificateSubjectType.RootCa };
    const endEntity = { subjectType: CertificateSubjectType.EndEntity };
    const both = [TrustedCertificatePurpose.Validation, TrustedCertificatePurpose.Platform];

    test('shows trust row read-only for an owner', async ({ mount, page }) => {
        await mount(
            <CertificateDetailsContentTestWrapper
                certificateOverrides={{ ...rootCa, ...trustedFor(both, TrustedCertificatePlatformState.Applied) }}
            />,
        );

        const row = page.getByTestId('trusted-certificates-trust-row');
        await expect(page.locator('tr[data-id="trust"]')).toContainText('Trusted for');
        await expect(row).toContainText('Validation');
        await expect(row).toContainText('Platform');
        await expect(row).toContainText('Applied');
        await expect(page.locator('#trustedCa')).toHaveCount(0);
        await expect(row.getByRole('link', { name: 'Manage' })).toHaveCount(0);
    });

    test('shows Manage link to a user who may list trusted certificates', async ({ mount, page }) => {
        await mount(
            <CertificateDetailsContentTestWrapper
                certificateOverrides={{ ...rootCa, ...trustedFor([TrustedCertificatePurpose.Validation]) }}
                trustListing
            />,
        );

        await expect(page.getByTestId('trusted-certificates-trust-row').getByRole('link', { name: 'Manage' })).toHaveAttribute(
            'href',
            '/trustedcertificates',
        );
    });

    test('Manage opens the trusted certificate list filtered to this certificate', async ({ mount, page }) => {
        await mount(
            <CertificateDetailsContentTestWrapper
                certificateOverrides={{ ...rootCa, ...trustedFor([TrustedCertificatePurpose.Validation]), fingerprint: 'ab12cd' }}
                trustListing
            />,
        );

        await page.getByTestId('trusted-certificates-trust-row').getByRole('link', { name: 'Manage' }).click();

        await expect.poll(() => lastOfType(page, 'filters/setDrillDownFilters')).toBeTruthy();
        expect((await lastOfType(page, 'filters/setDrillDownFilters'))?.payload).toMatchObject({
            entity: EntityType.TRUSTED_CERTIFICATE,
            path: '/trustedcertificates',
            filters: [{ fieldIdentifier: 'TRUSTED_CERTIFICATE_FINGERPRINT', condition: FilterConditionOperator.Equals, value: 'ab12cd' }],
        });
    });

    test('offers no Manage link to a user who may not list trusted certificates', async ({ mount, page }) => {
        await mount(
            <CertificateDetailsContentTestWrapper
                certificateOverrides={{ ...rootCa, ...trustedFor([TrustedCertificatePurpose.Validation]) }}
                trustActions={[ResourceAction.Detail]}
            />,
        );

        await expect(page.getByTestId('trusted-certificates-trust-row')).toContainText('Validation');
        await expect(page.getByRole('link', { name: 'Manage' })).toHaveCount(0);
    });

    test('shows Trust link for an untrusted CA with create', async ({ mount, page }) => {
        await mount(
            <CertificateDetailsContentTestWrapper certificateOverrides={rootCa} trustActions={[ResourceAction.Create]} trustListing />,
        );

        const row = page.getByTestId('trusted-certificates-trust-row');
        await expect(row).toContainText('Not trusted');
        await expect(row.getByRole('link', { name: 'Trust…' })).toHaveAttribute('href', '/trustedcertificates?add=source-uuid');
    });

    test('offers no Trust link without create', async ({ mount, page }) => {
        await mount(
            <CertificateDetailsContentTestWrapper certificateOverrides={rootCa} trustActions={[ResourceAction.Detail]} trustListing />,
        );

        await expect(page.getByTestId('trusted-certificates-trust-row')).toContainText('Not trusted');
        await expect(page.getByRole('link', { name: 'Trust…' })).toHaveCount(0);
    });

    // Trust… opens the section like Manage does, and the section's list and platform reads need the listing permission.
    test('offers no Trust link to a user who may create but not list trusted certificates', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper certificateOverrides={rootCa} trustActions={[ResourceAction.Create]} />);

        await expect(page.getByTestId('trusted-certificates-trust-row')).toContainText('Not trusted');
        await expect(page.getByRole('link', { name: 'Trust…' })).toHaveCount(0);
    });

    test('shows trust row for trusted end entity', async ({ mount, page }) => {
        await mount(
            <CertificateDetailsContentTestWrapper
                certificateOverrides={{
                    ...endEntity,
                    ...trustedFor([TrustedCertificatePurpose.Platform], TrustedCertificatePlatformState.Applied),
                }}
            />,
        );

        await expect(page.getByTestId('trusted-certificates-trust-row')).toContainText('Platform');
    });

    test('no trust row for untrusted end entity', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper certificateOverrides={endEntity} trustActions={[ResourceAction.Create]} />);

        await expect(page.getByTestId('trusted-certificates-trust-row')).toHaveCount(0);
        await expect(page.locator('tr[data-id="trust"]')).toHaveCount(0);
    });

    test('shows the pending platform removal of a certificate without purposes', async ({ mount, page }) => {
        await mount(
            <CertificateDetailsContentTestWrapper
                certificateOverrides={{ ...rootCa, ...trustedFor([], TrustedCertificatePlatformState.Removing) }}
            />,
        );

        await expect(page.getByTestId('trusted-certificates-trust-row')).toContainText('Removing');
        await expect(page.getByTestId('trusted-certificates-trust-row')).not.toContainText('Not trusted');
    });

    test('offers no Trust link on an archived certificate', async ({ mount, page }) => {
        await mount(
            <CertificateDetailsContentTestWrapper
                certificateOverrides={{ ...rootCa, archived: true }}
                trustActions={[ResourceAction.Create]}
                trustListing
            />,
        );

        await expect(page.getByTestId('trusted-certificates-trust-row')).toContainText('Not trusted');
        await expect(page.getByRole('link', { name: 'Trust…' })).toHaveCount(0);
    });
});
