import { expect, test } from '../../../playwright/ct-test';
import FilterValueChips from './index';

test.describe('FilterValueChips', () => {
    test('moves focus to the requested chip when focus was lost', async ({ mount, page }) => {
        const component = await mount(<FilterValueChips values={['alpha', 'beta']} filterLabel="Mode" onRemoveValue={() => {}} />);
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

        let placed = 0;
        await component.update(
            <FilterValueChips
                values={['beta']}
                filterLabel="Mode"
                onRemoveValue={() => {}}
                focusIndex={0}
                onFocusPlaced={() => placed++}
            />,
        );

        await expect(page.getByRole('button', { name: 'Remove beta from Mode' })).toBeFocused();
        await expect.poll(() => placed).toBe(1);
    });

    test('leaves focus on a control the user moved to before the chips came back', async ({ mount, page }) => {
        const component = await mount(<FilterValueChips values={['alpha', 'beta']} filterLabel="Mode" onRemoveValue={() => {}} />);
        await page.evaluate(() => {
            const elsewhere = document.createElement('button');
            elsewhere.textContent = 'Elsewhere';
            document.body.appendChild(elsewhere);
            elsewhere.focus();
        });

        let placed = 0;
        await component.update(
            <FilterValueChips
                values={['beta']}
                filterLabel="Mode"
                onRemoveValue={() => {}}
                focusIndex={0}
                onFocusPlaced={() => placed++}
            />,
        );

        await expect.poll(() => placed).toBe(1);
        await expect(page.getByRole('button', { name: 'Elsewhere' })).toBeFocused();
    });
});
