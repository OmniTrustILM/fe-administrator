import { expect, test } from '../../../../playwright/ct-test';
import { withProviders } from 'utils/test-helpers';
import MultiValueCell from './MultiValueCell';

const LENGTHS = Array.from({ length: 41 }, (_, index) => 10 + index);

test.describe('MultiValueCell', () => {
    test('renders the first value and the count whatever share of the cell the first value fills', async ({ mount, page }) => {
        await mount(
            withProviders(
                <div>
                    {LENGTHS.map((length) => (
                        <div key={length} style={{ width: '160px' }}>
                            <MultiValueCell values={[{ label: 'x'.repeat(length) }, { label: 'g2' }]} dataTestId={`cell-${length}`} />
                        </div>
                    ))}
                </div>,
            ),
        );

        for (const length of LENGTHS) {
            const cell = page.getByTestId(`cell-${length}`);
            const first = cell.getByText('x'.repeat(length), { exact: true });
            const pill = page.getByTestId(`cell-${length}-overflow`);
            await expect(pill).toContainText('+1');
            await expect(first).toBeVisible();
            const [cellBox, firstBox, pillBox] = await Promise.all([cell.boundingBox(), first.boundingBox(), pill.boundingBox()]);
            expect(firstBox!.width).toBeGreaterThan(0);
            expect(pillBox!.x + pillBox!.width).toBeLessThanOrEqual(cellBox!.x + cellBox!.width + 0.5);
        }
    });
});
