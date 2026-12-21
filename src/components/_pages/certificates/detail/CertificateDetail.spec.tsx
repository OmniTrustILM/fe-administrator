import type { Locator, Page } from '@playwright/test';
import {
    CertificateOperation,
    CertificateRelationType,
    CertificateState,
    CertificateType,
    CertificateValidationStatus,
    Resource,
    ResourceAction,
} from 'types/openapi';
import { expect, test } from '../../../../../playwright/ct-test';
import CertificateDetailWithStore from './CertificateDetailWithStore';

test.describe('CertificateDetail — permission-aware loading', () => {
    test('requests the certificate allowed actions alongside its detail', async ({ mount, page }) => {
        await mount(<CertificateDetailWithStore allowedListings={[Resource.Certificates, Resource.Locations]} />);

        await expect(page.getByTestId('dispatched')).toContainText('certificates/getCertificateDetail');
        await expect(page.getByTestId('dispatched')).toContainText('resource/listObjectAllowedActions');
    });

    test('shows the Locations tab and lists the locations to push to once the tab opens', async ({ mount, page }) => {
        await mount(<CertificateDetailWithStore allowedListings={[Resource.Certificates, Resource.Locations]} />);

        await expect(page.getByRole('tab', { name: 'Locations' })).toBeVisible();
        await expect(page.getByTestId('dispatched')).toContainText('certificates/listCertificateLocations');
        await expect(page.getByTestId('dispatched')).not.toContainText('locations/listAllLocations');

        await page.getByRole('tab', { name: 'Locations' }).click();

        await expect(page.getByTestId('dispatched')).toContainText('locations/listAllLocations');
    });

    test('skips listing every location again when the Locations tab opens while that list is still running', async ({ mount, page }) => {
        await mount(
            <CertificateDetailWithStore
                allowedListings={[Resource.Certificates, Resource.Locations]}
                locationListPending
                allLocationsPending
            />,
        );

        await page.getByRole('tab', { name: 'Locations' }).click();

        await expect(page.getByRole('tab', { name: 'Locations' })).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByTestId('dispatched')).not.toContainText('locations/listAllLocations');
    });

    test('lists every location when the Locations tab opens while a single page is still being listed', async ({ mount, page }) => {
        await mount(<CertificateDetailWithStore allowedListings={[Resource.Certificates, Resource.Locations]} locationListPending />);

        await page.getByRole('tab', { name: 'Locations' }).click();

        await expect(page.getByTestId('dispatched')).toContainText('locations/listAllLocations');
    });

    test('hides the Locations tab and skips the locations request without locations list', async ({ mount, page }) => {
        await mount(<CertificateDetailWithStore allowedListings={[Resource.Certificates]} />);

        await expect(page.getByRole('tab', { name: 'Details' })).toBeVisible();
        await expect(page.getByRole('tab', { name: 'Locations' })).toHaveCount(0);
        await expect(page.getByTestId('dispatched')).toContainText('certificates/getCertificateDetail');
        await expect(page.getByTestId('dispatched')).not.toContainText('certificates/listCertificateLocations');
        await expect(page.getByTestId('dispatched')).not.toContainText('locations/listAllLocations');
    });

    test('shows the Approvals tab and requests the approvals for a user who may list approvals', async ({ mount, page }) => {
        await mount(
            <CertificateDetailWithStore
                allowedListings={[Resource.Certificates, Resource.Approvals]}
                profileActions={[{ resource: Resource.Approvals, actions: [ResourceAction.List] }]}
            />,
        );

        await expect(page.getByRole('tab', { name: 'Approvals' })).toBeVisible();
        await expect(page.getByTestId('dispatched')).toContainText('certificates/listCertificateApprovals');
    });

    test('hides the Approvals tab and skips the approvals request without the approvals list permission', async ({ mount, page }) => {
        await mount(<CertificateDetailWithStore allowedListings={[Resource.Certificates, Resource.Approvals]} />);

        await expect(page.getByRole('tab', { name: 'Details' })).toBeVisible();
        await expect(page.getByRole('tab', { name: 'Approvals' })).toHaveCount(0);
        await expect(page.getByTestId('dispatched')).toContainText('certificates/getCertificateDetail');
        await expect(page.getByTestId('dispatched')).not.toContainText('certificates/listCertificateApprovals');
    });
});

