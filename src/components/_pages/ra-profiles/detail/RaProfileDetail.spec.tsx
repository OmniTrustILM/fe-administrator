import { CertificateType, Resource, ResourceAction } from 'types/openapi';
import { expect, test } from '../../../../../playwright/ct-test';
import RaProfileDetailWithStore from './RaProfileDetailWithStore';

test.describe('RaProfileDetail actions by permission', () => {
    const mayCheckCompliance = [{ resource: Resource.ComplianceProfiles, actions: [ResourceAction.CheckCompliance] }];
    const changing = ['edit-button', 'delete-button', 'disable-button', 'check-compliance-button'];

    test('disables changing actions a read-only user lacks', async ({ mount, page }) => {
        await mount(<RaProfileDetailWithStore allowedActions={[ResourceAction.Detail]} />);

        for (const testId of changing) {
            await expect(page.getByTestId(testId)).toBeDisabled();
        }
        await page.getByRole('tab', { name: 'Protocols' }).click();
        await expect(page.getByRole('button', { name: 'Activate' }).first()).toBeDisabled();
    });

    test('offers the actions granted on this RA profile alone, without a resource grant', async ({ mount, page }) => {
        await mount(<RaProfileDetailWithStore allowedActions={[ResourceAction.Detail, ResourceAction.Update, ResourceAction.Enable]} />);

        await expect(page.getByTestId('edit-button')).toBeEnabled();
        await expect(page.getByTestId('disable-button')).toBeEnabled();
        await expect(page.getByTestId('delete-button')).toBeDisabled();
        await page.getByRole('tab', { name: 'Protocols' }).click();
        await expect(page.getByRole('button', { name: 'Activate' }).first()).toBeEnabled();
    });

    test('offers every action to a fully privileged user as before', async ({ mount, page }) => {
        await mount(<RaProfileDetailWithStore resourceGrants={mayCheckCompliance} />);

        for (const testId of changing) {
            await expect(page.getByTestId(testId)).toBeEnabled();
        }
    });

    test('offers Check Compliance on the compliance profile grant, which the compliance check endpoint checks', async ({ mount, page }) => {
        await mount(<RaProfileDetailWithStore allowedActions={[ResourceAction.Detail]} resourceGrants={mayCheckCompliance} />);

        await expect(page.getByTestId('check-compliance-button')).toBeEnabled();
    });

    test('disables Check Compliance without the compliance profile grant, even when the RA profile answer allows it', async ({
        mount,
        page,
    }) => {
        await mount(<RaProfileDetailWithStore allowedActions={[ResourceAction.Detail, ResourceAction.CheckCompliance]} />);

        await expect(page.getByTestId('check-compliance-button')).toBeDisabled();
    });

    test('withholds Associate Compliance Profile when no listed compliance profile allows Update, even with object access', async ({
        mount,
        page,
    }) => {
        await mount(
            <RaProfileDetailWithStore
                objectAccess={[Resource.ComplianceProfiles]}
                complianceProfiles={[{ uuid: 'cp-1', name: 'Readable', allowedActions: [ResourceAction.Detail] }]}
            />,
        );

        const associate = page.getByTestId('associate-compliance-profile-button');
        await expect(associate).toBeDisabled();
        await associate.focus();
        const tooltipId = await associate.getAttribute('aria-describedby');
        await expect(page.locator(`[id="${tooltipId}"]`)).toHaveText(
            'Your permissions do not allow Update on any compliance profile that is not yet associated.',
        );
    });

    test('offers to associate only the compliance profiles the user may update, and to remove only those', async ({ mount, page }) => {
        await mount(
            <RaProfileDetailWithStore
                objectAccess={[Resource.ComplianceProfiles]}
                complianceProfiles={[
                    { uuid: 'cp-2', name: 'Readable', allowedActions: [ResourceAction.Detail] },
                    { uuid: 'cp-1', name: 'Updatable', allowedActions: [ResourceAction.Detail, ResourceAction.Update] },
                    { uuid: 'cp-3', name: 'Associated readable', allowedActions: [ResourceAction.Detail], associated: true },
                    {
                        uuid: 'cp-4',
                        name: 'Associated updatable',
                        allowedActions: [ResourceAction.Detail, ResourceAction.Update],
                        associated: true,
                    },
                ]}
            />,
        );

        await expect(page.getByTestId('racp-3-button')).toBeDisabled();
        await expect(page.getByTestId('racp-4-button')).toBeEnabled();

        await page.getByTestId('associate-compliance-profile-button').click();
        await page.getByTestId('select-associate-compliance-profile-select-trigger').click();
        await expect(page.getByRole('option')).toHaveText(['Updatable']);
    });

    test('offers the actions addressed by authority on a profile under one', async ({ mount, page }) => {
        await mount(<RaProfileDetailWithStore objectAccess={[Resource.ApprovalProfiles]} />);

        await expect(page.getByTestId('add-button')).toBeEnabled();
        await page.getByRole('tab', { name: 'Validation' }).click();
        const edit = page.getByTestId('edit-button');
        await expect(edit).toHaveCount(3);
        for (let index = 0; index < 3; index++) await expect(edit.nth(index)).toBeEnabled();
    });

    test('disables the actions addressed by authority on a profile without one, whatever the user may update', async ({ mount, page }) => {
        await mount(<RaProfileDetailWithStore withoutAuthority objectAccess={[Resource.ApprovalProfiles]} />);

        await expect(page.getByTestId('edit-button')).toBeDisabled();
        await expect(page.getByTestId('add-button')).toBeDisabled();
        await page.getByRole('tab', { name: 'Protocols' }).click();
        const activate = page.getByRole('button', { name: 'Activate' });
        await expect(activate).toHaveCount(4);
        for (let index = 0; index < 4; index++) await expect(activate.nth(index)).toBeDisabled();
        await page.getByRole('tab', { name: 'Validation' }).click();
        const edit = page.getByTestId('edit-button');
        await expect(edit).toHaveCount(3);
        for (let index = 0; index < 3; index++) await expect(edit.nth(index)).toBeDisabled();
    });

    test('keeps the settings editors of a reattached profile opened under its old unknown route', async ({ mount, page }) => {
        await mount(<RaProfileDetailWithStore authoritySegment="unknown" objectAccess={[Resource.ApprovalProfiles]} />);

        await expect(page.getByTestId('add-button')).toBeDisabled();
        await page.getByRole('tab', { name: 'Validation' }).click();
        const edit = page.getByTestId('edit-button');
        await expect(edit).toHaveCount(3);
        for (let index = 0; index < 3; index++) await expect(edit.nth(index)).toBeEnabled();
        await page.getByRole('tab', { name: 'Protocols' }).click();
        const activate = page.getByRole('button', { name: 'Activate' });
        await expect(activate).toHaveCount(4);
        for (let index = 0; index < 4; index++) await expect(activate.nth(index)).toBeDisabled();
    });

    test('disables the actions addressed by the route authority under an undefined segment', async ({ mount, page }) => {
        await mount(<RaProfileDetailWithStore authoritySegment="undefined" objectAccess={[Resource.ApprovalProfiles]} />);

        await expect(page.getByTestId('edit-button')).toBeDisabled();
        await expect(page.getByTestId('add-button')).toBeDisabled();
    });

    test('disables editing the renewal settings of an RA profile without an authority', async ({ mount, page }) => {
        await mount(<RaProfileDetailWithStore withoutAuthority />);
        await page.getByRole('tab', { name: 'Validation' }).click();

        await expect(page.getByTestId('renewal-settings-widget').getByTestId('edit-button')).toBeDisabled();
    });

    test('shows automatic renewal and its maximum attempts in the renewal widget', async ({ mount, page }) => {
        await mount(<RaProfileDetailWithStore />);
        await page.getByRole('tab', { name: 'Validation' }).click();

        const widget = page.getByTestId('renewal-settings-widget');
        await expect(widget.getByText('Automatic Renewal Enabled')).toBeVisible();
        await expect(widget.locator('#autoRenewalEnabled')).toBeChecked();
        await expect(widget.getByText('Maximum Renewal Attempts')).toBeVisible();
        await expect(widget.getByText('7', { exact: true })).toBeVisible();
    });

    test('clicking a renewal dialog switch label toggles it and leaves the read-only widget switch alone', async ({ mount, page }) => {
        await mount(<RaProfileDetailWithStore />);
        await page.getByRole('tab', { name: 'Validation' }).click();
        await page.getByTestId('renewal-settings-widget').getByTestId('edit-button').click();

        const dialogSwitch = page.locator('#renewal-dialog-autoRenewalEnabled');
        await expect(dialogSwitch).toBeChecked();
        await page.getByText('Enable Automatic Renewal').click();

        await expect(dialogSwitch).not.toBeChecked();
        await expect(page.getByTestId('renewal-settings-widget').locator('#autoRenewalEnabled')).toBeChecked();
    });
});

