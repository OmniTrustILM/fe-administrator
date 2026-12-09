import type { UnknownAction } from '@reduxjs/toolkit';
import { test, expect, type Locator } from 'playwright/ct-test';
import CryptographicKeyDetailWithStore from 'components/_pages/cryptographic-keys/detail/CryptographicKeyDetailWithStore';
import { actions as keyActions } from 'ducks/cryptographic-keys';
import { actions as cryptographicOperationActions } from 'ducks/cryptographic-operations';
import { actions as profileActions } from 'ducks/token-profiles';
import type { CryptographicKeyDetailResponseModel, CryptographicKeyItemDetailResponseModel } from 'types/cryptographic-keys';
import {
    AttributeContentType,
    AttributeType,
    ComplianceStatus,
    KeyAlgorithm,
    KeyFormat,
    KeyRequestType,
    KeyState,
    KeyType,
    KeyUsage,
    ResourceAction,
    TokenInstanceStatus,
} from 'types/openapi';
import type { TokenProfileDetailResponseModel } from 'types/token-profiles';
import type { AttributeDescriptorModel } from 'types/attributes';
import { signatureAlgorithmAttributeUuid } from 'utils/attributes/signatureAlgorithm';

function aSynchronizedKey() {
    const key: CryptographicKeyDetailResponseModel = {
        uuid: 'synchronized-key',
        name: 'Synchronized key',
        creationTime: '2026-01-01T00:00:00Z',
        tokenInstanceUuid: 'token-instance',
        tokenInstanceName: 'Token instance',
        attributes: [],
        complianceStatus: ComplianceStatus.NotChecked,
        removableFromInventory: false,
        items: [
            {
                uuid: 'private-key-item',
                name: 'Private key',
                type: KeyType.Private,
                keyAlgorithm: KeyAlgorithm.Rsa,
                format: KeyFormat.PrivateKeyInfo,
                length: 2048,
                usage: [],
                enabled: true,
                state: KeyState.Active,
                complianceStatus: ComplianceStatus.NotChecked,
                exportable: false,
            },
        ],
    };
    return {
        withTokenProfile(uuid: string) {
            key.tokenProfileUuid = uuid;
            return this;
        },
        withUsages(usages: KeyUsage[]) {
            key.items[0].usage = usages;
            return this;
        },
        removableFromInventory() {
            key.removableFromInventory = true;
            return this;
        },
        withMlDsaPair() {
            const privateItem = { ...key.items[0], keyAlgorithm: KeyAlgorithm.MlDsa, length: 32256, usage: [KeyUsage.Sign] };
            const publicItem = {
                ...privateItem,
                uuid: 'public-key-item',
                name: 'Public key',
                type: KeyType.Public,
                format: KeyFormat.SubjectPublicKeyInfo,
                length: 15616,
                usage: [KeyUsage.Verify],
            };
            key.items = [privateItem, publicItem];
            return this;
        },
        build: () => key,
    };
}

function aTokenProfile(usages: KeyUsage[]): TokenProfileDetailResponseModel {
    return {
        uuid: 'token-profile',
        name: 'Token profile',
        tokenInstanceUuid: 'token-instance',
        tokenInstanceName: 'Token instance',
        tokenInstanceStatus: TokenInstanceStatus.Activated,
        enabled: true,
        attributes: [],
        usages,
    };
}

function aKeyWithExportableItem(itemOverrides: Partial<CryptographicKeyItemDetailResponseModel> = {}): CryptographicKeyDetailResponseModel {
    return {
        uuid: 'exportable-key',
        name: 'Exportable key',
        creationTime: '2026-01-01T00:00:00Z',
        tokenInstanceUuid: 'token-instance',
        tokenInstanceName: 'Token instance',
        tokenProfileUuid: 'token-profile',
        attributes: [],
        complianceStatus: ComplianceStatus.NotChecked,
        removableFromInventory: false,
        items: [
            {
                uuid: 'private-key-item',
                name: 'server-01',
                type: KeyType.Private,
                keyAlgorithm: KeyAlgorithm.Rsa,
                format: KeyFormat.PrivateKeyInfo,
                length: 2048,
                usage: [],
                enabled: true,
                state: KeyState.Active,
                complianceStatus: ComplianceStatus.NotChecked,
                exportable: true,
                ...itemOverrides,
            },
        ],
    };
}

function aProfileExporting(exportableKeyTypes: Partial<Record<KeyRequestType, KeyAlgorithm[]>>): TokenProfileDetailResponseModel {
    return {
        uuid: 'token-profile',
        name: 'Token profile',
        tokenInstanceUuid: 'token-instance',
        tokenInstanceName: 'Token instance',
        tokenInstanceStatus: TokenInstanceStatus.Activated,
        enabled: true,
        attributes: [],
        usages: [],
        keyTransfer: { importAvailable: false, exportAvailable: true, exportableKeyTypes },
    };
}