const allowedActionsRequests = async (page: Page) =>
    (JSON.parse((await page.getByTestId('dispatched').textContent()) ?? '[]') as string[]).filter(
        (type) => type === 'resource/listObjectAllowedActions',
    ).length;

test.describe('CertificateDetail — permission to change', () => {
    const listings = [Resource.Certificates, Resource.Locations];

    test('asks for the allowed actions again when the details are refreshed', async ({ mount, page }) => {
        await mount(<CertificateDetailWithStore allowedListings={listings} allowedActions={[ResourceAction.Detail]} />);
        await expect.poll(() => allowedActionsRequests(page)).toBe(1);

        await page.getByTestId('refresh-icon').first().click();

        await expect.poll(() => allowedActionsRequests(page)).toBe(2);
        expect(await allowedActionsRequests(page)).toBe(2);
    });

    test('disables the related-certificate and location changes without update', async ({ mount, page }) => {
        await mount(<CertificateDetailWithStore allowedListings={listings} allowedActions={[ResourceAction.Detail]} />);

        await page.getByRole('tab', { name: 'Related Certificates' }).click();
        await expect(page.getByTestId('add_related_certificate-button')).toBeDisabled();

        await page.getByRole('tab', { name: 'Locations' }).click();
        await expect(page.getByTestId('plus-button')).toBeDisabled();
    });

    test('offers the related-certificate change the certificate answer allows', async ({ mount, page }) => {
        await mount(
            <CertificateDetailWithStore allowedListings={listings} allowedActions={[ResourceAction.Detail, ResourceAction.Update]} />,
        );

        await page.getByRole('tab', { name: 'Related Certificates' }).click();
        await expect(page.getByTestId('add_related_certificate-button')).toBeEnabled();
    });

    test('shows the validity of a related CVC as dates, with the expiration on its last valid day', async ({ mount, page }) => {
        const successor = {
            uuid: 'cvc-successor-uuid',
            displayName: 'terminal CVC',
            certificateType: CertificateType.Cvc,
            state: CertificateState.Issued,
            relationType: CertificateRelationType.Renewal,
            notBefore: '2025-03-01T00:00:00Z',
            notAfter: '2028-03-01T00:00:00Z',
        } as never;
        await mount(
            <CertificateDetailWithStore
                allowedListings={listings}
                allowedActions={[ResourceAction.Detail, ResourceAction.Update]}
                successorCertificates={[successor]}
            />,
        );
        await page.getByRole('tab', { name: 'Related Certificates' }).click();

        const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: 'terminal CVC', exact: true }) });
        await expect(row.getByText('2025-03-01', { exact: true })).toBeVisible();
        await expect(row.getByText('2028-02-29', { exact: true })).toBeVisible();
    });

    test('names a related certificate by its display name, in the table and when removing it', async ({ mount, page }) => {
        const successor = {
            uuid: 'successor-uuid',
            displayName: 'web-01 host key',
            commonName: 'web-01.example',
            certificateType: CertificateType.X509,
            state: CertificateState.Issued,
            relationType: CertificateRelationType.Renewal,
        } as never;
        await mount(
            <CertificateDetailWithStore
                allowedListings={listings}
                allowedActions={[ResourceAction.Detail, ResourceAction.Update]}
                successorCertificates={[successor]}
            />,
        );
        await page.getByRole('tab', { name: 'Related Certificates' }).click();

        await expect(page.getByRole('columnheader', { name: 'Name', exact: true })).toBeVisible();
        const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: 'web-01 host key', exact: true }) });
        await row.getByRole('checkbox').check();
        await page.getByTestId('remove_related_certificate-button').click();

        await expect(page.getByRole('dialog', { name: 'Delete Related Certificate' })).toContainText('web-01 host key');
        await expect(page.getByText('web-01.example')).toHaveCount(0);
    });
});

const location = (uuid: string, name: string) =>
    ({ uuid, name, entityInstanceUuid: `entity-${uuid}`, entityInstanceName: 'Entity', enabled: true }) as never;

