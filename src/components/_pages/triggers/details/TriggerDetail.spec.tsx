import { expect, test } from '../../../../../playwright/ct-test';
import TriggerDetailWithStore from './TriggerDetailWithStore';

test.describe('TriggerDetail action Delete', () => {
    test('explains that the only action of a trigger cannot be deleted', async ({ mount, page }) => {
        await mount(<TriggerDetailWithStore actionCount={1} />);

        const remove = page.getByRole('row', { name: /Trigger action 1/ }).getByRole('button');
        await expect(remove).toBeDisabled();
        await remove.locator('..').hover();
        await expect(page.getByRole('tooltip')).toHaveText('Cannot delete this action as there are no other actions in the trigger');
    });

    test('keeps the plain Delete title while a save disables deleting one of several actions', async ({ mount, page }) => {
        await mount(<TriggerDetailWithStore actionCount={2} isUpdatingTrigger />);

        const remove = page.getByRole('row', { name: /Trigger action 1/ }).getByRole('button');
        await expect(remove).toBeDisabled();
        await remove.locator('..').hover();
        await expect(page.getByRole('tooltip')).toHaveText('Delete Action');
    });
});
