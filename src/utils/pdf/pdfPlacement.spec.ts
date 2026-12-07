import { describe, expect, test } from 'vitest';
import {
    boxBetween,
    type ConvertibleBoxes,
    type CoordinatePlacement,
    cssRectOf,
    cssRectOfPdfBox,
    isConvertible,
    isDrawnBox,
    minimumStampSide,
    type PageBoxes,
    placementOf,
    unconvertibleReason,
} from './pdfPlacement';

const convertible = (boxes: PageBoxes): ConvertibleBoxes => {
    if (!isConvertible(boxes)) throw new Error(unconvertibleReason(boxes));
    return boxes;
};

const a4 = convertible({ mediaBox: [0, 0, 595, 842], view: [0, 0, 595, 842], rotate: 0, userUnit: 1 });

/** A page whose CropBox leaves a different margin on each side of the MediaBox: 10 left, 20 bottom, 20 right, 30 top. */
const cropped = (rotate: number) => convertible({ mediaBox: [0, 0, 600, 800], view: [10, 20, 580, 770], rotate, userUnit: 1 });

describe('boxBetween', () => {
    test('spans the two points whichever way the drag went', () => {
        expect(boxBetween({ x: 200, y: 90 }, { x: 20, y: 30 }, { width: 595, height: 842 })).toEqual({
            x: 20,
            y: 30,
            width: 180,
            height: 60,
        });
    });

    test('keeps the box on the page', () => {
        expect(boxBetween({ x: -15, y: 800 }, { x: 100, y: 900 }, { width: 595, height: 842 })).toEqual({
            x: 0,
            y: 800,
            width: 100,
            height: 42,
        });
    });
});

describe('isDrawnBox', () => {
    test('takes a box at the minimum side as drawn', () => {
        expect(isDrawnBox({ x: 0, y: 0, width: minimumStampSide, height: minimumStampSide })).toBe(true);
    });

    test('takes a box with a shorter side as a click', () => {
        expect(isDrawnBox({ x: 0, y: 0, width: 100, height: minimumStampSide - 1 })).toBe(false);
    });
});

describe('unconvertibleReason', () => {
    test('allows an upright page', () => {
        expect(unconvertibleReason(a4)).toBeUndefined();
    });

    test('allows each quarter turn', () => {
        for (const rotate of [90, 180, 270]) expect(unconvertibleReason({ ...a4, rotate })).toBeUndefined();
    });

    test('blocks a page whose MediaBox could not be read', () => {
        expect(unconvertibleReason(undefined)).toMatch(/MediaBox/);
    });

    test('blocks a page that scales its user space', () => {
        expect(unconvertibleReason({ ...a4, userUnit: 2 })).toMatch(/UserUnit/);
    });

    test('blocks a rotation other than a quarter turn', () => {
        expect(unconvertibleReason({ ...a4, rotate: 45 })).toMatch(/rotat/);
    });
});

describe('placementOf', () => {
    test('measures a box on an upright page from its top-left corner', () => {
        expect(placementOf({ x: 20, y: 30, width: 180, height: 60 }, 1, 1, a4)).toEqual({
            page: 1,
            originX: 20,
            originY: 30,
            width: 180,
            height: 60,
        });
    });

    test('measures a box on a page turned a quarter as the page shows upright, as the connector does', () => {
        // The connector's own fixture: on this page, left 20, top 30 and 180 by 60 points sign the widget [30, 20, 90, 200].
        const turned = convertible({ ...a4, rotate: 90 });
        expect(placementOf({ x: 20, y: 30, width: 180, height: 60 }, 1, 2, turned)).toEqual({
            page: 2,
            originX: 20,
            originY: 30,
            width: 180,
            height: 60,
        });
    });

    test('divides by the zoom', () => {
        expect(placementOf({ x: 40, y: 60, width: 360, height: 120 }, 2, 1, a4)).toEqual({
            page: 1,
            originX: 20,
            originY: 30,
            width: 180,
            height: 60,
        });
    });

    test.each([
        [0, 10, 30],
        [90, 20, 10],
        [180, 20, 20],
        [270, 30, 20],
    ])('adds the CropBox margins that sit left and above on a page rotated %i degrees', (rotate, left, top) => {
        expect(placementOf({ x: 0, y: 0, width: 100, height: 50 }, 1, 1, cropped(rotate))).toEqual({
            page: 1,
            originX: left,
            originY: top,
            width: 100,
            height: 50,
        });
    });

    test('rounds the near edges up and the far edges down to a tenth of a point, keeping the stamp on the page', () => {
        expect(placementOf({ x: 10.04, y: 0, width: 100.07, height: 50.09 }, 1, 1, a4)).toEqual({
            page: 1,
            originX: 10.1,
            originY: 0,
            width: 100,
            height: 50,
        });
    });

    test('keeps a box drawn flush with the left and top CropBox edges inside them', () => {
        const croppedOffGrid = convertible({ ...a4, view: [10.04, 0, 585, 831.96] });
        expect(placementOf({ x: 0, y: 0, width: 100, height: 50 }, 1, 1, croppedOffGrid)).toMatchObject({ originX: 10.1, originY: 10.1 });
    });

    test('keeps a far edge that float arithmetic puts a hair short of a tenth', () => {
        expect(placementOf({ x: 0, y: 0, width: 0.3 * 3, height: 54 }, 3, 1, a4)).toMatchObject({ width: 0.3, height: 18 });
    });
});

describe('cssRectOf', () => {
    const placement: CoordinatePlacement = { page: 1, originX: 40, originY: 50, width: 100, height: 60 };

    test.each([0, 90, 180, 270])('shows a placement where drawing it would put it on a page rotated %i degrees', (rotate) => {
        const boxes = cropped(rotate);
        const rect = cssRectOf(placement, 1.5, boxes);
        expect(placementOf(rect, 1.5, 1, boxes)).toEqual(placement);
    });

    test('multiplies by the zoom', () => {
        expect(cssRectOf(placement, 2, a4)).toEqual({ x: 80, y: 100, width: 200, height: 120 });
    });
});

describe('cssRectOfPdfBox', () => {
    test('flips the y axis of an upright page at the zoom', () => {
        expect(cssRectOfPdfBox([100, 700, 300, 760], [2, 0, 0, -2, 0, 1684])).toEqual({ x: 200, y: 164, width: 400, height: 120 });
    });

    test('turns a box with a page rotated a quarter, measuring it from the corner pdf.js draws first', () => {
        // pdf.js draws a [10, 20, 180, 290] CropBox turned a quarter clockwise with this matrix.
        expect(cssRectOfPdfBox([30, 40, 80, 140], [0, 1, 1, 0, -20, -10])).toEqual({ x: 20, y: 20, width: 100, height: 50 });
    });
});