test.describe('CertificateDetail — permission to change each location', () => {
    const listings = [Resource.Certificates, Resource.Locations];
    const certificateLocations = [location('loc-1', 'First location'), location('loc-2', 'Second location')];
    const pushableLocations = [location('loc-3', 'Third location'), location('loc-4', 'Fourth location')];
    const answers = {
        'loc-1': [ResourceAction.Detail, ResourceAction.Update],
        'loc-2': [ResourceAction.Detail],
        'loc-3': [ResourceAction.Detail, ResourceAction.Update],
        'loc-4': [ResourceAction.Detail],
    };

    const mountLocations = (mount: (component: React.JSX.Element) => Promise<unknown>) =>
        mount(
            <CertificateDetailWithStore
                allowedListings={listings}
                allowedActions={[ResourceAction.Detail]}
                certificateLocations={certificateLocations}
                pushableLocations={pushableLocations}
                locationAnswers={answers}
            />,
        );

    const checkRow = (scope: Page | Locator, name: string) =>
        scope
            .getByRole('row', { name: new RegExp(name) })
            .getByRole('checkbox')
            .check();

    const openPushDialogWithTwelveLocations = async (mount: (component: React.JSX.Element) => Promise<unknown>, page: Page) => {
        const many = Array.from({ length: 12 }, (_, index) =>
            location(`many-${index + 1}`, `Pushable ${String(index + 1).padStart(2, '0')}`),
        );
        await mount(
            <CertificateDetailWithStore
                allowedListings={listings}
                allowedActions={[ResourceAction.Detail]}
                certificateLocations={certificateLocations}
                pushableLocations={many}
                locationAnswers={Object.fromEntries(many.map(({ uuid }: { uuid: string }) => [uuid, [ResourceAction.Update]]))}
            />,
        );
        await page.getByRole('tab', { name: 'Locations' }).click();
        await page.getByTestId('plus-button').click();
        return page.getByRole('dialog');
    };

    test('offers a location past the first ten in the push dialog', async ({ mount, page }) => {
        const dialog = await openPushDialogWithTwelveLocations(mount, page);
        await expect(dialog.getByRole('row', { name: /Pushable 01/ })).toBeVisible();

        await dialog.getByRole('button', { name: 'Next' }).click();

        await expect(dialog.getByRole('row', { name: /Pushable 12/ })).toBeVisible();
    });

    test('finds a location on a later page of the push dialog by searching', async ({ mount, page }) => {
        const dialog = await openPushDialogWithTwelveLocations(mount, page);

        await dialog.getByRole('textbox', { name: 'Search' }).fill('Pushable 12');

        await expect(dialog.getByRole('row', { name: /Pushable 12/ })).toBeVisible();
        await expect(dialog.getByRole('row', { name: /Pushable 01/ })).toHaveCount(0);
    });

    const removeCases = [
        { name: 'offers Remove when every checked location allows update', checked: ['First location'], enabled: true },
        { name: 'disables Remove when a checked location does not allow update', checked: ['Second location'], enabled: false },
        { name: 'disables Remove for a mixed selection', checked: ['First location', 'Second location'], enabled: false },
    ];

    for (const { name, checked, enabled } of removeCases) {
        test(name, async ({ mount, page }) => {
            await mountLocations(mount);
            await page.getByRole('tab', { name: 'Locations' }).click();

            for (const row of checked) await checkRow(page, row);

            const remove = page.getByTestId('trash-button');
            if (enabled) {
                await expect(remove).toBeEnabled();
            } else {
                await expect(remove).toBeDisabled();
                await expect(remove).not.toHaveAttribute('aria-busy');
                await remove.hover();
                await expect(page.getByRole('tooltip')).toContainText('You need the update permission on locations.');
            }
        });
    }

    const checkThenDropFirstLocation = async (mount: (component: React.JSX.Element) => Promise<unknown>, page: Page) => {
        const thirdLocation = location('loc-3', 'Third location');
        await mount(
            <CertificateDetailWithStore
                allowedListings={listings}
                allowedActions={[ResourceAction.Detail]}
                certificateLocations={[certificateLocations[0], thirdLocation]}
                refreshedLocations={[thirdLocation]}
                locationAnswers={answers}
            />,
        );
        await page.getByRole('tab', { name: 'Locations' }).click();
        await checkRow(page, 'First location');
        await expect(page.getByTestId('trash-button')).toBeEnabled();
        await page.evaluate(() => {
            const win = window as Window & { removeWentBusy?: boolean };
            win.removeWentBusy = false;
            new MutationObserver(() => {
                if (document.querySelector('[data-testid="trash-button"][aria-busy]')) win.removeWentBusy = true;
            }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-busy'] });
        });

        await page.getByTestId('refresh-locations').click();
        await expect(page.getByRole('row', { name: /First location/ })).toHaveCount(0);
    };

    test('settles Remove once a refresh drops the checked location, and offers it for another allowed one', async ({ mount, page }) => {
        await checkThenDropFirstLocation(mount, page);

        const remove = page.getByTestId('trash-button');
        await expect(remove).toBeDisabled();
        await expect(remove).not.toHaveAttribute('aria-busy');
        expect(await page.evaluate(() => (window as Window & { removeWentBusy?: boolean }).removeWentBusy)).toBe(false);

        await checkRow(page, 'Third location');
        await expect(remove).toBeEnabled();
    });

    test('keeps a dropped location unselected when a later refresh brings it back', async ({ mount, page }) => {
        await checkThenDropFirstLocation(mount, page);
        await page.getByTestId('restore-locations').click();

        await expect(page.getByRole('row', { name: /First location/ }).getByRole('checkbox')).not.toBeChecked();
        await expect(page.getByTestId('trash-button')).toBeDisabled();
    });

    test('asks for the allowed actions of the certificate locations and of the locations to push to, once each', async ({
        mount,
        page,
    }) => {
        await mountLocations(mount);

        await expect.poll(() => allowedActionsRequests(page)).toBe(3);
        expect(await allowedActionsRequests(page)).toBe(3);
    });

    test('offers only the locations that allow update in the push dialog', async ({ mount, page }) => {
        await mountLocations(mount);
        await page.getByRole('tab', { name: 'Locations' }).click();
        await page.getByTestId('plus-button').click();

        const dialog = page.getByRole('dialog');
        await expect(dialog.getByRole('row', { name: /Fourth location/ })).toHaveCount(0);
        await checkRow(dialog, 'Third location');
        await expect(dialog.getByRole('button', { name: 'Push' })).toBeEnabled();
    });

    test('leaves Push to location to the server when the locations could not be listed, whatever rows were kept', async ({
        mount,
        page,
    }) => {
        await mount(
            <CertificateDetailWithStore
                allowedListings={listings}
                allowedActions={[ResourceAction.Detail]}
                certificateLocations={certificateLocations}
                pushableLocations={[location('loc-4', 'Fourth location')]}
                locationAnswers={answers}
                locationListFailed
            />,
        );
        await page.getByRole('tab', { name: 'Locations' }).click();

        await expect(page.getByTestId('plus-button')).toBeEnabled();
    });

    test('lists the locations to push to again when the locations widget is refreshed', async ({ mount, page }) => {
        await mount(
            <CertificateDetailWithStore
                allowedListings={listings}
                allowedActions={[ResourceAction.Detail]}
                certificateLocations={certificateLocations}
                locationAnswers={answers}
            />,
        );
        await page.getByRole('tab', { name: 'Locations' }).click();
        const locationListRequests = async () =>
            (JSON.parse((await page.getByTestId('dispatched').textContent()) ?? '[]') as string[]).filter(
                (type) => type === 'locations/listAllLocations',
            ).length;
        await expect.poll(locationListRequests).toBe(1);

        await page.getByRole('button', { name: 'Refresh' }).click();

        await expect.poll(locationListRequests).toBe(2);
        expect(await locationListRequests()).toBe(2);
    });

    test('lists the locations again when the push dialog opens after the list failed', async ({ mount, page }) => {
        await mount(
            <CertificateDetailWithStore
                allowedListings={listings}
                allowedActions={[ResourceAction.Detail]}
                certificateLocations={certificateLocations}
                locationAnswers={answers}
                locationListFailed
            />,
        );
        await page.getByRole('tab', { name: 'Locations' }).click();
        const locationListRequests = async () =>
            (JSON.parse((await page.getByTestId('dispatched').textContent()) ?? '[]') as string[]).filter(
                (type) => type === 'locations/listAllLocations',
            ).length;
        await expect.poll(locationListRequests).toBe(1);

        await page.getByTestId('plus-button').click();

        await expect.poll(locationListRequests).toBe(2);
        expect(await locationListRequests()).toBe(2);
    });

    test('shows Push to location as loading while the locations are listed again, whatever rows were kept', async ({ mount, page }) => {
        await mount(
            <CertificateDetailWithStore
                allowedListings={listings}
                allowedActions={[ResourceAction.Detail]}
                certificateLocations={certificateLocations}
                pushableLocations={[location('loc-4', 'Fourth location')]}
                locationAnswers={answers}
                locationListPending
            />,
        );
        await page.getByRole('tab', { name: 'Locations' }).click();

        await expect(page.getByTestId('plus-button')).toHaveAttribute('aria-busy', 'true');
    });

    test('asks about no location to push to while the certificate locations reload', async ({ mount, page }) => {
        await mount(
            <CertificateDetailWithStore
                allowedListings={listings}
                allowedActions={[ResourceAction.Detail]}
                certificateLocations={[]}
                pushableLocations={[certificateLocations[0], location('loc-3', 'Third location')]}
                locationAnswers={answers}
                certificateLocationsPending
            />,
        );

        await expect.poll(() => allowedActionsRequests(page)).toBe(1);
        await page.waitForTimeout(500); // NOSONAR(S2925): proving no further request arrives needs time to pass
        expect(await allowedActionsRequests(page)).toBe(1);
    });

    test('disables Push to location when no location allows update, even with object access', async ({ mount, page }) => {
        await mount(
            <CertificateDetailWithStore
                allowedListings={listings}
                allowedActions={[ResourceAction.Detail]}
                certificateLocations={certificateLocations}
                pushableLocations={[location('loc-4', 'Fourth location')]}
                locationAnswers={answers}
            />,
        );
        await page.getByRole('tab', { name: 'Locations' }).click();

        const pushToLocation = page.getByTestId('plus-button');
        await expect(pushToLocation).toBeDisabled();
        await expect(pushToLocation).not.toHaveAttribute('aria-busy');
        await pushToLocation.hover();
        await expect(page.getByRole('tooltip')).toContainText('You need the update permission on locations.');
    });

    test('disables Push to location when no location is left to push to, whatever the profile grants', async ({ mount, page }) => {
        await mount(
            <CertificateDetailWithStore
                allowedListings={listings}
                allowedActions={[ResourceAction.Detail]}
                profileActions={[{ resource: Resource.Locations, actions: [ResourceAction.Detail, ResourceAction.Update] }]}
                certificateLocations={certificateLocations}
                pushableLocations={[certificateLocations[0]]}
                locationAnswers={answers}
            />,
        );
        await page.getByRole('tab', { name: 'Locations' }).click();

        const pushToLocation = page.getByTestId('plus-button');
        await expect(pushToLocation).toBeDisabled();
        await pushToLocation.hover();
        await expect(page.getByRole('tooltip')).toContainText('There is no location to push the certificate to.');
    });

    test('lists the locations to push to once while a push runs', async ({ mount, page }) => {
        await mountLocations(mount);
        await page.getByRole('tab', { name: 'Locations' }).click();
        const locationListRequests = async () =>
            (JSON.parse((await page.getByTestId('dispatched').textContent()) ?? '[]') as string[]).filter(
                (type) => type === 'locations/listAllLocations',
            ).length;
        await page.getByTestId('plus-button').click();
        const dialog = page.getByRole('dialog');
        await checkRow(dialog, 'Third location');

        await dialog.getByRole('button', { name: 'Push' }).click();
        await page.waitForTimeout(500); // NOSONAR(S2925): proving no further request arrives needs time to pass

        expect(await locationListRequests()).toBe(1);
    });
});

test.describe('CertificateDetail — validation result of the certificate shown before', () => {
    const stored = { resultStatus: CertificateValidationStatus.Revoked };
    const validationStatus = (page: Page) =>
        page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'Validation Status', exact: true }) });

    test('shows the stored result for a certificate that is validated', async ({ mount, page }) => {
        await mount(
            <CertificateDetailWithStore
                allowedListings={[Resource.Certificates]}
                certificateFields={{ supportedOperations: [CertificateOperation.Validate] }}
                storedValidationResult={stored}
            />,
        );

        await expect(validationStatus(page)).toContainText('Revoked');
    });

    test('does not show it for a certificate whose type is not validated', async ({ mount, page }) => {
        await mount(
            <CertificateDetailWithStore
                allowedListings={[Resource.Certificates]}
                certificateFields={{ certificateType: CertificateType.Ssh, supportedOperations: [] }}
                storedValidationResult={stored}
            />,
        );

        await expect(validationStatus(page)).toBeVisible();
        await expect(validationStatus(page)).not.toContainText('Revoked');
    });
});

