import type { Page } from '@playwright/test';
import { expect, test } from '../../../../../playwright/ct-test';
import SecretFormEditHarness from './SecretFormEditHarness';

async function saveNewDescription(page: Page) {
    await page.locator('#secret-description').fill('New description');
    await page.getByTestId('progress-button').click();
    await expect(page.getByTestId('submitted')).toHaveText('1');
}

test.describe('SecretForm editing while another secret is updating', () => {
    test('closes once its own update succeeds, although the other one was refused', async ({ mount, page }) => {
        await mount(<SecretFormEditHarness />);
        await saveNewDescription(page);

        await page.getByTestId('refuse-other').click();
        await expect(page.getByTestId('closed')).toHaveText('0');
        await page.getByTestId('accept-edited').click();

        await expect(page.getByTestId('closed')).toHaveText('1');
    });

    test('closes once its own update succeeds, although the other one is still pending', async ({ mount, page }) => {
        await mount(<SecretFormEditHarness />);
        await saveNewDescription(page);

        await page.getByTestId('accept-edited').click();

        await expect(page.getByTestId('closed')).toHaveText('1');
    });

    test('cannot be submitted again until its own update is answered', async ({ mount, page }) => {
        await mount(<SecretFormEditHarness />);
        await expect(page.getByTestId('progress-button')).toBeDisabled();
        await page.locator('#secret-description').fill('New description');
        await expect(page.getByTestId('progress-button')).toBeEnabled();

        await page.getByTestId('progress-button').click();
        await expect(page.getByTestId('submitted')).toHaveText('1');
        await expect(page.getByTestId('progress-button')).toBeDisabled();

        await page.getByTestId('refuse-edited').click();
        await expect(page.getByTestId('progress-button')).toBeEnabled();
    });

    test('stays open when its own update is refused', async ({ mount, page }) => {
        await mount(<SecretFormEditHarness />);
        await saveNewDescription(page);

        await page.getByTestId('refuse-edited').click();

        await expect(page.getByTestId('progress-button')).toBeEnabled();
        await expect(page.getByTestId('closed')).toHaveText('0');
    });
});
