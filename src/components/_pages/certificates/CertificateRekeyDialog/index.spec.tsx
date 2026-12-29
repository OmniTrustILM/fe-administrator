import type { Page } from '@playwright/test';
import { testInitialState } from 'ducks/test-reducers';
import type { AttributeDescriptorModel } from 'types/attributes';
import type { CertificateDetailResponseModel, CertificateRegistrationRequestModel } from 'types/certificate';
import { AttributeContentType, AttributeType, CertificateRegistrationState, CertificateState, CertificateType } from 'types/openapi';
import { signatureAlgorithmAttributeUuid } from 'utils/attributes/signatureAlgorithm';
import { expect, test } from '../../../../../playwright/ct-test';
import { CertificateRekeyDialogTestWrapper } from './CertificateRekeyDialogTestWrapper';
import {
    csrInspection,
    holdClock,
    passInspectionDelay,
    UNREADABLE_REQUEST,
    uploadedCsr,
} from 'components/_pages/test-utils/requestPreview';

const renewDescriptor: AttributeDescriptorModel = {
    type: AttributeType.Data,
    name: 'renewField',
    uuid: 'renew-data-uuid-1',
    contentType: AttributeContentType.String,
    properties: { label: 'Renew Field', required: false, readOnly: false, visible: true, list: false, multiSelect: false },
} as AttributeDescriptorModel;

const withRenewSchema = { certificates: { ...testInitialState.certificates, renewAttributes: [renewDescriptor] } };

const signatureDescriptor: AttributeDescriptorModel = {
    type: AttributeType.Data,
    name: 'signatureField',
    uuid: 'signature-data-uuid-1',
    contentType: AttributeContentType.String,
    properties: { label: 'Signature Field', required: true, readOnly: false, visible: true, list: false, multiSelect: false },
} as AttributeDescriptorModel;

const withRenewAndSignatureSchemas = {
    ...withRenewSchema,
    tokenprofiles: { tokenProfiles: [{ uuid: 'token-profile-uuid', name: 'Token Profile' }] },
    cryptographicKeys: {
        cryptographicKeyPairs: [
            { uuid: 'new-key-uuid', name: 'New Key', tokenProfileUuid: 'token-profile-uuid', tokenInstanceUuid: 'token-uuid', items: [] },
        ],
        altCryptographicKeyPairs: [],
    },
    cryptographicOperations: { signatureAttributeDescriptors: [signatureDescriptor], altSignatureAttributeDescriptors: [] },
};

const dispatched = async (page: Page): Promise<{ type: string; payload?: unknown }[]> =>
    JSON.parse((await page.getByTestId('dispatched').textContent()) ?? '[]');

const chooseExternalCsr = async (page: Page, content = 'csr-content') => {
    await page.getByTestId('select-uploadCsr-trigger').click();
    await page.getByRole('option', { name: 'External' }).click();
    await page.locator('textarea').fill(content);
};

const inspections = async (page: Page) => (await dispatched(page)).filter((action) => action.type === 'inspections/inspectFile').length;

const chooseNewKey = async (page: Page) => {
    await page.getByTestId('select-uploadCsr-trigger').click();
    await page.getByRole('option', { name: 'Existing Key' }).click();
    await page.getByTestId('select-tokenProfile-trigger').click();
    await page.getByRole('option', { name: 'Token Profile' }).click();
    await page.getByTestId('select-keySelect-trigger').click();
    await page.getByRole('option', { name: 'New Key' }).click();
};

