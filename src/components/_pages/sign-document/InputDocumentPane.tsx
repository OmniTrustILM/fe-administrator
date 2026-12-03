import PdfPageView, { type RenderedPage } from 'components/PdfPageView';
import SignatureFieldsOverlay, { type ShownSignatureWidget } from 'components/SignatureFieldsOverlay';
import StampBoxOverlay from 'components/StampBoxOverlay';
import { type ReactNode, useEffect, useState } from 'react';
import {
    type CoordinatePlacement,
    type CssRect,
    cssRectOf,
    cssRectOfPdfBox,
    isConvertible,
    type PageBoxes,
    placementOf,
    unconvertibleReason,
} from 'utils/pdf/pdfPlacement';
import type { PdfView } from './PageControls';
import type { ChosenDocument } from './signDocumentRequest';
import { usePageFrames } from './usePageFrames';
import { usePdfDocument } from './usePdfDocument';
import { useSignatureWidgets } from './useSignatureWidgets';
import { useSignedWidgetIds } from './useSignedWidgetIds';

type Props = {
    document: ChosenDocument;
    view: PdfView;
    onPageCount: (pageCount: number) => void;
    /** Controls shown above the page. */
    toolbar?: ReactNode;
    /** Whether the profile lets requests set the whole placement, which a drawn box fills. */
    drawingAllowed: boolean;
    /** Whether the drawn box and the chosen field stay as they are, as they do while the document is being signed. */
    placementLocked: boolean;
    /** The placement the form holds, shown on its page. */
    placement?: CoordinatePlacement;
    onPlacementDrawn: (placement: CoordinatePlacement) => void;
    /** Whether the profile lets requests name the signature field. A click on a field then fills it. */
    fieldChoosingAllowed: boolean;
    /** The signature field the form names, shown as chosen. */
    chosenFieldName?: string;
    onFieldChosen: (fieldName: string) => void;
    /** Whether the request draws the signature on the page. Otherwise the connector signs into a new, invisible field. */
    visibleSignatureDrawn: boolean;
};

/** A widget outside the CropBox has nothing to show on the rendered page. */
const overlaps = (rect: CssRect, page: { width: number; height: number }) =>
    rect.x < page.width && rect.y < page.height && rect.x + rect.width > 0 && rect.y + rect.height > 0;

/**
 * The chosen PDF at the shared view, where a drawn box fills the placement and a click on an unsigned signature field chooses it, as the
 * profile allows. It renders what sits above the page and the page itself as two siblings, so a grid can start the page level with the
 * signed preview.
 */
export default function InputDocumentPane({
    document,
    view,
    onPageCount,
    toolbar,
    drawingAllowed,
    placementLocked,
    placement,
    onPlacementDrawn,
    fieldChoosingAllowed,
    chosenFieldName,
    onFieldChosen,
    visibleSignatureDrawn,
}: Readonly<Props>) {
    const { pdf, failed } = usePdfDocument(document.bytes);
    const pageFrames = usePageFrames(drawingAllowed ? document.bytes : undefined);
    const [rendered, setRendered] = useState<RenderedPage & PdfView>();
    const signatureWidgets = useSignatureWidgets(pdf, view.pageNumber);
    const signedWidgetIds = useSignedWidgetIds(document.bytes);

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
    const shownWidgets: ShownSignatureWidget[] = renderedPage
        ? signatureWidgets
              .map((widget) => ({
                  fieldName: widget.fieldName,
                  rect: cssRectOfPdfBox(widget.box, renderedPage.transform),
                  signed: signedWidgetIds.status === 'read' && signedWidgetIds.ids.has(widget.id),
              }))
              .filter(({ rect }) => overlaps(rect, renderedPage))
        : [];
    const fields = (
        <SignatureFieldsOverlay
            widgets={shownWidgets}
            chosenFieldName={chosenFieldName}
            onChoose={fieldChoosingAllowed ? onFieldChosen : undefined}
            locked={placementLocked || signedWidgetIds.status === 'reading'}
        />
    );

    return (
        <>
            <div className="space-y-2 pb-3">
                {toolbar}
                {!drawingAllowed && (
                    <p className="text-xs text-content-subtle">
                        This profile does not let requests set the whole stamp placement, so drawing a box is off.
                    </p>
                )}
                {!fieldChoosingAllowed && shownWidgets.length > 0 && (
                    <p className="text-xs text-content-subtle">
                        This profile does not let requests name the signature field, so choosing a field is off.
                    </p>
                )}
                {!visibleSignatureDrawn && (drawingAllowed || fieldChoosingAllowed) && (
                    <p className="text-xs text-content-subtle">
                        Visible signature is off, so the signature goes into a new, invisible field and the placement has no effect.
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
                    {drawingAllowed && renderedPage && (pageFrames.status === 'read' || pageFrames.status === 'unreadable') ? (
                        <StampBoxOverlay
                            key={`${view.pageNumber}@${view.scale}`}
                            width={renderedPage.width}
                            height={renderedPage.height}
                            box={shownBox}
                            blockedReason={unconvertible}
                            locked={placementLocked}
                            onBoxDrawn={(rect) =>
                                isConvertible(boxes) && onPlacementDrawn(placementOf(rect, view.scale, view.pageNumber, boxes))
                            }
                        >
                            {fields}
                        </StampBoxOverlay>
                    ) : (
                        fields
                    )}
                </PdfPageView>
            </div>
        </>
    );
}
