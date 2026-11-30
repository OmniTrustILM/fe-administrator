import { Buffer } from 'buffer';

/** Encodes bytes as base64, the way JSON carries binary fields. */
export function bytesToBase64(bytes: Uint8Array): string {
    return Buffer.from(bytes).toString('base64');
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
    return new Uint8Array(Buffer.from(base64, 'base64'));
}
