import PdfPageView, { type RenderedPage } from 'components/PdfPageView';
import StampBoxOverlay from 'components/StampBoxOverlay';
import { type ReactNode, useEffect, useState } from 'react';
import {
    type CoordinatePlacement,
    cssRectOf,
    isConvertible,
    type PageBoxes,
    placementOf,
    unconvertibleReason,
} from 'utils/pdf/pdfPlacement';
import type { PdfView } from './PageControls';
import type { ChosenDocument } from './signDocumentRequest';
import { usePageFrames } from './usePageFrames';
import { usePdfDocument } from './usePdfDocument';

type Props = {
    document: ChosenDocument;
    view: PdfView;
    onPageCount: (pageCount: number) => void;
    /** Controls shown above the page. */
    toolbar?: ReactNode;
    /** Whether the profile lets requests set the whole placement, which a drawn box fills. */
    drawingAllowed: boolean;
    /** Whether the box stays as it is, as it does while the document is being signed. */
    drawingLocked: boolean;
    /** The placement the form holds, shown on its page. */
    placement?: CoordinatePlacement;
    onPlacementDrawn: (placement: CoordinatePlacement) => void;
};

/**
 * The chosen PDF at the shared view, with a box drawn on its page filling the placement. It renders what sits above the page and the
 * page itself as two siblings, so a grid can start the page level with the signed preview.
 */
export default function InputDocumentPane({
    document,
    view,
    onPageCount,
    toolbar,
    drawingAllowed,
    drawingLocked,
    placement,
    onPlacementDrawn,
}: Readonly<Props>) {
    const { pdf, failed } = usePdfDocument(document.bytes);
    const pageFrames = usePageFrames(drawingAllowed ? document.bytes : undefined);
    const [rendered, setRendered] = useState<RenderedPage & PdfView>();

    useEffect(() => {
        if (pdf) onPageCount(pdf.numPages);
    }, [pdf, onPageCount]);

    if (failed) return <p className="text-sm text-danger">This PDF cannot be opened.</p>;
    if (!pdf) return <p className="text-sm text-content-subtle">Opening the PDF…</p>;

    const renderedPage = rendered?.pageNumber === view.pageNumber && rendered.scale === view.scale ? rendered : undefined;
    const frame = pageFrames.status === 'read' ? pageFrames.frames[view.pageNumber - 1] : undefined;
    const boxes: PageBoxes | undefined = renderedPage && frame && { ...frame, view: renderedPage.view, userUnit: renderedPage.userUnit };
    const unconvertible = unconvertibleReason(boxes);
    const shownBox = isConvertible(boxes) && placement?.page === view.pageNumber ? cssRectOf(placement, view.scale, boxes) : undefined;

    return (
        <>
            <div className="space-y-2 pb-3">
                {toolbar}
                {!drawingAllowed && (
                    <p className="text-xs text-content-subtle">
                        This profile does not let requests set the whole stamp placement, so drawing a box is off.
                    </p>
                )}
            </div>
            <div className="overflow-auto">
                <PdfPageView
                    pdf={pdf}
                    pageNumber={view.pageNumber}
                    scale={view.scale}
                    onRendered={(page) => setRendered({ ...page, ...view })}
                >
                    {drawingAllowed && renderedPage && (pageFrames.status === 'read' || pageFrames.status === 'unreadable') && (
                        <StampBoxOverlay
                            key={`${view.pageNumber}@${view.scale}`}
                            width={renderedPage.width}
                            height={renderedPage.height}
                            box={shownBox}
                            blockedReason={unconvertible}
                            locked={drawingLocked}
                            onBoxDrawn={(rect) =>
                                isConvertible(boxes) && onPlacementDrawn(placementOf(rect, view.scale, view.pageNumber, boxes))
                            }
                        />
                    )}
                </PdfPageView>
            </div>
        </>
    );
}
