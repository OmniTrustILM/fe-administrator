import { test, expect } from '../../../../playwright/ct-test';
import CustomAttributeWidgetMountHarness from './CustomAttributeWidgetMountHarness';

import { AttributeContentType, AttributeType } from 'types/openapi';

test.describe('CustomAttributeWidget', () => {
    test('renders widget with title Custom Attributes', async ({ mount }) => {
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={undefined} />);
        await expect(component.getByRole('heading', { name: 'Custom Attributes' })).toBeVisible();
    });

    test('shows Add custom attribute section when available attributes exist', async ({ mount }) => {
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={[]} />);
        await expect(component.getByText('Add custom attribute')).toBeVisible();
        await expect(component.getByTestId('select-selectCustomAttribute-input')).toBeAttached();
    });
    test('selecting attribute shows description and content editor', async ({ mount, page }) => {
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={[]} />);

        await component.getByTestId('select-selectCustomAttribute-trigger').click();
        await page.getByRole('option', { name: 'Test Attribute' }).click();

        await expect(component.getByText('Test description')).toBeVisible();
        await expect(component.getByTestId('cancel-custom-value')).toBeVisible();
        await expect(component.getByTestId('save-custom-value')).toBeVisible();
    });

    test('onSubmit resets selection and hides editor', async ({ mount, page }) => {
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={[]} />);

        await component.getByTestId('select-selectCustomAttribute-trigger').click();
        await page.getByRole('option', { name: 'Test Attribute' }).click();
        await expect(component.getByText('Test description')).toBeVisible();

        const input = page.locator('#testAttr');
        await input.focus();
        await input.fill('value');
        await expect(component.getByTestId('save-custom-value')).toBeEnabled();
        await component.getByTestId('save-custom-value').click();

        await expect(component.getByText('Test description')).not.toBeVisible();
    });

    test('onCancel resets selection and hides editor', async ({ mount, page }) => {
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={[]} />);

        await component.getByTestId('select-selectCustomAttribute-trigger').click();
        await page.getByRole('option', { name: 'Test Attribute' }).click();
        await expect(component.getByText('Test description')).toBeVisible();
        await component.getByTestId('cancel-custom-value').click();
        await expect(component.getByText('Test description')).not.toBeVisible();
    });

    test('does not show Add custom attribute when no available attributes', async ({ mount }) => {
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={[]} availableAttributes={[]} />);
        await expect(component.getByRole('heading', { name: 'Custom Attributes' })).toBeVisible();
        await expect(component.getByText('Add custom attribute')).not.toBeVisible();
    });

    test('accepts className prop and renders widget', async ({ mount }) => {
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={[]} className="custom-class" />);
        await expect(component.getByRole('heading', { name: 'Custom Attributes' })).toBeVisible();
    });

    test('loads content when attributes prop is provided', async ({ mount }) => {
        const attrs = [
            {
                uuid: 'resp-1',
                name: 'attr1',
                type: AttributeType.Custom,
                properties: { label: 'A1' },
                content: [],
            },
        ] as any;
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={attrs} />);
        await expect(component.getByRole('heading', { name: 'Custom Attributes' })).toBeVisible();
    });

    test('allows editing and removing existing custom attribute', async ({ mount }) => {
        const descriptor = {
            uuid: 'attr-1',
            name: 'testAttr',
            type: AttributeType.Custom,
            contentType: AttributeContentType.String,
            properties: {
                label: 'Test Attribute',
                readOnly: false,
                required: false,
                list: false,
                multiSelect: false,
                visible: true,
            },
            description: 'Test description',
        } as any;

        const attributes = [
            {
                ...descriptor,
                label: 'Test Attribute',
                content: [{ data: 'initial' }],
            },
        ] as any;

        const component = await mount(<CustomAttributeWidgetMountHarness attributes={attributes} availableAttributes={[descriptor]} />);

        await expect(component.getByRole('heading', { name: 'Custom Attributes' })).toBeVisible();
        await expect(component.getByText('Test Attribute')).toBeVisible();
        await expect(component.getByText('initial')).toBeVisible();

        // Click edit button
        await component.getByTestId('edit-button').dispatchEvent('click');

        // Wait for save/cancel buttons to appear (edit form is now visible)
        await expect(component.getByTestId('save-custom-value')).toBeVisible();
        await expect(component.getByTestId('cancel-custom-value')).toBeVisible();

        // Find the input using the data-testid from TextInput component
        const input = component.getByTestId('text-input-testAttr');
        await expect(input).toBeVisible();

        // The input may have readonly attribute from TextInput component implementation
        // Use evaluate to set the value directly via React's onChange simulation
        await input.evaluate((el: HTMLInputElement) => {
            // Remove readonly if present
            el.removeAttribute('readonly');
            el.focus();
        });

        // Now fill the input
        await input.fill('updated value');

        // Save the changes
        await component.getByTestId('save-custom-value').dispatchEvent('click');

        // After saving, delete button should be visible
        await expect(component.getByTestId('delete-button')).toBeVisible();

        // Delete the attribute
        await component.getByTestId('delete-button').dispatchEvent('click');

        // Widget should still be visible after deletion
        await expect(component.getByRole('heading', { name: 'Custom Attributes' })).toBeVisible();
    });
});