/** A text field stays read-only until it is focused, so it is clicked before it is filled. */
async function enterText(field: Locator, value: string) {
    await field.click();
    await field.fill(value);
}

test.describe('CryptographicKeyDetail usage editing', () => {
    for (const profileUsages of [[KeyUsage.Sign, KeyUsage.Verify], []]) {
        test(`drops unsupported existing usages when the profile supports [${profileUsages.join(', ')}]`, async ({ mount, page }) => {
            // given
            const existingUsages = [KeyUsage.Sign, KeyUsage.Decrypt, KeyUsage.Verify];
            const expectedUsages = profileUsages.includes(KeyUsage.Sign) ? [KeyUsage.Sign] : [];
            const tokenProfile = aTokenProfile(profileUsages);
            const cryptographicKey = aSynchronizedKey().withTokenProfile(tokenProfile.uuid).withUsages(existingUsages).build();
            const dispatched: UnknownAction[] = [];
            await mount(
                <CryptographicKeyDetailWithStore
                    cryptographicKey={cryptographicKey}
                    tokenProfile={tokenProfile}
                    onAction={(action) => dispatched.push(action)}
                />,
            );

            // when
            await page.getByTestId('key-button').click();

            // then
            const dialog = page.getByRole('dialog');
            await expect(dialog.getByText(KeyUsage.Decrypt, { exact: true })).toHaveCount(0);
            await expect(dialog.getByText(KeyUsage.Verify, { exact: true })).toHaveCount(0);
            await expect(dialog.getByRole('button', { name: `Remove ${KeyUsage.Sign}`, exact: true })).toHaveCount(expectedUsages.length);
            await dialog.getByRole('button', { name: 'Update', exact: true }).click();
            await expect
                .poll(() => dispatched.find(keyActions.updateKeyUsage.match))
                .toEqual(
                    keyActions.updateKeyUsage({
                        uuid: cryptographicKey.uuid,
                        usage: { usage: expectedUsages, uuids: [cryptographicKey.items[0].uuid] },
                    }),
                );
        });
    }

    test('allows a synchronized key without a profile to submit usages filtered by key type', async ({ mount, page }) => {
        // given
        const cryptographicKey = aSynchronizedKey().build();
        const requestedUsage = KeyUsage.Decrypt;
        const privateKeyUsages = [KeyUsage.Sign, KeyUsage.Decrypt, KeyUsage.Unwrap];
        const dispatched: UnknownAction[] = [];
        await mount(<CryptographicKeyDetailWithStore cryptographicKey={cryptographicKey} onAction={(action) => dispatched.push(action)} />);

        // when
        await expect(page.getByTestId('key-button')).toBeEnabled();
        await page.getByTestId('key-button').click();
        await page.getByTestId('select-field-trigger').click();

        // then
        await expect(page.getByRole('option')).toHaveText(privateKeyUsages);
        await page.getByRole('option', { name: requestedUsage, exact: true }).click();
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: 'Update', exact: true }).click();
        await expect
            .poll(() => dispatched.find(keyActions.updateKeyUsage.match))
            .toEqual(
                keyActions.updateKeyUsage({
                    uuid: cryptographicKey.uuid,
                    usage: { usage: [requestedUsage], uuids: [cryptographicKey.items[0].uuid] },
                }),
            );
        expect(dispatched.some(profileActions.getTokenProfileDetail.match)).toBe(false);
    });

    test('keeps usage editing disabled while the assigned profile loads', async ({ mount, page }) => {
        // given
        const assignedProfileUuid = 'assigned-profile';
        const cryptographicKey = aSynchronizedKey().withTokenProfile(assignedProfileUuid).build();
        const dispatched: UnknownAction[] = [];

        // when
        await mount(<CryptographicKeyDetailWithStore cryptographicKey={cryptographicKey} onAction={(action) => dispatched.push(action)} />);

        // then
        await expect
            .poll(() => dispatched.find(profileActions.getTokenProfileDetail.match))
            .toEqual(
                profileActions.getTokenProfileDetail({
                    tokenInstanceUuid: cryptographicKey.tokenInstanceUuid!,
                    uuid: assignedProfileUuid,
                    skipWidgetLock: true,
                }),
            );
        await expect(page.getByTestId('key-button')).toBeDisabled();
    });

    test('restricts a profiled key to its profile usages and key type', async ({ mount, page }) => {
        // given
        const profileUsages = [KeyUsage.Sign, KeyUsage.Verify];
        const tokenProfile = aTokenProfile(profileUsages);
        const cryptographicKey = aSynchronizedKey().withTokenProfile(tokenProfile.uuid).build();
        const allowedPrivateUsage = KeyUsage.Sign;
        await mount(<CryptographicKeyDetailWithStore cryptographicKey={cryptographicKey} tokenProfile={tokenProfile} />);

        // when
        await page.getByTestId('key-button').click();
        await page.getByTestId('select-field-trigger').click();

        // then
        await expect(page.getByRole('option')).toHaveText([allowedPrivateUsage]);
    });

    test('keeps usage editing disabled after a cached profile refresh fails until a retry succeeds', async ({ mount, page }) => {
        // given
        const profileUsages = [KeyUsage.Sign];
        const tokenProfile = aTokenProfile(profileUsages);
        const cryptographicKey = aSynchronizedKey().withTokenProfile(tokenProfile.uuid).build();
        await mount(<CryptographicKeyDetailWithStore cryptographicKey={cryptographicKey} tokenProfile={tokenProfile} />);
        await expect(page.getByTestId('key-button')).toBeEnabled();

        // when
        await page.getByRole('button', { name: 'Refresh profile', exact: true }).click();

        // then
        await expect(page.getByTestId('key-button')).toBeDisabled();

        // when
        await page.getByRole('button', { name: 'Fail profile request' }).click();

        // then
        await expect(page.getByTestId('key-button')).toBeDisabled();

        // when
        await page.getByRole('button', { name: 'Refresh profile', exact: true }).click();

        // then
        await expect(page.getByTestId('key-button')).toBeDisabled();

        // when
        await page.getByRole('button', { name: 'Complete profile request' }).click();

        // then
        await expect(page.getByTestId('key-button')).toBeEnabled();
        await page.getByTestId('key-button').click();
        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeEnabled();
    });
});

