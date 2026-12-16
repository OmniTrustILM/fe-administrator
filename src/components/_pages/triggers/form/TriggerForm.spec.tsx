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
});
