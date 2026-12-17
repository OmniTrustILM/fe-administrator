import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createFormControl } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { setupReactActEnvironment } from 'components/_pages/test-utils/reactActEnvironment';
import type { Refusal } from './refusal';
import { applyRefusal, markRefusedFields, useRefusedFieldErrors } from './useRefusedFieldErrors';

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

type ProbeProps = Readonly<{ form: ReturnType<typeof createFormControl>; refusal: Refusal; reasonsByField: Map<string, string> }>;

function Probe({ form, refusal, reasonsByField }: ProbeProps) {
    useRefusedFieldErrors(form, refusal, reasonsByField);
    return null;
}

describe('useRefusedFieldErrors', () => {
    setupReactActEnvironment();
    const field = document.createElement('input');
    field.id = 'department';
    let shown = false;
    field.getClientRects = () => (shown ? [new DOMRect(0, 0, 10, 10)] : []) as unknown as DOMRectList;
    let root: Root;
    const form = createFormControl();
    const renderWith = (refusal: Refusal, reasonsByField = new Map<string, string>()) =>
        act(async () => root.render(createElement(Probe, { form, refusal, reasonsByField })));

    beforeEach(() => {
        root = createRoot(document.createElement('div'));
        vi.stubGlobal(
            'ResizeObserver',
            class {
                observe() {}
                disconnect() {}
            },
        );
        document.body.appendChild(field);
        field.scrollIntoView = vi.fn();
    });

    afterEach(() => {
        act(() => root.unmount());
        field.remove();
        vi.unstubAllGlobals();
    });

    test('scrolls to no field once a refusal that marks none replaces one whose field was hidden', async () => {
        const fieldless: Refusal = { causes: [{ reason: 'The profile is not enabled.' }] };
        await renderWith(
            { causes: [{ name: 'department', reason: 'Not a cost centre.' }] },
            new Map([['department', 'Not a cost centre.']]),
        );
        await renderWith(fieldless);

        shown = true;
        await renderWith(fieldless);

        expect(field.scrollIntoView).not.toHaveBeenCalled();
    });
});