test.describe('CryptographicKeyItem key export', () => {
    test('shows the Export button when the item is exportable, active and enabled, and the profile exports its type and algorithm', async ({
        mount,
        page,
    }) => {
        const tokenProfile = aProfileExporting({ [KeyRequestType.KeyPair]: [KeyAlgorithm.Rsa] });
        const cryptographicKey = aKeyWithExportableItem();
        await mount(<CryptographicKeyDetailWithStore cryptographicKey={cryptographicKey} tokenProfile={tokenProfile} />);

        await expect(page.getByTestId('export-button')).toBeVisible();
    });

    test("asks for the profile's detail again when the key details are refreshed, and offers Export once it loads", async ({
        mount,
        page,
    }) => {
        const tokenProfile = aProfileExporting({ [KeyRequestType.KeyPair]: [KeyAlgorithm.Rsa] });
        const cryptographicKey = aKeyWithExportableItem();
        const actions: UnknownAction[] = [];
        await mount(
            <CryptographicKeyDetailWithStore
                cryptographicKey={cryptographicKey}
                tokenProfile={tokenProfile}
                onAction={(action) => actions.push(action)}
            />,
        );
        await expect(page.getByTestId('export-button')).toBeVisible();
        await page.getByRole('button', { name: 'Refresh profile', exact: true }).click();
        await page.getByRole('button', { name: 'Fail profile request' }).click();
        await expect(page.getByTestId('export-button')).toHaveCount(0);
        const requested = actions.filter(profileActions.getTokenProfileDetail.match).length;

        await page.getByRole('button', { name: 'Refresh', exact: true }).first().click();

        await expect.poll(() => actions.filter(profileActions.getTokenProfileDetail.match).length).toBe(requested + 1);
        await page.getByRole('button', { name: 'Complete profile request' }).click();
        await expect(page.getByTestId('export-button')).toBeVisible();
    });

    test('disables the Export button without the key export permission and names it', async ({ mount, page }) => {
        const tokenProfile = aProfileExporting({ [KeyRequestType.KeyPair]: [KeyAlgorithm.Rsa] });
        const cryptographicKey = aKeyWithExportableItem();
        await mount(
            <CryptographicKeyDetailWithStore cryptographicKey={cryptographicKey} tokenProfile={tokenProfile} canExportKeys={false} />,
        );

        await expect(page.getByTestId('key-button')).toBeEnabled();
        await expect(page.getByTestId('export-button')).toBeDisabled();
        await page.getByTestId('export-button').hover();
        await expect(page.getByRole('tooltip')).toContainText('permission');
    });

    test('hides the Export button for a public key item', async ({ mount, page }) => {
        const tokenProfile = aProfileExporting({ [KeyRequestType.KeyPair]: [KeyAlgorithm.Rsa] });
        const cryptographicKey = aKeyWithExportableItem({ type: KeyType.Public });
        await mount(<CryptographicKeyDetailWithStore cryptographicKey={cryptographicKey} tokenProfile={tokenProfile} />);

        await expect(page.getByTestId('export-button')).toHaveCount(0);
    });

    test('hides the Export button for a non-exportable item', async ({ mount, page }) => {
        const tokenProfile = aProfileExporting({ [KeyRequestType.KeyPair]: [KeyAlgorithm.Rsa] });
        const cryptographicKey = aKeyWithExportableItem({ exportable: false });
        await mount(<CryptographicKeyDetailWithStore cryptographicKey={cryptographicKey} tokenProfile={tokenProfile} />);

        await expect(page.getByTestId('export-button')).toHaveCount(0);
    });

    test('hides the Export button for an item that is not active', async ({ mount, page }) => {
        const tokenProfile = aProfileExporting({ [KeyRequestType.KeyPair]: [KeyAlgorithm.Rsa] });
        const cryptographicKey = aKeyWithExportableItem({ state: KeyState.Deactivated });
        await mount(<CryptographicKeyDetailWithStore cryptographicKey={cryptographicKey} tokenProfile={tokenProfile} />);

        await expect(page.getByTestId('export-button')).toHaveCount(0);
    });

    test('hides the Export button for a disabled item', async ({ mount, page }) => {
        const tokenProfile = aProfileExporting({ [KeyRequestType.KeyPair]: [KeyAlgorithm.Rsa] });
        const cryptographicKey = aKeyWithExportableItem({ enabled: false });
        await mount(<CryptographicKeyDetailWithStore cryptographicKey={cryptographicKey} tokenProfile={tokenProfile} />);

        await expect(page.getByTestId('export-button')).toHaveCount(0);
    });

    test("hides the Export button when the profile does not export the item's type and algorithm", async ({ mount, page }) => {
        const tokenProfile = aProfileExporting({ [KeyRequestType.KeyPair]: [KeyAlgorithm.Ecdsa] });
        const cryptographicKey = aKeyWithExportableItem();
        await mount(<CryptographicKeyDetailWithStore cryptographicKey={cryptographicKey} tokenProfile={tokenProfile} />);

        await expect(page.getByTestId('export-button')).toHaveCount(0);
    });

    test('keeps the export dialog open on Escape while the export runs, and closes it on Escape once it has ended', async ({
        mount,
        page,
    }) => {
        const refusal = 'Failed to export the key (422): The key is not exportable';
        const tokenProfile = aProfileExporting({ [KeyRequestType.KeyPair]: [KeyAlgorithm.Rsa] });
        await mount(
            <CryptographicKeyDetailWithStore
                cryptographicKey={aKeyWithExportableItem()}
                tokenProfile={tokenProfile}
                exportAnswer={{ delay: 1000, error: refusal }}
            />,
        );
        await page.getByTestId('export-button').click();
        const dialog = page.getByRole('dialog', { name: 'Export key material' });
        await enterText(dialog.getByTestId('text-input-passphrase'), 'correct horse battery');
        await enterText(dialog.getByTestId('text-input-passphraseConfirmation'), 'correct horse battery');
        await dialog.getByRole('button', { name: 'Export' }).click();
        await expect(dialog.getByRole('button', { name: 'Exporting...' })).toBeDisabled();

        await page.keyboard.press('Escape');

        await expect(dialog.getByRole('alert')).toHaveText(refusal);
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
    });

    test('shows no Exportable row for a public key item, which is public', async ({ mount, page }) => {
        const cryptographicKey = aKeyWithExportableItem({ type: KeyType.Public, format: KeyFormat.SubjectPublicKeyInfo });
        await mount(<CryptographicKeyDetailWithStore cryptographicKey={cryptographicKey} />);

        await expect(page.locator('tr[data-id="enabled"]')).toBeVisible();
        await expect(page.locator('tr[data-id="exportable"]')).toHaveCount(0);
    });

    for (const exportable of [true, false]) {
        test(`shows the Exportable row as ${exportable ? 'Enabled' : 'Disabled'}`, async ({ mount, page }) => {
            const cryptographicKey = aKeyWithExportableItem({ exportable });
            await mount(<CryptographicKeyDetailWithStore cryptographicKey={cryptographicKey} />);

            await expect(page.locator('tr[data-id="exportable"]').getByTestId('status-badge')).toHaveText(
                exportable ? 'Enabled' : 'Disabled',
            );
        });
    }
});

