import { test, expect } from '../../../playwright/ct-test';
import Button from './index';

test.describe('Button', () => {
    test('should render button with children text', async ({ mount }) => {
        const component = await mount(<Button>Click Me</Button>);

        await expect(component.getByText('Click Me')).toBeVisible();

        const textElement = component.getByText('Click Me');
        const button = textElement.locator('..').locator('button').first();
        await expect(button).toBeVisible();
        await expect(button).toBeEnabled();
    });

    test('should support different variants', async ({ mount }) => {
        const solidButton = await mount(<Button variant="solid">Solid</Button>);
        await expect(solidButton.getByText('Solid')).toBeVisible();
        await solidButton.unmount();

        const outlineButton = await mount(<Button variant="outline">Outline</Button>);
        await expect(outlineButton.getByText('Outline')).toBeVisible();
        await outlineButton.unmount();

        const transparentButton = await mount(<Button variant="transparent">Transparent</Button>);
        await expect(transparentButton.getByText('Transparent')).toBeVisible();
    });

    test('should support different colors', async ({ mount }) => {
        const primaryButton = await mount(<Button color="primary">Primary</Button>);
        await expect(primaryButton.getByText('Primary')).toBeVisible();
        await primaryButton.unmount();

        const dangerButton = await mount(<Button color="danger">Danger</Button>);
        await expect(dangerButton.getByText('Danger')).toBeVisible();
        await dangerButton.unmount();

        const secondaryButton = await mount(<Button color="secondary">Secondary</Button>);
        await expect(secondaryButton.getByText('Secondary')).toBeVisible();
        await secondaryButton.unmount();

        const warningButton = await mount(<Button color="warning">Warning</Button>);
        await expect(warningButton.getByText('Warning')).toBeVisible();
    });

    test('should be disabled when disabled prop is true', async ({ mount }) => {
        let clicked = false;
        const handleClick = () => {
            clicked = true;
        };

        const component = await mount(
            <Button disabled={true} onClick={handleClick}>
                Disabled
            </Button>,
        );

        await expect(component.getByText('Disabled')).toBeVisible();
        const textElement = component.getByText('Disabled');
        const button = textElement.locator('..').locator('button').first();
        await expect(button).toBeVisible();
        await expect(button).toBeDisabled();

        await button.click({ force: true });
        expect(clicked).toBe(false);
    });

    test('should call onClick handler when clicked', async ({ mount }) => {
        let clicked = false;
        const handleClick = () => {
            clicked = true;
        };

        const component = await mount(<Button onClick={handleClick}>Click Me</Button>);

        const textElement = component.getByText('Click Me');
        await expect(textElement).toBeVisible();
        await textElement.click();
        expect(clicked).toBe(true);
    });

    test('should support different button types', async ({ mount }) => {
        const submitButton = await mount(<Button type="submit">Submit</Button>);
        const submitText = submitButton.getByText('Submit');
        const submitBtn = submitText.locator('..').locator('button').first();
        await expect(submitBtn).toHaveAttribute('type', 'submit');
        await submitButton.unmount();

        const resetButton = await mount(<Button type="reset">Reset</Button>);
        const resetText = resetButton.getByText('Reset');
        const resetBtn = resetText.locator('..').locator('button').first();
        await expect(resetBtn).toHaveAttribute('type', 'reset');
        await resetButton.unmount();

        const button = await mount(<Button type="button">Button</Button>);
        const buttonText = button.getByText('Button');
        const btn = buttonText.locator('..').locator('button').first();
        await expect(btn).toHaveAttribute('type', 'button');
    });

    test('should use custom data-testid when provided', async ({ mount }) => {
        const component = await mount(<Button data-testid="custom-button">Click Me</Button>);

        await expect(component.getByText('Click Me')).toBeVisible();
        const textElement = component.getByText('Click Me');
        const button = textElement.locator('..').locator('button').first();
        await expect(button).toBeVisible();
        await expect(button).toHaveAttribute('data-testid', 'custom-button');
    });

    test('should render with title tooltip', async ({ mount }) => {
        const component = await mount(<Button title="Tooltip text">Hover Me</Button>);

        await expect(component.getByText('Hover Me')).toBeVisible();
    });

    test('should show the reason for a disabled button on hover', async ({ mount, page }) => {
        const component = await mount(
            <Button disabled disabledTooltip="A retry is already in flight">
                Retry
            </Button>,
        );

        const button = component.getByRole('button', { name: 'Retry' });
        await expect(button).toBeDisabled();

        await button.hover();
        await expect(page.getByRole('tooltip')).toHaveText('A retry is already in flight');
    });

    test('should keep a button disabled for a reason in the focus order and show the reason on focus', async ({ mount, page }) => {
        const component = await mount(
            <div>
                <button type="button">Before</button>
                <Button
                    requires={{ available: false, hidden: false, loading: false, reason: 'You need the Delete permission on Secrets.' }}
                >
                    Delete
                </Button>
            </div>,
        );

        await component.getByRole('button', { name: 'Before' }).focus();
        await page.keyboard.press('Tab');

        const button = component.getByRole('button', { name: 'Delete' });
        await expect(button).toBeFocused();
        await expect(button).toHaveAttribute('aria-disabled', 'true');
        await expect(button).toBeDisabled();
        await expect(page.getByRole('tooltip')).toHaveText('You need the Delete permission on Secrets.');
        await expect(button).toHaveAccessibleDescription('You need the Delete permission on Secrets.');
    });

    test('should keep the reason visible when Tab scrolls the button into view, until Escape', async ({ mount, page }) => {
        await page.setViewportSize({ width: 800, height: 400 });
        const component = await mount(
            <div>
                <button type="button">Before</button>
                <div style={{ height: 2000 }} />
                <Button disabled disabledTooltip="Already running">
                    Run
                </Button>
            </div>,
        );

        await component.getByRole('button', { name: 'Before' }).focus();
        await page.keyboard.press('Tab');

        await expect(component.getByRole('button', { name: 'Run' })).toBeFocused();
        await page.waitForFunction(() => window.scrollY > 0);
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await expect(page.getByRole('tooltip')).toHaveText('Already running');

        await page.keyboard.press('Escape');
        await expect(page.getByRole('tooltip')).toHaveCount(0);
    });

    test('should ignore a click, Enter and Space on a button disabled for a reason', async ({ mount }) => {
        let clicks = 0;
        const component = await mount(
            <Button disabled disabledTooltip="Already running" onClick={() => clicks++}>
                Run
            </Button>,
        );

        const button = component.getByRole('button', { name: 'Run' });
        await button.click({ force: true });
        await button.focus();
        await button.press('Enter');
        await button.press('Space');

        expect(clicks).toBe(0);
    });

    test('should keep a click on a button disabled for a reason from reaching its ancestors', async ({ mount }) => {
        let rowClicks = 0;
        const component = await mount(
            // biome-ignore lint/a11y/noStaticElementInteractions: stands in for a clickable table row
            <div onClick={() => rowClicks++} onKeyDown={() => {}}>
                <Button disabled disabledTooltip="Already running">
                    Run
                </Button>
            </div>,
        );

        const button = component.getByRole('button', { name: 'Run' });
        await button.click({ force: true });
        await button.focus();
        await button.press('Enter');
        await button.press('Space');

        expect(rowClicks).toBe(0);
    });

    test('should not submit its form when a submit button is disabled for a reason', async ({ mount }) => {
        let submits = 0;
        const component = await mount(
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    submits++;
                }}
            >
                <input aria-label="Name" />
                <Button type="submit" disabled disabledTooltip="Fill in the name">
                    Save
                </Button>
            </form>,
        );

        await component.getByRole('button', { name: 'Save' }).click({ force: true });
        await component.getByRole('textbox', { name: 'Name' }).press('Enter');

        expect(submits).toBe(0);
    });

    test('should keep a button disabled without a reason out of the focus order', async ({ mount }) => {
        const component = await mount(<Button disabled>Edit</Button>);

        await expect(component).toHaveAttribute('disabled', '');
        await expect(component).not.toHaveAttribute('aria-disabled');
    });

    test('should still show its title on a button disabled without a reason', async ({ mount, page }) => {
        const component = await mount(
            <Button disabled title="Delete">
                Delete
            </Button>,
        );

        await expect(component.getByRole('button')).toBeDisabled();
        await component.locator('span.inline-flex').hover();
        await expect(page.getByRole('tooltip')).toHaveText('Delete');
    });

    test('should disable a button its requirement denies and show the missing permission', async ({ mount, page }) => {
        const component = await mount(
            <Button requires={{ available: false, hidden: false, loading: false, reason: 'You need the Update permission on Secrets.' }}>
                Edit
            </Button>,
        );

        await expect(component.getByRole('button', { name: 'Edit' })).toBeDisabled();
        await component.getByRole('button').hover();
        await expect(page.getByRole('tooltip')).toHaveText('You need the Update permission on Secrets.');
    });

    test('should name an icon-only button its requirement denies after its title', async ({ mount, page }) => {
        const component = await mount(
            <Button
                title="Remove owner"
                requires={{ available: false, hidden: false, loading: false, reason: 'You need the Update permission on Certificates.' }}
            >
                <svg aria-hidden="true" width="16" height="16" />
            </Button>,
        );

        const button = component.getByRole('button', { name: 'Remove owner' });
        await expect(button).toBeDisabled();
        await button.focus();
        await expect(page.getByRole('tooltip')).toHaveText('You need the Update permission on Certificates.');
    });

    test('should name an enabled icon-only button after its title', async ({ mount }) => {
        const component = await mount(
            <Button title="Delete Trigger">
                <svg aria-hidden="true" width="16" height="16" />
            </Button>,
        );

        await expect(component.getByRole('button', { name: 'Delete Trigger' })).toBeEnabled();
    });

    test('should keep the visible text as the name of a button with a title', async ({ mount }) => {
        const component = await mount(<Button title="Save the profile">Save</Button>);

        await expect(component.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
    });

    test('should keep wrapped visible text as the name of a button with a title', async ({ mount }) => {
        const component = await mount(
            <Button title="Persist changes">
                <svg aria-hidden="true" width="16" height="16" />
                <span>Save</span>
            </Button>,
        );

        await expect(component.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
    });

    test('should render nothing for a button its requirement hides', async ({ mount }) => {
        const component = await mount(
            <Button requires={{ available: false, hidden: true, loading: false, reason: 'Denied' }}>Edit</Button>,
        );

        await expect(component).toBeEmpty();
    });

    test('should keep a button disabled without a reason while its requirement loads', async ({ mount }) => {
        const component = await mount(<Button requires={{ available: false, hidden: false, loading: true }}>Edit</Button>);

        await expect(component).toHaveRole('button');
        await expect(component).toBeDisabled();
    });

    test('should show its title on hover while its requirement loads', async ({ mount, page }) => {
        const component = await mount(
            <Button title="Edit secret" requires={{ available: false, hidden: false, loading: true }}>
                Edit
            </Button>,
        );

        await expect(component.getByRole('button', { name: 'Edit' })).toBeDisabled();
        await component.locator('span.inline-flex').hover();
        await expect(page.getByRole('tooltip')).toHaveText('Edit secret');
    });

    test('should not dim a button while its requirement loads, so a permitted action does not flash disabled', async ({ mount }) => {
        const component = await mount(<Button requires={{ available: false, hidden: false, loading: true }}>Edit</Button>);

        await expect(component).toHaveAttribute('aria-busy', 'true');
        await expect(component).toHaveCSS('opacity', '1');
    });

    test('should dim a button its requirement denies', async ({ mount }) => {
        const component = await mount(
            <Button requires={{ available: false, hidden: false, loading: false, reason: 'Denied' }}>Edit</Button>,
        );

        await expect(component.getByRole('button', { name: 'Edit' })).toHaveCSS('opacity', '0.35');
    });

    test('should dim a disabled button even while its requirement loads', async ({ mount }) => {
        const component = await mount(
            <Button disabled requires={{ available: false, hidden: false, loading: true }}>
                Edit
            </Button>,
        );

        await expect(component).toHaveCSS('opacity', '0.35');
        await expect(component).not.toHaveAttribute('aria-busy');
    });

    test('should not show its own disabled reason when only a loading requirement disables it', async ({ mount, page }) => {
        await page.clock.install();
        const component = await mount(
            <Button disabledTooltip="A retry is already in flight" requires={{ available: false, hidden: false, loading: true }}>
                Retry
            </Button>,
        );

        await expect(component).toHaveRole('button');
        await expect(component).toBeDisabled();
        await component.hover({ force: true });
        await page.clock.runFor(1000);
        await expect(page.getByRole('tooltip')).toHaveCount(0);
    });

    test('should stay enabled and clickable when its requirement is met', async ({ mount }) => {
        let clicked = false;
        const component = await mount(
            <Button requires={{ available: true, hidden: false, loading: false }} onClick={() => (clicked = true)}>
                Edit
            </Button>,
        );

        await expect(component).toHaveRole('button');
        await expect(component).toBeEnabled();
        await component.click();
        expect(clicked).toBe(true);
    });

    test('should keep its own disabled reason when the requirement is met', async ({ mount, page }) => {
        const component = await mount(
            <Button disabled disabledTooltip="Already running" requires={{ available: true, hidden: false, loading: false }}>
                Run
            </Button>,
        );

        await expect(component.getByRole('button', { name: 'Run' })).toBeDisabled();
        await component.getByRole('button').hover();
        await expect(page.getByRole('tooltip')).toHaveText('Already running');
    });

    test('should support custom className', async ({ mount }) => {
        const component = await mount(<Button className="custom-class">Custom</Button>);

        await expect(component.getByText('Custom')).toBeVisible();
        const textElement = component.getByText('Custom');
        const button = textElement.locator('..').locator('button').first();
        await expect(button).toHaveClass(/custom-class/);
    });

    test('should support id prop', async ({ mount }) => {
        const component = await mount(<Button id="test-button-id">Test</Button>);

        await expect(component.getByText('Test')).toBeVisible();
        const textElement = component.getByText('Test');
        const button = textElement.locator('..').locator('button').first();
        await expect(button).toHaveAttribute('id', 'test-button-id');
    });

    test('should render with icon and text', async ({ mount }) => {
        const component = await mount(
            <Button>
                <span>Icon</span>
                <span>Text</span>
            </Button>,
        );

        await expect(component.getByText('Icon')).toBeVisible();
        await expect(component.getByText('Text')).toBeVisible();
    });
});