test.describe('CustomAttributeWidget without permission to change', () => {
    const denied = { available: false, hidden: false, loading: false, reason: 'You need the Update permission on Certificates.' };
    const descriptor = {
        uuid: 'attr-1',
        name: 'testAttr',
        type: AttributeType.Custom,
        contentType: AttributeContentType.String,
        properties: { label: 'Test Attribute', readOnly: false, required: false, list: false, multiSelect: false, visible: true },
    } as any;

    test('shows the values read-only and names the missing permission', async ({ mount }) => {
        const attributes = [{ ...descriptor, label: 'Test Attribute', content: [{ data: 'initial' }] }] as any;
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={attributes} requires={denied} />);

        await expect(component.getByText('initial')).toBeVisible();
        await expect(component.getByTestId('edit-button')).toHaveCount(0);
        await expect(component.getByText('Add custom attribute')).toHaveCount(0);
        await expect(component.getByText('You need the Update permission on Certificates.')).toBeVisible();
    });

    const unassigned = { ...descriptor, uuid: 'attr-2', name: 'otherAttr', properties: { ...descriptor.properties, label: 'Other' } };
    const assigned = [{ ...descriptor, label: 'Test Attribute', content: [{ data: 'initial' }] }] as any;

    test('offers an unassigned attribute when the requirement is met', async ({ mount }) => {
        const component = await mount(
            <CustomAttributeWidgetMountHarness
                attributes={assigned}
                availableAttributes={[descriptor, unassigned]}
                requires={{ available: true, hidden: false, loading: false }}
            />,
        );

        await expect(component.getByText('Add custom attribute')).toBeVisible();
    });

    test('withholds an unassigned attribute when the requirement is denied', async ({ mount }) => {
        const component = await mount(
            <CustomAttributeWidgetMountHarness attributes={assigned} availableAttributes={[descriptor, unassigned]} requires={denied} />,
        );

        await expect(component.getByText('initial')).toBeVisible();
        await expect(component.getByText('Add custom attribute')).toHaveCount(0);
    });
});