test.describe('CryptographicKeyItem key algorithm', () => {
    for (const [description, itemOverrides, algorithm, parameters] of [
        [
            'an ECDSA key item by its curve and size',
            { keyAlgorithm: KeyAlgorithm.Ecdsa, parameterSet: 'P-256', length: 256 },
            KeyAlgorithm.Ecdsa,
            'P-256 · 256 bits',
        ],
        ['an RSA key item by its size', {}, KeyAlgorithm.Rsa, '2048 bits'],
    ] as const) {
        test(`shows ${description} after the algorithm in the Key Algorithm row`, async ({ mount, page }) => {
            await mount(<CryptographicKeyDetailWithStore cryptographicKey={aKeyWithExportableItem(itemOverrides)} />);

            const algorithmCell = page.locator('tr[data-id="keyAlgorithm"] td').nth(1);
            await expect(algorithmCell).toHaveText(new RegExp(`^${algorithm}`));
            await expect(algorithmCell.getByTestId('key-parameters')).toHaveText(parameters);
            await expect(page.locator('tr[data-id="keyAlgorithm"] + tr')).toHaveAttribute('data-id', 'format');
        });
    }
});

test.describe('CryptographicKeyDetail signature attributes', () => {
    test('Sign requires an algorithm before submitting data', async ({ mount, page }) => {
        const tokenProfile = aTokenProfile([KeyUsage.Sign]);
        const cryptographicKey = aSynchronizedKey().withTokenProfile(tokenProfile.uuid).withUsages([KeyUsage.Sign]).build();
        const dispatched: UnknownAction[] = [];
        const signatureDescriptors = [
            {
                type: AttributeType.Data,
                uuid: 'signature-algorithm',
                name: 'signatureAlgorithm',
                contentType: AttributeContentType.String,
                content: [{ data: 'SHA256withRSA' }],
                properties: {
                    label: 'Signature Algorithm',
                    required: true,
                    readOnly: false,
                    visible: true,
                    list: true,
                    multiSelect: false,
                },
            } as AttributeDescriptorModel,
        ];
        await mount(
            <CryptographicKeyDetailWithStore
                cryptographicKey={cryptographicKey}
                tokenProfile={tokenProfile}
                signatureDescriptors={signatureDescriptors}
                onAction={(action) => dispatched.push(action)}
            />,
        );

        await page.getByTestId('sign-button').click();
        const dialog = page.getByRole('dialog', { name: 'Sign Data' });
        const algorithm = dialog.getByRole('button', { name: 'Select Signature Algorithm' });
        await expect(algorithm).toBeVisible();
        const data = dialog.getByRole('textbox', { name: 'File content' });
        await data.fill('sample data');
        await data.press('Tab');

        const sign = dialog.getByRole('button', { name: 'Sign', exact: true });
        await expect(sign).toBeDisabled();
        await algorithm.click();
        await page.getByRole('option', { name: 'SHA256withRSA' }).click();
        await expect(sign).toBeEnabled();
        await sign.click();
        await expect
            .poll(() => dispatched.find(cryptographicOperationActions.signData.match))
            .toMatchObject({
                payload: {
                    request: {
                        signatureAttributes: [{ name: 'signatureAlgorithm', content: [{ data: 'SHA256withRSA' }] }],
                        data: [{ data: btoa('sample data') }],
                    },
                },
            });
    });

    test('Sign stays disabled while signature attributes load', async ({ mount, page }) => {
        const tokenProfile = aTokenProfile([KeyUsage.Sign]);
        const cryptographicKey = aSynchronizedKey().withTokenProfile(tokenProfile.uuid).withUsages([KeyUsage.Sign]).build();
        const dispatched: UnknownAction[] = [];
        await mount(
            <CryptographicKeyDetailWithStore
                cryptographicKey={cryptographicKey}
                tokenProfile={tokenProfile}
                onAction={(action) => dispatched.push(action)}
            />,
        );

        await page.getByTestId('sign-button').click();
        await expect.poll(() => dispatched.some(cryptographicOperationActions.listSignatureAttributeDescriptors.match)).toBe(true);
        const dialog = page.getByRole('dialog', { name: 'Sign Data' });
        const data = dialog.getByRole('textbox', { name: 'File content' });
        await data.fill('sample data');
        await data.press('Tab');
        await expect(dialog.getByRole('button', { name: 'Sign', exact: true })).toBeDisabled();
        await dialog.locator('form').evaluate((form) => (form as HTMLFormElement).requestSubmit());
        await expect(dialog).toBeVisible();
        expect(dispatched.some(cryptographicOperationActions.signData.match)).toBe(false);
    });

    test('Sign stays disabled when signature attributes fail to load', async ({ mount, page }) => {
        const tokenProfile = aTokenProfile([KeyUsage.Sign]);
        const cryptographicKey = aSynchronizedKey().withTokenProfile(tokenProfile.uuid).withUsages([KeyUsage.Sign]).build();
        const dispatched: UnknownAction[] = [];
        await mount(
            <CryptographicKeyDetailWithStore
                cryptographicKey={cryptographicKey}
                tokenProfile={tokenProfile}
                failSignatureDescriptors
                onAction={(action) => dispatched.push(action)}
            />,
        );

        await page.getByTestId('sign-button').click();
        await expect.poll(() => dispatched.some(cryptographicOperationActions.listSignatureAttributesFailure.match)).toBe(true);
        const dialog = page.getByRole('dialog', { name: 'Sign Data' });
        const data = dialog.getByRole('textbox', { name: 'File content' });
        await data.fill('sample data');
        await data.press('Tab');
        await expect(dialog.getByRole('button', { name: 'Sign', exact: true })).toBeDisabled();
        await dialog.locator('form').evaluate((form) => (form as HTMLFormElement).requestSubmit());
        await expect(dialog).toBeVisible();
        expect(dispatched.some(cryptographicOperationActions.signData.match)).toBe(false);
    });

    const mlDsa44 = { contentType: AttributeContentType.String, data: 'ML-DSA-44', reference: 'ML-DSA-44 (Dilithium)' };
    const mlDsa65 = { contentType: AttributeContentType.String, data: 'ML-DSA-65', reference: 'ML-DSA-65 (Dilithium)' };
    const reservedSignatureAlgorithm = (...content: (typeof mlDsa65)[]) =>
        ({
            type: AttributeType.Data,
            uuid: signatureAlgorithmAttributeUuid,
            name: 'signatureAlgorithm',
            version: 3,
            schemaVersion: 'v3',
            contentType: AttributeContentType.String,
            content,
            properties: { label: 'Signature Algorithm', required: true, readOnly: false, visible: true, list: true, multiSelect: false },
        }) as unknown as AttributeDescriptorModel;

    for (const operation of ['sign', 'verify'] as const) {
        test(`${operation} sends the key's only signature algorithm without asking for it`, async ({ mount, page }) => {
            const tokenProfile = aTokenProfile([KeyUsage.Sign, KeyUsage.Verify]);
            const cryptographicKey = aSynchronizedKey().withTokenProfile(tokenProfile.uuid).withMlDsaPair().build();
            const item = operation === 'sign' ? 'private-key-item' : 'public-key-item';
            const dispatched: UnknownAction[] = [];
            await mount(
                <CryptographicKeyDetailWithStore
                    cryptographicKey={cryptographicKey}
                    tokenProfile={tokenProfile}
                    signatureDescriptors={[reservedSignatureAlgorithm(mlDsa65)]}
                    onAction={(action) => dispatched.push(action)}
                />,
            );

            await page.getByRole('tab', { name: operation === 'sign' ? KeyType.Private : KeyType.Public, exact: true }).click();
            await page.getByTestId(`${operation}-button`).click();
            const dialog = page.getByRole('dialog', { name: operation === 'sign' ? 'Sign Data' : 'Verify Signature' });
            const fileContents = dialog.getByRole('textbox', { name: 'File content' });
            await fileContents.first().fill('sample data');
            if (operation === 'verify') await fileContents.nth(1).fill(btoa('signature'));
            await fileContents.last().press('Tab');

            await expect(dialog.getByRole('tab', { name: 'Connector Attributes' })).toHaveCount(0);
            await expect(dialog.getByRole('button', { name: 'Select Signature Algorithm' })).toHaveCount(0);
            const submit = dialog.getByRole('button', { name: operation === 'sign' ? 'Sign' : 'Verify', exact: true });
            await expect(submit).toBeEnabled();
            await submit.click();

            const operationAction =
                operation === 'sign' ? cryptographicOperationActions.signData : cryptographicOperationActions.verifyData;
            await expect.poll(() => dispatched.find(operationAction.match)?.payload.keyItemUuid).toBe(item);
            await expect
                .poll(() => dispatched.find(operationAction.match)?.payload.request.signatureAttributes)
                .toEqual([
                    {
                        uuid: signatureAlgorithmAttributeUuid,
                        name: 'signatureAlgorithm',
                        contentType: AttributeContentType.String,
                        version: 'v3',
                        content: [{ data: 'ML-DSA-65', reference: 'ML-DSA-65 (Dilithium)', contentType: AttributeContentType.String }],
                    },
                ]);
        });
    }

    test('Sign sends the signature algorithm the operator picks when the key offers a choice', async ({ mount, page }) => {
        const tokenProfile = aTokenProfile([KeyUsage.Sign]);
        const cryptographicKey = aSynchronizedKey().withTokenProfile(tokenProfile.uuid).withMlDsaPair().build();
        const dispatched: UnknownAction[] = [];
        await mount(
            <CryptographicKeyDetailWithStore
                cryptographicKey={cryptographicKey}
                tokenProfile={tokenProfile}
                signatureDescriptors={[reservedSignatureAlgorithm(mlDsa44, mlDsa65)]}
                onAction={(action) => dispatched.push(action)}
            />,
        );

        await page.getByRole('tab', { name: KeyType.Private, exact: true }).click();
        await page.getByTestId('sign-button').click();
        const dialog = page.getByRole('dialog', { name: 'Sign Data' });
        const data = dialog.getByRole('textbox', { name: 'File content' });
        await data.fill('sample data');
        await data.press('Tab');
        const algorithm = dialog.getByRole('button', { name: 'Select Signature Algorithm' });
        await expect(algorithm).toBeVisible();
        await algorithm.click();
        await page.getByRole('option', { name: 'ML-DSA-44 (Dilithium)' }).click();
        await dialog.getByRole('button', { name: 'Sign', exact: true }).click();

        await expect
            .poll(() => dispatched.find(cryptographicOperationActions.signData.match)?.payload.request.signatureAttributes)
            .toEqual([
                {
                    uuid: signatureAlgorithmAttributeUuid,
                    name: 'signatureAlgorithm',
                    contentType: AttributeContentType.String,
                    version: 'v3',
                    content: [{ data: 'ML-DSA-44', reference: 'ML-DSA-44 (Dilithium)', contentType: AttributeContentType.String }],
                },
            ]);
    });

    for (const operation of ['sign', 'verify'] as const) {
        test(`${operation} dialog requests its operation schema`, async ({ mount, page }) => {
            const tokenProfile = aTokenProfile([KeyUsage.Sign, KeyUsage.Verify]);
            const cryptographicKey = aSynchronizedKey()
                .withTokenProfile(tokenProfile.uuid)
                .withUsages([KeyUsage.Sign, KeyUsage.Verify])
                .build();
            const dispatched: UnknownAction[] = [];
            await mount(
                <CryptographicKeyDetailWithStore
                    cryptographicKey={cryptographicKey}
                    tokenProfile={tokenProfile}
                    onAction={(action) => dispatched.push(action)}
                />,
            );

            await page.getByTestId(`${operation}-button`).click();
            await expect(page.getByRole('dialog', { name: operation === 'sign' ? 'Sign Data' : 'Verify Signature' })).toBeVisible();

            await expect
                .poll(() => dispatched.find(cryptographicOperationActions.listSignatureAttributeDescriptors.match))
                .toEqual(
                    cryptographicOperationActions.listSignatureAttributeDescriptors({
                        tokenInstanceUuid: cryptographicKey.tokenInstanceUuid!,
                        tokenProfileUuid: tokenProfile.uuid,
                        uuid: cryptographicKey.uuid,
                        keyItemUuid: cryptographicKey.items[0].uuid,
                        operation,
                    }),
                );
        });
    }
});

