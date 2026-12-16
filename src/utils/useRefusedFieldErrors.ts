import { useEffect, useRef } from 'react';
import type { FieldValues, UseFormReturn } from 'react-hook-form';
import type { Refusal } from 'utils/refusal';

const refusedErrorType = 'refused';

type RefusableForm = Pick<UseFormReturn<FieldValues>, 'setError' | 'clearErrors' | 'getFieldState'>;

/**
 * Marks each field with its refusal reason and returns the marked fields. It first clears the earlier refusal's marks, except on a field
 * where an edit has since replaced the mark with an error of its own.
 */
export function markRefusedFields(form: RefusableForm, markedFields: readonly string[], reasonsByField: ReadonlyMap<string, string>) {
    form.clearErrors(markedFields.filter((field) => form.getFieldState(field).error?.type === refusedErrorType));
    for (const [field, message] of reasonsByField) form.setError(field, { type: refusedErrorType, message });
    return [...reasonsByField.keys()];
}

/** The refusal whose reasons the form shows, and the fields it has marked. */
export interface AppliedRefusal {
    refusal?: Refusal;
    fields: readonly string[];
}

/**
 * Marks each refused field the first time the form shows it for the refusal, so a later reload of the fields leaves the operator's edits
 * alone. A new refusal first takes back the earlier refusal's marks.
 */
export function applyRefusal(
    form: RefusableForm,
    applied: AppliedRefusal,
    refusal: Refusal | undefined,
    reasonsByField: ReadonlyMap<string, string>,
): AppliedRefusal {
    if (applied.refusal !== refusal) return { refusal, fields: markRefusedFields(form, applied.fields, reasonsByField) };
    const unmarked = new Map([...reasonsByField].filter(([field]) => !applied.fields.includes(field)));
    if (unmarked.size === 0) return applied;
    return { refusal, fields: [...applied.fields, ...markRefusedFields(form, [], unmarked)] };
}

/** The element that shows a form field: an input carries the field's name as its id, a select adds `Select` to it, and a file input
 * carries the name of its content field. */
function fieldElement(field: string): HTMLElement | null {
    return (
        document.getElementById(field) ??
        document.getElementById(`${field}Select`) ??
        document.querySelector<HTMLElement>(`[name="${CSS.escape(field)}"]`)
    );
}

/** A field on a hidden tab or in a folded group has no layout box. */
const isShowing = (element: HTMLElement) => element.getClientRects().length > 0;

/**
 * Shows each refused field's reason as its form error, as {@link applyRefusal} decides, and scrolls the first field a refusal marks into
 * view once the page shows it, such as after its tab opens or its group unfolds.
 */
export function useRefusedFieldErrors(
    { setError, clearErrors, getFieldState }: RefusableForm,
    refusal: Refusal | undefined,
    reasonsByField: ReadonlyMap<string, string>,
) {
    const applied = useRef<AppliedRefusal>({ fields: [] });
    const scrolledFor = useRef<Refusal>(undefined);
    const fieldToScrollTo = useRef<string>(undefined);
    useEffect(() => {
        applied.current = applyRefusal({ setError, clearErrors, getFieldState }, applied.current, refusal, reasonsByField);
        if (!refusal) {
            fieldToScrollTo.current = undefined;
            return;
        }
        const [firstField] = applied.current.fields;
        if (scrolledFor.current === refusal || firstField === undefined) return;
        scrolledFor.current = refusal;
        fieldToScrollTo.current = firstField;
    }, [setError, clearErrors, getFieldState, refusal, reasonsByField]);
    useEffect(() => {
        const element = fieldToScrollTo.current ? fieldElement(fieldToScrollTo.current) : null;
        if (!element) return;
        const scrollIfShowing = () => {
            if (!isShowing(element)) return false;
            fieldToScrollTo.current = undefined;
            element.scrollIntoView({ block: 'center' });
            return true;
        };
        if (scrollIfShowing()) return;
        // A folded group opens in a render of its own, so the field gaining a layout box is what says it is shown.
        const observer = new ResizeObserver(() => {
            if (scrollIfShowing()) observer.disconnect();
        });
        observer.observe(element);
        return () => observer.disconnect();
    });
}
