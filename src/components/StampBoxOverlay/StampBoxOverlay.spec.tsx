import { expect, type Locator, type Page, test } from '../../../playwright/ct-test';
import StampBoxOverlay from './index';

const page = { width: 400, height: 500 };

/** Mounts the overlay inside a page-sized frame, as a rendered PDF page holds it. */
const frame = { position: 'relative' as const, width: page.width, height: page.height };

/** Marks the overlay with the id of the pointer that starts a drag, so a test can interrupt that pointer. */
const trackPointer = (overlay: Locator) =>
    overlay.evaluate((element) =>
        element.addEventListener('pointerdown', (event) => element.setAttribute('data-pointer', String(event.pointerId))),
    );

async function dragOver(browser: Page, overlay: Locator, from: [number, number], to: [number, number]) {
    const bounds = (await overlay.boundingBox())!;
    await browser.mouse.move(bounds.x + from[0], bounds.y + from[1]);
    await browser.mouse.down();
    await browser.mouse.move(bounds.x + to[0], bounds.y + to[1]);
    await browser.mouse.up();
}

async function interruptedDrag(browser: Page, overlay: Locator, interrupt: () => Promise<unknown>) {
    const bounds = (await overlay.boundingBox())!;
    await browser.mouse.move(bounds.x + 20, bounds.y + 30);
    await browser.mouse.down();
    await browser.mouse.move(bounds.x + 100, bounds.y + 60);
    await browser.mouse.move(bounds.x + 200, bounds.y + 90);
    await interrupt();
    await browser.mouse.up();
}

/** The overlay over a field-sized child button, recording the boxes it draws and the clicks the button takes. */
const overField = (drawn: unknown[], clicks: string[]) => (
    <div style={frame}>
        <StampBoxOverlay {...page} onBoxDrawn={(box) => drawn.push(box)}>
            <button
                type="button"
                style={{ position: 'absolute', left: 0, top: 0, width: 300, height: 200 }}
                onClick={() => clicks.push('field')}
            >
                Field
            </button>
        </StampBoxOverlay>
    </div>
);

