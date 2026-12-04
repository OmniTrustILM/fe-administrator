import { usePdfDocument } from 'components/_pages/sign-document/usePdfDocument';
import { useEffect, useState } from 'react';
import PdfPageView, { type RenderedPage } from './index';
import { type TestPage, testPdf } from './testPdf';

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