test.describe('CertificateRekeyDialog', () => {
    test('asks for the renew schema, since a rekey is a renew at the authority', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper />);

        await expect
            .poll(() => dispatched(page))
            .toContainEqual({
                type: 'certificates/getRenewAttributes',
                payload: { raProfileUuid: 'ra-profile-uuid', authorityUuid: 'authority-uuid' },
            });
        await expect(page.getByText('Renew Attributes')).toHaveCount(0);
    });

    test('renders the renew schema and sends the entered values on the rekey request', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper preloadedState={withRenewSchema} />);

        await expect(page.getByText('Renew Attributes')).toBeVisible();
        await chooseExternalCsr(page);
        const field = page.getByTestId('text-input-__attributes__renew__.renewField');
        await field.click();
        await field.fill('renew-value');
        await page.getByTestId('progress-button').click();

        await expect.poll(async () => (await dispatched(page)).some((a) => a.type === 'certificates/rekeyCertificate')).toBe(true);
        const rekey = (await dispatched(page)).find((a) => a.type === 'certificates/rekeyCertificate');
        expect(rekey?.payload).toMatchObject({
            uuid: 'certificate-uuid',
            raProfileUuid: 'ra-profile-uuid',
            authorityUuid: 'authority-uuid',
            rekey: { attributes: [{ name: 'renewField', uuid: 'renew-data-uuid-1', content: [{ data: 'renew-value' }] }] },
        });
    });

    test('a required signature attribute behind the renew tab blocks the rekey until it is filled', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper preloadedState={withRenewAndSignatureSchemas} />);

        await chooseNewKey(page);
        await expect(page.getByRole('tab', { name: 'Signature Attributes' })).toBeVisible();
        await expect(page.getByTestId('progress-button')).toBeDisabled();

        await page.getByRole('tab', { name: 'Signature Attributes' }).click();
        const field = page.getByTestId('text-input-__attributes__signatureAttributes__.signatureField');
        await field.click();
        await field.fill('signature-value');
        await expect(page.getByTestId('progress-button')).toBeEnabled();
    });

    test('an empty schema rekeys with no attributes', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper />);

        await chooseExternalCsr(page);
        await page.getByTestId('progress-button').click();

        await expect.poll(async () => (await dispatched(page)).some((a) => a.type === 'certificates/rekeyCertificate')).toBe(true);
        const rekey = (await dispatched(page)).find((a) => a.type === 'certificates/rekeyCertificate');
        expect(rekey?.payload).toMatchObject({ rekey: { attributes: [] } });
    });
});

const fixedSignatureAlgorithm = {
    type: AttributeType.Data,
    uuid: signatureAlgorithmAttributeUuid,
    name: 'signatureAlgorithm',
    version: 3,
    schemaVersion: 'v3',
    contentType: AttributeContentType.String,
    content: [{ contentType: AttributeContentType.String, data: 'ML-DSA-65', reference: 'ML-DSA-65 (Dilithium)' }],
    properties: { label: 'Signature Algorithm', required: true, readOnly: false, visible: true, list: true, multiSelect: false },
} as unknown as AttributeDescriptorModel;

const withSignatureSchema = (signatureAttributeDescriptors: AttributeDescriptorModel[]) => ({
    ...withRenewAndSignatureSchemas,
    cryptographicOperations: { signatureAttributeDescriptors, altSignatureAttributeDescriptors: [] },
});

const rekeySignatureAttributes = async (page: Page) => {
    await page.getByTestId('progress-button').click();
    await expect.poll(async () => (await dispatched(page)).some((a) => a.type === 'certificates/rekeyCertificate')).toBe(true);
    const rekey = (await dispatched(page)).find((a) => a.type === 'certificates/rekeyCertificate') as
        | { payload: { rekey: { signatureAttributes: unknown[] } } }
        | undefined;
    return rekey?.payload.rekey.signatureAttributes;
};