test.describe('StampBoxOverlay', () => {
    test('reports the box a drag draws, whichever way it went', async ({ mount, page: browser }) => {
        const drawn: unknown[] = [];
        const component = await mount(
            <div style={frame}>
                <StampBoxOverlay {...page} onBoxDrawn={(box) => drawn.push(box)} />
            </div>,
        );
        const bounds = (await component.getByTestId('stamp-box-overlay').boundingBox())!;
        await browser.mouse.move(bounds.x + 200, bounds.y + 90);
        await browser.mouse.down();
        await browser.mouse.move(bounds.x + 100, bounds.y + 60);
        await browser.mouse.move(bounds.x + 20, bounds.y + 30);
        await browser.mouse.up();

        expect(drawn).toEqual([{ x: 20, y: 30, width: 180, height: 60 }]);
    });

    test('takes a click as no box', async ({ mount }) => {
        const drawn: unknown[] = [];
        const component = await mount(
            <div style={frame}>
                <StampBoxOverlay {...page} onBoxDrawn={(box) => drawn.push(box)} />
            </div>,
        );
        await component.getByTestId('stamp-box-overlay').click({ position: { x: 50, y: 50 } });

        expect(drawn).toEqual([]);
    });

    test('lets a click reach a child, and draws a box from a drag that starts on it', async ({ mount, page: browser }) => {
        const drawn: unknown[] = [];
        const clicks: string[] = [];
        const component = await mount(overField(drawn, clicks));
        const overlay = component.getByTestId('stamp-box-overlay');
        await component.getByRole('button', { name: 'Field' }).click({ position: { x: 50, y: 50 } });
        await dragOver(browser, overlay, [20, 30], [200, 90]);

        expect(clicks).toEqual(['field']);
        expect(drawn).toEqual([{ x: 20, y: 30, width: 180, height: 60 }]);
    });

    test('lets a press on a child that moves less than the smallest box side reach the child', async ({ mount, page: browser }) => {
        const drawn: unknown[] = [];
        const clicks: string[] = [];
        const component = await mount(overField(drawn, clicks));
        await dragOver(browser, component.getByTestId('stamp-box-overlay'), [20, 30], [25, 35]);

        expect(clicks).toEqual(['field']);
        expect(drawn).toEqual([]);
    });

    test('drops a press released outside before it moved far enough, and draws the next drag', async ({ mount, page: browser }) => {
        const drawn: unknown[] = [];
        const component = await mount(
            <div style={frame}>
                <StampBoxOverlay {...page} onBoxDrawn={(box) => drawn.push(box)} />
            </div>,
        );
        const overlay = component.getByTestId('stamp-box-overlay');
        const bounds = (await overlay.boundingBox())!;
        await browser.mouse.move(bounds.x + page.width - 2, bounds.y + 50);
        await browser.mouse.down();
        await browser.mouse.move(bounds.x + page.width + 40, bounds.y + 50);
        await browser.mouse.up();
        await dragOver(browser, overlay, [40, 50], [140, 150]);

        expect(drawn).toEqual([{ x: 40, y: 50, width: 100, height: 100 }]);
    });

    test('keeps a drag going when a child loses the pointer, as a touched child does once the drag starts', async ({
        mount,
        page: browser,
    }) => {
        const drawn: unknown[] = [];
        const component = await mount(
            <div style={frame}>
                <StampBoxOverlay {...page} onBoxDrawn={(box) => drawn.push(box)}>
                    <button type="button" style={{ position: 'absolute', left: 0, top: 0, width: 300, height: 200 }}>
                        Field
                    </button>
                </StampBoxOverlay>
            </div>,
        );
        const overlay = component.getByTestId('stamp-box-overlay');
        await trackPointer(overlay);
        await interruptedDrag(browser, overlay, () =>
            overlay.evaluate((element) => {
                const pointerId = Number(element.dataset.pointer);
                element.querySelector('button')!.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId, bubbles: true }));
            }),
        );

        expect(drawn).toEqual([{ x: 20, y: 30, width: 180, height: 60 }]);
    });

    test('drops a drag cancelled with Escape', async ({ mount, page: browser }) => {
        const drawn: unknown[] = [];
        const component = await mount(
            <div style={frame}>
                <StampBoxOverlay {...page} onBoxDrawn={(box) => drawn.push(box)} />
            </div>,
        );
        const bounds = (await component.getByTestId('stamp-box-overlay').boundingBox())!;
        await browser.mouse.move(bounds.x + 20, bounds.y + 30);
        await browser.mouse.down();
        await browser.mouse.move(bounds.x + 200, bounds.y + 90);
        await browser.keyboard.press('Escape');
        await browser.mouse.up();

        expect(drawn).toEqual([]);
        await expect(component.getByTestId('stamp-box')).toHaveCount(0);
    });

    test('drops a drag cancelled with Escape before its box has rendered', async ({ mount, page: browser }) => {
        const drawn: unknown[] = [];
        const component = await mount(
            <div style={frame}>
                <StampBoxOverlay {...page} onBoxDrawn={(box) => drawn.push(box)} />
            </div>,
        );
        const overlay = component.getByTestId('stamp-box-overlay');
        await trackPointer(overlay);
        const bounds = (await overlay.boundingBox())!;
        await browser.mouse.move(bounds.x + 20, bounds.y + 30);
        await browser.mouse.down();
        // Dispatched in one task, so React cannot render the draft between the move and the key.
        await overlay.evaluate((element) => {
            const { left, top } = element.getBoundingClientRect();
            const at = { pointerId: Number(element.dataset.pointer), clientX: left + 200, clientY: top + 90, bubbles: true };
            element.dispatchEvent(new PointerEvent('pointermove', at));
            element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            element.dispatchEvent(new PointerEvent('pointerup', at));
        });
        await browser.mouse.up();

        await expect(component.getByTestId('stamp-box')).toHaveCount(0);
        expect(drawn).toEqual([]);
    });

    test('keeps a press that Escape found before it moved, so it can still draw', async ({ mount, page: browser }) => {
        const drawn: unknown[] = [];
        const component = await mount(
            <div style={frame}>
                <StampBoxOverlay {...page} onBoxDrawn={(box) => drawn.push(box)} />
            </div>,
        );
        const bounds = (await component.getByTestId('stamp-box-overlay').boundingBox())!;
        await browser.mouse.move(bounds.x + 20, bounds.y + 30);
        await browser.mouse.down();
        await browser.keyboard.press('Escape');
        await browser.mouse.move(bounds.x + 200, bounds.y + 90);
        await browser.mouse.up();

        expect(drawn).toEqual([{ x: 20, y: 30, width: 180, height: 60 }]);
    });

    test('drops a drag whose pointer is cancelled and draws the next one', async ({ mount, page: browser }) => {
        const drawn: unknown[] = [];
        const component = await mount(
            <div style={frame}>
                <StampBoxOverlay {...page} onBoxDrawn={(box) => drawn.push(box)} />
            </div>,
        );
        const overlay = component.getByTestId('stamp-box-overlay');
        await trackPointer(overlay);
        await interruptedDrag(browser, overlay, () =>
            overlay.evaluate((element) => {
                const pointerId = Number(element.dataset.pointer);
                element.dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true }));
            }),
        );

        expect(drawn).toEqual([]);
        await expect(overlay.getByTestId('stamp-box')).toHaveCount(0);
        await dragOver(browser, overlay, [40, 50], [140, 150]);
        expect(drawn).toEqual([{ x: 40, y: 50, width: 100, height: 100 }]);
    });

    test('drops a drag that loses its pointer capture and draws the next one', async ({ mount, page: browser }) => {
        const drawn: unknown[] = [];
        const component = await mount(
            <div style={frame}>
                <StampBoxOverlay {...page} onBoxDrawn={(box) => drawn.push(box)} />
            </div>,
        );
        const overlay = component.getByTestId('stamp-box-overlay');
        await trackPointer(overlay);
        await interruptedDrag(browser, overlay, () =>
            overlay.evaluate((element) => element.releasePointerCapture(Number(element.dataset.pointer))),
        );

        expect(drawn).toEqual([]);
        await expect(overlay.getByTestId('stamp-box')).toHaveCount(0);
        await dragOver(browser, overlay, [40, 50], [140, 150]);
        expect(drawn).toEqual([{ x: 40, y: 50, width: 100, height: 100 }]);
    });

    test('shows the box the form holds', async ({ mount }) => {
        const component = await mount(
            <div style={frame}>
                <StampBoxOverlay {...page} box={{ x: 20, y: 30, width: 180, height: 60 }} onBoxDrawn={() => undefined} />
            </div>,
        );
        const overlay = (await component.getByTestId('stamp-box-overlay').boundingBox())!;
        const box = (await component.getByTestId('stamp-box').boundingBox())!;

        expect({ x: box.x - overlay.x, y: box.y - overlay.y, width: box.width, height: box.height }).toEqual({
            x: 20,
            y: 30,
            width: 180,
            height: 60,
        });
    });

    test('shows why drawing is blocked and takes no box', async ({ mount, page: browser }) => {
        const drawn: unknown[] = [];
        const component = await mount(
            <div style={frame}>
                <StampBoxOverlay {...page} blockedReason="This page sets a UserUnit." onBoxDrawn={(box) => drawn.push(box)} />
            </div>,
        );
        await expect(component.getByRole('status')).toHaveText('This page sets a UserUnit.');
        const bounds = (await component.getByTestId('stamp-box-overlay').boundingBox())!;
        await browser.mouse.move(bounds.x + 20, bounds.y + 100);
        await browser.mouse.down();
        await browser.mouse.move(bounds.x + 200, bounds.y + 200);
        await browser.mouse.up();

        expect(drawn).toEqual([]);
    });

    test('takes no box while locked and shows no notice', async ({ mount, page: browser }) => {
        const drawn: unknown[] = [];
        const component = await mount(
            <div style={frame}>
                <StampBoxOverlay {...page} locked onBoxDrawn={(box) => drawn.push(box)} />
            </div>,
        );
        await expect(component.getByRole('application', { name: /^Stamp placement/ })).toHaveAttribute('aria-disabled', 'true');
        const bounds = (await component.getByTestId('stamp-box-overlay').boundingBox())!;
        await browser.mouse.move(bounds.x + 20, bounds.y + 100);
        await browser.mouse.down();
        await browser.mouse.move(bounds.x + 200, bounds.y + 200);
        await browser.mouse.up();

        expect(drawn).toEqual([]);
        await expect(component.getByRole('status')).toHaveCount(0);
    });
});