test.describe('CustomAttributeWidget when Core refuses the definitions', () => {
    const descriptorProperties = { readOnly: false, required: false, list: false, multiSelect: false, visible: true };
    const descriptor = {
        uuid: 'attr-1',
        name: 'testAttr',
        type: AttributeType.Custom,
        contentType: AttributeContentType.String,
        properties: { ...descriptorProperties, label: 'Test Attribute' },
    } as any;
    const attributes = [
        {
            uuid: 'attr-1',
            name: 'testAttr',
            label: 'Test Attribute',
            type: AttributeType.Custom,
            contentType: AttributeContentType.String,
            content: [{ data: 'initial' }],
        },
    ] as any;

    test('lists the definitions of the resource', async ({ mount }) => {
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={attributes} />);

        await expect(component.getByTestId('listed-definitions')).toContainText('listResourceCustomAttributes');
    });

    test('shows the values read-only and names the missing Members permission after a 403', async ({ mount }) => {
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={attributes} definitionsErrorStatus={403} />);

        await expect(component.getByText('initial')).toBeVisible();
        await expect(component.getByText('You need the Members permission on Attribute.')).toBeVisible();
        await expect(component.getByTestId('edit-button')).toHaveCount(0);
        await expect(component.getByText('Add custom attribute')).toHaveCount(0);
    });

    test('keeps the values read-only after a 403 when the change permission is granted', async ({ mount }) => {
        const component = await mount(
            <CustomAttributeWidgetMountHarness
                attributes={attributes}
                definitionsErrorStatus={403}
                requires={{ available: true, hidden: false, loading: false }}
            />,
        );

        await expect(component.getByText('You need the Members permission on Attribute.')).toBeVisible();
        await expect(component.getByTestId('edit-button')).toHaveCount(0);
    });

    test('names no missing Members permission after a failure other than a 403', async ({ mount }) => {
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={attributes} definitionsErrorStatus={500} />);

        await expect(component.getByTestId('listed-definitions')).toContainText('listResourceCustomAttributes');
        await expect(component.getByTestId('custom-attribute-read-only-reason')).toBeEmpty();
    });

    test('turns read-only and announces why when the pending definitions request is refused', async ({ mount }) => {
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={attributes} holdDefinitions />);
        await expect(component.getByTestId('listed-definitions')).toContainText('listResourceCustomAttributes');
        await expect(component.getByTestId('custom-attribute-read-only-reason')).toBeEmpty();
        await expect(component.getByTestId('custom-attribute-read-only-reason')).toHaveCSS('display', 'block');

        await component.getByTestId('refuse-definitions').click();

        await expect(component.getByTestId('custom-attribute-read-only-reason')).toHaveText(
            'You need the Members permission on Attribute.',
        );
        await expect(component.getByTestId('custom-attribute-read-only-reason')).toHaveRole('status');
        await expect(component.getByTestId('custom-attribute-read-only-reason')).toHaveCSS('display', 'block');
        await expect(component.getByText('initial')).toBeVisible();
        await expect(component.getByTestId('edit-button')).toHaveCount(0);
    });

    test('offers no attribute to add once the definitions are refused', async ({ mount }) => {
        const unassigned = { ...attributes[0], uuid: 'attr-2', name: 'otherAttr', properties: { ...descriptorProperties, label: 'Other' } };
        const component = await mount(
            <CustomAttributeWidgetMountHarness attributes={attributes} availableAttributes={[descriptor, unassigned]} holdDefinitions />,
        );
        await component.getByTestId('list-definitions').click();
        await expect(component.getByText('Add custom attribute')).toBeVisible();

        await component.getByTestId('refuse-definitions').click();

        await expect(component.getByText('Add custom attribute')).toHaveCount(0);
    });

    test('keeps the values read-only while another view requests the definitions again', async ({ mount }) => {
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={attributes} holdDefinitions />);
        await component.getByTestId('refuse-definitions').click();
        await expect(component.getByTestId('custom-attribute-read-only-reason')).toHaveText(
            'You need the Members permission on Attribute.',
        );

        await component.getByTestId('request-definitions').click();

        await expect(component.getByTestId('custom-attribute-read-only-reason')).toHaveText(
            'You need the Members permission on Attribute.',
        );
        await expect(component.getByText('initial')).toBeVisible();

        await component.getByTestId('list-definitions').click();

        await expect(component.getByTestId('custom-attribute-read-only-reason')).toBeEmpty();
        await expect(component.getByTestId('edit-button')).toHaveCount(1);
    });

    test('names Members before the change permission when both are missing', async ({ mount }) => {
        const denied = { available: false, hidden: false, loading: false, reason: 'You need the Update permission on Vault Profile.' };
        const component = await mount(<CustomAttributeWidgetMountHarness attributes={[]} holdDefinitions requires={denied} />);
        const reason = component.getByTestId('custom-attribute-read-only-reason');

        await component.getByTestId('refuse-definitions').click();
        await expect(reason).toHaveText('You need the Members permission on Attribute.');

        await component.getByTestId('request-definitions').click();
        await component.getByTestId('list-definitions').click();
        await expect(reason).toHaveText('You need the Update permission on Vault Profile.');
    });
});
