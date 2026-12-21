import { AttributeContentType, AttributeType, Resource } from 'types/openapi';
import { test, expect } from '../../../../../playwright/ct-test';
import CustomAttributeFormWithStore from './CustomAttributeFormWithStore';

const customAttribute = {
    uuid: 'custom-attribute-uuid',
    name: 'department',
    label: 'Department',
    description: 'Owning department',
    contentType: AttributeContentType.Text,
    type: AttributeType.Custom,
    required: false,
    resources: [Resource.Certificates],
};

test.describe('CustomAttributeForm', () => {
    test('saves an empty resource list when the last resource is removed', async ({ mount, page }) => {
        await mount(<CustomAttributeFormWithStore customAttribute={customAttribute} resources={[Resource.Certificates, Resource.Users]} />);

        const resources = page.getByTestId('select-resourcesSelect-trigger');
        await resources.getByRole('button', { name: `Remove ${Resource.Certificates}` }).click();
        await expect(resources.locator('[data-tag-value]')).toHaveCount(0);
        await page.getByRole('button', { name: 'Update' }).click();

        await expect(page.getByTestId('custom-attribute-payloads')).toContainText('customAttributes/updateCustomAttribute');
        const dispatched = JSON.parse((await page.getByTestId('custom-attribute-payloads').textContent()) ?? '[]') as Array<{
            payload: { customAttributeUpdateRequest?: { resources?: string[] } };
        }>;
        expect(dispatched[0]?.payload.customAttributeUpdateRequest?.resources).toEqual([]);
    });

    test('keeps the other resource when one of two resources is removed', async ({ mount, page }) => {
        await mount(
            <CustomAttributeFormWithStore
                customAttribute={{ ...customAttribute, resources: [Resource.Certificates, Resource.Users] }}
                resources={[Resource.Certificates, Resource.Users]}
            />,
        );

        const resources = page.getByTestId('select-resourcesSelect-trigger');
        await resources.getByRole('button', { name: `Remove ${Resource.Certificates}` }).click();
        await expect(resources.locator('[data-tag-value]')).toHaveCount(1);
        await page.getByRole('button', { name: 'Update' }).click();

        await expect(page.getByTestId('custom-attribute-payloads')).toContainText('customAttributes/updateCustomAttribute');
        const dispatched = JSON.parse((await page.getByTestId('custom-attribute-payloads').textContent()) ?? '[]') as Array<{
            payload: { customAttributeUpdateRequest?: { resources?: string[] } };
        }>;
        expect(dispatched[0]?.payload.customAttributeUpdateRequest?.resources).toEqual([Resource.Users]);
    });
});
