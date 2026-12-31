import type { Page } from '@playwright/test';
import { Resource } from 'types/openapi';
import { expect, test } from '../../../../../playwright/ct-test';
import CertificateListUpdateDialogsWithStore from './CertificateListUpdateDialogsWithStore';

const dialogs = [
    {
        name: 'Override Owner',
        entry: 'Override owner',
        select: 'certificateOwner',
        lists: [Resource.Users],
        request: 'users/list',
        removal: 'certificates/bulkDeleteOwner',
    },
    {
        name: 'Override Groups',
        entry: 'Override groups',
        select: 'group',
        lists: [Resource.Groups],
        request: 'certificateGroups/listGroups',
        removal: 'certificates/bulkDeleteGroup',
    },
    {
        name: 'Override RA Profile',
        entry: 'Override RA profile',
        select: 'raProfile',
        lists: [Resource.RaProfiles, Resource.Authorities],
        request: 'raprofiles/listRaProfiles',
        removal: 'certificates/bulkDeleteRaProfile',
    },
];

async function openDialog(page: Page, entry: string) {
    await page
        .getByRole('row', { name: /Certificate one/ })
        .getByRole('checkbox')
        .check();
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: entry, exact: true }).click();
    return page.getByRole('dialog');
}

test.describe('CertificateList bulk update dialogs', () => {
    for (const { name, entry, select, lists, request, removal } of dialogs) {
        test(`${name} loads its options for a user who may list them`, async ({ mount, page }) => {
            await mount(<CertificateListUpdateDialogsWithStore />);
            const dialog = await openDialog(page, entry);

            await expect(page.getByTestId('dispatched')).toHaveText(request);
            await dialog.getByTestId(`select-${select}-trigger`).click();
            await page.getByRole('option', { name: /Option one/ }).click();
            // An open multi-select is a dialog of its own and hides this one from the accessibility tree.
            await expect(page.getByRole('button', { name: 'Update', exact: true, includeHidden: true })).toBeEnabled();
        });

        for (const withheld of lists) {
            test(`${name} offers only removal to a user who may not list ${withheld}`, async ({ mount, page }) => {
                await mount(<CertificateListUpdateDialogsWithStore withheld={[withheld]} />);
                const dialog = await openDialog(page, entry);

                await expect(dialog.getByTestId(`select-${select}-trigger`)).toBeDisabled();
                const update = dialog.getByRole('button', { name: 'Update' });
                await expect(update).toBeDisabled();
                await update.hover();
                await expect(page.getByRole('tooltip')).toHaveText(`You need the list permission on ${withheld}.`);

                await dialog.getByRole('button', { name: 'Remove' }).click();
                await expect(page.getByTestId('dispatched')).toHaveText(removal);
            });
        }
    }

    test('Override RA Profile names the first of several missing permissions by its label', async ({ mount, page }) => {
        await mount(<CertificateListUpdateDialogsWithStore withheld={[Resource.RaProfiles, Resource.Authorities]} labelled />);
        const dialog = await openDialog(page, 'Override RA profile');

        const update = dialog.getByRole('button', { name: 'Update' });
        await expect(update).toBeDisabled();
        await update.hover();
        await expect(page.getByRole('tooltip')).toHaveText('You need the List permission on RA Profile.');
    });
});
