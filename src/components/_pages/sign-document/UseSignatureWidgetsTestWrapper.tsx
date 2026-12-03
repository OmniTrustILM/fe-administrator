import { AnnotationType } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { useMemo, useRef, useState } from 'react';
import { type PdfPageSource, useSignatureWidgets } from './useSignatureWidgets';

const pageWithOneField = (pageNumber: number) => ({
    getAnnotations: () =>
        Promise.resolve([
            {
                id: `${pageNumber}R`,
                annotationType: AnnotationType.WIDGET,
                fieldType: 'Sig',
                fieldName: `Page${pageNumber}Signature`,
                rect: [0, 0, 100, 50],
            },
        ]),
});

/** The widgets the hook reads for the page shown, over a PDF whose page reads finish when a button says so. */
export default function UseSignatureWidgetsTestWrapper() {
    const [pageNumber, setPageNumber] = useState(1);
    const finishReads = useRef(new Map<number, () => void>());
    const pdf = useMemo(
        () =>
            ({
                getPage: (requested: number) =>
                    new Promise((resolve) => finishReads.current.set(requested, () => resolve(pageWithOneField(requested)))),
                getOptionalContentConfig: () => Promise.resolve({ isVisible: () => true }),
            }) as unknown as PdfPageSource,
        [],
    );
    const widgets = useSignatureWidgets(pdf, pageNumber);
    return (
        <div>
            <button type="button" onClick={() => setPageNumber(2)}>
                Show page 2
            </button>
            {[1, 2].map((page) => (
                <button key={page} type="button" onClick={() => finishReads.current.get(page)?.()}>
                    Finish reading page {page}
                </button>
            ))}
            <pre data-testid="widgets">{widgets.map((widget) => widget.fieldName).join(',')}</pre>
        </div>
    );
}
