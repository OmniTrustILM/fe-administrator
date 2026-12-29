import { CertificateType, InspectedEntryKind, type InspectionResponseDto } from 'types/openapi';
import { expect, type Page, test } from '../../../../../playwright/ct-test';
import CertificateUploadDialogWithStore from 'components/_pages/certificates/CertificateUploadDialog/CertificateUploadDialogWithStore';

const block = (label: string, body: string) => `-----BEGIN ${label}-----\n${body}\n-----END ${label}-----`;
const base64 = (text: string) => Buffer.from(text).toString('base64');

const leaf = block('CERTIFICATE', 'bGVhZg==');
const chain = `${leaf}\n${block('CERTIFICATE', 'aXNzdWVy')}\n`;

const inspection: InspectionResponseDto = {
    containerDigest: 'digest',
    entries: [
        {
            entryReference: 'reference',
            kind: InspectedEntryKind.Certificate,
            certificateType: CertificateType.X509,
            subjectDn: 'CN=subject',
            issuerDn: 'CN=issuer',
            serialNumber: '0a1b2c',
            notBefore: '2026-03-15T12:00:00Z',
            notAfter: '2027-09-20T12:00:00Z',
        },
    ],
};

const UNREADABLE = 'The file could not be read as a certificate.';

const load = async (page: Page, text: string) => {
    await page.locator('textarea').fill(text);
    await page.clock.runFor(500);
};

const upload = async (page: Page) => {
    await page.getByRole('button', { name: 'Upload', exact: true }).click();
    await expect(page.getByTestId('uploaded')).not.toBeEmpty();
    return JSON.parse((await page.getByTestId('uploaded').textContent()) ?? '{}');
};

test.describe('CertificateUploadDialog', () => {
    // The preview shows dates in local time.
    test.use({ timezoneId: 'UTC' });

    test.beforeEach(async ({ page }) => {
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await page.clock.pauseAt(new Date('2026-01-01T00:00:10Z'));
    });

    test('shows the inspected certificate and uploads the complete content with it', async ({ mount, page }) => {
        await mount(<CertificateUploadDialogWithStore inspection={inspection} />);

        await load(page, chain);
        await expect(page.getByTestId('inspected')).toHaveText(JSON.stringify([base64(leaf)]));
        await page.getByRole('button', { name: 'answer' }).click();

        for (const value of ['CN=subject', 'CN=issuer', '0a1b2c', /2026-03-15 \d\d:\d\d:\d\d/, /2027-09-20 \d\d:\d\d:\d\d/]) {
            await expect(page.getByRole('cell', { name: value })).toBeVisible();
        }
        expect(await upload(page)).toMatchObject({ fileContent: base64(chain), certificate: { subjectDn: 'CN=subject' } });
    });

    test('shows a refusal at the file field and still uploads the content', async ({ mount, page }) => {
        await mount(<CertificateUploadDialogWithStore />);

        await load(page, chain);
        await expect(page.getByTestId('inspected')).toHaveText(JSON.stringify([base64(leaf)]));
        await page.getByRole('button', { name: 'refuse' }).click();

        await expect(page.getByText(UNREADABLE)).toBeVisible();
        await expect(page.locator('textarea')).toHaveAttribute('aria-invalid', 'true');
        const uploaded = await upload(page);
        expect(uploaded.fileContent).toBe(base64(chain));
        expect(uploaded.certificate).toBeUndefined();
    });

    test('inspects nothing for a user without either permission, who can still upload', async ({ mount, page }) => {
        await mount(<CertificateUploadDialogWithStore granted={[]} />);

        await load(page, chain);

        await expect(page.getByTestId('inspected')).toHaveText('[]');
        await expect(page.getByRole('cell')).toHaveCount(0);
        await expect(page.getByText(UNREADABLE)).toHaveCount(0);
        const uploaded = await upload(page);
        expect(uploaded.fileContent).toBe(base64(chain));
        expect(uploaded.certificate).toBeUndefined();
    });

    test('neither shows nor uploads content that was emptied', async ({ mount, page }) => {
        await mount(<CertificateUploadDialogWithStore inspection={inspection} />);
        await load(page, chain);
        await expect(page.getByTestId('inspected')).toHaveText(JSON.stringify([base64(leaf)]));
        await page.getByRole('button', { name: 'answer' }).click();
        await expect(page.getByRole('cell', { name: 'CN=subject' })).toBeVisible();

        await page.locator('textarea').fill('');

        await expect(page.getByRole('cell')).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Upload', exact: true })).toBeDisabled();
    });
});
