import Button from 'components/Button';

const zoomSteps = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

/** A zoom the controls offer, in CSS pixels per PDF point. */
export type ZoomStep = (typeof zoomSteps)[number];

/** The page and zoom both PDF views share. A stamp in the signed preview then lines up with the box drawn on the input. */
export interface PdfView {
    pageNumber: number;
    scale: ZoomStep;
}

type Props = {
    view: PdfView;
    pageCount: number;
    onChange: (view: PdfView) => void;
};

/** The first page at actual size. */
export const initialView: PdfView = { pageNumber: 1, scale: 1 };

/** Page navigation and zoom over the shared view. */
export default function PageControls({ view, pageCount, onChange }: Readonly<Props>) {
    const zoomStep = zoomSteps.indexOf(view.scale);
    const goTo = (pageNumber: number) => onChange({ ...view, pageNumber });
    const zoomTo = (step: number) => onChange({ ...view, scale: zoomSteps[step] });

    return (
        <div className="flex flex-wrap items-center gap-3 text-sm text-content">
            <Button variant="outline" type="button" disabled={view.pageNumber <= 1} onClick={() => goTo(view.pageNumber - 1)}>
                Previous
            </Button>
            <span aria-live="polite">
                Page {view.pageNumber} of {pageCount}
            </span>
            <Button variant="outline" type="button" disabled={view.pageNumber >= pageCount} onClick={() => goTo(view.pageNumber + 1)}>
                Next
            </Button>
            <Button variant="outline" type="button" aria-label="Zoom out" disabled={zoomStep <= 0} onClick={() => zoomTo(zoomStep - 1)}>
                −
            </Button>
            <span aria-live="polite">{Math.round(view.scale * 100)} %</span>
            <Button
                variant="outline"
                type="button"
                aria-label="Zoom in"
                disabled={zoomStep >= zoomSteps.length - 1}
                onClick={() => zoomTo(zoomStep + 1)}
            >
                +
            </Button>
        </div>
    );
}
