import { type TestPage, testPdf } from 'components/PdfPageView/testPdf';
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
    placementLocked?: boolean;
    heldPlacement?: CoordinatePlacement;
    fieldChoosingAllowed?: boolean;
    visibleSignatureDrawn?: boolean;
};

/**
 * The input pane over a generated PDF, printing the placement a drawn box fills, the field a click chooses and the page count it
 * reports.
 */
export default function InputDocumentPaneTestWrapper({
    pages,
    pageNumber = 1,
    scale = 1,
    drawingAllowed = true,
    placementLocked = false,
    heldPlacement,
    fieldChoosingAllowed = true,
    visibleSignatureDrawn = true,
}: Readonly<Props>) {
    const [document, setDocument] = useState<ChosenDocument>();
    const [placement, setPlacement] = useState(heldPlacement);
    const [chosenFieldName, setChosenFieldName] = useState<string>();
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
                placementLocked={placementLocked}
                placement={placement}
                onPlacementDrawn={setPlacement}
                chosenFieldName={chosenFieldName}
                fieldChoosingAllowed={fieldChoosingAllowed}
                onFieldChosen={setChosenFieldName}
                visibleSignatureDrawn={visibleSignatureDrawn}
            />
            <pre data-testid="placement">{placement ? JSON.stringify(placement) : ''}</pre>
            <pre data-testid="page-count">{pageCount}</pre>
            <pre data-testid="chosen-field">{chosenFieldName ?? ''}</pre>
        </div>
    );
}
