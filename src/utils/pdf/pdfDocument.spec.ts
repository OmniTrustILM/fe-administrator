import { describe, expect, test } from 'vitest';
import { degrees, PDFDocument, PDFName, PDFNumber } from '@cantoo/pdf-lib';
import { isPdf, readPageFrames } from './pdfDocument';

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
