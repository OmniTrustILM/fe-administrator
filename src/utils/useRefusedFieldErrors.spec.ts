import { createFormControl } from 'react-hook-form';
import { describe, expect, test } from 'vitest';
import { markRefusedFields } from './useRefusedFieldErrors';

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
