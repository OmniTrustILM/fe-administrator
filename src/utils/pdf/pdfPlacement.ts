/** A PDF rectangle in user-space points, normalized to `[left, bottom, right, top]`. */
export type PdfBox = [number, number, number, number];

/** A page as the PDF file states it, read apart from rendering. pdf.js renders only quarter-turn rotations. */
export interface PageFrame {
    /** The page's MediaBox, which the connector measures the stamp from. */
    mediaBox: PdfBox;
    /** Clockwise page rotation in degrees, inherited from the page tree when the page sets none. */
    rotate: number;
}

/** What the conversion needs to know about one page: its frame, and the area and unit pdf.js renders it with. */
export interface PageBoxes extends PageFrame {
    /** The area pdf.js renders: the CropBox clipped to the MediaBox. */
    view: PdfBox;
    userUnit: number;
}

declare const convertible: unique symbol;

/** Page boxes that passed `isConvertible`: a quarter-turn rotation and a UserUnit of 1. */
export type ConvertibleBoxes = PageBoxes & { readonly [convertible]: true };

/** A box in CSS pixels, measured from the top-left corner of the rendered page. */
export interface CssRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** An affine matrix `[a, b, c, d, e, f]`, as pdf.js gives a viewport's transform. */
export type ViewportTransform = [number, number, number, number, number, number];

export interface Point {
    x: number;
    y: number;
}

/** A stamp placement in the connector's coordinate mode: PDF points from the top-left corner of the upright MediaBox. */
export interface CoordinatePlacement {
    page: number;
    originX: number;
    originY: number;
    width: number;
    height: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Float noise to absorb. A far edge computed as 179.99999999 still rounds down to 180. */
const floatNoise = 1e-6;
const toTenth = (value: number) => Math.round(value * 10) / 10;
const nearEdgeWithinPage = (value: number) => Math.max(Math.ceil(value * 10 - floatNoise) / 10, 0);
const farEdgeWithinPage = (value: number) => Math.floor(value * 10 + floatNoise) / 10;

const quarterTurns = (rotate: number) => (((rotate / 90) % 4) + 4) % 4;

/**
 * How far the top-left corner of the rendered page sits from the top-left corner of the upright MediaBox, in points. The rendered page is
 * the CropBox, and each quarter turn brings a different pair of its margins to the left and the top.
 */
function viewOffset({ mediaBox, view, rotate }: PageBoxes): { left: number; top: number } {
    const [mediaLeft, mediaBottom, mediaRight, mediaTop] = mediaBox;
    const [viewLeft, viewBottom, viewRight, viewTop] = view;
    const margins = {
        left: viewLeft - mediaLeft,
        bottom: viewBottom - mediaBottom,
        right: mediaRight - viewRight,
        top: mediaTop - viewTop,
    };
    switch (quarterTurns(rotate)) {
        case 1:
            return { left: margins.bottom, top: margins.left };
        case 2:
            return { left: margins.right, top: margins.bottom };
        case 3:
            return { left: margins.top, top: margins.right };
        default:
            return { left: margins.left, top: margins.top };
    }
}

/** Smallest box side, in CSS pixels, that counts as drawn rather than clicked. */
export const minimumStampSide = 8;

/** The box between two pointer positions, whichever way the drag went, kept on the page. */
export function boxBetween(start: Point, end: Point, page: { width: number; height: number }): CssRect {
    const onPage = ({ x, y }: Point) => ({ x: clamp(x, 0, page.width), y: clamp(y, 0, page.height) });
    return rectSpanning([onPage(start), onPage(end)]);
}

function rectSpanning(points: Point[]): CssRect {
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function isDrawnBox(rect: CssRect): boolean {
    return rect.width >= minimumStampSide && rect.height >= minimumStampSide;
}

/** Why a box drawn on this page cannot be converted, or nothing when it can. */
export function unconvertibleReason(boxes: PageBoxes | undefined): string | undefined {
    if (!boxes) return 'The MediaBox of this page cannot be read, so a drawn box cannot be measured the way the connector measures it.';
    if (boxes.userUnit !== 1) return 'This page sets a UserUnit, which scales its points, so a drawn box cannot be measured in points.';
    if (boxes.rotate % 90 !== 0) return 'This page is rotated by other than a quarter turn, so a drawn box cannot be measured upright.';
    return undefined;
}

export function isConvertible(boxes: PageBoxes | undefined): boxes is ConvertibleBoxes {
    return unconvertibleReason(boxes) === undefined;
}

/** The placement of a box drawn on a page rendered at `scale` CSS pixels per point. */
export function placementOf(rect: CssRect, scale: number, page: number, boxes: ConvertibleBoxes): CoordinatePlacement {
    const offset = viewOffset(boxes);
    const originX = nearEdgeWithinPage(offset.left + rect.x / scale);
    const originY = nearEdgeWithinPage(offset.top + rect.y / scale);
    const farX = farEdgeWithinPage(offset.left + (rect.x + rect.width) / scale);
    const farY = farEdgeWithinPage(offset.top + (rect.y + rect.height) / scale);
    return { page, originX, originY, width: toTenth(farX - originX), height: toTenth(farY - originY) };
}

/** Where a placement shows on a page rendered at `scale` CSS pixels per point. */
export function cssRectOf(placement: CoordinatePlacement, scale: number, boxes: ConvertibleBoxes): CssRect {
    const offset = viewOffset(boxes);
    return {
        x: (placement.originX - offset.left) * scale,
        y: (placement.originY - offset.top) * scale,
        width: placement.width * scale,
        height: placement.height * scale,
    };
}

/**
 * Where a rectangle in PDF user space shows on a page that pdf.js draws with `transform`. The matrix carries the page's rotation and
 * UserUnit, which makes this hold on every page pdf.js draws.
 */
export function cssRectOfPdfBox([left, bottom, right, top]: PdfBox, [a, b, c, d, e, f]: ViewportTransform): CssRect {
    const corners: Point[] = [
        [left, bottom],
        [left, top],
        [right, bottom],
        [right, top],
    ].map(([x, y]) => ({ x: a * x + c * y + e, y: b * x + d * y + f }));
    return rectSpanning(corners);
}
