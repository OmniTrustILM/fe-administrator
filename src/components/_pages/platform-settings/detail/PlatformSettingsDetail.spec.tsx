import { ResourceAction, type UtilsSettingsDto } from 'types/openapi';
import { expect, test } from '../../../../../playwright/ct-test';
import PlatformSettingsDetailWithStore from './PlatformSettingsDetailWithStore';

test.describe('PlatformSettingsDetail actions by permission', () => {
    test('disables Edit and leaves out Appearance for a user who may only view settings', async ({ mount, page }) => {
        await mount(<PlatformSettingsDetailWithStore settingsActions={[ResourceAction.List, ResourceAction.Detail]} />);

        await expect(page.getByTestId('pencil-button')).toBeDisabled();
        await expect(page.getByRole('tab', { name: 'Utils' })).toBeVisible();
        await expect(page.getByRole('tab', { name: 'Appearance' })).toHaveCount(0);
    });

    test('offers Edit and Appearance to a user holding every grant on settings', async ({ mount, page }) => {
        await mount(<PlatformSettingsDetailWithStore settingsActions={Object.values(ResourceAction)} />);

        await expect(page.getByTestId('pencil-button')).toBeEnabled();
        await expect(page.getByRole('tab', { name: 'Appearance' })).toBeVisible();
    });
});

// An older Core can still answer with the URL of the retired Utils Service.
const utilsWithUtilsServiceUrl: UtilsSettingsDto & { utilsServiceUrl: string } = {
    cbomRepositoryUrl: 'https://cbom.example.com',
    utilsServiceUrl: 'https://utils.example.com',
};

test.describe('PlatformSettingsDetail utils settings', () => {
    test('shows the CBOM Repository URL and no Utils Service URL', async ({ mount, page }) => {
        await mount(
            <PlatformSettingsDetailWithStore
                settingsActions={[ResourceAction.List, ResourceAction.Detail]}
                utils={utilsWithUtilsServiceUrl}
            />,
        );

        await expect(page.getByRole('cell', { name: 'CBOM Repository URL' })).toBeVisible();
        await expect(page.getByRole('cell', { name: 'Utils Service URL' })).toHaveCount(0);
        await expect(page.getByText('https://utils.example.com')).toHaveCount(0);
    });
});
