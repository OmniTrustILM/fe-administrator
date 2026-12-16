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

/** Shows each refused field's reason as its form error, as {@link applyRefusal} decides. */
export function useRefusedFieldErrors(
    { setError, clearErrors, getFieldState }: RefusableForm,
    refusal: Refusal | undefined,
    reasonsByField: ReadonlyMap<string, string>,
) {
    const applied = useRef<AppliedRefusal>({ fields: [] });
    useEffect(() => {
        applied.current = applyRefusal({ setError, clearErrors, getFieldState }, applied.current, refusal, reasonsByField);
    }, [setError, clearErrors, getFieldState, refusal, reasonsByField]);
}
