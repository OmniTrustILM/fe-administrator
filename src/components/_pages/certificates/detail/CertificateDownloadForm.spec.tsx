import { readFileSync } from 'node:fs';
import type { UnknownAction } from '@reduxjs/toolkit';
import { test, expect, type Locator, type Page } from '../../../../../playwright/ct-test';
import { CertificateDownloadFormTestWrapper } from './CertificateDownloadFormTestWrapper';
import { actions as certificateActions } from 'ducks/certificates';
import { actions as userInterfaceActions } from 'ducks/user-interface';
import { CertificateFormat, CertificateFormatEncoding, CertificateType } from 'types/openapi';

const PKCS12_OPTION_LABEL = 'PKCS12 – certificate, private key and chain (.p12)';

const downloadCertificateRequests = (actions: UnknownAction[]) =>
    actions.filter(certificateActions.downloadCertificate.match).map((action) => action.payload);

async function chooseFormat(page: Page, optionName: string) {
    await page.getByTestId('select-certificateFormat-trigger').click();
    await page.getByRole('option', { name: optionName }).click();
}

/** A text field stays read-only until it is focused, so it is clicked before it is filled. */
async function enterText(field: Locator, value: string) {
    await field.click();
    await field.fill(value);
}

test.describe('CertificateDownloadForm', () => {
    test('offers the PKCS12 format only when the certificate is keystoreAvailable', async ({ mount, page }) => {
        await mount(<CertificateDownloadFormTestWrapper keystoreAvailable />);

        await page.getByTestId('select-certificateFormat-trigger').click();
        await expect(page.getByRole('option', { name: PKCS12_OPTION_LABEL })).toBeVisible();
    });

    test('does not offer the PKCS12 format when the certificate is not keystoreAvailable', async ({ mount, page }) => {
        await mount(<CertificateDownloadFormTestWrapper keystoreAvailable={false} />);

        await page.getByTestId('select-certificateFormat-trigger').click();
        await expect(page.getByRole('option', { name: PKCS12_OPTION_LABEL })).toHaveCount(0);
    });

    test('does not offer the PKCS12 format without the key export permission', async ({ mount, page }) => {
        await mount(<CertificateDownloadFormTestWrapper canExportKeys={false} />);

        await page.getByTestId('select-certificateFormat-trigger').click();
        await expect(page.getByRole('option', { name: 'Raw' })).toBeVisible();
        await expect(page.getByRole('option', { name: PKCS12_OPTION_LABEL })).toHaveCount(0);
    });

    test('does not offer the PKCS12 format when keystoreAvailable but the key has no private item', async ({ mount, page }) => {
        await mount(<CertificateDownloadFormTestWrapper keystoreAvailable hasPrivateKeyItem={false} />);

        await page.getByTestId('select-certificateFormat-trigger').click();
        await expect(page.getByRole('option', { name: PKCS12_OPTION_LABEL })).toHaveCount(0);
    });

    test('spaces the chain switch from the format, and the format from the PKCS12 password', async ({ mount, page }) => {
        await mount(<CertificateDownloadFormTestWrapper keystoreAvailable />);
        const boxOf = async (locator: Locator) => (await locator.boundingBox())!;

        const chainSwitch = await boxOf(page.getByTestId('switch-certificateChainSwitch'));
        const formatLabel = await boxOf(page.locator('label[for="certificateFormat"]'));
        expect(formatLabel.y - (chainSwitch.y + chainSwitch.height)).toBeGreaterThanOrEqual(12);

        await chooseFormat(page, PKCS12_OPTION_LABEL);

        const format = await boxOf(page.getByTestId('select-certificateFormat-trigger'));
        const passwordLabel = await boxOf(page.locator('label[for="passphrase"]'));
        expect(passwordLabel.y - (format.y + format.height)).toBeGreaterThanOrEqual(12);
    });

    test('shows no chain switch once PKCS12 is chosen, whose container always carries the chain', async ({ mount, page }) => {
        await mount(<CertificateDownloadFormTestWrapper keystoreAvailable />);

        await chooseFormat(page, PKCS12_OPTION_LABEL);

        await expect(page.getByTestId('switch-certificateChainSwitch')).toHaveCount(0);
        await chooseFormat(page, 'Raw');
        await expect(page.getByTestId('switch-certificateChainSwitch')).toBeVisible();
    });

    test('choosing PKCS12 shows the password fields and the info text in place of the encoding choice', async ({ mount, page }) => {
        await mount(<CertificateDownloadFormTestWrapper keystoreAvailable />);

        await chooseFormat(page, PKCS12_OPTION_LABEL);

        await expect(page.getByTestId('text-input-passphrase')).toBeVisible();
        await expect(page.getByTestId('text-input-passphraseConfirmation')).toBeVisible();
        await expect(
            page.getByText(
                'The container is protected with your password. Downloading requires the key export permission and is audit-logged.',
            ),
        ).toBeVisible();
        await expect(page.getByTestId('select-certificateEncoding-trigger')).toHaveCount(0);
    });

    test('keeps the modal open on Escape while a PKCS12 download runs, and closes it on Escape once it has ended', async ({
        mount,
        page,
    }) => {
        const refusal = 'Failed to download the certificate with its private key (403): The key export permission is missing';
        await mount(<CertificateDownloadFormTestWrapper inGlobalModal exportAnswer={{ delay: 1000, error: refusal }} />);
        const modal = page.getByRole('dialog', { name: 'Download' });
        await chooseFormat(page, PKCS12_OPTION_LABEL);
        await enterText(modal.getByTestId('text-input-passphrase'), 'correct horse battery');
        await enterText(modal.getByTestId('text-input-passphraseConfirmation'), 'correct horse battery');
        await modal.getByRole('button', { name: 'Download' }).click();
        await expect(modal.getByRole('button', { name: 'Downloading...' })).toBeDisabled();

        await page.keyboard.press('Escape');

        await expect(modal.getByRole('alert')).toHaveText(refusal);
        await page.keyboard.press('Escape');
        await expect(modal).toHaveCount(0);
    });

    test('locks the format while a PKCS12 download runs', async ({ mount, page }) => {
        await mount(<CertificateDownloadFormTestWrapper inGlobalModal />);
        const modal = page.getByRole('dialog', { name: 'Download' });
        await chooseFormat(page, PKCS12_OPTION_LABEL);
        await enterText(modal.getByTestId('text-input-passphrase'), 'correct horse battery');
        await enterText(modal.getByTestId('text-input-passphraseConfirmation'), 'correct horse battery');
        await modal.getByRole('button', { name: 'Download' }).click();
        await expect(modal.getByRole('button', { name: 'Downloading...' })).toBeDisabled();

        await expect(modal.getByTestId('select-certificateFormat-trigger')).toBeDisabled();
    });

    test('shows only the Format select until a format is chosen', async ({ mount, page }) => {
        await mount(<CertificateDownloadFormTestWrapper keystoreAvailable />);

        await expect(page.getByTestId('select-certificateFormat-trigger')).toBeVisible();
        await expect(page.getByTestId('select-certificateEncoding-trigger')).toHaveCount(0);
        await expect(page.getByTestId('text-input-passphrase')).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Submit' })).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Download' })).toHaveCount(0);
    });

    test('offers Cancel, which closes the dialog, until a format is chosen', async ({ mount, page }) => {
        const actions: UnknownAction[] = [];
        await mount(<CertificateDownloadFormTestWrapper keystoreAvailable onAction={(action) => actions.push(action)} />);

        await page.getByRole('button', { name: 'Cancel' }).click();

        await expect.poll(() => actions.some((action) => userInterfaceActions.hideGlobalModal.match(action))).toBe(true);
        await chooseFormat(page, 'Raw');
        await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Close' })).toBeVisible();
    });

    test('choosing a plain format reveals the encoding choice and requests the certificate in that format and encoding', async ({
        mount,
        page,
    }) => {
        const actions: UnknownAction[] = [];
        await mount(<CertificateDownloadFormTestWrapper keystoreAvailable onAction={(action) => actions.push(action)} />);

        await chooseFormat(page, 'Raw');
        await expect(page.getByTestId('select-certificateEncoding-trigger')).toBeVisible();

        await page.getByTestId('select-certificateEncoding-trigger').click();
        await page.getByRole('option', { name: 'PEM' }).click();
        await page.getByRole('button', { name: 'Submit' }).click();

        await expect
            .poll(() => downloadCertificateRequests(actions))
            .toEqual([{ uuid: 'certificate-uuid', certificateFormat: 'raw', encoding: 'pem' }]);
    });

    test('names the downloaded file after the display name and the serial number', async ({ mount, page }) => {
        await mount(
            <CertificateDownloadFormTestWrapper
                naming={{ displayName: 'web-01 host key', commonName: 'web-01.example', serialNumber: '0a' }}
                certificateDownloadContent="YQ=="
            />,
        );
        await chooseFormat(page, 'Raw');
        await page.getByTestId('select-certificateEncoding-trigger').click();
        await page.getByRole('option', { name: 'PEM' }).click();
        const download = page.waitForEvent('download');

        await page.getByRole('button', { name: 'Submit' }).click();

        expect((await download).suggestedFilename()).toBe('web-01 host key_0a.pem');
    });
});