test.describe('CryptographicKeyDetail removal from the inventory', () => {
    const tokenProfile = aTokenProfile([]);

    test('offers removal for a key Core flags as removable', async ({ mount, page }) => {
        const key = aSynchronizedKey().withTokenProfile(tokenProfile.uuid).removableFromInventory().build();

        await mount(<CryptographicKeyDetailWithStore cryptographicKey={key} tokenProfile={tokenProfile} />);

        await expect(page.getByRole('button', { name: 'Remove from inventory' })).toBeVisible();
    });

    test('offers removal while the token profile is still loading', async ({ mount, page }) => {
        const dispatched: UnknownAction[] = [];
        const key = aSynchronizedKey().withTokenProfile(tokenProfile.uuid).removableFromInventory().build();

        await mount(<CryptographicKeyDetailWithStore cryptographicKey={key} onAction={(action) => dispatched.push(action)} />);

        await expect(page.getByRole('button', { name: 'Remove from inventory' })).toBeEnabled();
        expect(dispatched.filter(profileActions.getTokenProfileDetail.match)).not.toHaveLength(0);
        expect(dispatched.filter(profileActions.getTokenProfileDetailSuccess.match)).toHaveLength(0);
    });

    test('hides removal for a key whose flag Core cleared', async ({ mount, page }) => {
        const key = aSynchronizedKey().withTokenProfile(tokenProfile.uuid).build();

        await mount(<CryptographicKeyDetailWithStore cryptographicKey={key} tokenProfile={tokenProfile} />);

        await expect(page.getByText('Synchronized key').first()).toBeVisible();
        await expect(page.getByRole('button', { name: 'Remove from inventory' })).toHaveCount(0);
    });

    test('asks for no key-listable token profiles', async ({ mount, page }) => {
        const dispatched: UnknownAction[] = [];
        const key = aSynchronizedKey().withTokenProfile(tokenProfile.uuid).removableFromInventory().build();

        await mount(
            <CryptographicKeyDetailWithStore
                cryptographicKey={key}
                tokenProfile={tokenProfile}
                onAction={(action) => dispatched.push(action)}
            />,
        );

        await expect(page.getByText('Synchronized key').first()).toBeVisible();
        expect(dispatched.filter(profileActions.listKeyListableTokenProfiles.match)).toHaveLength(0);
    });

    test('removes the key from the inventory once confirmed', async ({ mount, page }) => {
        const dispatched: UnknownAction[] = [];
        const key = aSynchronizedKey().withTokenProfile(tokenProfile.uuid).removableFromInventory().build();
        await mount(
            <CryptographicKeyDetailWithStore
                cryptographicKey={key}
                tokenProfile={tokenProfile}
                onAction={(action) => dispatched.push(action)}
            />,
        );

        await page.getByRole('button', { name: 'Remove from inventory' }).click();
        await page.getByRole('button', { name: 'Remove', exact: true }).click();

        const removals = () => dispatched.filter(keyActions.removeKeyFromInventory.match).map((action) => action.payload);
        await expect.poll(removals).toEqual([{ uuid: 'synchronized-key', redirect: '/keys' }]);
        expect(removals()).toEqual([{ uuid: 'synchronized-key', redirect: '/keys' }]);
    });

    test('holds the removal while it runs', async ({ mount, page }) => {
        const key = aSynchronizedKey().withTokenProfile(tokenProfile.uuid).removableFromInventory().build();
        await mount(<CryptographicKeyDetailWithStore cryptographicKey={key} tokenProfile={tokenProfile} />);

        await page.getByRole('button', { name: 'Remove from inventory' }).click();
        await page.getByRole('button', { name: 'Remove', exact: true }).click();

        await expect(page.getByRole('button', { name: 'Remove from inventory' })).toBeDisabled();
    });
});

