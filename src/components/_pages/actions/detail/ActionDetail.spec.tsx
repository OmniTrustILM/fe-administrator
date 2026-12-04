import { expect, test } from '../../../../../playwright/ct-test';
import ActionDetailWithStore from './ActionDetailWithStore';

test.describe('ActionDetail execution Delete', () => {
    test('explains that the only execution of an action cannot be deleted', async ({ mount, page }) => {
        await mount(<ActionDetailWithStore executionCount={1} />);

        const remove = page.getByRole('row', { name: /Execution 1/ }).getByRole('button');
        await expect(remove).toBeDisabled();
        await remove.locator('..').hover();
        await expect(page.getByRole('tooltip')).toHaveText('Cannot delete this execution as there are no other executions in the action');
    });

    test('keeps the plain Delete title while a save disables deleting one of several executions', async ({ mount, page }) => {
        await mount(<ActionDetailWithStore executionCount={2} isUpdatingAction />);

        const remove = page.getByRole('row', { name: /Execution 1/ }).getByRole('button');
        await expect(remove).toBeDisabled();
        await remove.locator('..').hover();
        await expect(page.getByRole('tooltip')).toHaveText('Delete Condition Group');
    });
});
