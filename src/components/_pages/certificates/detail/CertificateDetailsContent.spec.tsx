import { CertificateState, CertificateType, ResourceAction } from 'types/openapi';
import { expect, test } from '../../../../../playwright/ct-test';
import { CertificateDetailsContentTestWrapper } from './CertificateDetailsContentTestWrapper';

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

    test('locks the trusted switch unless the certificate answer allows update', async ({ mount, page }) => {
        const trusted = { trustedCa: false };
        const denied = await mount(<CertificateDetailsContentTestWrapper allowedActions={readOnly} certificateOverrides={trusted} />);
        await expect(page.locator('#trustedCa')).toBeDisabled();
        await denied.unmount();

        await mount(<CertificateDetailsContentTestWrapper allowedActions={owned} certificateOverrides={trusted} />);
        await expect(page.locator('#trustedCa')).toBeEnabled();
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
