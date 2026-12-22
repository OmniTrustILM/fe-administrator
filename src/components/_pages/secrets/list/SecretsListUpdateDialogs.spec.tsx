import type { Page } from '@playwright/test';
import { Resource, ResourceAction } from 'types/openapi';
import { expect, test } from '../../../../../playwright/ct-test';
import SecretsListUpdateDialogsWithStore from './SecretsListUpdateDialogsWithStore';

const vaultProfileDialog = {
    name: 'Override Source Vault Profile',
    button: 'shield-check',
    select: 'secret-vault-profile',
    request: 'vaultProfiles/listVaultProfiles',
    update: { sourceVaultProfileUuid: 'vp-1' },
    staysOpen: false,
};

const removalDialogs = [
    {
        name: 'Override Owner',
        button: 'user-check',
        select: 'secret-owner',
        withheld: Resource.Users,
        request: 'users/list',
        update: { ownerUuid: 'user-1' },
        staysOpen: false,
        removeLabel: 'Remove',
        removal: { ownerUuid: '' },
    },
    {
        name: 'Override Groups',
        button: 'group',
        select: 'secret-groups-update',
        withheld: Resource.Groups,
        request: 'certificateGroups/listGroups',
        update: { groupUuids: ['group-1'] },
        staysOpen: true,
        removeLabel: 'Clear',
        removal: { groupUuids: [] },
    },
];

const selectSecret = (page: Page) =>
    page
        .getByRole('row', { name: /Secret one/ })
        .getByRole('checkbox')
        .check();

const updateRequest = (update: object) => JSON.stringify({ uuid: 'secret-1', update });

test.describe('SecretsList bulk update dialogs', () => {
    for (const { name, button, select, request, update, staysOpen } of [...removalDialogs, vaultProfileDialog]) {
        test(`${name} submits an option for a user who may list them`, async ({ mount, page }) => {
            await mount(<SecretsListUpdateDialogsWithStore />);
            await selectSecret(page);
            await page.getByTestId(`${button}-button`).click();

            await expect(page.getByTestId('dispatched')).toContainText(request);
            await page.getByTestId(`select-${select}-trigger`).click();
            await page.getByRole('option', { name: /Option one/ }).click();
            // A multi-select stays open and hides the dialog from the accessibility tree.
            if (staysOpen) await page.keyboard.press('Escape');
            await page.getByRole('button', { name: 'Update', exact: true }).click();
            await expect(page.getByTestId('dispatched')).toContainText(updateRequest(update));
        });
    }

    for (const { name, button, select, withheld, request, removeLabel, removal } of removalDialogs) {
        test(`${name} offers only removal to a user who may not list ${withheld}`, async ({ mount, page }) => {
            await mount(<SecretsListUpdateDialogsWithStore withheld={withheld} />);
            await selectSecret(page);
            await page.getByTestId(`${button}-button`).click();
            const dialog = page.getByRole('dialog');

            await expect(dialog.getByTestId(`select-${select}-trigger`)).toBeDisabled();
            const update = dialog.getByRole('button', { name: 'Update' });
            await expect(update).toBeDisabled();
            await update.focus();
            await expect(page.getByRole('tooltip')).toHaveText(`You need the list permission on ${withheld}.`);

            await dialog.getByRole('button', { name: removeLabel }).click();
            await expect(page.getByTestId('dispatched')).toContainText(updateRequest(removal));
            await expect(page.getByTestId('dispatched')).not.toContainText(request);
        });
    }

    for (const withheld of [Resource.VaultProfiles, Resource.Vaults]) {
        test(`withholds ${vaultProfileDialog.name} from a user who may not list ${withheld}`, async ({ mount, page }) => {
            await mount(<SecretsListUpdateDialogsWithStore withheld={withheld} />);
            await selectSecret(page);

            const button = page.getByTestId(`${vaultProfileDialog.button}-button`);
            await expect(button).toBeDisabled();
            await button.focus();
            await expect(page.getByRole('tooltip')).toHaveText(`You need the list permission on ${withheld}.`);
            await expect(page.getByTestId('plus-button')).toBeDisabled();
            await expect(page.getByTestId('user-check-button')).toBeEnabled();
            await expect(page.getByTestId('group-button')).toBeEnabled();
            await expect(page.getByTestId('dispatched')).not.toContainText(vaultProfileDialog.request);
        });
    }

    test(`withholds ${vaultProfileDialog.name} from a user who may list vault profiles but not update secrets`, async ({ mount, page }) => {
        await mount(<SecretsListUpdateDialogsWithStore secretActions={[ResourceAction.List, ResourceAction.Detail]} />);
        await selectSecret(page);

        const button = page.getByTestId(`${vaultProfileDialog.button}-button`);
        await expect(button).toBeDisabled();
        await button.focus();
        await expect(page.getByRole('tooltip')).toHaveText('You need the update permission on secrets.');
    });
});
