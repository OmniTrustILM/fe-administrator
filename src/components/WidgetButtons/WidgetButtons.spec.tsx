import { test, expect } from 'playwright/ct-test';
import WidgetButtons, { type WidgetButtonProps } from './index';
import type React from 'react';

const defaultButtonProps: Omit<WidgetButtonProps, 'id'> = {
    icon: 'plus',
    disabled: false,
    onClick: () => {},
};

async function renderWidgetButtons(
    mount: (component: React.JSX.Element) => Promise<import('@playwright/experimental-ct-react').MountResult>,
    props: React.ComponentProps<typeof WidgetButtons>,
) {
    return mount(
        <div>
            <WidgetButtons {...props} />
        </div>,
    );
}

test.describe('WidgetButtons', () => {
    test('should render buttons', async ({ mount }) => {
        const buttons: WidgetButtonProps[] = [
            { ...defaultButtonProps, id: 'add' },
            { ...defaultButtonProps, id: 'delete', icon: 'trash' },
        ];
        const component = await renderWidgetButtons(mount, { buttons });

        const buttonElements = component.locator('button');
        await expect(buttonElements).toHaveCount(2);
    });

    test('should call onClick when button is clicked', async ({ mount }) => {
        let clicked = false;
        const buttons: WidgetButtonProps[] = [{ ...defaultButtonProps, id: 'click-test', onClick: () => (clicked = true) }];
        const component = await renderWidgetButtons(mount, { buttons });

        const button = component.locator('button').first();
        await button.click();
        expect(clicked).toBe(true);
    });

    test('should disable button when disabled is true', async ({ mount }) => {
        const buttons: WidgetButtonProps[] = [{ ...defaultButtonProps, id: 'disabled-test', disabled: true }];
        const component = await renderWidgetButtons(mount, { buttons });

        const button = component.locator('button').first();
        await expect(button).toBeDisabled();
    });

    test('should use custom data-testid when id is provided', async ({ mount }) => {
        const buttons: WidgetButtonProps[] = [{ ...defaultButtonProps, id: 'custom-button' }];
        const component = await renderWidgetButtons(mount, { buttons });

        const button = component.locator('[data-testid="custom-button-button"]');
        await expect(button).toBeVisible();
    });

    test('should render custom button when custom prop is provided', async ({ mount }) => {
        const buttons: WidgetButtonProps[] = [{ ...defaultButtonProps, id: 'custom-render', custom: <div>Custom Button</div> }];
        const component = await renderWidgetButtons(mount, { buttons });

        await expect(component.getByText('Custom Button')).toBeVisible();
    });

    test('should support justify prop', async ({ mount }) => {
        const buttons: WidgetButtonProps[] = [{ ...defaultButtonProps, id: 'justify-test' }];
        const component = await renderWidgetButtons(mount, { buttons, justify: 'end' });

        const container = component.locator('div.flex');
        await expect(container).toHaveClass(/justify-end/);
    });

    test('should support custom className', async ({ mount }) => {
        const buttons: WidgetButtonProps[] = [{ ...defaultButtonProps, id: 'class-test' }];
        const component = await renderWidgetButtons(mount, { buttons, className: 'custom-class' });

        const container = component.locator('div.flex');
        await expect(container).toHaveClass(/custom-class/);
    });

    test('should name an icon-only button with the aria-label it is given', async ({ mount }) => {
        const buttons: WidgetButtonProps[] = [
            { ...defaultButtonProps, id: 'labelled', icon: 'repeat', tooltip: 'Retry on the next sync run', 'aria-label': 'Retry' },
        ];
        const component = await renderWidgetButtons(mount, { buttons });

        await expect(component.getByRole('button', { name: 'Retry' })).toBeVisible();
    });

    test('should name an icon-only button disabled for a reason after its tooltip', async ({ mount }) => {
        const buttons: WidgetButtonProps[] = [
            {
                ...defaultButtonProps,
                id: 'sign',
                icon: 'sign',
                tooltip: 'Sign',
                disabled: true,
                disabledTooltip: 'The key has no token profile',
            },
        ];
        const component = await renderWidgetButtons(mount, { buttons });

        const button = component.getByRole('button', { name: 'Sign' });
        await button.focus();
        await expect(button).toHaveAccessibleDescription('The key has no token profile');
    });

    test('should render different icon types', async ({ mount }) => {
        const buttons: WidgetButtonProps[] = [
            { ...defaultButtonProps, id: 'add' },
            { ...defaultButtonProps, id: 'delete', icon: 'trash' },
            { ...defaultButtonProps, id: 'copy', icon: 'copy' },
        ];
        const component = await renderWidgetButtons(mount, { buttons });

        const buttonElements = component.locator('button');
        await expect(buttonElements).toHaveCount(3);
    });

    test('should disable a widget button its requirement denies', async ({ mount }) => {
        const buttons: WidgetButtonProps[] = [
            {
                ...defaultButtonProps,
                id: 'edit',
                'aria-label': 'Edit',
                requires: { available: false, hidden: false, loading: false, reason: 'You need the Update permission on Secrets.' },
            },
        ];
        const component = await renderWidgetButtons(mount, { buttons });

        await expect(component.getByRole('button', { name: 'Edit' })).toBeDisabled();
    });

    test('should leave out a widget button its requirement hides', async ({ mount }) => {
        const buttons: WidgetButtonProps[] = [
            { ...defaultButtonProps, id: 'kept' },
            { ...defaultButtonProps, id: 'hidden', icon: 'trash', requires: { available: false, hidden: true, loading: false } },
        ];
        const component = await renderWidgetButtons(mount, { buttons });

        await expect(component.locator('button')).toHaveCount(1);
    });
});