test.describe('CertificateRekeyDialog — signature attributes', () => {
    test("sends the new key's only signature algorithm without asking for it", async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper preloadedState={withSignatureSchema([fixedSignatureAlgorithm])} />);

        await chooseNewKey(page);

        await page.getByRole('tab', { name: 'Signature Attributes' }).click();
        await expect(page.getByRole('button', { name: 'Select Signature Algorithm' })).toHaveCount(0);
        expect(await rekeySignatureAttributes(page)).toEqual([
            expect.objectContaining({ uuid: signatureAlgorithmAttributeUuid, content: [expect.objectContaining({ data: 'ML-DSA-65' })] }),
        ]);
    });

    test('sends no signature attributes with an external request, even after a key was chosen', async ({ mount, page }) => {
        await mount(
            <CertificateRekeyDialogTestWrapper preloadedState={withSignatureSchema([signatureDescriptor, fixedSignatureAlgorithm])} />,
        );

        await chooseNewKey(page);
        await page.getByRole('tab', { name: 'Signature Attributes' }).click();
        const field = page.getByTestId('text-input-__attributes__signatureAttributes__.signatureField');
        await field.click();
        await field.fill('signature-value');
        await chooseExternalCsr(page);

        expect(await rekeySignatureAttributes(page)).toEqual([]);
    });

    test('sends no alternative signature attributes with an external request', async ({ mount, page }) => {
        const hybridCertificate = {
            uuid: 'certificate-uuid',
            commonName: 'hybrid-certificate',
            state: CertificateState.Issued,
            raProfile: { uuid: 'ra-profile-uuid', name: 'Test RA Profile', authorityInstanceUuid: 'authority-uuid' },
            altKey: { uuid: 'alt-key-uuid', name: 'Alt Key', tokenProfileUuid: 'token-profile-uuid', items: [] },
        } as unknown as CertificateDetailResponseModel;
        await mount(
            <CertificateRekeyDialogTestWrapper
                certificate={hybridCertificate}
                preloadedState={{
                    ...withRenewAndSignatureSchemas,
                    cryptographicOperations: {
                        signatureAttributeDescriptors: [],
                        altSignatureAttributeDescriptors: [fixedSignatureAlgorithm],
                    },
                }}
            />,
        );

        await chooseExternalCsr(page);
        await page.getByTestId('progress-button').click();
        await expect.poll(async () => (await dispatched(page)).some((a) => a.type === 'certificates/rekeyCertificate')).toBe(true);

        const rekey = (await dispatched(page)).find((a) => a.type === 'certificates/rekeyCertificate') as
            | { payload: { rekey: { altKeyUuid?: string; altSignatureAttributes?: unknown[] } } }
            | undefined;
        expect(rekey?.payload.rekey).toMatchObject({ altKeyUuid: 'alt-key-uuid', altSignatureAttributes: [] });
    });
});

const rekeyRequest = async (page: Page) =>
    (await dispatched(page)).find((a) => a.type === 'certificates/rekeyCertificate') as
        | { type: string; payload?: { rekey?: { authorizationSecret?: string; keyUuid?: string; request?: string } } }
        | undefined;

test.describe('CertificateRekeyDialog — challenge', () => {
    test('a certificate without a registration rekeys with no challenge input', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper />);

        await expect(page.locator('#rekeyAuthorizationSecret')).toHaveCount(0);
        await chooseExternalCsr(page);
        await page.getByTestId('progress-button').click();

        await expect.poll(() => rekeyRequest(page)).toBeTruthy();
        expect((await rekeyRequest(page))?.payload?.rekey?.authorizationSecret).toBeUndefined();
    });

    test('a Locked registration asks for no challenge and leaves Core to refuse', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper registrationState={CertificateRegistrationState.Locked} />);

        await expect(page.locator('#rekeyAuthorizationSecret')).toHaveCount(0);
        await chooseExternalCsr(page);
        await expect(page.getByTestId('progress-button')).toBeEnabled();
    });

    test('an Active registration requires the challenge and sends it as authorizationSecret', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper registrationState={CertificateRegistrationState.Active} />);

        await expect(page.locator('#rekeyAuthorizationSecret')).toHaveAttribute('type', 'password');
        await chooseExternalCsr(page);
        await expect(page.getByTestId('progress-button')).toBeDisabled();

        await page.locator('#rekeyAuthorizationSecret').fill('holder-challenge');
        await page.getByTestId('progress-button').click();

        await expect.poll(() => rekeyRequest(page)).toBeTruthy();
        expect((await rekeyRequest(page))?.payload?.rekey?.authorizationSecret).toBe('holder-challenge');
    });

    test('a failed rekey keeps the dialog open with the Core message inline', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper registrationState={CertificateRegistrationState.Active} />);

        await chooseExternalCsr(page);
        await page.locator('#rekeyAuthorizationSecret').fill('wrong-challenge');
        await page.getByTestId('progress-button').click();
        await expect.poll(() => rekeyRequest(page)).toBeTruthy();
        await page.getByTestId('simulate-rekey-failure').click();

        await expect(page.getByTestId('rekeyDialogError')).toContainText('locked after too many failed attempts');
        await expect(page.getByTestId('rekeyDialogError').locator('li')).toHaveCSS('white-space', 'pre-line');
        await expect(page.getByTestId('dialog-closed')).toHaveCount(0);
    });

    test('cannot be cancelled while a rekey is in flight', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper />);

        await chooseExternalCsr(page);
        await page.getByTestId('progress-button').click();
        await expect.poll(() => rekeyRequest(page)).toBeTruthy();

        await expect(page.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    });

    test('a confirmed rekey closes the dialog', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper />);

        await chooseExternalCsr(page);
        await page.getByTestId('progress-button').click();
        await expect.poll(() => rekeyRequest(page)).toBeTruthy();
        await page.getByTestId('simulate-rekey-success').click();

        await expect(page.getByTestId('dialog-closed')).toBeAttached();
    });

    test('clears a stale error when it opens', async ({ mount, page }) => {
        await mount(
            <CertificateRekeyDialogTestWrapper
                preloadedState={{ certificates: { ...testInitialState.certificates, rekeyErrorMessage: 'stale' } }}
            />,
        );

        await expect(page.getByTestId('rekeyDialogError')).toHaveCount(0);
    });
});

