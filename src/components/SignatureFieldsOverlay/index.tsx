import cn from 'classnames';
import type { CssRect } from 'utils/pdf/pdfPlacement';

/** A signature widget as the overlay shows it: where it sits on the rendered page, and whether its field holds a signature. */
export interface ShownSignatureWidget {
    fieldName: string;
    rect: CssRect;
    signed: boolean;
}

type Props = {
    widgets: ShownSignatureWidget[];
    /** The field the form names. Its widgets show as chosen. */
    chosenFieldName?: string;
    /** Called with a clicked field's name. Without it, the overlay only shows the widgets. */
    onChoose?: (fieldName: string) => void;
    /** Whether choosing is paused, as it is while the document is being signed. */
    locked?: boolean;
};

/**
 * Each state picks a whole set of border and fill classes. Tailwind sorts its utilities itself, so a later class in the list cannot
 * override an earlier one.
 */
function outlineStyle(chosen: boolean, signed: boolean): string {
    if (signed) return 'border-solid border-divider';
    if (chosen) return 'border-solid border-brand bg-brand-subtle/60';
    return 'border-dashed border-info bg-info-surface/40';
}

/** The label's place inside a widget: its top-left corner, moved onto the page when the widget starts above or left of it. */
const labelPosition = (rect: CssRect) => ({ left: Math.max(0, -rect.x), top: Math.max(0, -rect.y) });

/**
 * Outlines the signature widgets on a rendered page and labels each with its field's name. A click on an unsigned widget chooses its
 * field.
 */
export default function SignatureFieldsOverlay({ widgets, chosenFieldName, onChoose, locked = false }: Readonly<Props>) {
    if (widgets.length === 0) return null;
    return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {widgets.map(({ fieldName, rect, signed }, index) => {
                const position = { left: rect.x, top: rect.y, width: rect.width, height: rect.height };
                const chosen = fieldName === chosenFieldName;
                const label = (
                    <span
                        className="absolute max-w-full truncate rounded-br bg-surface-raised px-1.5 py-0.5 text-[10px] text-content"
                        style={labelPosition(rect)}
                    >
                        {fieldName}
                        {signed && <span className="text-content-subtle"> · signed</span>}
                    </span>
                );
                const outline = cn('absolute border-2', outlineStyle(chosen, signed));
                // Widgets of one field share its name.
                const key = `${fieldName}#${index}`;
                if (!onChoose || signed) {
                    return (
                        <div key={key} data-testid="signature-widget" className={outline} style={position}>
                            {label}
                        </div>
                    );
                }
                return (
                    <button
                        key={key}
                        type="button"
                        data-testid="signature-widget"
                        aria-pressed={chosen}
                        disabled={locked}
                        className={cn(outline, 'pointer-events-auto cursor-pointer disabled:cursor-not-allowed')}
                        style={position}
                        onClick={() => onChoose(fieldName)}
                    >
                        {label}
                    </button>
                );
            })}
        </div>
    );
}
