import type { Page } from '@playwright/test';
import { expect, test } from '../../../playwright/ct-test';
import ConditionItemsViewerWithStore from './ConditionItemsViewerWithStore';
import ExecutionItemsViewerWithStore from './ExecutionItemsViewerWithStore';

const ownerValues = async (page: Page): Promise<unknown> =>
    (JSON.parse((await page.getByTestId('current-filters').textContent()) ?? '[]') as Array<{ value: unknown }>)[0]?.value;

test.describe('ConditionAndSetFieldExecutionItemsViewer', () => {
    test('puts back what a rejected save removed when the condition is read again', async ({ mount, page }) => {
        await mount(<ConditionItemsViewerWithStore />);
        await expect.poll(() => ownerValues(page)).toEqual(['Alice', 'Bob']);

        await page.getByTestId('remove-bob-locally').click();
        await expect.poll(() => ownerValues(page)).toEqual(['Alice']);

        await page.getByTestId('refetch-condition').click();

        await expect(page.getByTestId('current-filters')).toContainText('Bob');
        expect(await ownerValues(page)).toEqual(['Alice', 'Bob']);
    });

    test('keeps the available filters it fetched when the condition is read again', async ({ mount, page }) => {
        await mount(<ConditionItemsViewerWithStore />);
        await expect(page.getByTestId('filter-fetches')).toHaveText('1');

        await page.getByTestId('remove-bob-locally').click();
        await page.getByTestId('refetch-condition').click();
        await expect(page.getByTestId('current-filters')).toContainText('Bob');

        await expect(page.getByTestId('filter-fetches')).toHaveText('1');
    });

    test('keeps the action and source filters it fetched when the execution is read again', async ({ mount, page }) => {
        await mount(<ExecutionItemsViewerWithStore />);
        await expect(page.getByTestId('action-fetches')).toHaveText('1');
        await expect(page.getByTestId('source-fetches')).toHaveText('1');

        await page.getByTestId('refetch-execution').click();
        await expect(page.getByTestId('filter-value-chip')).toHaveCount(3);

        await expect(page.getByTestId('action-fetches')).toHaveText('1');
        await expect(page.getByTestId('source-fetches')).toHaveText('1');
    });
});
