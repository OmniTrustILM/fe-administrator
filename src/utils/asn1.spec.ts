import { describe, expect, test } from 'vitest';
import { asn1ToText, byteLength } from 'utils/asn1';

describe('asn1', () => {
    test('byteLength counts the bytes of a hexadecimal text', () => {
        expect(byteLength('')).toBe(0);
        expect(byteLength('0420a1')).toBe(3);
    });

    test('asn1ToText keeps a value with line breaks on its line', () => {
        expect(asn1ToText({ type: 'UTF8String', value: 'Alice\n  BOOLEAN TRUE' })).toBe('UTF8String Alice\\n  BOOLEAN TRUE');
    });

    test.each([
        ['a next line', '\u0085', '\\u0085'],
        ['a line separator', '\u2028', '\\u2028'],
        ['a paragraph separator', '\u2029', '\\u2029'],
    ])('asn1ToText keeps a value with %s on its line', (_, separator, shown) => {
        expect(asn1ToText({ type: 'UTF8String', value: `Alice${separator}NULL` })).toBe(`UTF8String Alice${shown}NULL`);
    });

    test('asn1ToText keeps the bytes of an element with an empty list of children', () => {
        expect(asn1ToText({ type: 'OCTET STRING', hex: '0420a1', children: [] })).toBe('OCTET STRING 0420a1');
    });

    test('asn1ToText writes one indented line per element', () => {
        const text = asn1ToText({
            type: 'SEQUENCE',
            children: [
                { type: 'OBJECT IDENTIFIER', value: '2.5.4.3', name: 'Common Name' },
                { type: 'SET', children: [{ type: 'UTF8String', value: 'example.com' }] },
                { type: 'NULL' },
                { type: 'BIT STRING', hex: '0420a1' },
                { type: 'BIT STRING', value: '101', hex: 'a0' },
                { type: 'OCTET STRING', hex: '0500', children: [{ type: 'NULL' }] },
            ],
        });

        expect(text.split('\n')).toEqual([
            'SEQUENCE',
            '  OBJECT IDENTIFIER 2.5.4.3 (Common Name)',
            '  SET',
            '    UTF8String example.com',
            '  NULL',
            '  BIT STRING 0420a1',
            '  BIT STRING 101',
            '  OCTET STRING',
            '    NULL',
        ]);
    });
});