test.describe('CertificateDetail — parts by supported operation', () => {
    const listings = [Resource.Certificates, Resource.Locations];
    const issued = { certificateContent: 'MIIB' };

    const validationTabCases = [
        { name: 'Validate alone', operations: [CertificateOperation.Validate], validation: 1, compliance: 0 },
        { name: 'Check Compliance alone', operations: [CertificateOperation.CheckCompliance], validation: 0, compliance: 1 },
    ];

    for (const { name, operations, validation, compliance } of validationTabCases) {
        test(`shows on the Validation tab only the panel of a type that supports ${name}`, async ({ mount, page }) => {
            await mount(
                <CertificateDetailWithStore
                    allowedListings={listings}
                    certificateFields={{ ...issued, supportedOperations: operations }}
                />,
            );

            await page.getByRole('tab', { name: 'Validation' }).click();

            await expect(page.getByRole('heading', { name: 'Validation Status' })).toHaveCount(validation);
            await expect(page.getByTestId('compliance-status-widget')).toHaveCount(compliance);
        });
    }

    test('shows no Validation tab for a type that is neither validated nor checked for compliance', async ({ mount, page }) => {
        await mount(<CertificateDetailWithStore allowedListings={listings} certificateFields={{ ...issued, supportedOperations: [] }} />);

        await expect(page.getByRole('tab', { name: 'Details' })).toBeVisible();
        await expect(page.getByRole('tab', { name: 'Validation' })).toHaveCount(0);
    });

    const requestCases = [
        { request: 'certificates/getCertificateValidationResult', operation: CertificateOperation.Validate },
        { request: 'certificates/getCertificateChain', operation: CertificateOperation.ValidateChain },
    ];

    for (const { request, operation } of requestCases) {
        test(`asks with ${request} for a type that supports ${operation}`, async ({ mount, page }) => {
            await mount(
                <CertificateDetailWithStore
                    allowedListings={listings}
                    certificateFields={{ ...issued, supportedOperations: [operation] }}
                />,
            );

            await expect(page.getByTestId('dispatched')).toContainText(request);
        });

        test(`does not ask with ${request} for a type that does not support ${operation}`, async ({ mount, page }) => {
            await mount(
                <CertificateDetailWithStore allowedListings={listings} certificateFields={{ ...issued, supportedOperations: [] }} />,
            );

            await expect(page.getByTestId('dispatched')).toContainText('certificates/getCertificateDetail');
            await expect(page.getByTestId('dispatched')).not.toContainText(request);
        });
    }

    const withPendingChainRequest = (operations: CertificateOperation[]) => (
        <CertificateDetailWithStore
            allowedListings={listings}
            certificateFields={{ ...issued, supportedOperations: operations }}
            chainRequestPending
        />
    );

    test('stays busy while the chain of a type that has one is fetched', async ({ mount, page }) => {
        await mount(withPendingChainRequest([CertificateOperation.ValidateChain]));

        await expect(page.getByTestId('spinner').first()).toBeVisible();
    });

    test('is not kept busy by a pending chain request when its type has no chain', async ({ mount, page }) => {
        await mount(withPendingChainRequest([]));

        await expect(page.getByRole('tab', { name: 'Details' })).toBeVisible();
        await expect(page.getByTestId('spinner')).toHaveCount(0);
    });

    test('offers no push to a location for a type that cannot be pushed, and keeps Remove', async ({ mount, page }) => {
        await mount(
            <CertificateDetailWithStore
                allowedListings={listings}
                certificateLocations={[location('loc-1', 'First location')]}
                certificateFields={{ ...issued, supportedOperations: [] }}
            />,
        );

        await page.getByRole('tab', { name: 'Locations' }).click();

        await expect(page.getByTestId('trash-button')).toBeVisible();
        await expect(page.getByTestId('plus-button')).toHaveCount(0);
    });
});
