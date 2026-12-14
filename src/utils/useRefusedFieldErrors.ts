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

/** Shows each refused field's reason as its form error once per refusal, so a later reload of the fields leaves the operator's edits alone. */
export function useRefusedFieldErrors(
    { setError, clearErrors, getFieldState }: RefusableForm,
    refusal: Refusal | undefined,
    reasonsByField: ReadonlyMap<string, string>,
) {
    const applied = useRef<{ refusal?: Refusal; fields: string[] }>({ fields: [] });
    useEffect(() => {
        if (applied.current.refusal === refusal) return;
        const fields = markRefusedFields({ setError, clearErrors, getFieldState }, applied.current.fields, reasonsByField);
        applied.current = { refusal, fields };
    }, [setError, clearErrors, getFieldState, refusal, reasonsByField]);
}
