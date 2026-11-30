import { describe, expect, test } from 'vitest';
import { base64ToBytes, bytesToBase64 } from './base64Bytes';

describe('base64Bytes', () => {
    test('encodes bytes the way JSON carries binary fields', () => {
        expect(bytesToBase64(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0xff]))).toBe('JVBERv8=');
    });

    test('decodes what it encodes, every byte value included', () => {
        const everyByte = Uint8Array.from({ length: 256 }, (_, index) => index);
        expect(base64ToBytes(bytesToBase64(everyByte))).toEqual(everyByte);
    });
});
