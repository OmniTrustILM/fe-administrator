import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { AnnotationType } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PdfBox } from './pdfPlacement';

/** A signature field's widget on a page. A field with several widgets has several of them under one `fieldName`. */
export interface SignatureWidget {
    /** The widget's object reference as pdf.js writes it, such as `12R`. */
    id: string;
    /** The field's fully qualified name, which the connector finds the field by. */
    fieldName: string;
    box: PdfBox;
}

/** The layers of a PDF, which show or hide what they hold as the page is drawn. */
export type PdfLayers = Pick<Awaited<ReturnType<PDFDocumentProxy['getOptionalContentConfig']>>, 'isVisible'>;

/** Reads the signature widgets a page shows, leaving out hidden ones, unnamed ones, those on a hidden layer and those without area. */
export async function readSignatureWidgets(page: Pick<PDFPageProxy, 'getAnnotations'>, layers?: PdfLayers): Promise<SignatureWidget[]> {
    const annotations: Annotation[] = await page.getAnnotations();
    return annotations
        .filter(isShownSignatureWidget)
        .filter(({ oc }) => oc === undefined || layers?.isVisible(oc) !== false)
        .map(({ id, fieldName, rect }) => ({ id, fieldName, box: rect }));
}

/** pdf.js normalizes `rect` to `[left, bottom, right, top]`. */
interface Annotation {
    annotationType: number;
    id: string;
    fieldType?: string;
    fieldName?: string;
    rect: PdfBox;
    hidden?: boolean;
    /** The layer the widget belongs to. */
    oc?: unknown;
}

type SignatureWidgetAnnotation = Annotation & { fieldName: string };

const signatureFieldType = 'Sig';

function isShownSignatureWidget(annotation: Annotation): annotation is SignatureWidgetAnnotation {
    const {
        annotationType,
        fieldType,
        fieldName,
        rect: [left, bottom, right, top],
        hidden,
    } = annotation;
    const isSignatureWidget = annotationType === AnnotationType.WIDGET && fieldType === signatureFieldType && !!fieldName;
    return isSignatureWidget && !hidden && right > left && top > bottom;
}
