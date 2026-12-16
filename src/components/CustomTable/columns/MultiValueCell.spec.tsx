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
            await expect(cell).toContainText('+1');
            const box = await cell.boundingBox();
            expect(box?.width ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(160);
        }
    });
});
