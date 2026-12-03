import { PDFDict, PDFDocument, type PDFField, PDFName, PDFRef, PDFSignature } from '@cantoo/pdf-lib';
// The legacy build polyfills the newer built-ins the modern build calls, such as Map.prototype.getOrInsertComputed.
import { GlobalWorkerOptions, getDocument, type PDFDocumentLoadingTask, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import jbig2DecoderUrl from 'pdfjs-dist/wasm/jbig2.wasm?url';
import jpeg2000DecoderUrl from 'pdfjs-dist/wasm/openjpeg.wasm?url';
import type { PageFrame } from './pdfPlacement';

GlobalWorkerOptions.workerSrc = workerUrl;

const pdfHeader = '%PDF-';
const headerSearchLength = 1024;

/** Tells whether the bytes start like a PDF. The header may follow junk anywhere in the first kilobyte. */
export function isPdf(bytes: Uint8Array): boolean {
    return new TextDecoder('latin1').decode(bytes.subarray(0, headerSearchLength)).includes(pdfHeader);
}

const imageDecoderUrls: Readonly<Record<string, string>> = { 'jbig2.wasm': jbig2DecoderUrl, 'openjpeg.wasm': jpeg2000DecoderUrl };

/**
 * Hands the pdf.js worker its JBIG2 and JPEG 2000 decoders. The build names each file by its hash, so pdf.js cannot find them from a
 * directory URL.
 */
class BundledImageDecoders {
    async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
        const url = kind === 'wasmUrl' ? imageDecoderUrls[filename] : undefined;
        if (!url) throw new Error(`pdf.js asked for ${kind} ${filename}, which the page does not bundle`);
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Failed to load ${filename}: HTTP ${response.status}`);
        return new Uint8Array(await response.arrayBuffer());
    }
}

/** Opens a PDF with pdf.js, in a worker that lives until the returned task is destroyed. pdf.js takes ownership of the bytes. */
export function openPdf(bytes: Uint8Array): PDFDocumentLoadingTask {
    return getDocument({ data: bytes, BinaryDataFactory: BundledImageDecoders, verbosity: VerbosityLevel.ERRORS });
}

/** Reads each page's MediaBox and rotation with pdf-lib. pdf.js reports only the rendered view. */
export async function readPageFrames(bytes: Uint8Array): Promise<PageFrame[]> {
    const document = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    return document.getPages().map((page) => {
        const { x, y, width, height } = page.getMediaBox();
        return {
            mediaBox: [Math.min(x, x + width), Math.min(y, y + height), Math.max(x, x + width), Math.max(y, y + height)],
            rotate: page.getRotation().angle,
        };
    });
}

/**
 * Reads the widgets of the signed signature fields, by the object references pdf.js gives them. pdf.js drops a signature field's value,
 * and the two libraries decode some field names differently.
 */
export async function readSignedWidgetIds(bytes: Uint8Array): Promise<Set<string>> {
    const document = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const signedFields = document.getForm().getFields().filter(isSigned);
    return new Set(signedFields.flatMap(widgetRefsOf).map(pdfJsIdOf));
}

/** The key of a field's value, which holds the signature dictionary once the field is signed. */
const signatureValueKey = PDFName.of('V');

const isSigned = (field: PDFField) => field instanceof PDFSignature && field.acroField.dict.lookup(signatureValueKey) instanceof PDFDict;

/** A field's widgets are its kids, or the field itself when its dictionary is also its only widget. */
function widgetRefsOf(field: PDFField): PDFRef[] {
    const kids = field.acroField.Kids();
    if (!kids) return [field.ref];
    return kids.asArray().filter((kid): kid is PDFRef => kid instanceof PDFRef);
}

/** pdf.js leaves out a zero generation number. */
const pdfJsIdOf = ({ objectNumber, generationNumber }: PDFRef) => `${objectNumber}R${generationNumber === 0 ? '' : generationNumber}`;