test.describe('CryptographicKeyDetail actions by permission', () => {
    const tokenProfile = aProfileExporting({ [KeyRequestType.KeyPair]: [KeyAlgorithm.Rsa] });

    test('disables changing actions a read-only user lacks', async ({ mount, page }) => {
        await mount(
            <CryptographicKeyDetailWithStore
                cryptographicKey={aKeyWithExportableItem()}
                tokenProfile={tokenProfile}
                allowedActions={[ResourceAction.List, ResourceAction.Detail]}
            />,
        );

        for (const testId of ['pencil-button', 'trash-button', 'delete-button', 'disable-button', 'key-button', 'export-button']) {
            await expect(page.getByTestId(testId)).toBeDisabled();
        }
        await expect(page.getByTestId('editable-cell-edit-btn')).toBeDisabled();
    });

    test('offers the actions the key answer allows, as for a key the user owns', async ({ mount, page }) => {
        await mount(
            <CryptographicKeyDetailWithStore
                cryptographicKey={aKeyWithExportableItem()}
                tokenProfile={tokenProfile}
                canExportKeys={false}
                allowedActions={[ResourceAction.Detail, ResourceAction.Update, ResourceAction.Delete, ResourceAction.Enable]}
            />,
        );

        for (const testId of ['pencil-button', 'trash-button', 'delete-button', 'disable-button', 'key-button']) {
            await expect(page.getByTestId(testId)).toBeEnabled();
        }
        await expect(page.getByTestId('export-button')).toBeDisabled();
    });

    test('disables Sign and Verify on a key without a token profile and gives that as the reason', async ({ mount, page }) => {
        await mount(
            <CryptographicKeyDetailWithStore
                cryptographicKey={aSynchronizedKey().withUsages([KeyUsage.Sign, KeyUsage.Verify]).build()}
                allowedActions={[ResourceAction.Detail]}
            />,
        );

        for (const testId of ['sign-button', 'verify-button']) {
            await expect(page.getByTestId(testId)).toBeDisabled();
            await page.getByTestId(testId).hover();
            await expect(page.getByRole('tooltip')).toHaveText('The key has no token profile');
        }
    });
});
