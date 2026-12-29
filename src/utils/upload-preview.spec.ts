import { describe, expect, test } from 'vitest';
import { CertificateType, InspectedEntryKind, type InspectedEntryDto, type InspectionResponseDto } from 'types/openapi';
import { emptyCertificate } from 'utils/certificate';
import { utf8ToBase64 } from 'utils/common-utils';
import { previewContent, previewOf } from 'utils/upload-preview';

const block = (label: string, eol = '\n') =>
    [`-----BEGIN ${label}-----`, 'MIIBsjCCAVigAwIBAgIUQ2b+', 'c2VjcmV0/w==', `-----END ${label}-----`].join(eol);

const decoded = (base64: string) => new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.codePointAt(0) ?? 0));

describe('previewContent', () => {
    for (const label of ['CERTIFICATE', 'X509 CERTIFICATE', 'TRUSTED CERTIFICATE', 'PKCS7', 'CMS']) {
        for (const keyLabel of ['PRIVATE KEY', 'ENCRYPTED PRIVATE KEY']) {
            test(`sends only the ${label} block of a file that goes on with a ${keyLabel}`, () => {
                const sent = previewContent(utf8ToBase64(`${block(label)}\n${block(keyLabel)}\n`), InspectedEntryKind.Certificate);

                expect(decoded(sent)).toBe(block(label));
                expect(decoded(sent)).not.toContain('PRIVATE KEY');
            });
        }
    }

    test('drops the text before the first block, with CRLF line ends and non-ASCII comments', () => {
        const file = ['Bag Attributes', '    friendlyName: Jānis Bērziņš 鍵', block('CERTIFICATE', '\r\n'), block('PRIVATE KEY', '\r\n')];

        expect(decoded(previewContent(utf8ToBase64(file.join('\r\n')), InspectedEntryKind.Certificate))).toBe(block('CERTIFICATE', '\r\n'));
    });

    test('leaves out the key that follows a certificate block without its end line', () => {
        const truncated = '-----BEGIN CERTIFICATE-----\nMIIBsjCC\n';
        const sent = previewContent(utf8ToBase64(`${truncated}${block('PRIVATE KEY')}\n`), InspectedEntryKind.Certificate);

        expect(decoded(sent)).toBe(truncated);
    });

    test.each([
        ['DER', btoa('\x30\x82\x01\x0a\x02\x82\xff\x00')],
        ['a certificate request', utf8ToBase64(`${block('CERTIFICATE REQUEST')}\n`)],
        ['a file whose first block is a key', utf8ToBase64(`${block('PRIVATE KEY')}\n${block('CERTIFICATE')}\n`)],
        ['content that is not Base64', 'not base64 !'],
    ])('leaves %s as it is', (_, content) => {
        expect(previewContent(content, InspectedEntryKind.Certificate)).toBe(content);
        expect(previewContent(content, InspectedEntryKind.SigningRequest)).toBe(content);
    });

    test('sends a request pasted as bare Base64 as that Base64, without its line breaks', () => {
        const pasted = utf8ToBase64('MIIBsjCCAVigAwIBAgIUQ2b+\r\nc2VjcmV0/w==\n');

        expect(previewContent(pasted, InspectedEntryKind.SigningRequest)).toBe('MIIBsjCCAVigAwIBAgIUQ2b+c2VjcmV0/w==');
    });

    test('leaves a certificate pasted as bare Base64 as it is, since Core does not read it either', () => {
        const pasted = utf8ToBase64('MIIBsjCCAVigAwIBAgIUQ2b+');

        expect(previewContent(pasted, InspectedEntryKind.Certificate)).toBe(pasted);
    });
});

const entry = (overrides: Partial<InspectedEntryDto>): InspectedEntryDto => ({
    entryReference: 'reference',
    kind: InspectedEntryKind.Certificate,
    certificateType: CertificateType.X509,
    subjectDn: 'CN=subject',
    issuerDn: 'CN=issuer',
    serialNumber: '0a1b',
    notBefore: '2026-01-01T02:00:00+02:00',
    notAfter: '2027-01-01T00:00:00Z',
    ...overrides,
});

const inspectionOf = (...entries: InspectedEntryDto[]): InspectionResponseDto => ({ containerDigest: 'digest', entries });

describe('previewOf', () => {
    test('shows the fields of the first certificate entry', () => {
        const privateKey = entry({
            kind: InspectedEntryKind.PrivateKey,
            subjectDn: 'CN=key',
            issuerDn: undefined,
            serialNumber: undefined,
            notBefore: undefined,
            notAfter: undefined,
        });
        const inspection = inspectionOf(privateKey, entry({}), entry({ subjectDn: 'CN=second' }));

        expect(previewOf(inspection, InspectedEntryKind.Certificate)).toEqual({
            ...emptyCertificate,
            subjectDn: 'CN=subject',
            issuerDn: 'CN=issuer',
            serialNumber: '0a1b',
            notBefore: '2026-01-01T00:00:00.000Z',
            notAfter: '2027-01-01T00:00:00.000Z',
        });
    });

    test('shows only the subject of a request entry', () => {
        const inspection = inspectionOf(entry({ kind: InspectedEntryKind.SigningRequest }));

        expect(previewOf(inspection, InspectedEntryKind.SigningRequest)).toEqual({ ...emptyCertificate, subjectDn: 'CN=subject' });
    });

    test.each([
        ['an entry of another kind', inspectionOf(entry({ kind: InspectedEntryKind.SigningRequest }))],
        ['a CVC entry', inspectionOf(entry({ certificateType: CertificateType.Cvc }))],
        ['no entries', inspectionOf()],
    ])('shows nothing for %s', (_, inspection) => {
        expect(previewOf(inspection, InspectedEntryKind.Certificate)).toBeUndefined();
    });
});
