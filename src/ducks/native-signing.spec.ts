import { describe, expect, test } from 'vitest';
import reducer, { actions, initialState } from './native-signing';

describe('clearSignDocumentOutcome', () => {
    test('clears the outcome of a finished signing', () => {
        const finished = { ...initialState, signDocumentOutcome: { kind: 'failed' as const, status: 422, refusal: { causes: [] } } };
        expect(reducer(finished, actions.clearSignDocumentOutcome()).signDocumentOutcome).toBeUndefined();
    });

    test('leaves an abandoned signing with an unknown outcome, because Core may still sign it', () => {
        const signing = { ...initialState, isSigningDocument: true };
        expect(reducer(signing, actions.clearSignDocumentOutcome())).toMatchObject({
            isSigningDocument: false,
            signDocumentOutcome: { kind: 'unknown' },
        });
    });
});
