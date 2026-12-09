import cn from 'classnames';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { PdfBox, ViewportTransform } from 'utils/pdf/pdfPlacement';

/** What a rendered page reports about itself: its size in CSS pixels and the geometry pdf.js knows. */
export interface RenderedPage {
    width: number;
    height: number;
    view: PdfBox;
    userUnit: number;
    /** The matrix that maps PDF user space to CSS pixels on the drawn page. */
    transform: ViewportTransform;
}

type Props = {
    pdf: Pick<PDFDocumentProxy, 'getPage'>;
    pageNumber: number;
    /** CSS pixels per PDF point. */
    scale: number;
    onRendered?: (page: RenderedPage) => void;
    /** Laid over the page once its size is known. */
    children?: ReactNode;
};

/** Matched by name. A second pdf.js build would fail `instanceof` across builds. */
const isCancelledRender = (error: unknown) => (error as { name?: string } | undefined)?.name === 'RenderingCancelledException';

/** One page of a PDF, sharp on high-density screens: the canvas counts device pixels and the layout counts CSS pixels. */
export default function PdfPageView({ pdf, pageNumber, scale, onRendered, children }: Readonly<Props>) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [size, setSize] = useState<{ width: number; height: number }>();
    const [failed, setFailed] = useState(false);
    const onRenderedRef = useRef(onRendered);
    onRenderedRef.current = onRendered;

    useEffect(() => {
        let cancelled = false;
        let renderTask: RenderTask | undefined;
        setFailed(false);
        pdf.getPage(pageNumber)
            .then((page) => {
                const canvas = canvasRef.current;
                if (cancelled || !canvas) return;
                const viewport = page.getViewport({ scale });
                const outputScale = window.devicePixelRatio || 1;
                canvas.width = Math.floor(viewport.width * outputScale);
                canvas.height = Math.floor(viewport.height * outputScale);
                setSize({ width: viewport.width, height: viewport.height });
                renderTask = page.render({
                    canvas,
                    viewport,
                    transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0],
                });
                return renderTask.promise.then(() =>
                    onRenderedRef.current?.({
                        width: viewport.width,
                        height: viewport.height,
                        view: page.view as PdfBox,
                        userUnit: page.userUnit,
                        transform: viewport.transform as ViewportTransform,
                    }),
                );
            })
            .catch((error: unknown) => {
                // A newer page or zoom cancels this render, and the newer effect draws instead.
                if (!cancelled && !isCancelledRender(error)) setFailed(true);
            });
        return () => {
            cancelled = true;
            renderTask?.cancel();
        };
    }, [pdf, pageNumber, scale]);

    const cssSize = size && { width: `${size.width}px`, height: `${size.height}px` };

    return (
        <>
            {failed && <p className="text-sm text-danger">This page cannot be drawn.</p>}
            <div
                data-testid="pdf-page"
                className={cn('relative inline-block box-content border border-divider bg-surface-raised', failed && 'hidden')}
                style={cssSize}
            >
                <canvas ref={canvasRef} style={cssSize} />
                {size && children}
            </div>
        </>
    );
}
