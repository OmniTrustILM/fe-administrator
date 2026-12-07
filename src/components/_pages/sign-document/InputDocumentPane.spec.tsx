import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../../playwright/ct-test';
import type { TestPage } from 'components/PdfPageView/testPdf';
import InputDocumentPaneTestWrapper from './InputDocumentPaneTestWrapper';

async function drag(browser: Page, overlay: Locator, from: [number, number], to: [number, number]) {
    const bounds = (await overlay.boundingBox())!;
    await browser.mouse.move(bounds.x + from[0], bounds.y + from[1]);
    await browser.mouse.down();
    await browser.mouse.move(bounds.x + to[0], bounds.y + to[1]);
    await browser.mouse.up();
}

const placementOf = async (component: Locator) => JSON.parse((await component.getByTestId('placement').textContent()) || 'null');

/** Where an element sits on the rendered page, in CSS pixels from its top-left corner. */
async function onPage(component: Locator, element: Locator) {
    const page = (await component.getByTestId('pdf-page').locator('canvas').boundingBox())!;
    const box = (await element.boundingBox())!;
    return { x: box.x - page.x, y: box.y - page.y, width: box.width, height: box.height };
}

const contract = (fields: TestPage['signatureFields']): TestPage[] => [{ size: [595, 842], signatureFields: fields }];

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

    test('outlines a signature field at its widget and labels it with its name, at the zoom', async ({ mount }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper pages={contract([{ name: 'Provider', area: [50, 700, 200, 60] }])} scale={2} />,
        );
        const field = component.getByRole('button', { name: 'Provider' });

        expect(await onPage(component, field)).toEqual({ x: 100, y: 164, width: 400, height: 120 });
    });

    test('outlines a field where pdf.js draws it on a rotated, cropped page', async ({ mount }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper
                pages={[
                    {
                        size: [200, 300],
                        rotate: 90,
                        cropBox: [10, 20, 180, 290],
                        signatureFields: [{ name: 'Turned', area: [30, 40, 50, 100] }],
                    },
                ]}
            />,
        );

        expect(await onPage(component, component.getByRole('button', { name: 'Turned' }))).toEqual({
            x: 20,
            y: 20,
            width: 100,
            height: 50,
        });
    });

    test('outlines only the fields the CropBox shows, and labels a partly shown one on the page', async ({ mount }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper
                pages={[
                    {
                        size: [200, 300],
                        cropBox: [0, 0, 200, 200],
                        signatureFields: [
                            { name: 'Cut', area: [20, 180, 100, 60] },
                            { name: 'Outside', area: [20, 250, 100, 40] },
                        ],
                    },
                ]}
            />,
        );
        const cut = component.getByRole('button', { name: 'Cut' });
        await expect(cut).toBeVisible();

        await expect(component.getByTestId('signature-widget')).toHaveCount(1);
        expect((await onPage(component, cut.getByText('Cut'))).y).toBeGreaterThanOrEqual(0);
    });

    test('leaves out a field on a layer the PDF hides', async ({ mount }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper
                pages={contract([
                    { name: 'Layered', area: [50, 60, 200, 60], onHiddenLayer: true },
                    { name: 'Provider', area: [300, 60, 200, 60] },
                ])}
            />,
        );
        await expect(component.getByRole('button', { name: 'Provider' })).toBeVisible();

        await expect(component.getByTestId('signature-widget')).toHaveCount(1);
    });

    test('says the placement has no effect while the request draws no visible signature', async ({ mount }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper
                pages={contract([{ name: 'Provider', area: [50, 60, 200, 60] }])}
                visibleSignatureDrawn={false}
            />,
        );

        await expect(component).toContainText('Visible signature is off, so the signature goes into a new, invisible field');
    });

    test('outlines a field on a page that scales its user space, where drawing a box is blocked', async ({ mount }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper
                pages={[{ size: [200, 300], userUnit: 2, signatureFields: [{ name: 'Scaled', area: [10, 20, 50, 40] }] }]}
            />,
        );
        await expect(component.getByRole('status')).toContainText('UserUnit');

        expect(await onPage(component, component.getByRole('button', { name: 'Scaled' }))).toEqual({
            x: 20,
            y: 480,
            width: 100,
            height: 80,
        });
    });

    test('keeps a field outside the drawing region a page that blocks drawing disables', async ({ mount }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper
                pages={[{ size: [200, 300], userUnit: 2, signatureFields: [{ name: 'Scaled', area: [10, 20, 50, 40] }] }]}
            />,
        );
        const field = component.getByRole('button', { name: 'Scaled' });
        await expect(field).toBeEnabled();

        await expect(field.locator('xpath=ancestor::*[@aria-disabled="true"]')).toHaveCount(0);
    });

    test('names the field a click chooses and shows it as chosen', async ({ mount }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper
                pages={contract([
                    { name: 'Provider', area: [50, 60, 200, 60] },
                    { name: 'Witness', area: [50, 160, 200, 60], parent: 'Parties' },
                ])}
            />,
        );
        await component.getByRole('button', { name: 'Parties.Witness' }).click();

        await expect(component.getByTestId('chosen-field')).toHaveText('Parties.Witness');
        await expect(component.getByRole('button', { name: 'Parties.Witness' })).toHaveAttribute('aria-pressed', 'true');
        await expect(component.getByRole('button', { name: 'Provider' })).toHaveAttribute('aria-pressed', 'false');
    });

    test('draws a box from a drag that starts inside a field, without choosing the field', async ({ mount, page: browser }) => {
        const component = await mount(<InputDocumentPaneTestWrapper pages={contract([{ name: 'Provider', area: [0, 742, 300, 100] }])} />);
        await expect(component.getByRole('button', { name: 'Provider' })).toBeEnabled();
        await drag(browser, component.getByTestId('stamp-box-overlay'), [20, 30], [200, 90]);

        expect(await placementOf(component)).toEqual({ page: 1, originX: 20, originY: 30, width: 180, height: 60 });
        await expect(component.getByTestId('chosen-field')).toBeEmpty();
    });

    test('shows a signed field as signed and takes no click on it', async ({ mount }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper
                pages={contract([
                    { name: 'Provider', area: [50, 60, 200, 60], signed: true },
                    { name: 'Customer', area: [300, 60, 200, 60] },
                ])}
            />,
        );
        await expect(component.getByRole('button', { name: 'Customer' })).toBeEnabled();

        await expect(component.getByTestId('signature-widget').filter({ hasText: 'Provider' })).toContainText('signed');
        await expect(component.getByRole('button', { name: /Provider/ })).toHaveCount(0);
    });

    test('shows the fields but takes no click when the profile withholds the field name', async ({ mount }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper pages={contract([{ name: 'Provider', area: [50, 60, 200, 60] }])} fieldChoosingAllowed={false} />,
        );
        await expect(component.getByTestId('signature-widget')).toHaveText('Provider');

        await expect(component.getByRole('button', { name: 'Provider' })).toHaveCount(0);
        await expect(component).toContainText('choosing a field is off');
    });

    test('takes no click on a field while the placement is locked', async ({ mount }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper pages={contract([{ name: 'Provider', area: [50, 60, 200, 60] }])} placementLocked />,
        );

        await expect(component.getByRole('button', { name: 'Provider' })).toBeDisabled();
    });

    test('lets a box be drawn across a field when the profile withholds the field name', async ({ mount, page: browser }) => {
        const component = await mount(
            <InputDocumentPaneTestWrapper
                pages={contract([{ name: 'Provider', area: [0, 742, 300, 100] }])}
                fieldChoosingAllowed={false}
            />,
        );
        await expect(component.getByTestId('signature-widget')).toBeVisible();
        await drag(browser, component.getByTestId('stamp-box-overlay'), [20, 30], [200, 90]);

        // WebKit sets the page below the note at a fractional height, so only the horizontal extent is exact.
        expect(await placementOf(component)).toMatchObject({ page: 1, originX: 20, width: 180 });
    });

    test('outlines nothing on a PDF without signature fields', async ({ mount }) => {
        const component = await mount(<InputDocumentPaneTestWrapper pages={[{ size: [595, 842] }]} fieldChoosingAllowed={false} />);
        await expect(component.getByTestId('stamp-box-overlay')).toBeVisible();

        await expect(component.getByTestId('signature-widget')).toHaveCount(0);
        await expect(component).not.toContainText('choosing a field is off');
    });
});