const switchToRegister = async (page: Page) => {
    await page.getByText('Register instead of rekeying now').click();
};

test.describe('CertificateRekeyDialog — Register switch', () => {
    test('replaces the key source with the identity of the source', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper registrationState={CertificateRegistrationState.Active} />);
        await switchToRegister(page);

        await expect(page.getByTestId('select-uploadCsr-trigger')).toHaveCount(0);
        await expect(page.locator('#rekeyAuthorizationSecret')).toHaveCount(0);
        await expect(page.getByTestId('successorIdentity')).toContainText('CN=test-certificate');
        await expect(page.getByTestId('progress-button')).toHaveText('Register');
    });

    test('stages a successor of the rekeyed certificate and sends no rekey', async ({ mount, page }) => {
        const registrations: CertificateRegistrationRequestModel[] = [];
        await mount(<CertificateRekeyDialogTestWrapper onRegister={(request) => registrations.push(request)} />);
        await switchToRegister(page);
        await page.getByTestId('progress-button').click();

        await expect.poll(() => registrations).toHaveLength(1);
        expect(registrations[0]).toMatchObject({
            sourceCertificateUuid: 'certificate-uuid',
            subjectDn: 'CN=test-certificate',
            subjectAltName: 'DNS:test.example',
        });
        expect(registrations[0].authorizationSecret).toBeUndefined();
        expect(await rekeyRequest(page)).toBeUndefined();
    });

    test('asks for the connector attributes of the RA profile', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper />);
        await switchToRegister(page);

        const registerAttributesRequest = async () =>
            (await dispatched(page)).find((action) => action.type === 'certificates/getRegisterAttributes')?.payload;
        await expect.poll(registerAttributesRequest).toEqual({ raProfileUuid: 'ra-profile-uuid', authorityUuid: 'authority-uuid' });
        expect(await registerAttributesRequest()).toEqual({ raProfileUuid: 'ra-profile-uuid', authorityUuid: 'authority-uuid' });
    });

    test('an Active source requires a challenge for the successor and sends it', async ({ mount, page }) => {
        const registrations: CertificateRegistrationRequestModel[] = [];
        await mount(
            <CertificateRekeyDialogTestWrapper
                registrationState={CertificateRegistrationState.Active}
                onRegister={(request) => registrations.push(request)}
            />,
        );
        await switchToRegister(page);

        await expect(page.getByTestId('progress-button')).toBeDisabled();
        await page.locator('#successorAuthorizationSecret').fill('successor-challenge');
        await page.getByTestId('progress-button').click();

        await expect.poll(() => registrations).toHaveLength(1);
        expect(registrations[0].authorizationSecret).toBe('successor-challenge');
    });

    test('does not rekey with a pasted CSR of only whitespace', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper />);
        await chooseExternalCsr(page);
        await expect(page.getByTestId('progress-button')).toBeEnabled();

        await page.locator('textarea').fill('  \n  ');

        await expect(page.getByTestId('progress-button')).toBeDisabled();
    });

    test('an unfinished key choice left behind does not hold the registration back', async ({ mount, page }) => {
        const registrations: CertificateRegistrationRequestModel[] = [];
        await mount(<CertificateRekeyDialogTestWrapper onRegister={(request) => registrations.push(request)} />);
        await page.getByTestId('select-uploadCsr-trigger').click();
        await page.getByRole('option', { name: 'Existing Key' }).click();
        await expect(page.getByTestId('select-tokenProfile-trigger')).toBeVisible();

        await switchToRegister(page);
        await page.getByTestId('progress-button').click();

        await expect.poll(() => registrations).toHaveLength(1);
    });

    test('a required connector attribute left empty keeps the dialog open and stages nothing', async ({ mount, page }) => {
        const registrations: CertificateRegistrationRequestModel[] = [];
        const requiredRegisterDescriptor = {
            ...renewDescriptor,
            name: 'registerField',
            uuid: 'register-data-uuid-1',
            properties: { ...renewDescriptor.properties, label: 'Register Field', required: true },
        } as AttributeDescriptorModel;
        await mount(
            <CertificateRekeyDialogTestWrapper
                preloadedState={{
                    certificates: {
                        ...testInitialState.certificates,
                        registerAttributes: { 'ra-profile-uuid': [requiredRegisterDescriptor] },
                    },
                }}
                onRegister={(request) => registrations.push(request)}
            />,
        );
        await switchToRegister(page);
        await page.getByTestId('progress-button').click();

        await expect(page.getByText('Required Field')).toBeVisible();
        expect(registrations).toHaveLength(0);
        await expect(page.getByTestId('dialog-closed')).toHaveCount(0);
    });

    test('a past issuance window is named as the reason Register is disabled', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper />);
        await switchToRegister(page);

        await page.locator('#successorAuthorizationSecret').fill('successor-challenge');
        await page.locator('#successorExpiresAt').dispatchEvent('click');
        await page.getByRole('button', { name: 'Previous' }).click();
        await page.getByRole('button', { name: '15', exact: true }).click();

        await expect(page.getByText('Issuance window must be a future date')).toBeVisible();
        await expect(page.getByTestId('progress-button')).toBeDisabled();
    });

    test('a field added by a connector callback does not survive a trip through Register', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper preloadedState={withRenewAndSignatureSchemas} />);
        await chooseNewKey(page);
        await page.getByRole('tab', { name: 'Signature Attributes' }).click();
        await page.getByTestId('simulate-signature-callback').click();
        await expect(page.getByTestId('text-input-__attributes__signatureAttributes__.callbackField')).toBeVisible();

        await switchToRegister(page);
        await switchToRegister(page);
        await chooseNewKey(page);
        await page.getByRole('tab', { name: 'Signature Attributes' }).click();
        const field = page.getByTestId('text-input-__attributes__signatureAttributes__.signatureField');
        await field.click();
        await field.fill('signature-value');

        await expect(page.getByTestId('text-input-__attributes__signatureAttributes__.callbackField')).toHaveCount(0);
        await expect(page.getByTestId('progress-button')).toBeEnabled();
    });

    test('switching back to rekey reloads the keys of the restored token profile', async ({ mount, page }) => {
        const certificate = {
            uuid: 'certificate-uuid',
            displayName: 'test-certificate',
            commonName: 'test-certificate',
            subjectAlternativeNames: { dNSName: ['test.example'] },
            raProfile: { uuid: 'ra-profile-uuid', name: 'Test RA Profile', authorityInstanceUuid: 'authority-uuid' },
            key: { uuid: 'current-key-uuid', name: 'Current Key', tokenProfileUuid: 'current-token-profile-uuid' },
        } as unknown as CertificateDetailResponseModel;
        await mount(
            <CertificateRekeyDialogTestWrapper
                certificate={certificate}
                preloadedState={{
                    ...withRenewAndSignatureSchemas,
                    tokenprofiles: {
                        tokenProfiles: [
                            { uuid: 'current-token-profile-uuid', name: 'Current Profile' },
                            { uuid: 'token-profile-uuid', name: 'Token Profile' },
                        ],
                    },
                }}
            />,
        );
        await chooseNewKey(page);

        await switchToRegister(page);
        await switchToRegister(page);

        const lastKeyPairsRequest = async () =>
            (await dispatched(page)).findLast((a) => a.type === 'cryptographicKeys/listCryptographicKeyPairs')?.payload;
        await expect.poll(lastKeyPairsRequest).toEqual({ tokenProfileUuid: 'current-token-profile-uuid', store: 'normal' });
        expect(await lastKeyPairsRequest()).toEqual({ tokenProfileUuid: 'current-token-profile-uuid', store: 'normal' });
    });

    test('switching back to rekey clears the registration error and restores the key source', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper />);
        await switchToRegister(page);
        await page.getByTestId('progress-button').click();
        await page.getByTestId('simulate-register-failure').click();
        await expect(page.getByTestId('rekeyDialogError')).toBeVisible();

        await switchToRegister(page);

        await expect(page.getByTestId('rekeyDialogError')).toHaveCount(0);
        await expect(page.getByTestId('select-uploadCsr-trigger')).toBeVisible();
        await expect(page.getByTestId('progress-button')).toHaveText('Rekey');
    });

    test('cannot be cancelled while a registration is in flight', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper />);
        await switchToRegister(page);
        await page.getByTestId('progress-button').click();

        await expect(page.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    });

    test('a failed registration keeps the dialog open with the Core message inline', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper />);
        await switchToRegister(page);
        await page.getByTestId('progress-button').click();
        await page.getByTestId('simulate-register-failure').click();

        await expect(page.getByTestId('rekeyDialogError')).toContainText('Cannot register a successor of an archived certificate.');
        await expect(page.getByTestId('dialog-closed')).toHaveCount(0);
    });

    test('a confirmed registration closes the dialog', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper />);
        await switchToRegister(page);
        await page.getByTestId('progress-button').click();
        await page.getByTestId('simulate-register-success').click();

        await expect(page.getByTestId('dialog-closed')).toBeAttached();
    });
});