test.describe('CertificateDownloadForm — a CVC', () => {
    const cvcNaming = {
        displayName: 'SEILMTERM00001',
        commonName: undefined,
        serialNumber: undefined,
        certificateType: CertificateType.Cvc,
    };

    test('offers the raw DER only, with no format, encoding or chain to choose', async ({ mount, page }) => {
        await mount(<CertificateDownloadFormTestWrapper naming={cvcNaming} />);

        await expect(page.getByText('The certificate is downloaded as the raw DER encoding.')).toBeVisible();
        await expect(page.getByTestId('select-certificateFormat-trigger')).toHaveCount(0);
        await expect(page.getByTestId('switch-certificateChainSwitch')).toHaveCount(0);
    });

    test('requests the single certificate in the raw format and the DER encoding', async ({ mount, page }) => {
        const actions: UnknownAction[] = [];
        await mount(<CertificateDownloadFormTestWrapper naming={cvcNaming} onAction={(action) => actions.push(action)} />);

        await page.getByRole('button', { name: 'Download' }).click();

        expect(downloadCertificateRequests(actions)).toEqual([
            { certificateFormat: CertificateFormat.Raw, uuid: 'certificate-uuid', encoding: CertificateFormatEncoding.Der },
        ]);
    });

    test('disables the download and says it is downloading while the certificate is fetched', async ({ mount, page }) => {
        await mount(<CertificateDownloadFormTestWrapper naming={cvcNaming} />);

        await page.getByRole('button', { name: 'Download' }).click();

        await expect(page.getByRole('button', { name: 'Downloading' })).toBeDisabled();
    });

    test('saves the returned DER under the display name, as a .cvc file', async ({ mount, page }) => {
        const der = Buffer.from([0x7f, 0x21, 0x03, 0x01, 0x02, 0x03]);
        await mount(<CertificateDownloadFormTestWrapper naming={cvcNaming} certificateDownloadContent={der.toString('base64')} />);
        const download = page.waitForEvent('download');

        await page.getByRole('button', { name: 'Download' }).click();

        const saved = await download;
        expect(saved.suggestedFilename()).toBe('SEILMTERM00001.cvc');
        expect(readFileSync(await saved.path())).toEqual(der);
    });

    test('names and saves the download after the certificate it was requested for, though the detail has since changed', async ({
        mount,
        page,
    }) => {
        const der = Buffer.from([0x7f, 0x21, 0x03, 0x01, 0x02, 0x03]);
        const otherCertificate = {
            displayName: 'web-server-01.omnitrust.com',
            commonName: 'web-server-01.omnitrust.com',
            serialNumber: undefined,
            certificateType: CertificateType.X509,
        };
        await mount(
            <CertificateDownloadFormTestWrapper
                naming={cvcNaming}
                namingWhenAnswered={otherCertificate}
                certificateDownloadContent={der.toString('base64')}
            />,
        );
        const download = page.waitForEvent('download');

        await page.getByRole('button', { name: 'Download' }).click();

        const saved = await download;
        expect(saved.suggestedFilename()).toBe('SEILMTERM00001.cvc');
        expect(readFileSync(await saved.path())).toEqual(der);
    });
});
