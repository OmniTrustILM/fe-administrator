import { PDFDocument } from '@cantoo/pdf-lib';
import { usePdfDocument } from 'components/_pages/sign-document/usePdfDocument';
import { useEffect, useState } from 'react';
import PdfPageView, { type RenderedPage } from './index';

export interface TestPage {
    size: [number, number];
    rotate?: number;
    cropBox?: [number, number, number, number];
    userUnit?: number;
    /** A red rectangle at `[x, y, width, height]` in PDF user space. */
    mark?: [number, number, number, number];
    /** A red JPEG 2000 image at `[x, y, width, height]` in PDF user space. */
    jpeg2000Mark?: [number, number, number, number];
}

/** An 8×8 solid red JPEG 2000 codestream, made with OpenJPEG. */
const redJpeg2000 = Uint8Array.from(
    atob(
        '/0//UQAvAAAAAAAIAAAACAAAAAAAAAAAAAAACAAAAAgAAAAAAAAAAAADBwEBBwEBBwEB/1IADAAAAAEBAAQEAAH/XAAEQED/ZAAlAAFDcmVhdGVkIGJ5IE9wZW5KUEVHIHZlcnNpb24gMi41LjT/kAAKAAAAAAAoAAH/k8+0OBFQVKNuUoQAAAABhIR/gN+AKBQAXK+H/9k=',
    ),
    (character) => character.charCodeAt(0),
);

/** Builds a PDF of the given pages in the browser. A test then controls each page's boxes and rotation. */
export async function testPdf(pages: TestPage[]): Promise<Uint8Array<ArrayBuffer>> {
    const { concatTransformationMatrix, degrees, drawObject, PDFName, PDFNumber, popGraphicsState, pushGraphicsState, rgb } = await import(
        '@cantoo/pdf-lib'
    );
    const document = await PDFDocument.create();
    for (const { size, rotate, cropBox, userUnit, mark, jpeg2000Mark } of pages) {
        const page = document.addPage(size);
        if (rotate) page.setRotation(degrees(rotate));
        if (cropBox) page.setCropBox(cropBox[0], cropBox[1], cropBox[2] - cropBox[0], cropBox[3] - cropBox[1]);
        if (userUnit) page.node.set(PDFName.of('UserUnit'), PDFNumber.of(userUnit));
        if (mark) page.drawRectangle({ x: mark[0], y: mark[1], width: mark[2], height: mark[3], color: rgb(1, 0, 0) });
        if (jpeg2000Mark) {
            const [x, y, width, height] = jpeg2000Mark;
            const image = document.context.register(
                document.context.stream(redJpeg2000, { Type: 'XObject', Subtype: 'Image', Width: 8, Height: 8, Filter: 'JPXDecode' }),
            );
            const name = page.node.newXObject('Jpeg2000Mark', image);
            page.pushOperators(
                pushGraphicsState(),
                concatTransformationMatrix(width, 0, 0, height, x, y),
                drawObject(name),
                popGraphicsState(),
            );
        }
    }
    return new Uint8Array(await document.save());
}

type Props = { pages: TestPage[]; pageNumber?: number; scale: number };

/** Renders one page of a generated PDF and prints what the page reported. */
export default function PdfPageViewTestWrapper({ pages, pageNumber = 1, scale }: Readonly<Props>) {
    const [bytes, setBytes] = useState<Uint8Array>();
    const [rendered, setRendered] = useState<RenderedPage>();
    useEffect(() => {
        void testPdf(pages).then(setBytes);
    }, [pages]);
    const { pdf } = usePdfDocument(bytes);
    return (
        <div>
            {pdf && <PdfPageView pdf={pdf} pageNumber={pageNumber} scale={scale} onRendered={setRendered} />}
            <pre data-testid="rendered">{rendered ? JSON.stringify(rendered) : ''}</pre>
        </div>
    );
}