test.describe('CertificateRekeyDialog — a CVC', () => {
    const cvcCertificate = {
        uuid: 'cvc-uuid',
        displayName: 'SEILMTERM00001',
        state: CertificateState.Issued,
        certificateType: CertificateType.Cvc,
        privateKeyAvailability: false,
        raProfile: { uuid: 'ra-profile-uuid', name: 'Test RA Profile', authorityInstanceUuid: 'authority-uuid' },
    } as CertificateDetailResponseModel;
    const requestBytes = Buffer.from([0x67, 0x82, 0x01, 0xe9, 0x7f, 0x21, 0x05, 0x01, 0x02, 0x03, 0x04, 0x05]);

    test('asks for the CV request without a key source to choose', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper certificate={cvcCertificate} />);

        await page.getByTestId('select-uploadCsr-trigger').click();

        await expect(page.getByRole('option', { name: 'External', exact: true })).toBeVisible();
        await expect(page.getByRole('option', { name: 'Existing Key' })).toHaveCount(0);
        await expect(page.getByText('Register instead of rekeying now')).toHaveCount(0);
    });

    test('rekeys with the uploaded request, in the CV request format', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper certificate={cvcCertificate} />);

        await page
            .locator('input[type="file"]')
            .setInputFiles({ name: 'rekey.cvreq', mimeType: 'application/octet-stream', buffer: requestBytes });
        await expect(page.getByTestId('progress-button')).toBeEnabled();
        await page.getByTestId('progress-button').click();

        await expect.poll(async () => (await dispatched(page)).some((a) => a.type === 'certificates/rekeyCertificate')).toBe(true);
        const rekey = (await dispatched(page)).find((a) => a.type === 'certificates/rekeyCertificate');
        expect(rekey?.payload).toMatchObject({ rekey: { format: 'cvc', request: requestBytes.toString('base64') } });
    });

    test('does not rekey with a request whose content was cleared', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper certificate={cvcCertificate} />);
        await page
            .locator('input[type="file"]')
            .setInputFiles({ name: 'rekey.cvreq', mimeType: 'application/octet-stream', buffer: requestBytes });
        await expect(page.getByTestId('progress-button')).toBeEnabled();
        const resets = async () => (await dispatched(page)).filter((action) => action.type === 'inspections/resetInspection').length;
        const resetsBefore = await resets();

        await page.getByLabel('File content').fill('');

        await expect(page.getByTestId('progress-button')).toBeDisabled();
        await expect.poll(resets).toBeGreaterThan(resetsBefore);
    });

    test('rekeys with a pasted request in its single base64 encoding', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper certificate={cvcCertificate} />);

        await page.getByLabel('File content').fill(requestBytes.toString('base64'));
        await page.getByTestId('progress-button').click();

        await expect.poll(async () => (await dispatched(page)).some((a) => a.type === 'certificates/rekeyCertificate')).toBe(true);
        const rekey = (await dispatched(page)).find((a) => a.type === 'certificates/rekeyCertificate');
        expect(rekey?.payload).toMatchObject({ rekey: { format: 'cvc', request: requestBytes.toString('base64') } });
    });

    test('does not rekey with a plain CV request, which Core refuses without the outer signature', async ({ mount, page }) => {
        await mount(<CertificateRekeyDialogTestWrapper certificate={cvcCertificate} />);

        await page
            .locator('input[type="file"]')
            .setInputFiles({ name: 'plain.cvreq', mimeType: 'application/octet-stream', buffer: Buffer.from([0x7f, 0x21, 0x05, 0x01]) });

        await expect(page.getByText(/must be authenticated with the key of the current certificate/)).toBeVisible();
        await expect(page.getByTestId('progress-button')).toBeDisabled();
    });

    test('asks for no preview of a CV request', async ({ mount, page }) => {
        await holdClock(page);
        await mount(<CertificateRekeyDialogTestWrapper certificate={cvcCertificate} />);
        await page
            .locator('input[type="file"]')
            .setInputFiles({ name: 'rekey.cvreq', mimeType: 'application/octet-stream', buffer: requestBytes });
        await expect(page.getByTestId('progress-button')).toBeEnabled();
        await passInspectionDelay(page);

        expect(await inspections(page)).toBe(0);
    });
});

