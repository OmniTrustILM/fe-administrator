import { test, expect } from '../../../playwright/ct-test';
import { Search } from 'lucide-react';
import TextInput from './index';

test.describe('TextInput', () => {
    test('should render text input', async ({ mount }) => {
        const component = await mount(<TextInput value="" onChange={() => {}} />);

        const input = component.getByRole('textbox');
        await expect(input).toBeVisible();
    });

    test('should display value', async ({ mount }) => {
        const component = await mount(<TextInput value="Test value" onChange={() => {}} />);

        const input = component.getByRole('textbox');
        await expect(input).toHaveValue('Test value');
    });

    test('should call onChange when value changes', async ({ mount }) => {
        let newValue = '';
        const handleChange = (value: string) => {
            newValue = value;
        };

        const component = await mount(<TextInput value="" onChange={handleChange} />);

        const input = component.getByRole('textbox');
        await input.focus(); // TextInput removes readonly on focus to allow editing (anti-autofill)
        await input.fill('New text');
        await expect.poll(() => newValue, { timeout: 2000 }).toBe('New text');
        expect(newValue).toBe('New text');
    });

    test('should display placeholder', async ({ mount }) => {
        const component = await mount(<TextInput value="" onChange={() => {}} placeholder="Enter text here" />);

        const input = component.getByRole('textbox');
        await expect(input).toHaveAttribute('placeholder', 'Enter text here');
    });

    test('should be disabled when disabled prop is true', async ({ mount }) => {
        const component = await mount(<TextInput value="" onChange={() => {}} disabled={true} />);

        const input = component.getByRole('textbox');
        await expect(input).toBeDisabled();
    });

    test('should support different input types', async ({ mount }) => {
        const textInput = await mount(<TextInput value="" onChange={() => {}} type="text" />);
        const text = textInput.getByRole('textbox');
        await expect(text).toHaveAttribute('type', 'text');
        await textInput.unmount();

        const emailInput = await mount(<TextInput value="" onChange={() => {}} type="email" />);
        const email = emailInput.getByRole('textbox');
        await expect(email).toHaveAttribute('type', 'email');
        await emailInput.unmount();

        const passwordInput = await mount(<TextInput value="" onChange={() => {}} type="password" />);
        const password = passwordInput.getByRole('textbox');
        await expect(password).toHaveAttribute('type', 'password');
    });

    test('should render with label', async ({ mount }) => {
        const component = await mount(<TextInput value="" onChange={() => {}} label="Input Label" />);

        await expect(component.getByText('Input Label')).toBeVisible();
        const input = component.getByRole('textbox');
        await expect(input).toBeVisible();
    });

    test('should show required indicator when required is true', async ({ mount }) => {
        const component = await mount(<TextInput value="" onChange={() => {}} label="Required Field" required={true} />);

        const label = component.getByText('Required Field');
        const requiredSpan = label.locator('..').locator('span.text-danger');
        await expect(requiredSpan).toBeVisible();
    });

    test('should display error message when error prop is provided', async ({ mount }) => {
        const component = await mount(<TextInput value="" onChange={() => {}} error="This field is required" />);

        await expect(component.getByText('This field is required')).toBeVisible();
    });

    for (const type of ['text', 'textarea', 'date'] as const) {
        test(`names the error paragraph in aria-describedby beside the caller's own id (${type})`, async ({ mount }) => {
            const component = await mount(
                <TextInput id="field" type={type} value="" onChange={() => {}} error="Invalid value" ariaDescribedBy="field-help" />,
            );

            await expect(component.locator('#field')).toHaveAttribute('aria-describedby', 'field-help field-error');
            await expect(component.locator('#field-error')).toHaveText('Invalid value');
        });

        test(`names the field with ariaLabel (${type})`, async ({ mount }) => {
            const component = await mount(
                <div>
                    <TextInput id="field" type={type} value="" onChange={() => {}} ariaLabel="Field name" />
                </div>,
            );

            await expect(component.locator('#field')).toHaveAttribute('aria-label', 'Field name');
        });
    }

    test('should apply invalid styling when invalid is true', async ({ mount }) => {
        const component = await mount(<TextInput value="" onChange={() => {}} invalid={true} />);

        const input = component.getByRole('textbox');
        await expect(input).toHaveClass(/border-danger/);
        await expect(input).not.toHaveClass(/border-outline/);
    });

    test('should support id prop', async ({ mount }) => {
        const component = await mount(<TextInput value="" onChange={() => {}} id="test-input-id" />);

        const input = component.getByRole('textbox');
        await expect(input).toHaveAttribute('id', 'test-input-id');
    });

    test('should associate label with input via id', async ({ mount }) => {
        const component = await mount(<TextInput value="" onChange={() => {}} id="test-input" label="Test Label" />);

        const label = component.getByText('Test Label');
        const input = component.getByRole('textbox');
        await expect(label).toHaveAttribute('for', 'test-input');
        await expect(input).toHaveAttribute('id', 'test-input');
    });

    test('should render number input when type is number', async ({ mount }) => {
        const component = await mount(<TextInput value="" onChange={() => {}} type="number" />);

        const input = component.getByRole('spinbutton');
        await expect(input).toHaveAttribute('type', 'number');
    });

    test('should call onBlur when input loses focus', async ({ mount }) => {
        let blurred = false;
        const handleBlur = () => {
            blurred = true;
        };

        const component = await mount(<TextInput value="" onChange={() => {}} onBlur={handleBlur} />);

        const input = component.getByRole('textbox');
        await input.focus();
        await input.blur();
        expect(blurred).toBe(true);
    });

    test('iconLeft renders a decorative leading icon that the text clears and that dims when disabled', async ({ mount, page }) => {
        await mount(<TextInput id="with-icon" value="" onChange={() => {}} ariaLabel="Search" iconLeft={<Search size={16} />} disabled />);

        const input = page.getByRole('textbox', { name: 'Search' });
        const iconWrapper = page.locator('#with-icon + span[aria-hidden="true"]');
        await expect(iconWrapper.locator('svg.lucide-search')).toBeVisible();
        await expect(iconWrapper).toHaveCSS('opacity', '0.5');

        const inputBox = await input.boundingBox();
        const iconBox = await iconWrapper.locator('svg').boundingBox();
        const paddingStart = await input.evaluate((el) => Number.parseFloat(getComputedStyle(el).paddingInlineStart));
        expect(inputBox && iconBox).toBeTruthy();
        expect(inputBox!.x + paddingStart).toBeGreaterThanOrEqual(iconBox!.x + iconBox!.width);
    });
});
