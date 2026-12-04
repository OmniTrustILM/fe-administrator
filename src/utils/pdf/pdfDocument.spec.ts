import { describe, expect, test } from 'vitest';
import { degrees, PDFDocument, PDFName, PDFNull, PDFNumber } from '@cantoo/pdf-lib';
import { testPdf } from 'components/PdfPageView/testPdf';
import { isPdf, readPageFrames, readSignedWidgetIds } from './pdfDocument';

const ascii = (text: string) => new TextEncoder().encode(text);

describe('isPdf', () => {
    test('recognizes a PDF header', () => {
        expect(isPdf(ascii('%PDF-1.7\n'))).toBe(true);
    });

    test('recognizes a header behind leading junk within the first kilobyte', () => {
        expect(isPdf(ascii(`${' '.repeat(1000)}%PDF-1.4`))).toBe(true);
    });

    test('rejects other content', () => {
        expect(isPdf(ascii('MRTD data group'))).toBe(false);
    });
});

describe('readPageFrames', () => {
    test('reads each page MediaBox as left, bottom, right and top', async () => {
        const document = await PDFDocument.create();
        document.addPage([595, 842]);
        const shifted = document.addPage([600, 800]);
        shifted.setMediaBox(-10, -20, 600, 800);
        expect((await readPageFrames(await document.save())).map((frame) => frame.mediaBox)).toEqual([
            [0, 0, 595, 842],
            [-10, -20, 590, 780],
        ]);
    });

    test('reads the rotation as the file states it, even one pdf.js ignores', async () => {
        const document = await PDFDocument.create();
        document.addPage([595, 842]).setRotation(degrees(270));
        document.addPage([595, 842]).node.set(PDFName.of('Rotate'), PDFNumber.of(45));
        expect((await readPageFrames(await document.save())).map((frame) => frame.rotate)).toEqual([270, 45]);
    });

    test('rejects bytes that are not a PDF', async () => {
        await expect(readPageFrames(ascii('not a pdf'))).rejects.toThrow();
    });
});

/** The ids pdf.js gives the widgets of the named fields, each field being its own widget. */
async function widgetIdsOf(bytes: Uint8Array, fieldNames: string[]): Promise<Set<string>> {
    const form = (await PDFDocument.load(bytes)).getForm();
    return new Set(fieldNames.map((name) => `${form.getField(name).ref.objectNumber}R`));
}

describe('readSignedWidgetIds', () => {
    test('reads the widgets of the signature fields that hold a signature, under a parent field too', async () => {
        const bytes = await testPdf([
            {
                size: [595, 842],
                signatureFields: [
                    { name: 'Provider', area: [50, 60, 200, 60], signed: true },
                    { name: 'Customer', area: [300, 60, 200, 60] },
                    { name: 'Witness', area: [50, 160, 200, 60], parent: 'Parties', signed: true },
                ],
            },
        ]);
        expect(await readSignedWidgetIds(bytes)).toEqual(await widgetIdsOf(bytes, ['Provider', 'Parties.Witness']));
    });

    test('takes a signature value that resolves to null as empty', async () => {
        const document = await PDFDocument.load(
            await testPdf([{ size: [595, 842], signatureFields: [{ name: 'Provider', area: [50, 60, 200, 60] }] }]),
        );
        document.getForm().getField('Provider').acroField.dict.set(PDFName.of('V'), document.context.register(PDFNull));
        expect(await readSignedWidgetIds(await document.save())).toEqual(new Set());
    });

    test('reads none in a PDF without a form', async () => {
        expect(await readSignedWidgetIds(await testPdf([{ size: [595, 842] }]))).toEqual(new Set());
    });
});
