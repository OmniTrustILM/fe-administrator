import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useEffect, useState } from 'react';
import { openPdf } from 'utils/pdf/pdfDocument';

export interface OpenedPdf {
    pdf?: PDFDocumentProxy;
    failed: boolean;
}

const notOpened: OpenedPdf = { failed: false };

/** Opens PDF bytes for rendering. The pdf.js worker is released once other bytes replace them or the caller unmounts. */
export function usePdfDocument(bytes: Uint8Array | undefined): OpenedPdf {
    const [opened, setOpened] = useState<OpenedPdf>(notOpened);

    useEffect(() => {
        setOpened(notOpened);
        if (!bytes) return;
        let cancelled = false;
        // pdf.js moves the bytes it gets to its worker. It gets a copy, and the caller keeps the original for the request.
        const loadingTask = openPdf(bytes.slice());
        loadingTask.promise.then(
            (pdf) => !cancelled && setOpened({ pdf, failed: false }),
            () => !cancelled && setOpened({ failed: true }),
        );
        return () => {
            cancelled = true;
            void loadingTask.destroy();
        };
    }, [bytes]);

    return opened;
}
