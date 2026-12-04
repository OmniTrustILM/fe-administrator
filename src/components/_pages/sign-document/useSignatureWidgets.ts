import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useEffect, useState } from 'react';
import { readSignatureWidgets, type SignatureWidget } from 'utils/pdf/signatureFields';

export type PdfPageSource = Pick<PDFDocumentProxy, 'getPage' | 'getOptionalContentConfig'>;

const noWidgets: SignatureWidget[] = [];

/** Reads the signature widgets of one page of an opened PDF, and none until they are read. */
export function useSignatureWidgets(pdf: PdfPageSource | undefined, pageNumber: number): SignatureWidget[] {
    const [read, setRead] = useState<{ pdf: PdfPageSource; pageNumber: number; widgets: SignatureWidget[] }>();

    useEffect(() => {
        if (!pdf) return;
        let cancelled = false;
        Promise.all([pdf.getPage(pageNumber), pdf.getOptionalContentConfig()])
            .then(([page, layers]) => readSignatureWidgets(page, layers))
            .then(
                (widgets) => !cancelled && setRead({ pdf, pageNumber, widgets }),
                () => !cancelled && setRead({ pdf, pageNumber, widgets: noWidgets }),
            );
        return () => {
            cancelled = true;
        };
    }, [pdf, pageNumber]);

    return pdf && read?.pdf === pdf && read.pageNumber === pageNumber ? read.widgets : noWidgets;
}
