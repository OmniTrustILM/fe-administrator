import { expect, test } from '../../../../../playwright/ct-test';
import CertificateListToolbarWithStore from './CertificateListToolbarWithStore';

const BULK_ACTIONS = [
    'Override groups',
    'Override owner',
    'Override RA profile',
    'Download PEM (.pem)',
    'Download DER (.cer)',
    'Request early renewal',
    'Archive',
    'Unarchive',
    'Delete',
];

test.describe('Certificates toolbar', () => {
    test('offers Create as the primary action and every other action in the actions menu', async ({ mount, page }) => {
        await mount(<CertificateListToolbarWithStore />);

        const header = page.getByTestId('page-header-actions');
        await expect(header.getByRole('button', { name: 'Create' })).toBeEnabled();
        await header.getByRole('button', { name: 'More actions' }).click();

        const entries = ['Import certificates and keys', ...BULK_ACTIONS];
        await expect(page.getByRole('menuitem')).toHaveCount(entries.length);
        for (const [index, label] of entries.entries()) {
            await expect(page.getByRole('menuitem').nth(index)).toHaveAccessibleName(label);
        }
        await expect(page.getByRole('menuitem', { name: 'Import certificates and keys', exact: true })).not.toHaveAttribute(
            'aria-disabled',
            'true',
        );
    });

    test('keeps the bulk actions unavailable until certificates are selected', async ({ mount, page }) => {
        await mount(<CertificateListToolbarWithStore />);

        await page.getByRole('button', { name: 'More actions' }).click();
        for (const label of BULK_ACTIONS) {
            const entry = page.getByRole('menuitem', { name: label, exact: true });
            await expect(entry).toHaveAttribute('aria-disabled', 'true');
            await expect(entry).toHaveAccessibleDescription('Select one or more certificates');
        }
        await page.keyboard.press('Escape');

        await page.getByTestId('select-certificate').click();
        await page.getByRole('button', { name: 'More actions' }).click();
        for (const label of BULK_ACTIONS) {
            await expect(page.getByRole('menuitem', { name: label, exact: true })).not.toHaveAttribute('aria-disabled', 'true');
        }
    });

    test('shows no page header when the list is a certificate picker', async ({ mount, page }) => {
        await mount(<CertificateListToolbarWithStore pickerMode />);

        await expect(page.getByTestId('page-header-actions')).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'More actions' })).toHaveCount(0);
    });

    test('disables the actions the user lacks the permission for, naming it', async ({ mount, page }) => {
        await mount(<CertificateListToolbarWithStore allowedActions={[]} />);

        const header = page.getByTestId('page-header-actions');
        await expect(header.getByRole('button', { name: 'Create' })).toBeDisabled();

        await page.getByTestId('select-certificate').click();
        await header.getByRole('button', { name: 'More actions' }).click();
        for (const [label, action] of [
            ['Import certificates and keys', 'create'],
            ['Override groups', 'update'],
            ['Archive', 'archive'],
            ['Delete', 'delete'],
        ]) {
            const entry = page.getByRole('menuitem', { name: label, exact: true });
            await expect(entry).toHaveAttribute('aria-disabled', 'true');
            await expect(entry).toHaveAccessibleDescription(new RegExp(`^You need the ${action} permission on `));
        }
        await expect(page.getByRole('menuitem', { name: 'Download PEM (.pem)', exact: true })).not.toHaveAttribute('aria-disabled', 'true');
    });
});
