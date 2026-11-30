import { ResourceAction } from 'types/openapi';
import { expect, test } from '../../../../../playwright/ct-test';
import RuleDetailWithStore from './RuleDetailWithStore';

test.describe('RuleDetail actions by permission', () => {
    test('disables adding conditions for a user who may only view rules', async ({ mount, page }) => {
        await mount(<RuleDetailWithStore rulesActions={[ResourceAction.List, ResourceAction.Detail]} />);

        const add = page.getByTestId('select-newRowWidgetSelect-trigger');
        await expect(add).toBeDisabled();
        await expect(add).toContainText('permission');
    });

    test('offers adding conditions to a user who may update rules', async ({ mount, page }) => {
        await mount(<RuleDetailWithStore rulesActions={[ResourceAction.List, ResourceAction.Detail, ResourceAction.Update]} />);

        await expect(page.getByTestId('select-newRowWidgetSelect-trigger')).toBeEnabled();
    });

    test('explains that the only condition of a rule cannot be deleted', async ({ mount, page }) => {
        await mount(
            <RuleDetailWithStore rulesActions={[ResourceAction.List, ResourceAction.Detail, ResourceAction.Update]} conditionCount={1} />,
        );

        const row = page.getByRole('row', { name: /Rule condition 1/ });
        await expect(row.getByRole('button')).toBeDisabled();
        await row.getByRole('button').locator('..').hover();
        await expect(page.getByRole('tooltip')).toHaveText('Cannot delete this condition as there are no other conditions in the rule');
    });

    test('keeps the plain Delete title while a save disables deleting one of several conditions', async ({ mount, page }) => {
        await mount(
            <RuleDetailWithStore
                rulesActions={[ResourceAction.List, ResourceAction.Detail, ResourceAction.Update]}
                conditionCount={2}
                isUpdatingRule
            />,
        );

        const row = page.getByRole('row', { name: /Rule condition 1/ });
        await expect(row.getByRole('button')).toBeDisabled();
        await row.getByRole('button').locator('..').hover();
        await expect(page.getByRole('tooltip')).toHaveText('Delete Condition');
    });
});