test.describe('CertificateRekeyDialog — an X.509 request', () => {
    test('asks for a preview of an uploaded CSR', async ({ mount, page }) => {
        await holdClock(page);
        await mount(<CertificateRekeyDialogTestWrapper inspection={csrInspection} />);

        await chooseExternalCsr(page, uploadedCsr);
        await passInspectionDelay(page);

        expect(await inspections(page)).toBe(1);
        await page.getByTestId('simulate-inspection-answer').click();
        await expect(page.getByRole('cell', { name: 'CN=uploaded.example' })).toBeVisible();
    });

    test('asks for no preview of a pasted CSR of only whitespace', async ({ mount, page }) => {
        await holdClock(page);
        await mount(<CertificateRekeyDialogTestWrapper inspection={csrInspection} />);
        await chooseExternalCsr(page, uploadedCsr);
        await passInspectionDelay(page);
        expect(await inspections(page)).toBe(1);
        await page.getByTestId('simulate-inspection-answer').click();
        await expect(page.getByRole('cell', { name: 'CN=uploaded.example' })).toBeVisible();
        const resets = async () => (await dispatched(page)).filter((a) => a.type === 'inspections/resetInspection').length;
        const resetsBefore = await resets();

        await page.locator('textarea').fill('  \n  ');
        await passInspectionDelay(page);

        await expect(page.getByRole('cell')).toHaveCount(0);
        await expect.poll(resets).toBeGreaterThan(resetsBefore);
        expect(await inspections(page)).toBe(1);
    });

    test('drops the preview on a switch to Register and back', async ({ mount, page }) => {
        await holdClock(page);
        await mount(<CertificateRekeyDialogTestWrapper inspection={csrInspection} />);
        await chooseExternalCsr(page, uploadedCsr);
        await passInspectionDelay(page);
        await page.getByTestId('simulate-inspection-answer').click();
        await expect(page.getByRole('cell', { name: 'CN=uploaded.example' })).toBeVisible();

        await switchToRegister(page);
        await switchToRegister(page);
        await page.getByTestId('select-uploadCsr-trigger').click();
        await page.getByRole('option', { name: 'External' }).click();
        await passInspectionDelay(page);

        await expect(page.locator('textarea')).toHaveValue('');
        await expect(page.getByRole('cell', { name: 'CN=uploaded.example' })).toHaveCount(0);
        expect(await inspections(page)).toBe(1);
    });

    const chooseKeySource = async (page: Page, name: 'External' | 'Existing Key') => {
        await page.getByTestId('select-uploadCsr-trigger').click();
        await page.getByRole('option', { name }).click();
    };

    test('drops the preview once the Key Source leaves External', async ({ mount, page }) => {
        await holdClock(page);
        await mount(<CertificateRekeyDialogTestWrapper inspection={csrInspection} />);
        await chooseExternalCsr(page, uploadedCsr);
        await passInspectionDelay(page);
        await page.getByTestId('simulate-inspection-answer').click();
        await expect(page.getByRole('cell', { name: 'CN=uploaded.example' })).toBeVisible();

        await chooseKeySource(page, 'Existing Key');
        await chooseKeySource(page, 'External');
        await passInspectionDelay(page);

        await expect(page.locator('textarea')).toHaveValue('');
        await expect(page.getByRole('cell', { name: 'CN=uploaded.example' })).toHaveCount(0);
        await expect(page.getByTestId('progress-button')).toBeDisabled();
        expect(await inspections(page)).toBe(1);
    });

    test('drops the preview error once the Key Source leaves External', async ({ mount, page }) => {
        await holdClock(page);
        await mount(<CertificateRekeyDialogTestWrapper />);
        await chooseExternalCsr(page, uploadedCsr);
        await passInspectionDelay(page);
        await page.getByTestId('simulate-inspection-refusal').click();
        await expect(page.getByText(UNREADABLE_REQUEST)).toBeVisible();

        await chooseKeySource(page, 'Existing Key');
        await chooseKeySource(page, 'External');
        await passInspectionDelay(page);

        await expect(page.getByText(UNREADABLE_REQUEST)).toHaveCount(0);
        await expect(page.locator('textarea')).not.toHaveAttribute('aria-invalid', 'true');
    });

    test('rekeys with a chosen key without the request that was left behind', async ({ mount, page }) => {
        const { tokenprofiles, cryptographicKeys } = withRenewAndSignatureSchemas;
        await mount(<CertificateRekeyDialogTestWrapper preloadedState={{ tokenprofiles, cryptographicKeys } as never} />);
        await chooseExternalCsr(page);

        await chooseNewKey(page);
        await page.getByTestId('progress-button').click();

        await expect.poll(() => rekeyRequest(page)).toBeTruthy();
        const rekey = (await rekeyRequest(page))?.payload?.rekey;
        expect(rekey?.keyUuid).toBe('new-key-uuid');
        expect(rekey?.request).toBeUndefined();
    });

    test('shows an unreadable CSR at the field and still sends it unchanged', async ({ mount, page }) => {
        await holdClock(page);
        await mount(<CertificateRekeyDialogTestWrapper />);
        await chooseExternalCsr(page, uploadedCsr);
        await passInspectionDelay(page);
        await page.getByTestId('simulate-inspection-refusal').click();

        await expect(page.getByText(UNREADABLE_REQUEST)).toBeVisible();
        await expect(page.locator('textarea')).toHaveAttribute('aria-invalid', 'true');
        await page.getByTestId('progress-button').click();
        await expect.poll(() => rekeyRequest(page)).toBeTruthy();
        expect(await rekeyRequest(page)).toMatchObject({ payload: { rekey: { request: btoa(uploadedCsr) } } });
    });

    test('shows no preview and no error to a user who may not inspect, who can still rekey', async ({ mount, page }) => {
        await holdClock(page);
        await mount(<CertificateRekeyDialogTestWrapper granted={[]} />);
        await chooseExternalCsr(page, uploadedCsr);
        await passInspectionDelay(page);

        expect(await inspections(page)).toBe(0);
        await expect(page.getByRole('cell')).toHaveCount(0);
        await expect(page.locator('textarea')).not.toHaveAttribute('aria-invalid', 'true');
        await page.getByTestId('progress-button').click();
        await expect.poll(() => rekeyRequest(page)).toBeTruthy();
        expect(await rekeyRequest(page)).toMatchObject({ payload: { rekey: { request: btoa(uploadedCsr) } } });
    });
});
