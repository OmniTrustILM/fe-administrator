import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../../playwright/ct-test';
import InputDocumentPaneTestWrapper from './InputDocumentPaneTestWrapper';

async function drag(browser: Page, overlay: Locator, from: [number, number], to: [number, number]) {
    const bounds = (await overlay.boundingBox())!;
    await browser.mouse.move(bounds.x + from[0], bounds.y + from[1]);
    await browser.mouse.down();
    await browser.mouse.move(bounds.x + to[0], bounds.y + to[1]);
    await browser.mouse.up();
}

const placementOf = async (component: Locator) => JSON.parse((await component.getByTestId('placement').textContent()) || 'null');

test.describe('InputDocumentPane', () => {
    test('fills the placement from a box drawn on an upright page', async ({ mount, page: browser }) => {
        const component = await mount(<InputDocumentPaneTestWrapper pages={[{ size: [595, 842] }]} />);
        await drag(browser, component.getByTestId('stamp-box-overlay'), [20, 30], [200, 90]);

        expect(await placementOf(component)).toEqual({ page: 1, originX: 20, originY: 30, width: 180, height: 60 });
    });

    test('measures a box on a rotated, cropped page from the corner of the upright MediaBox', async ({ mount, page: browser }) => {
        // Turned a quarter, the CropBox margin below the page (20) shows on the left and the margin left of it (10) shows on top.
        const component = await mount(
            <InputDocumentPaneTestWrapper pages={[{ size: [200, 300], rotate: 90, cropBox: [10, 20, 180, 290] }]} />,
        );
        await drag(browser, component.getByTestId('stamp-box-overlay'), [20, 30], [200, 90]);

        expect(await placementOf(component)).toEqual({ page: 1, originX: 40, originY: 40, width: 180, height: 60 });
    });

    test('divides a box drawn at a zoom by the zoom, on the page shown', async ({ mount, page: browser }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper pages={[{ size: [200, 300] }, { size: [595, 842] }]} pageNumber={2} scale={2} />,
        );
        await expect(component.getByTestId('page-count')).toHaveText('2');
        await drag(browser, component.getByTestId('stamp-box-overlay'), [40, 60], [400, 180]);

        expect(await placementOf(component)).toEqual({ page: 2, originX: 20, originY: 30, width: 180, height: 60 });
    });

    test('shows the placement the form holds on its page', async ({ mount }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper
                pages={[{ size: [595, 842] }]}
                scale={2}
                heldPlacement={{ page: 1, originX: 20, originY: 30, width: 180, height: 60 }}
            />,
        );
        const overlay = (await component.getByTestId('stamp-box-overlay').boundingBox())!;
        const box = (await component.getByTestId('stamp-box').boundingBox())!;

        expect({ x: box.x - overlay.x, y: box.y - overlay.y, width: box.width, height: box.height }).toEqual({
            x: 40,
            y: 60,
            width: 360,
            height: 120,
        });
    });

    test('hides a placement held for another page', async ({ mount }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper
                pages={[{ size: [595, 842] }, { size: [595, 842] }]}
                heldPlacement={{ page: 2, originX: 20, originY: 30, width: 180, height: 60 }}
            />,
        );
        await expect(component.getByTestId('stamp-box-overlay')).toBeVisible();

        await expect(component.getByTestId('stamp-box')).toHaveCount(0);
    });

    test('blocks drawing on a page that scales its user space', async ({ mount, page: browser }) => {
        const component = await mount(<InputDocumentPaneTestWrapper pages={[{ size: [595, 842], userUnit: 2 }]} />);
        await expect(component.getByRole('status')).toContainText('UserUnit');
        await drag(browser, component.getByTestId('stamp-box-overlay'), [20, 100], [200, 190]);

        expect(await placementOf(component)).toBeNull();
    });

    test('offers no drawing when the profile withholds part of the placement', async ({ mount }) => {
        const component = await mount(<InputDocumentPaneTestWrapper pages={[{ size: [595, 842] }]} drawingAllowed={false} />);
        await expect(component.locator('canvas')).toBeVisible();

        await expect(component.getByTestId('stamp-box-overlay')).toHaveCount(0);
        await expect(component).toContainText('drawing a box is off');
    });
});
