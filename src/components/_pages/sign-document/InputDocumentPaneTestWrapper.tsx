import { type TestPage, testPdf } from 'components/PdfPageView/PdfPageViewTestWrapper';
import { useEffect, useState } from 'react';
import type { CoordinatePlacement } from 'utils/pdf/pdfPlacement';
import InputDocumentPane from './InputDocumentPane';
import type { ZoomStep } from './PageControls';
import type { ChosenDocument } from './signDocumentRequest';

type Props = {
    pages: TestPage[];
    pageNumber?: number;
    scale?: ZoomStep;
    drawingAllowed?: boolean;
    drawingLocked?: boolean;
    heldPlacement?: CoordinatePlacement;
};

/** The input pane over a generated PDF, printing the placement a drawn box fills and the page count it reports. */
export default function InputDocumentPaneTestWrapper({
    pages,
    pageNumber = 1,
    scale = 1,
    drawingAllowed = true,
    drawingLocked = false,
    heldPlacement,
}: Readonly<Props>) {
    const [document, setDocument] = useState<ChosenDocument>();
    const [placement, setPlacement] = useState(heldPlacement);
    const [pageCount, setPageCount] = useState(0);
    useEffect(() => {
        void testPdf(pages).then((bytes) => setDocument({ name: 'test.pdf', bytes }));
    }, [pages]);
    if (!document) return null;
    return (
        <div>
            <InputDocumentPane
                document={document}
                view={{ pageNumber, scale }}
                onPageCount={setPageCount}
                drawingAllowed={drawingAllowed}
                drawingLocked={drawingLocked}
                placement={placement}
                onPlacementDrawn={setPlacement}
            />
            <pre data-testid="placement">{placement ? JSON.stringify(placement) : ''}</pre>
            <pre data-testid="page-count">{pageCount}</pre>
        </div>
    );
}