test.describe('RaProfileDetail protocol activation by certificate type', () => {
    const protocols = [
        { name: 'ACME', active: 'acme' },
        { name: 'SCEP', active: 'scep' },
        { name: 'CMP', active: 'cmp' },
        { name: 'EST', active: 'est' },
    ] as const;

    test('disables every activation, naming the reason, when the authority issues no X.509', async ({ mount, page }) => {
        await mount(<RaProfileDetailWithStore certificateTypes={[CertificateType.Cvc]} />);

        await page.getByRole('tab', { name: 'Protocols' }).click();
        const activate = page.getByRole('button', { name: 'Activate', exact: true });
        await expect(activate).toHaveCount(protocols.length);
        for (let index = 0; index < protocols.length; index++) {
            await expect(activate.nth(index)).toBeDisabled();
            await activate.nth(index).hover({ force: true });
            await expect(page.getByRole('tooltip').first()).toContainText('does not issue X.509 certificates');
            await page.mouse.move(0, 0);
        }
    });

    test('offers activation when the authority issues X.509', async ({ mount, page }) => {
        await mount(<RaProfileDetailWithStore certificateTypes={[CertificateType.X509, CertificateType.Cvc]} />);

        await page.getByRole('tab', { name: 'Protocols' }).click();
        await expect(page.getByRole('button', { name: 'Activate', exact: true }).first()).toBeEnabled();
    });

    test('disables the activations once the lookup answers CVC only', async ({ mount, page }) => {
        await mount(<RaProfileDetailWithStore answeredCertificateTypes={[CertificateType.Cvc]} />);
        await page.getByRole('tab', { name: 'Protocols' }).click();
        await expect(page.getByRole('button', { name: 'Activate', exact: true }).first()).toBeEnabled();

        await page.getByTestId('answer-certificate-types').dispatchEvent('click');

        await expect(page.getByRole('button', { name: 'Activate', exact: true }).first()).toBeDisabled();
    });

    test('blocks the open activation dialog once the lookup answers CVC only', async ({ mount, page }) => {
        await mount(
            <RaProfileDetailWithStore
                answeredCertificateTypes={[CertificateType.Cvc]}
                answeredAcmeProfiles={[{ uuid: 'acme-1', name: 'Acme profile' }]}
            />,
        );
        await page.getByRole('tab', { name: 'Protocols' }).click();
        await page.getByRole('button', { name: 'Activate', exact: true }).first().click();
        await page.getByTestId('answer-acme-profiles').dispatchEvent('click');
        await page.getByRole('button', { name: 'Select ACME profile to be activated' }).click();
        await page.getByRole('option', { name: 'Acme profile' }).click();
        const dialogActivate = page.getByRole('dialog').getByRole('button', { name: 'Activate', exact: true });
        await expect(dialogActivate).toBeEnabled();

        await page.getByTestId('answer-certificate-types').dispatchEvent('click');

        await expect(dialogActivate).toBeDisabled();
    });

    for (const { name, disabledProfile, requests } of [
        { name: 'an enabled', disabledProfile: false, requests: 1 },
        { name: 'a disabled', disabledProfile: true, requests: 0 },
    ]) {
        test(`asks for the resolved request attributes of ${name} profile only when it is enabled`, async ({ mount, page }) => {
            const actions: { type: string }[] = [];
            await mount(
                <RaProfileDetailWithStore
                    disabledProfile={disabledProfile}
                    certificateTypes={[CertificateType.X509]}
                    onAction={(action) => actions.push(action)}
                />,
            );

            await page.getByRole('tab', { name: 'Attributes' }).click();
            await expect(page.getByTestId('request-attributes-platform-default-note')).toBeVisible();

            await expect.poll(() => actions.filter((action) => action.type === 'certificates/getCsrAttributes').length).toBe(requests);
        });
    }

    test('asks for the certificate types of the authority when the page opens', async ({ mount }) => {
        const actions: { type: string; payload?: unknown }[] = [];
        await mount(<RaProfileDetailWithStore onAction={(action) => actions.push(action)} />);

        await expect
            .poll(() => actions.filter((action) => action.type === 'raprofiles/listCertificateTypes').map((action) => action.payload))
            .toEqual([{ authorityUuid: 'authority-1', uuid: 'ra-profile-1' }]);
        expect(actions.filter((action) => action.type === 'raprofiles/listCertificateTypes')).toHaveLength(1);
    });

    for (const { name, active } of protocols) {
        test(`keeps Deactivate of ${name} enabled when the authority issues no X.509`, async ({ mount, page }) => {
            await mount(<RaProfileDetailWithStore certificateTypes={[CertificateType.Cvc]} activeProtocols={[active]} />);

            await page.getByRole('tab', { name: 'Protocols' }).click();

            await expect(page.getByRole('button', { name: 'Deactivate' })).toBeEnabled();
            await expect(page.getByRole('button', { name: 'Activate', exact: true })).toHaveCount(protocols.length - 1);
        });
    }
});
