import { InspectedEntryKind, type InspectionResponseDto } from 'types/openapi';
import type { CertificateDetailResponseModel } from 'types/certificate';
import { emptyCertificate, isX509Certificate } from 'utils/certificate';

export type PreviewKind = InspectedEntryKind.Certificate | InspectedEntryKind.SigningRequest;

// The end line is optional, so that a block without one still stops short of what follows it.
const FIRST_PEM_BLOCK = /-----BEGIN ([^-\r\n]*)-----[^-]*(?:-----END \1-----)?/;
const CERTIFICATE_LABELS = new Set(['CERTIFICATE', 'X509 CERTIFICATE', 'TRUSTED CERTIFICATE', 'PKCS7', 'CMS']);
// The encoding of a request is a sequence, and so its Base64 starts with an M.
const BASE64_REQUEST = /^M[A-Za-z\d+/]+={0,2}$/;

/**
 * What to inspect for a preview, in Base64: the first PEM block when it is a certificate or PKCS#7, the text itself when it is
 * a request in bare Base64, else the content as it is.
 */
export function previewContent(content: string, kind: PreviewKind): string {
    let bytes: string;
    try {
        bytes = atob(content);
    } catch {
        return content;
    }
    if (kind === InspectedEntryKind.SigningRequest) {
        // Core decodes a request twice when it is uploaded, but not when it is inspected.
        const text = bytes.replaceAll(/[\r\n]/g, '');
        if (BASE64_REQUEST.test(text)) return text;
    }
    const block = FIRST_PEM_BLOCK.exec(bytes);
    // A private key in the same file must not be sent, and with one Core reports no certificate entry.
    return block && CERTIFICATE_LABELS.has(block[1]) ? btoa(block[0]) : content;
}

const isoDate = (value: string | undefined) => (value ? new Date(value).toISOString() : '');

/** The first X.509 entry of the kind, or undefined when the file holds none. */
export function previewOf(inspection: InspectionResponseDto, kind: PreviewKind): CertificateDetailResponseModel | undefined {
    const entry = inspection.entries.find((each) => each.kind === kind && isX509Certificate(each));
    if (!entry) return undefined;

    const subject = { ...emptyCertificate, subjectDn: entry.subjectDn ?? '' };
    if (kind === InspectedEntryKind.SigningRequest) return subject;

    return {
        ...subject,
        issuerDn: entry.issuerDn ?? '',
        serialNumber: entry.serialNumber ?? '',
        notBefore: isoDate(entry.notBefore),
        notAfter: isoDate(entry.notAfter),
    };
}
