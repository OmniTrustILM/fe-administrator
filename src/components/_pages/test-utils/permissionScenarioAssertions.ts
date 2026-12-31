import type { Locator } from '@playwright/test';
import { expect } from '../../../../playwright/ct-test';

const PERMISSION_DENIAL = /You need the .+ permission on .+\.|Your permissions do not allow .+ on this object\./;

/**
 * Asserts a control is offered, or withheld for a missing permission. A withheld control must not be merely loading,
 * and the reason it shows on keyboard focus must name a permission, since `Button` shows a state-disabled control's
 * reason the same way.
 */
export async function expectOffered(control: Locator, offered: boolean) {
    if (offered) {
        await expect(control).toBeEnabled();
        return;
    }
    await expect(control).toBeDisabled();
    await expect(control).not.toHaveAttribute('aria-busy');

    // Radix opens no tooltip on scripted focus after a pointer interaction; a key press makes the focus count as keyboard focus.
    await control.page().keyboard.press('Shift');
    await control.focus();
    await expect(control).toBeFocused();
    await expect(control).toHaveAttribute('aria-describedby', /.+/);
    const tooltipId = await control.getAttribute('aria-describedby');
    await expect(control.page().locator(`[id="${tooltipId}"]`)).toHaveText(PERMISSION_DENIAL);
}

/** Asserts exactly the `offered` controls are offered and every other one is withheld for a missing permission. */
export async function expectOnlyOffered<Control extends string>(
    root: Locator,
    controls: readonly Control[],
    offered: readonly Control[],
    locate: (root: Locator, control: Control) => Locator = (scope, control) => scope.getByTestId(`${control}-button`),
) {
    // Each denial reason opens a tooltip, and two open at once would collide, so the checks run one after another.
    await controls.reduce<Promise<void>>(
        (previous, control) => previous.then(() => expectOffered(locate(root, control), offered.includes(control))),
        Promise.resolve(),
    );
}

/** Asserts an actions-menu entry is offered, or withheld for a missing permission, which the entry names as its description. */
export async function expectMenuItemOffered(item: Locator, offered: boolean) {
    await expect(item).toBeVisible();
    if (offered) {
        await expect(item).not.toHaveAttribute('aria-disabled', 'true');
        return;
    }
    await expect(item).toHaveAttribute('aria-disabled', 'true');
    await expect(item).toHaveAccessibleDescription(PERMISSION_DENIAL);
}
