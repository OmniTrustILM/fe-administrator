import type { Page } from '@playwright/test';
import { EntityType } from 'ducks/filters';
import {
    CertificateOperation,
    CertificateRegistrationState,
    CertificateState,
    CertificateSubjectType,
    CertificateType,
    FilterConditionOperator,
    Resource,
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

// The simulate buttons sit behind the open modal, so their clicks are dispatched straight at them.
const simulate = (page: Page, testId: string) => page.getByTestId(testId).dispatchEvent('click');

const submitRenewal = async (page: Page, challenge: string) => {
    await page.locator('#renewAuthorizationSecret').fill(challenge);
    await page.getByTestId('renewSubmit').click();
};

// Opens the renew dialog and has Core refuse one challenge.
const failRenewal = async (page: Page) => {
    await page.getByTestId('retweet-button').click();
    await submitRenewal(page, 'wrong-challenge');
    await simulate(page, 'simulate-renew-failure');
};

const dismissExpectingRefetches = async (page: Page, submitTestId: string, refetches: number) => {
    await page.getByRole('button', { name: 'Cancel' }).click();

    await expect(page.getByTestId(submitTestId)).toHaveCount(0);
    await expect(page.getByTestId('refetches')).toHaveText(String(refetches));
};

test.describe('CertificateDetailsContent — renew and rekey dialogs', () => {
    test('a challenged renewal carries authorizationSecret and keeps the dialog open until confirmed', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper registrationState={CertificateRegistrationState.Active} />);

        await page.getByTestId('retweet-button').click();
        await submitRenewal(page, 'holder-challenge');

        await expect.poll(() => lastOfType(page, 'certificates/renewCertificate')).toBeTruthy();
        expect((await lastOfType(page, 'certificates/renewCertificate'))?.payload).toMatchObject({
            uuid: 'source-uuid',
            authorityUuid: 'authority-uuid',
            raProfileUuid: 'ra-profile-uuid',
            renewRequest: { authorizationSecret: 'holder-challenge' },
        });
        await expect(page.getByTestId('renewSubmit')).toBeVisible();
    });

    test('dismissing the renew dialog after a failure refetches the certificate', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper registrationState={CertificateRegistrationState.Active} />);

        await failRenewal(page);
        await expect(page.getByTestId('renewDialogError')).toBeVisible();

        await dismissExpectingRefetches(page, 'renewSubmit', 1);
    });

    test('dismissing after a failure still refetches once the Register switch has cleared the error', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper registrationState={CertificateRegistrationState.Active} />);

        await failRenewal(page);
        await page.getByText('Register instead of renewing now').click();
        await expect(page.getByTestId('renewDialogError')).toHaveCount(0);

        await dismissExpectingRefetches(page, 'renewSubmit', 1);
    });

    test('a confirmed renewal after a failed one closes without refetching the certificate it left', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper registrationState={CertificateRegistrationState.Active} />);

        await failRenewal(page);
        await submitRenewal(page, 'holder-challenge');
        await simulate(page, 'simulate-renew-success');

        await expect(page.getByTestId('renewSubmit')).toHaveCount(0);
        await expect(page.getByTestId('refetches')).toHaveText('0');
    });

    test('the renew dialog cannot be dismissed while a renewal is in flight', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper />);

        await page.getByTestId('retweet-button').click();
        await page.getByTestId('renewSubmit').click();
        await expect.poll(() => lastOfType(page, 'certificates/renewCertificate')).toBeTruthy();
        await page.keyboard.press('Escape');

        await expect(page.getByTestId('renewSubmit')).toBeVisible();
    });

    test('dismissing the renew dialog without a failure does not refetch', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper />);

        await page.getByTestId('retweet-button').click();

        await dismissExpectingRefetches(page, 'renewSubmit', 0);
    });

    test('the Register switch stages a successor of this certificate with inline errors', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper />);

        await page.getByTestId('retweet-button').click();
        await page.getByText('Register instead of renewing now').click();
        await page.getByTestId('renewSubmit').click();

        await expect.poll(() => lastOfType(page, 'certificates/registerCertificate')).toBeTruthy();
        expect((await lastOfType(page, 'certificates/registerCertificate'))?.payload).toMatchObject({
            authorityUuid: 'authority-uuid',
            raProfileUuid: 'ra-profile-uuid',
            inlineErrors: true,
            registerRequest: { sourceCertificateUuid: 'source-uuid', subjectDn: 'CN=app.example' },
        });
    });

    test('renews a CVC with a pasted authenticated CV request, in the CV request format and its single base64 encoding', async ({
        mount,
        page,
    }) => {
        await mount(<CertificateDetailsContentTestWrapper certificateOverrides={{ certificateType: CertificateType.Cvc }} />);
        const requestBase64 = Buffer.from([0x67, 0x82, 0x01, 0xe9, 0x7f, 0x21, 0x05, 0x01, 0x02, 0x03, 0x04, 0x05]).toString('base64');
        await page.getByTestId('retweet-button').click();

        await page.getByLabel('File content').fill(requestBase64);
        await page.getByTestId('renewSubmit').click();

        await expect.poll(() => lastOfType(page, 'certificates/renewCertificate')).toBeTruthy();
        expect((await lastOfType(page, 'certificates/renewCertificate'))?.payload).toMatchObject({
            renewRequest: { format: 'cvc', request: requestBase64 },
        });
    });

    test('dismissing the rekey dialog after a failure refetches the certificate', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper />);

        await page.getByTestId('rekey-button').click();
        await expect(page.getByTestId('progress-button')).toBeVisible();
        await simulate(page, 'simulate-rekey-failure');
        await expect(page.getByTestId('rekeyDialogError')).toBeVisible();

        await dismissExpectingRefetches(page, 'progress-button', 1);
    });
});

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

    const updates = ['Update Owner', 'Update Group', 'Update RA Profile'];

    test('disables operations a read-only user lacks and names the missing permission', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper allowedActions={readOnly} />);

        for (const icon of ['trash', 'retweet', 'rekey', 'minus-square', 'archive']) {
            await expect(page.getByTestId(`${icon}-button`)).toBeDisabled();
        }
        for (const name of updates) await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();

        await page.getByTestId('minus-square-button').hover();
        await expect(page.getByRole('tooltip')).toHaveText('You need the revoke permission on Certificates.');
    });

    test('offers the operations the certificate answer allows, as for a certificate the user owns', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper allowedActions={owned} />);

        for (const icon of ['trash', 'retweet', 'rekey', 'minus-square', 'archive']) {
            await expect(page.getByTestId(`${icon}-button`)).toBeEnabled();
        }
        await expect(page.getByRole('button', { name: 'Update Owner' })).toBeEnabled();
    });

    for (const { withheld, update } of [
        { withheld: Resource.Users, update: 'Update Owner' },
        { withheld: Resource.Groups, update: 'Update Group' },
        { withheld: Resource.RaProfiles, update: 'Update RA Profile' },
        { withheld: Resource.Authorities, update: 'Update RA Profile' },
    ]) {
        test(`withholds only ${update} from an owner who may not list ${withheld}`, async ({ mount, page }) => {
            const ownedCertificate = { ownerUuid: 'user-1', owner: 'user', groups: [{ uuid: 'group-1', name: 'Group' }] };
            await mount(
                <CertificateDetailsContentTestWrapper
                    allowedActions={owned}
                    withheldListing={withheld}
                    certificateOverrides={ownedCertificate}
                />,
            );

            for (const name of updates) {
                const button = page.getByRole('button', { name, exact: true });
                if (name === update) await expect(button).toBeDisabled();
                else await expect(button).toBeEnabled();
            }
            for (const name of ['Remove owner', 'Remove groups', 'Remove RA profile']) {
                await expect(page.getByRole('button', { name })).toBeEnabled();
            }

            await page.getByRole('button', { name: update, exact: true }).hover();
            await expect(page.getByRole('tooltip')).toHaveText(`You need the list permission on ${withheld}.`);
        });
    }

    test('follows the certificate answer for a pending revocation', async ({ mount, page }) => {
        const pendingRevoke = { state: CertificateState.PendingRevoke };
        const denied = await mount(<CertificateDetailsContentTestWrapper allowedActions={readOnly} certificateOverrides={pendingRevoke} />);
        await expect(page.getByTestId('confirm-revoke-button')).toBeDisabled();
        await denied.unmount();

        await mount(<CertificateDetailsContentTestWrapper allowedActions={owned} certificateOverrides={pendingRevoke} />);
        await expect(page.getByTestId('confirm-revoke-button')).toBeEnabled();
    });

    test('offers every operation to a fully privileged user as before', async ({ mount, page }) => {
        await mount(<CertificateDetailsContentTestWrapper />);

        for (const icon of ['trash', 'retweet', 'rekey', 'minus-square', 'archive']) {
            await expect(page.getByTestId(`${icon}-button`)).toBeEnabled();
        }
        await expect(page.getByRole('button', { name: 'Update Owner' })).toBeEnabled();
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

test.describe('CertificateDetailsContent — actions by supported operation', () => {
    const operationButtons = ['retweet', 'rekey', 'minus-square', 'gavel'];
    const otherButtons = ['trash', 'archive', 'download', 'copy'];

    test('offers every action for a certificate whose type supports every operation', async ({ mount, page }) => {
        await mount(
            <CertificateDetailsContentTestWrapper
                certificateOverrides={{ certificateContent: 'MIIB', supportedOperations: Object.values(CertificateOperation) }}
            />,
        );

        for (const icon of [...operationButtons, ...otherButtons]) {
            await expect(page.getByTestId(`${icon}-button`)).toBeVisible();
        }
    });

    test('offers no action whose operation the type does not support, and keeps the others', async ({ mount, page }) => {
        await mount(
            <CertificateDetailsContentTestWrapper certificateOverrides={{ certificateContent: 'MIIB', supportedOperations: [] }} />,
        );

        for (const icon of operationButtons) {
            await expect(page.getByTestId(`${icon}-button`)).toHaveCount(0);
        }
        for (const icon of otherButtons) {
            await expect(page.getByTestId(`${icon}-button`)).toBeVisible();
        }
    });

    for (const [operation, ownButton] of [
        [CertificateOperation.Renew, 'retweet'],
        [CertificateOperation.Rekey, 'rekey'],
        [CertificateOperation.Revoke, 'minus-square'],
        [CertificateOperation.CheckCompliance, 'gavel'],
    ] as const) {
        test(`offers only its own action for a type that supports ${operation} alone`, async ({ mount, page }) => {
            await mount(<CertificateDetailsContentTestWrapper certificateOverrides={{ supportedOperations: [operation] }} />);

            await expect(page.getByTestId(`${ownButton}-button`)).toBeVisible();
            for (const icon of operationButtons.filter((each) => each !== ownButton)) {
                await expect(page.getByTestId(`${icon}-button`)).toHaveCount(0);
            }
        });
    }

    test('offers the download but not the PEM copy for a CVC', async ({ mount, page }) => {
        await mount(
            <CertificateDetailsContentTestWrapper
                certificateOverrides={{ certificateContent: 'AAAA', certificateType: CertificateType.Cvc }}
            />,
        );

        await expect(page.getByTestId('download-button')).toBeVisible();
        await expect(page.getByTestId('copy-button')).toHaveCount(0);
    });

    test('offers no X.509 download or copy for a certificate of another type', async ({ mount, page }) => {
        await mount(
            <CertificateDetailsContentTestWrapper
                certificateOverrides={{ certificateContent: 'AAAA', certificateType: CertificateType.Ssh }}
            />,
        );

        await expect(page.getByTestId('trash-button')).toBeVisible();
        for (const icon of ['download', 'copy']) {
            await expect(page.getByTestId(`${icon}-button`)).toHaveCount(0);
        }
    });
});
