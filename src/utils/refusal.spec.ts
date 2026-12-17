import { describe, expect, test } from 'vitest';
import { joinSentences, placeCauses, type RefusalCause, refusalOf } from './refusal';

describe('refusalOf', () => {
    test('reads the detail, the item and each cause of a problem document', () => {
        expect(
            refusalOf({
                detail: "Item 'contract-7': the formatting connector refuses 2 attributes.",
                itemIdentifier: 'contract-7',
                causes: [
                    { name: 'visibleSignature', reason: 'No placement mode is set', fillableBy: 'visible_signature_placement' },
                    { name: 'signatureText', reason: 'signatureText is blank', rule: 'required' },
                ],
            }),
        ).toEqual({
            detail: "Item 'contract-7': the formatting connector refuses 2 attributes.",
            itemIdentifier: 'contract-7',
            causes: [
                { name: 'visibleSignature', reason: 'No placement mode is set', fillableBy: 'visible_signature_placement' },
                { name: 'signatureText', reason: 'signatureText is blank' },
            ],
        });
    });

    test("drops the cause Core repeats from an item's detail when the refusal has no causes of its own", () => {
        const reason = 'Document cannot be parsed as the declared format';
        const detail = `Item 'contract.pdf': ${reason}`;

        expect(refusalOf({ detail, itemIdentifier: 'contract.pdf', causes: [{ reason }] })).toEqual({
            detail,
            itemIdentifier: 'contract.pdf',
            causes: [],
        });
    });

    test('drops a cause without a name that repeats the detail', () => {
        const detail = 'Parameter is not supported';

        expect(refusalOf({ detail, causes: [{ reason: detail }] })).toEqual({ detail, causes: [] });
    });

    test('keeps a cause without a name, which concerns the request as a whole', () => {
        expect(
            refusalOf({ detail: "Signing Profile 'PAdES' cannot sign.", causes: [{ reason: "Signing Profile 'PAdES' is disabled" }] }),
        ).toEqual({ detail: "Signing Profile 'PAdES' cannot sign.", causes: [{ reason: "Signing Profile 'PAdES' is disabled" }] });
    });

    test('ignores members it does not know', () => {
        expect(
            refusalOf({
                type: 'https://docs.otilm.com/problems/ATTRIBUTES_REJECTED',
                errorCode: 'ATTRIBUTES_REJECTED',
                retryable: false,
                detail: 'Refused.',
                causes: [{ name: 'font', reason: 'The font cannot be parsed.', severity: 'error' }],
            }),
        ).toEqual({ detail: 'Refused.', causes: [{ name: 'font', reason: 'The font cannot be parsed.' }] });
    });

    test('drops a cause without a usable reason and a name or hint that is not text', () => {
        expect(
            refusalOf({
                detail: 'Refused.',
                causes: [
                    { name: 'font' },
                    { name: 'font', reason: '  ' },
                    { name: 'font', reason: 42 },
                    'font is wrong',
                    null,
                    { name: 7, reason: 'kept', fillableBy: '' },
                ],
            }),
        ).toEqual({ detail: 'Refused.', causes: [{ reason: 'kept' }] });
    });

    test('keeps the detail of a problem document whose causes are missing or unreadable', () => {
        expect(refusalOf({ detail: 'Refused.' })).toEqual({ detail: 'Refused.', causes: [] });
        expect(refusalOf({ detail: 'Refused.', causes: 'none' })).toEqual({ detail: 'Refused.', causes: [] });
    });

    test('reads each message of an older list of messages as a cause without a name', () => {
        expect(refusalOf(['placementWidth is missing', 42, '', 'reason is not allowed'])).toEqual({
            causes: [{ reason: 'placementWidth is missing' }, { reason: 'reason is not allowed' }],
        });
    });

    test('reads the message of an older error object as a cause without a name', () => {
        expect(refusalOf({ code: 'VALIDATION_FAILED', message: 'The stamp reaches past the page' })).toEqual({
            causes: [{ reason: 'The stamp reaches past the page' }],
        });
    });

    test('reads the message of an object whose problem members say nothing', () => {
        expect(refusalOf({ message: 'Name is already taken', detail: '', causes: [] })).toEqual({
            causes: [{ reason: 'Name is already taken' }],
        });
    });

    test.each([
        ['nothing', null],
        ['a text body', 'Bad Request'],
        ['an empty list', []],
        ['a list without a message', [{ field: 'placementWidth' }]],
        ['an object without a detail, causes or message', { status: 422 }],
        ['an empty message', { message: '' }],
        ['a problem document with nothing readable', { detail: '', causes: [{ name: 'font' }] }],
    ])('reads no refusal from %s', (_, body) => {
        expect(refusalOf(body)).toBeUndefined();
    });
});

describe('joinSentences', () => {
    test('adds the second text as a sentence of its own', () => {
        expect(joinSentences('signatureText is blank', 'Set a value in Text.')).toBe('signatureText is blank. Set a value in Text.');
        expect(joinSentences('The font cannot be parsed.', 'Set a value in Text.')).toBe('The font cannot be parsed. Set a value in Text.');
    });

    test('leaves the first text as it is without a second', () => {
        expect(joinSentences('signatureText is blank', undefined)).toBe('signatureText is blank');
    });
});

describe('placeCauses', () => {
    const placement = {
        fieldOf: (name: string) => (name === 'reason' ? 'attributes.reason' : undefined),
        labelOf: (name: string) => (name === 'visibleSignature' ? 'Visible Signature' : name),
        formatCause: (cause: RefusalCause) => joinSentences(cause.reason, cause.fillableBy && `Set ${cause.fillableBy}.`),
    };

    test('puts a cause beside the field it names and lists the others under their label', () => {
        expect(
            placeCauses(
                [
                    { name: 'reason', reason: 'reason is too long' },
                    { name: 'visibleSignature', reason: 'No placement is set', fillableBy: 'placement' },
                    { name: 'items[0].identifier', reason: 'must not be blank' },
                    { reason: 'The profile is disabled.' },
                ],
                placement,
            ),
        ).toEqual({
            byField: new Map([['attributes.reason', 'reason is too long']]),
            listed: [
                { label: 'Visible Signature', text: 'No placement is set. Set placement.' },
                { label: 'items[0].identifier', text: 'must not be blank' },
                { text: 'The profile is disabled.' },
            ],
        });
    });

    test('joins the reasons of causes that name the same field', () => {
        expect(
            placeCauses(
                [
                    { name: 'reason', reason: 'reason is too long' },
                    { name: 'reason', reason: 'reason is sent 2 times' },
                ],
                placement,
            ).byField,
        ).toEqual(new Map([['attributes.reason', 'reason is too long. reason is sent 2 times']]));
    });

    test('lists a repeated cause once', () => {
        expect(
            placeCauses(
                [
                    { reason: 'Invalid value' },
                    { reason: 'Invalid value' },
                    { name: 'visibleSignature', reason: 'No placement is set' },
                    { name: 'visibleSignature', reason: 'No placement is set' },
                ],
                placement,
            ).listed,
        ).toEqual([{ text: 'Invalid value' }, { label: 'Visible Signature', text: 'No placement is set' }]);
    });
});
