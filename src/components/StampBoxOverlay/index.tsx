import cn from 'classnames';
import { type PointerEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { boxBetween, type CssRect, isDrawnBox, minimumStampSide, type Point } from 'utils/pdf/pdfPlacement';

type Props = {
    width: number;
    height: number;
    /** The box the form holds, shown until a new one is drawn. */
    box?: CssRect;
    /** Why drawing is blocked on this page; the overlay shows it instead of taking a box. */
    blockedReason?: string;
    /** Whether drawing is paused, as it is while the document is being signed. */
    locked?: boolean;
    onBoxDrawn: (box: CssRect) => void;
    /**
     * Shown above the drawing surface, outside the region a screen reader sees as disabled. A press on a child that moves draws a box,
     * and one that stays put reaches the child.
     */
    children?: ReactNode;
};

type Drag = { pointerId: number; start: Point; moving: boolean };

/** A press becomes a drag once it moves as far as the smallest box side. A shorter press stays a click. */
const movedPast = (start: Point, point: Point) => Math.max(Math.abs(point.x - start.x), Math.abs(point.y - start.y)) >= minimumStampSide;

/** A layer over a rendered page that takes one box drawn by dragging, and shows the box the form holds. */
export default function StampBoxOverlay({ width, height, box, blockedReason, locked = false, onBoxDrawn, children }: Readonly<Props>) {
    const disabled = locked || blockedReason !== undefined;
    const drag = useRef<Drag>(undefined);
    const [draft, setDraft] = useState<CssRect>();

    const pointOf = (event: PointerEvent<HTMLElement>): Point => {
        const bounds = event.currentTarget.getBoundingClientRect();
        return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    };
    const draftTo = (point: Point) => drag.current && boxBetween(drag.current.start, point, { width, height });
    const abandon = useCallback(() => {
        drag.current = undefined;
        setDraft(undefined);
    }, []);

    useEffect(() => {
        if (disabled) abandon();
    }, [disabled, abandon]);

    useEffect(() => {
        if (!draft) return;
        const cancelOnEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') abandon();
        };
        document.addEventListener('keydown', cancelOnEscape);
        return () => document.removeEventListener('keydown', cancelOnEscape);
    }, [draft, abandon]);

    const shown = draft ?? box;

    return (
        <div
            data-testid="stamp-box-overlay"
            className={cn('absolute inset-0 touch-none', disabled ? 'cursor-not-allowed' : 'cursor-crosshair')}
            onPointerDown={(event) => {
                if (disabled || drag.current?.moving || event.button !== 0) return;
                event.preventDefault();
                drag.current = { pointerId: event.pointerId, start: pointOf(event), moving: false };
            }}
            onPointerMove={(event) => {
                const current = drag.current;
                if (current?.pointerId !== event.pointerId) return;
                const point = pointOf(event);
                if (!current.moving) {
                    if (!movedPast(current.start, point)) return;
                    current.moving = true;
                    event.currentTarget.setPointerCapture(event.pointerId);
                }
                setDraft(draftTo(point));
            }}
            onPointerUp={(event) => {
                if (drag.current?.pointerId !== event.pointerId) return;
                const drawn = drag.current.moving ? draftTo(pointOf(event)) : undefined;
                abandon();
                if (drawn && isDrawnBox(drawn)) onBoxDrawn(drawn);
            }}
            onPointerCancel={(event) => {
                if (drag.current?.pointerId === event.pointerId) abandon();
            }}
            onPointerLeave={(event) => {
                if (drag.current?.pointerId === event.pointerId && !drag.current.moving) abandon();
            }}
            onLostPointerCapture={(event) => {
                if (event.target === event.currentTarget && drag.current?.pointerId === event.pointerId) abandon();
            }}
        >
            <div
                role="application"
                aria-label="Stamp placement: drag over the page to draw the box"
                aria-disabled={disabled}
                className="absolute inset-0"
            >
                {blockedReason && (
                    <output className="absolute inset-x-0 top-0 m-2 block rounded bg-warning-surface p-2 text-xs text-warning">
                        {blockedReason}
                    </output>
                )}
                {shown && (
                    <div
                        data-testid="stamp-box"
                        className="pointer-events-none absolute border-2 border-brand bg-brand-subtle/60"
                        style={{ left: shown.x, top: shown.y, width: shown.width, height: shown.height }}
                    >
                        <span className="absolute left-1 top-1 rounded bg-brand-solid px-1.5 py-0.5 text-[10px] text-content-on-brand">
                            Stamp placement
                        </span>
                    </div>
                )}
            </div>
            {children}
        </div>
    );
}
