import type { Page } from '@playwright/test';
import { expect, test } from '../../../../../playwright/ct-test';
import TriggerFormWithStore from './TriggerFormWithStore';

async function choose(page: Page, select: string, option: string) {
    await page.getByTestId(`select-${select}-trigger`).click();
    await page.getByRole('option', { name: option, exact: true }).click();
    await page.keyboard.press('Escape');
}

test.describe('TriggerForm', () => {
    test('creates the trigger with no rules after the only selected rule is removed', async ({ mount, page }) => {
        await mount(<TriggerFormWithStore />);

        const name = page.locator('#name');
        await name.click();
        await name.fill('expiring-certificates');
        await choose(page, 'resourceSelect', 'certificates');
        await choose(page, 'triggerTypeSelect', 'event');
        await choose(page, 'eventSelect', 'certificate_discovered');
        await choose(page, 'actionsSelect', 'Notify owner');
        await choose(page, 'ruleSelect', 'Expiring soon');

        const rules = page.getByTestId('select-ruleSelect-trigger');
        await rules.getByRole('button', { name: 'Remove Expiring soon' }).click();
        await expect(rules.locator('[data-tag-value]')).toHaveCount(0);
        await page.getByRole('button', { name: 'Create' }).click();

        await expect(page.getByTestId('trigger-actions')).toContainText('rules/createTrigger');
        const dispatched = JSON.parse((await page.getByTestId('trigger-actions').textContent()) ?? '[]') as Array<{
            payload: { trigger: { rulesUuids?: string[]; actionsUuids?: string[] } };
        }>;
        expect(dispatched[0].payload.trigger.rulesUuids).toEqual([]);
        expect(dispatched[0].payload.trigger.actionsUuids).toEqual(['action-1']);
    });

    test('creates an ignored trigger with no actions after the only selected action is removed', async ({ mount, page }) => {
        await mount(<TriggerFormWithStore />);

        const name = page.locator('#name');
        await name.click();
        await name.fill('ignored-certificates');
        await choose(page, 'resourceSelect', 'certificates');
        await choose(page, 'triggerTypeSelect', 'event');
        await choose(page, 'eventSelect', 'certificate_discovered');
        await choose(page, 'actionsSelect', 'Notify owner');

        const actions = page.getByTestId('select-actionsSelect-trigger');
        await actions.getByRole('button', { name: 'Remove Notify owner' }).click();
        await expect(actions.locator('[data-tag-value]')).toHaveCount(0);
        await page.getByText('Ignore Trigger', { exact: true }).click();
        await expect(page.getByRole('checkbox', { name: 'Ignore Trigger' })).toBeChecked();
        await page.getByRole('button', { name: 'Create' }).click();

        await expect(page.getByTestId('trigger-actions')).toContainText('rules/createTrigger');
        const dispatched = JSON.parse((await page.getByTestId('trigger-actions').textContent()) ?? '[]') as Array<{
            payload: { trigger: { actionsUuids?: string[]; ignoreTrigger?: boolean } };
        }>;
        expect(dispatched[0].payload.trigger.ignoreTrigger).toBe(true);
        expect(dispatched[0].payload.trigger.actionsUuids).toEqual([]);
    });
});
