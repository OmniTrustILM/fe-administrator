import { expect, type Locator, test } from '../../../playwright/ct-test';
import PdfPageViewTestWrapper from './PdfPageViewTestWrapper';

const renderedOf = async (component: { getByTestId: (id: string) => { textContent: () => Promise<string | null> } }) =>
    JSON.parse((await component.getByTestId('rendered').textContent()) ?? '{}');

/** The red, green and blue of one canvas pixel, in device pixels. */
const colourAt = (component: Locator, x: number, y: number) =>
    component
        .locator('canvas')
        .evaluate(
            (element: HTMLCanvasElement, [px, py]) => [...element.getContext('2d')!.getImageData(px, py, 1, 1).data.slice(0, 3)],
            [x, y],
        );

test.describe('PdfPageView', () => {
    test.use({ deviceScaleFactor: 1 });

    test('lays the page out at the zoom in CSS pixels', async ({ mount }) => {
        const component = await mount(<PdfPageViewTestWrapper pages={[{ size: [200, 300] }]} scale={1.5} />);
        await expect(component.getByTestId('rendered')).not.toBeEmpty();

        const box = (await component.locator('canvas').boundingBox())!;
        expect({ width: box.width, height: box.height }).toEqual({ width: 300, height: 450 });
        expect(await renderedOf(component)).toEqual({
            width: 300,
            height: 450,
            view: [0, 0, 200, 300],
            userUnit: 1,
            transform: [1.5, 0, 0, -1.5, 0, 450],
        });
    });

    test('shows a rotated page upright and reports its CropBox', async ({ mount }) => {
        const component = await mount(
            <PdfPageViewTestWrapper pages={[{ size: [200, 300], rotate: 90, cropBox: [10, 20, 180, 290] }]} scale={1} />,
        );
        await expect(component.getByTestId('rendered')).not.toBeEmpty();

        expect(await renderedOf(component)).toEqual({
            width: 270,
            height: 170,
            view: [10, 20, 180, 290],
            userUnit: 1,
            transform: [0, 1, 1, 0, -20, -10],
        });
    });

    test('renders the requested page', async ({ mount }) => {
        const component = await mount(
            <PdfPageViewTestWrapper pages={[{ size: [200, 300] }, { size: [400, 100] }]} pageNumber={2} scale={1} />,
        );
        await expect(component.getByTestId('rendered')).not.toBeEmpty();

        expect(await renderedOf(component)).toMatchObject({ width: 400, height: 100 });
    });

    test('draws a JPEG 2000 image with the bundled decoder', async ({ mount }) => {
        const component = await mount(
            <PdfPageViewTestWrapper pages={[{ size: [200, 300], jpeg2000Mark: [150, 250, 40, 40] }]} scale={1} />,
        );
        await expect(component.getByTestId('rendered')).not.toBeEmpty();

        expect(await colourAt(component, 170, 30)).toEqual([255, 0, 0]);
        expect(await colourAt(component, 100, 150)).toEqual([255, 255, 255]);
    });
});

test.describe('PdfPageView on a high-density screen', () => {
    test.use({ deviceScaleFactor: 2 });

    test('backs the canvas with device pixels and keeps the layout in CSS pixels', async ({ mount }) => {
        const component = await mount(<PdfPageViewTestWrapper pages={[{ size: [200, 300] }]} scale={1} />);
        await expect(component.getByTestId('rendered')).not.toBeEmpty();

        const canvas = component.locator('canvas');
        expect(await canvas.evaluate((element: HTMLCanvasElement) => [element.width, element.height])).toEqual([400, 600]);
        expect(await renderedOf(component)).toMatchObject({ width: 200, height: 300 });
    });

    test('draws the page content at device-pixel size', async ({ mount }) => {
        const component = await mount(<PdfPageViewTestWrapper pages={[{ size: [200, 300], mark: [150, 250, 40, 40] }]} scale={1} />);
        await expect(component.getByTestId('rendered')).not.toBeEmpty();

        expect(await colourAt(component, 340, 60)).toEqual([255, 0, 0]);
        expect(await colourAt(component, 170, 30)).toEqual([255, 255, 255]);
    });
});
