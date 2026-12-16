import { createFormControl } from 'react-hook-form';
import { describe, expect, test } from 'vitest';
import type { Refusal } from './refusal';
import { applyRefusal, markRefusedFields } from './useRefusedFieldErrors';

describe('markRefusedFields', () => {
    test("shows each field's reason as its error", () => {
        const form = createFormControl();

        const marked = markRefusedFields(form, [], new Map([['reason', 'reason is too long']]));

        expect(marked).toEqual(['reason']);
        expect(form.getFieldState('reason').error).toMatchObject({ type: 'refused', message: 'reason is too long' });
    });

    test('takes back the marks of an earlier refusal', () => {
        const form = createFormControl();
        const marked = markRefusedFields(form, [], new Map([['reason', 'reason is too long']]));

        markRefusedFields(form, marked, new Map([['font', 'The font cannot be parsed.']]));

        expect(form.getFieldState('reason').error).toBeUndefined();
        expect(form.getFieldState('font').error).toMatchObject({ type: 'refused', message: 'The font cannot be parsed.' });
    });

    test('keeps the error a field got from its own validation since an earlier refusal', () => {
        const form = createFormControl();
        const marked = markRefusedFields(form, [], new Map([['reason', 'reason is too long']]));
        form.setError('reason', { type: 'validate', message: 'Use letters only' });

        markRefusedFields(form, marked, new Map());

        expect(form.getFieldState('reason').error).toMatchObject({ type: 'validate', message: 'Use letters only' });
    });
});

describe('applyRefusal', () => {
    const refusal: Refusal = { causes: [{ name: 'reason', reason: 'reason is too long' }] };

    test('marks a refused field that a reload shows after the refusal arrived', () => {
        const form = createFormControl();
        const beforeTheFieldsLoad = applyRefusal(form, { fields: [] }, refusal, new Map());

        applyRefusal(form, beforeTheFieldsLoad, refusal, new Map([['reason', 'reason is too long']]));

        expect(form.getFieldState('reason').error).toMatchObject({ type: 'refused', message: 'reason is too long' });
    });

    test('leaves a field the operator has edited since the refusal unmarked when the fields reload', () => {
        const form = createFormControl();
        const reasonsByField = new Map([['reason', 'reason is too long']]);
        const applied = applyRefusal(form, { fields: [] }, refusal, reasonsByField);
        form.clearErrors('reason');

        applyRefusal(form, applied, refusal, new Map(reasonsByField));

        expect(form.getFieldState('reason').error).toBeUndefined();
    });
});
