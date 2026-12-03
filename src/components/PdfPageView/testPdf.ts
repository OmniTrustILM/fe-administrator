import {
    concatTransformationMatrix,
    degrees,
    drawObject,
    PDFDocument,
    PDFArray,
    PDFDict,
    PDFName,
    PDFNumber,
    type PDFPage,
    type PDFRef,
    PDFString,
    popGraphicsState,
    pushGraphicsState,
    rgb,
} from '@cantoo/pdf-lib';

export interface TestPage {
    size: [number, number];
    rotate?: number;
    cropBox?: [number, number, number, number];
    userUnit?: number;
    /** A red rectangle at `[x, y, width, height]` in PDF user space. */
    mark?: [number, number, number, number];
    /** A red JPEG 2000 image at `[x, y, width, height]` in PDF user space. */
    jpeg2000Mark?: [number, number, number, number];
    signatureFields?: TestSignatureField[];
}

/** A signature field with one widget. */
interface TestSignatureField {
    name: string;
    /** The widget at `[x, y, width, height]` in PDF user space. */
    area: [number, number, number, number];
    /** The partial name of a parent field. Fields naming the same parent share it. */
    parent?: string;
    /** Puts the widget on a layer the PDF hides by default. */
    onHiddenLayer?: boolean;
    signed?: boolean;
}

const printFlag = 4;

/** The one layer of the document, which its default configuration switches off. */
function hiddenLayerOf(document: PDFDocument): PDFRef {
    const { context, catalog } = document;
    const properties = catalog.lookupMaybe(PDFName.of('OCProperties'), PDFDict);
    if (properties) return properties.lookup(PDFName.of('OCGs'), PDFArray).get(0) as PDFRef;
    const layer = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('Hidden layer') }));
    catalog.set(PDFName.of('OCProperties'), context.obj({ OCGs: [layer], D: { OFF: [layer] } }));
    return layer;
}

function addSignatureField(
    document: PDFDocument,
    page: PDFPage,
    parents: Map<string, PDFRef>,
    { name, area, parent, onHiddenLayer, signed }: TestSignatureField,
) {
    const { context } = document;
    const [x, y, width, height] = area;
    const field = context.obj({
        Type: 'Annot',
        Subtype: 'Widget',
        FT: 'Sig',
        T: PDFString.of(name),
        Rect: [x, y, x + width, y + height],
        F: printFlag,
        P: page.ref,
    });
    if (onHiddenLayer) field.set(PDFName.of('OC'), hiddenLayerOf(document));
    if (signed) field.set(PDFName.of('V'), context.obj({ Type: 'Sig' }));
    const fieldRef = context.register(field);
    page.node.addAnnot(fieldRef);
    if (!parent) {
        document.getForm().acroForm.addField(fieldRef);
        return;
    }
    let parentRef = parents.get(parent);
    if (!parentRef) {
        parentRef = context.register(context.obj({ T: PDFString.of(parent), Kids: [] }));
        parents.set(parent, parentRef);
        document.getForm().acroForm.addField(parentRef);
    }
    context.lookup(parentRef, PDFDict).lookup(PDFName.of('Kids'), PDFArray).push(fieldRef);
    field.set(PDFName.of('Parent'), parentRef);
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
    const document = await PDFDocument.create();
    const parents = new Map<string, PDFRef>();
    for (const { size, rotate, cropBox, userUnit, mark, jpeg2000Mark, signatureFields = [] } of pages) {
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
        for (const field of signatureFields) addSignatureField(document, page, parents, field);
    }
    return new Uint8Array(await document.save());
}
