import type { Page } from '@playwright/test';
import { CertificateType, InspectedEntryKind, type InspectionResponseDto } from 'types/openapi';

export const uploadedCsr =
    '-----BEGIN CERTIFICATE REQUEST-----\nMIIBWjCCAQACAQAwFjEUMBIGA1UEAwwLZXhhbXBsZS5jb20=\n-----END CERTIFICATE REQUEST-----';

export const csrInspection: InspectionResponseDto = {
    containerDigest: 'digest',
    entries: [
        {
            entryReference: 'reference',
            kind: InspectedEntryKind.SigningRequest,
            certificateType: CertificateType.X509,
            subjectDn: 'CN=uploaded.example',
        },
    ],
};

export const UNREADABLE_REQUEST = 'The content could not be read as a certificate request.';

/** Holds the page's timers, so that the delay before an inspection passes only when the test lets it. */
export async function holdClock(page: Page) {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.clock.pauseAt(new Date('2026-01-01T00:00:10Z'));
}

export const passInspectionDelay = (page: Page) => page.clock.runFor(500);
