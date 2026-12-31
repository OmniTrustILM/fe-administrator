import type { UnknownAction } from '@reduxjs/toolkit';
import { test, expect, type Locator, type Page } from 'playwright/ct-test';
import { keyPairMeta } from 'ducks/__fixtures__/token-keys';
import { actions as alertActions } from 'ducks/alerts';
import { actions as tokenKeyActions } from 'ducks/token-keys';
import { actions as tokenProfileActions } from 'ducks/token-profiles';
import { handleOf } from 'ducks/transform/token-keys';
import type { CustomAttributeModel } from 'types/attributes';
import {
    AttributeContentType,
    AttributeType,
    KeyAlgorithm,
    type TokenKeyDto,
    type TokenKeyListResponseDto,
    TokenKeyStatus,
    TokenInstanceStatus,
    TokenKeyOnboardingOutcome,
    type TokenKeyOnboardingResultDto,
    type TokenProfileDto,
} from 'types/openapi';
import OnboardFromTokenWithStore, { type OnboardFromTokenStoreHolder } from './OnboardFromTokenWithStore';

const profile: TokenProfileDto = {
    uuid: 'profile',
    name: 'Signing',
    tokenInstanceUuid: 'token',
    tokenInstanceName: 'HSM',
    tokenInstanceStatus: TokenInstanceStatus.Activated,
    enabled: true,
    usages: [],
};

const PROFILE_OPTION = 'HSM / Signing';

const archive: TokenProfileDto = { ...profile, uuid: 'archive', name: 'Archive' };

const page: TokenKeyListResponseDto = {
    items: [
        {
            keyPairMeta: keyPairMeta('onboardable'),
            storageName: 'signer',
            privateOnly: false,
            keyAlgorithm: KeyAlgorithm.Rsa,
            length: 2048,
            status: TokenKeyStatus.Onboardable,
            suggestedName: 'signer',
        },
        {
            keyPairMeta: keyPairMeta('into'),
            storageName: 'certified',
            privateOnly: false,
            keyAlgorithm: KeyAlgorithm.Ecdsa,
            length: 256,
            status: TokenKeyStatus.OnboardableIntoKey,
            inventoryKeyUuid: 'record',
            inventoryKeyName: 'certificate key',
        },
        {
            keyPairMeta: keyPairMeta('held'),
            storageName: 'held',
            privateOnly: false,
            keyAlgorithm: KeyAlgorithm.Ecdsa,
            length: 256,
            status: TokenKeyStatus.InInventory,
            inventoryKeyName: 'existing key',
            reason: "Key 'existing key' holds the same public key under a token instance, without its private key.",
        },
        {
            keyPairMeta: keyPairMeta('withheld'),
            storageName: 'withheld',
            privateOnly: false,
            keyAlgorithm: KeyAlgorithm.Rsa,
            length: 2048,
            status: TokenKeyStatus.Refused,
            reason: 'The connector refuses to let the platform onboard this key.',
        },
        {
            keyPairMeta: keyPairMeta('importing'),
            storageName: 'importing',
            privateOnly: false,
            keyAlgorithm: KeyAlgorithm.Rsa,
            length: 2048,
            status: TokenKeyStatus.ImportInProgress,
        },
        {
            storageName: 'unidentified',
            privateOnly: false,
            keyAlgorithm: KeyAlgorithm.Rsa,
            length: 2048,
            status: TokenKeyStatus.Unaddressable,
        },
    ],
    itemsPerPage: 10,
    pageNumber: 1,
    totalPages: 1,
    totalItems: 6,
};

const secondPage: TokenKeyListResponseDto = {
    items: [
        {
            keyPairMeta: keyPairMeta('archiving'),
            storageName: 'archiver',
            privateOnly: false,
            keyAlgorithm: KeyAlgorithm.Rsa,
            length: 2048,
            status: TokenKeyStatus.Onboardable,
            suggestedName: 'archiver',
        },
    ],
    itemsPerPage: 10,
    pageNumber: 2,
    totalPages: 2,
    totalItems: 7,
};

const twoPages = { ...page, totalPages: 2, totalItems: 7 };

/** The listing after an onboarding, where the signer has changed. */
function relistedSigner(changes: Partial<TokenKeyDto>): TokenKeyListResponseDto {
    return { ...page, items: page.items.map((key) => (key.storageName === 'signer' ? { ...key, ...changes } : key)) };
}

/** The page with the signer held as a private key alone. */
const privateOnlySignerPage: TokenKeyListResponseDto = {
    ...page,
    items: page.items.map((key) => (key.storageName === 'signer' ? { ...key, privateOnly: true } : key)),
};

const PRIVATE_ONLY_EXPLANATION =
    'The key storage holds only the private key, without its public key. Onboarding adds the private key alone.';

const KEY_PAIR_EXPLANATION = 'The key storage holds both the private and the public key. Onboarding adds the key pair.';

const department = {
    uuid: '7a1c2e3f-4b5d-4c6e-8f9a-0b1c2d3e4f5a',
    name: 'department',
    type: AttributeType.Custom,
    contentType: AttributeContentType.String,
    properties: { label: 'Department', required: true, readOnly: false, visible: true, list: false, multiSelect: false },
} as CustomAttributeModel;

const validFrom = {
    uuid: '3d8e1b2a-6c4f-4a7e-9b0d-1e2f3a4b5c6d',
    name: 'validFrom',
    type: AttributeType.Custom,
    contentType: AttributeContentType.Datetime,
    properties: { label: 'Valid from', required: true, readOnly: false, visible: true, list: false, multiSelect: false },
} as CustomAttributeModel;

const firstPage = { tokenInstanceUuid: 'token', tokenProfileUuid: 'profile', pageNumber: 1, itemsPerPage: 10 };

const onboardedSigner = {
    keyPairMeta: keyPairMeta('onboardable'),
    outcome: TokenKeyOnboardingOutcome.Onboarded,
    keyUuid: 'key-1',
    keyName: 'signer',
};

async function chooseProfile(browser: Page, option = PROFILE_OPTION) {
    await browser.getByTestId('select-onboardTokenProfileSelect-trigger').click();
    await browser.getByRole('option', { name: option }).click();
}

function sentKeys(dispatched: readonly UnknownAction[]) {
    return dispatched.filter(tokenKeyActions.onboardTokenKeys.match).map((action) => action.payload.keys);
}

function button(browser: Page, name: string | RegExp) {
    return browser.getByRole('button', { name, exact: typeof name === 'string' });
}

async function reviewKeys(browser: Page, ...captions: string[]) {
    await button(browser, 'Next').click();
    for (const caption of captions) await browser.getByRole('checkbox', { name: `Select ${caption}` }).click();
    await button(browser, /^Review \d+ keys?$/).click();
}

/** Settles the onboarding the wizard left in flight, under the request id it waits for. */
async function settleOnboarding(browser: Page, type: string, payload: object) {
    await expect(button(browser, /Onboarding\.\.\.$/)).toBeVisible();
    await browser.evaluate(
        (answer) => {
            const store = (globalThis as unknown as OnboardFromTokenStoreHolder).__onboardFromTokenStore__;
            store.dispatch({
                type: answer.type,
                payload: { ...answer.payload, requestId: store.getState().tokenKeys.onboardingRequestId },
            });
        },
        { type, payload },
    );
}

async function answerOnboarding(browser: Page, results: TokenKeyOnboardingResultDto[]) {
    await settleOnboarding(browser, tokenKeyActions.onboardTokenKeysSuccess.type, { results });
}

/** Refuses the onboarding the wizard left in flight with Core's error. */
async function refuseOnboarding(browser: Page, error: string) {
    await settleOnboarding(browser, tokenKeyActions.onboardTokenKeysFailure.type, { error });
}

/** A text field stays read-only until it is focused. The helper therefore clicks it before filling it. */
async function enterText(field: Locator, value: string) {
    await field.click();
    await field.fill(value);
}

test.describe('OnboardFromToken', () => {
    test.describe('token profile', () => {
        test('offers only the enabled profiles whose connector lists keys', async ({ mount, page: browser }) => {
            const disabled = { ...profile, uuid: 'disabled', name: 'Retired', enabled: false };
            await mount(<OnboardFromTokenWithStore profiles={[disabled, profile, archive]} page={page} />);

            await browser.getByTestId('select-onboardTokenProfileSelect-trigger').click();

            await expect(browser.getByRole('option')).toHaveText([PROFILE_OPTION, 'HSM / Archive']);
        });

        test('picks the only profile on offer', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} onAction={(action) => dispatched.push(action)} />);

            await expect(browser.getByTestId('select-onboardTokenProfileSelect-trigger')).toContainText(PROFILE_OPTION);
            await expect
                .poll(() => dispatched.filter(tokenKeyActions.listTokenKeys.match).map((action) => action.payload))
                .toEqual([firstPage]);
        });

        test('holds Next until a profile is chosen', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile, archive]} page={page} />);
            await expect(button(browser, 'Next')).toBeDisabled();

            await chooseProfile(browser);

            await expect(button(browser, 'Next')).toBeEnabled();
        });

        test('says when no enabled token profile lists keys', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[{ ...profile, enabled: false }]} page={page} />);

            await expect(browser.getByText('No enabled token profile lists the keys in its key storage.')).toBeVisible();
        });

        test('lists the profiles once', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} onAction={(action) => dispatched.push(action)} />);

            await expect(button(browser, 'Next')).toBeEnabled();
            expect(dispatched.filter(tokenProfileActions.listKeyListableTokenProfiles.match)).toHaveLength(1);
        });
    });

    test.describe('in the key list dialog', () => {
        const manyKeys: TokenKeyListResponseDto = {
            items: Array.from({ length: 12 }, (_, index) => ({
                keyPairMeta: keyPairMeta(`many-${index}`),
                storageName: `many-${index}`,
                status: TokenKeyStatus.Onboardable,
            })),
            itemsPerPage: 25,
            pageNumber: 1,
            totalPages: 1,
            totalItems: 12,
        };

        for (const viewport of [
            { width: 1280, height: 720 },
            { width: 375, height: 667 },
        ]) {
            test(`keeps the step actions in view at ${viewport.width}x${viewport.height}`, async ({ mount, page: browser }) => {
                await browser.setViewportSize(viewport);
                await mount(<OnboardFromTokenWithStore profiles={[profile]} page={manyKeys} inDialog />);
                await button(browser, 'Next').click();
                await browser.getByRole('checkbox', { name: 'Select all onboardable keys on this page' }).click();

                await expect(button(browser, 'Review 12 keys')).toBeInViewport();

                await button(browser, 'Review 12 keys').click();

                await expect(button(browser, 'Onboard 12 keys')).toBeInViewport();
            });
        }
    });

    test.describe('steps', () => {
        test('marks the current step', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            const steps = browser.getByRole('navigation', { name: 'Onboarding steps' }).getByRole('listitem');
            await expect(steps).toHaveText([/Token profile/, /Select keys/, /Review/, /Results/]);

            await button(browser, 'Next').click();

            await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step');
        });

        test('goes back to an earlier step from the step list', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await reviewKeys(browser, 'signer');

            await browser
                .getByRole('navigation', { name: 'Onboarding steps' })
                .getByRole('button', { name: /Select keys/ })
                .click();

            await expect(browser.getByRole('checkbox', { name: 'Select signer' })).toBeChecked();
        });

        test('moves focus to the heading of each step it enters', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);

            await button(browser, 'Next').click();
            await expect(browser.getByRole('heading', { name: 'Keys in the key storage' })).toBeFocused();
            await browser.getByRole('checkbox', { name: 'Select signer' }).click();
            await button(browser, 'Review 1 key').click();
            await expect(browser.getByRole('heading', { name: 'Keys to onboard' })).toBeFocused();
            await button(browser, 'Back').click();
            await expect(browser.getByRole('heading', { name: 'Keys in the key storage' })).toBeFocused();
        });

        test('reaches a later step only through the footer', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);

            await button(browser, 'Next').click();

            await expect(browser.getByRole('navigation', { name: 'Onboarding steps' }).getByRole('button')).toHaveText([/Token profile/]);
        });
    });

    test.describe('select keys', () => {
        async function showKeys(browser: Page) {
            await button(browser, 'Next').click();
        }

        test('heads the columns with the storage name, the algorithm, the items and the status', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);

            await showKeys(browser);

            await expect(browser.getByRole('columnheader')).toHaveText(['', 'Storage name', 'Algorithm', 'Items', 'Status']);
        });

        test('marks a key the key storage holds without its public key as a private key only', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={privateOnlySignerPage} />);
            await showKeys(browser);

            await browser
                .getByRole('row')
                .filter({ hasText: 'signer' })
                .getByRole('button', { name: /^Private key only/ })
                .click();

            await expect(browser.getByRole('dialog')).toHaveText(PRIVATE_ONLY_EXPLANATION);
        });

        test('marks a key the key storage holds with its public key as a key pair', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={privateOnlySignerPage} />);
            await showKeys(browser);

            await browser
                .getByRole('row')
                .filter({ hasText: 'certified' })
                .getByRole('button', { name: /^Key pair/ })
                .click();

            await expect(browser.getByRole('dialog')).toHaveText(KEY_PAIR_EXPLANATION);
        });

        test('offers only the keys Core can onboard', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);

            await showKeys(browser);

            await expect(browser.getByRole('checkbox', { name: /^Select (?!all)/ })).toHaveCount(2);
            await expect(browser.getByRole('checkbox', { name: 'Select signer' })).toBeEnabled();
            await expect(browser.getByRole('checkbox', { name: 'Select certified' })).toBeEnabled();
            await expect(browser.getByRole('row').filter({ hasText: 'unidentified' })).toBeVisible();
        });

        test('shows why a key cannot be onboarded on hovering its status', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await showKeys(browser);

            await browser.getByRole('row').filter({ hasText: 'withheld' }).getByText(TokenKeyStatus.Refused, { exact: true }).hover();

            await expect(browser.getByRole('dialog')).toHaveText('The connector refuses to let the platform onboard this key.');
        });

        test('shows why a key cannot be onboarded on pressing Enter on its status', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await showKeys(browser);

            await browser
                .getByRole('row')
                .filter({ hasText: 'withheld' })
                .getByRole('button', { name: /refuses/ })
                .focus();
            await browser.keyboard.press('Enter');

            await expect(browser.getByRole('dialog')).toHaveText('The connector refuses to let the platform onboard this key.');
        });

        test.describe('on a touchscreen', () => {
            test.use({ hasTouch: true });

            test('shows why a key cannot be onboarded on tapping its status', async ({ mount, page: browser }) => {
                await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
                await showKeys(browser);

                await browser
                    .getByRole('row')
                    .filter({ hasText: 'withheld' })
                    .getByRole('button', { name: /refuses/ })
                    .tap();

                await expect(browser.getByRole('dialog')).toHaveText('The connector refuses to let the platform onboard this key.');
            });
        });

        test("shows the connector's diagnostic after the reason", async ({ mount, page: browser }) => {
            const unaddressable: TokenKeyListResponseDto = {
                ...page,
                items: [
                    {
                        storageName: 'unidentified',
                        status: TokenKeyStatus.Unaddressable,
                        reason: 'The connector cannot address this key pair.',
                        diagnostic: 'Object handle 42 carries no CKA_ID.',
                    },
                ],
                totalItems: 1,
            };
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={unaddressable} />);
            await showKeys(browser);

            await browser.getByText(TokenKeyStatus.Unaddressable, { exact: true }).hover();

            await expect(browser.getByRole('dialog')).toHaveText(
                'The connector cannot address this key pair.Connector: Object handle 42 carries no CKA_ID.',
            );
        });

        test('opens the explanation of a status below it, clear of the key it explains', async ({ mount, page: browser }) => {
            await browser.setViewportSize({ width: 800, height: 600 });
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await showKeys(browser);
            const status = browser.getByRole('row').filter({ hasText: 'withheld' }).getByText(TokenKeyStatus.Refused, { exact: true });

            await status.click();

            const statusBox = await status.boundingBox();
            const explanationBox = await browser.getByRole('dialog').boundingBox();
            expect(explanationBox?.y).toBeGreaterThanOrEqual((statusBox?.y ?? 0) + (statusBox?.height ?? 0));
        });

        test('names the inventory key that holds a key already', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);

            await showKeys(browser);

            await expect(browser.getByRole('row').filter({ hasText: 'held' }).getByText('existing key', { exact: true })).toBeVisible();
        });

        test('links the inventory key that holds a key in a new tab', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);

            await showKeys(browser);

            const holdingKey = browser.getByRole('row').filter({ hasText: 'certified' }).getByRole('link', { name: 'certificate key' });
            await expect(holdingKey).toHaveAttribute('href', '/keys/detail/record');
            await expect(holdingKey).toHaveAttribute('target', '_blank');
        });

        test('labels each key by its parameter set or by its algorithm and size', async ({ mount, page: browser }) => {
            const described: TokenKeyListResponseDto = {
                ...page,
                items: [
                    { storageName: 'rsa signer', keyAlgorithm: KeyAlgorithm.Rsa, length: 2048, status: TokenKeyStatus.Onboardable },
                    {
                        storageName: 'ecdsa signer',
                        keyAlgorithm: KeyAlgorithm.Ecdsa,
                        parameterSet: 'P-384',
                        length: 384,
                        status: TokenKeyStatus.Onboardable,
                    },
                    { storageName: 'pqc signer', keyAlgorithm: KeyAlgorithm.MlDsa, status: TokenKeyStatus.Onboardable },
                    { storageName: 'unreadable signer', status: TokenKeyStatus.Unreadable },
                ],
                totalItems: 4,
            };
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={described} />);

            await showKeys(browser);

            await expect(browser.getByRole('row').filter({ hasText: 'signer' }).locator('td:nth-child(3)')).toHaveText([
                'RSA 2048',
                'ECDSA P-384',
                'ML-DSA',
                '',
            ]);
        });

        test('colours a status by what it means for onboarding', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);

            await showKeys(browser);

            await expect(browser.getByText(TokenKeyStatus.Onboardable, { exact: true })).toHaveClass(/bg-success-surface/);
            await expect(browser.getByText(TokenKeyStatus.ImportInProgress, { exact: true })).toHaveClass(/bg-surface-inverse/);
            await expect(browser.getByText(TokenKeyStatus.Unaddressable, { exact: true })).toHaveClass(/bg-danger-surface/);
        });

        test('names a key without a storage name by its fingerprint', async ({ mount, page: browser }) => {
            const nameless: TokenKeyListResponseDto = {
                ...page,
                items: [{ keyPairMeta: keyPairMeta('nameless'), fingerprint: '5f2b9c', status: TokenKeyStatus.Onboardable }],
                totalItems: 1,
            };
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={nameless} />);

            await showKeys(browser);

            const row = browser.getByRole('row').filter({ has: browser.getByRole('checkbox', { name: 'Select 5f2b9c' }) });
            await expect(row.getByRole('cell').nth(1)).toHaveText('5f2b9c');
        });

        test('wraps a long storage name inside the table', async ({ mount, page: browser }) => {
            const longName = 'k'.repeat(300);
            const longNamed: TokenKeyListResponseDto = { ...page, items: [{ ...page.items[0], storageName: longName }], totalItems: 1 };
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={longNamed} />);

            await showKeys(browser);

            const section = await browser.getByRole('region', { name: 'Keys in the key storage' }).boundingBox();
            const name = await browser.getByText(longName, { exact: true }).boundingBox();
            expect((name?.x ?? 0) + (name?.width ?? 0)).toBeLessThanOrEqual((section?.x ?? 0) + (section?.width ?? 0));
        });

        test('shows why the listing failed and lists the page again on retry', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    listingError="Failed to list the keys in the key storage. down"
                    onAction={(action) => dispatched.push(action)}
                />,
            );
            await showKeys(browser);

            await expect(browser.getByRole('alert')).toContainText('Failed to list the keys in the key storage. down');
            await button(browser, 'Retry').click();

            await expect
                .poll(() => dispatched.filter(tokenKeyActions.listTokenKeys.match).map((action) => action.payload))
                .toEqual([firstPage, firstPage]);
        });

        test('keeps a selection across pages', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={twoPages}
                    secondPage={secondPage}
                    onAction={(action) => dispatched.push(action)}
                />,
            );
            await showKeys(browser);

            await browser.getByRole('checkbox', { name: 'Select signer' }).click();
            await browser.getByTestId('pagination-next').click();
            await browser.getByRole('checkbox', { name: 'Select archiver' }).click();
            await browser.getByTestId('pagination-prev').click();

            await expect(browser.getByRole('checkbox', { name: 'Select signer' })).toBeChecked();
            await expect(browser.getByLabel('Keys in the key storage').getByText('2 keys selected')).toBeVisible();
            await button(browser, 'Review 2 keys').click();
            await button(browser, 'Onboard 2 keys').click();
            await expect
                .poll(() => sentKeys(dispatched))
                .toEqual([[{ keyPairMeta: keyPairMeta('onboardable') }, { keyPairMeta: keyPairMeta('archiving') }]]);
        });

        test('selects every selectable key on the page at once, and clears them again', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await showKeys(browser);

            await browser.getByRole('checkbox', { name: 'Select all onboardable keys on this page' }).click();

            await expect(browser.getByRole('checkbox', { name: 'Select signer' })).toBeChecked();
            await expect(browser.getByRole('checkbox', { name: 'Select certified' })).toBeChecked();
            await browser.getByRole('checkbox', { name: 'Select all onboardable keys on this page' }).click();
            await expect(browser.getByRole('checkbox', { name: 'Select signer' })).not.toBeChecked();
        });

        test('marks select-all as partly checked while some of the keys on the page are selected', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await showKeys(browser);
            const selectAll = browser.getByRole('checkbox', { name: 'Select all onboardable keys on this page' });

            await browser.getByRole('checkbox', { name: 'Select signer' }).click();

            await expect(selectAll).toHaveJSProperty('indeterminate', true);
            await browser.getByRole('checkbox', { name: 'Select certified' }).click();
            await expect(selectAll).toHaveJSProperty('indeterminate', false);
            await expect(selectAll).toBeChecked();
        });

        test('announces the selection count as it changes', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await showKeys(browser);

            await browser.getByRole('checkbox', { name: 'Select signer' }).click();

            await expect(browser.getByLabel('Keys in the key storage').getByText('1 key selected')).toHaveAttribute('aria-live', 'polite');
        });

        test('holds select-all while the next page loads', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={twoPages} unansweredPage={2} />);
            await showKeys(browser);

            await browser.getByTestId('pagination-next').click();

            await expect(browser.getByRole('checkbox', { name: 'Select all onboardable keys on this page' })).toBeDisabled();
        });

        test('clears a selection made on several pages', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={twoPages} secondPage={secondPage} />);
            await showKeys(browser);
            await browser.getByRole('checkbox', { name: 'Select signer' }).click();
            await browser.getByTestId('pagination-next').click();
            await browser.getByRole('checkbox', { name: 'Select archiver' }).click();

            await button(browser, 'Clear selection').click();

            await expect(browser.getByRole('checkbox', { name: 'Select archiver' })).not.toBeChecked();
            await expect(button(browser, /^Review/)).toBeDisabled();
        });

        test('keeps the first listed key in view when the page size changes', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            const sixPages = { ...page, totalPages: 6, totalItems: 60 };
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={sixPages} onAction={(action) => dispatched.push(action)} />);
            await showKeys(browser);
            for (let next = 0; next < 5; next++) await browser.getByTestId('pagination-next').click();

            await browser.getByTestId('select-pageSize-trigger').click();
            await browser.getByTestId('select-pageSize-content').getByRole('option', { name: '25', exact: true }).click();

            await expect
                .poll(() => dispatched.filter(tokenKeyActions.listTokenKeys.match).at(-1)?.payload)
                .toEqual({ ...firstPage, pageNumber: 3, itemsPerPage: 25 });
        });

        test('clears the selection when the profile changes', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile, archive]} page={page} />);
            await chooseProfile(browser);
            await showKeys(browser);
            await browser.getByRole('checkbox', { name: 'Select signer' }).click();
            await button(browser, 'Back').click();

            await chooseProfile(browser, 'HSM / Archive');
            await showKeys(browser);

            await expect(browser.getByRole('checkbox', { name: 'Select signer' })).not.toBeChecked();
            await expect(button(browser, /^Review/)).toBeDisabled();
        });

        test('keeps the selection when the chosen profile is chosen again', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile, archive]} page={page} />);
            await chooseProfile(browser);
            await showKeys(browser);
            await browser.getByRole('checkbox', { name: 'Select signer' }).click();
            await button(browser, 'Back').click();

            await chooseProfile(browser);
            await showKeys(browser);

            await expect(browser.getByRole('checkbox', { name: 'Select signer' })).toBeChecked();
        });

        test('lists the next profile once', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(
                <OnboardFromTokenWithStore profiles={[profile, archive]} page={page} onAction={(action) => dispatched.push(action)} />,
            );
            await chooseProfile(browser);
            await showKeys(browser);
            await button(browser, 'Back').click();

            await chooseProfile(browser, 'HSM / Archive');
            await showKeys(browser);

            await expect(browser.getByRole('checkbox', { name: 'Select signer' })).toBeVisible();
            const archiveListings = dispatched
                .filter(tokenKeyActions.listTokenKeys.match)
                .filter((action) => action.payload.tokenProfileUuid === archive.uuid);
            expect(archiveListings).toHaveLength(1);
        });
    });

    test.describe('review', () => {
        test('marks each key as a key pair or a private key only', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={privateOnlySignerPage} />);

            await reviewKeys(browser, 'signer', 'certified');

            const lineOf = (caption: string) => browser.getByRole('listitem').filter({ hasText: caption });
            await expect(lineOf('signer').getByRole('button', { name: /^Private key only/ })).toBeVisible();
            await expect(lineOf('certified').getByRole('button', { name: /^Key pair/ })).toBeVisible();
        });

        test('onboards a key under the name typed for it, trimmed', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} onAction={(action) => dispatched.push(action)} />);
            await reviewKeys(browser, 'signer');

            await enterText(browser.getByRole('textbox', { name: 'Name for signer' }), ' Payments signer ');
            await button(browser, 'Onboard 1 key').click();

            await expect
                .poll(() => dispatched.filter(tokenKeyActions.onboardTokenKeys.match).map((action) => action.payload))
                .toEqual([
                    {
                        tokenInstanceUuid: 'token',
                        tokenProfileUuid: 'profile',
                        keys: [{ keyPairMeta: keyPairMeta('onboardable'), name: 'Payments signer' }],
                        captions: { [handleOf(keyPairMeta('onboardable'))]: 'signer' },
                        customAttributes: [],
                    },
                ]);
        });

        test('links the existing key a key joins in a new tab, and sends no name for it', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} onAction={(action) => dispatched.push(action)} />);
            await reviewKeys(browser, 'certified');

            await expect(browser.getByRole('link', { name: 'certificate key' })).toHaveAttribute('href', '/keys/detail/record');
            await expect(browser.getByRole('link', { name: 'certificate key' })).toHaveAttribute('target', '_blank');
            await expect(browser.getByRole('textbox', { name: 'Name for certified' })).toHaveCount(0);
            await button(browser, 'Onboard 1 key').click();
            await expect.poll(() => sentKeys(dispatched)).toEqual([[{ keyPairMeta: keyPairMeta('into') }]]);
        });

        test('flags a name typed for two keys on both, and holds Onboard', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={twoPages} secondPage={secondPage} />);
            await button(browser, 'Next').click();
            await browser.getByRole('checkbox', { name: 'Select signer' }).click();
            await browser.getByTestId('pagination-next').click();
            await browser.getByRole('checkbox', { name: 'Select archiver' }).click();
            await button(browser, 'Review 2 keys').click();

            await enterText(browser.getByRole('textbox', { name: 'Name for signer' }), 'Payments');
            await enterText(browser.getByRole('textbox', { name: 'Name for archiver' }), 'Payments');

            for (const caption of ['signer', 'archiver']) {
                const name = browser.getByRole('textbox', { name: `Name for ${caption}` });
                await expect(name).toHaveAttribute('aria-invalid', 'true');
                await expect(name).toHaveAccessibleDescription('Another selected key has this name.');
            }
            await expect(button(browser, 'Onboard 2 keys')).toBeDisabled();
        });

        test('removes a key from the selection', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await reviewKeys(browser, 'signer', 'certified');

            await button(browser, 'Remove signer').click();

            await expect(browser.getByRole('textbox', { name: 'Name for signer' })).toHaveCount(0);
            await expect(button(browser, 'Onboard 1 key')).toBeEnabled();
        });

        test('moves focus to the Remove of the key that takes the removed key’s place', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await reviewKeys(browser, 'signer', 'certified');

            await button(browser, 'Remove signer').click();

            await expect(button(browser, 'Remove certified')).toBeFocused();
        });

        test('moves focus to the Remove of the key before the last key removed', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await reviewKeys(browser, 'signer', 'certified');

            await button(browser, 'Remove certified').click();

            await expect(button(browser, 'Remove signer')).toBeFocused();
        });

        test('moves focus to the step heading once no key is left', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await reviewKeys(browser, 'signer');

            await button(browser, 'Remove signer').click();

            await expect(browser.getByRole('heading', { name: 'Keys to onboard' })).toBeFocused();
        });

        test('announces the count of keys left after a removal', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await reviewKeys(browser, 'signer', 'certified');

            await button(browser, 'Remove signer').click();

            await expect(browser.getByLabel('Keys to onboard').getByText('1 key selected')).toHaveAttribute('aria-live', 'polite');
        });

        test('says no key is selected once every key is removed', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await reviewKeys(browser, 'signer');

            await button(browser, 'Remove signer').click();

            await expect(browser.getByText('No key is selected. Go back to pick the keys to onboard.')).toBeVisible();
        });

        test('says on opening that Core refused the key custom attributes', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    keyCustomAttributesErrorStatus={403}
                    onAction={(action) => dispatched.push(action)}
                />,
            );

            const errors = () => dispatched.filter(alertActions.error.match).map((action) => action.payload);
            await expect.poll(errors).toEqual(['Failed to get Resource Custom Attributes list (403): Access Denied']);
            expect(errors()).toEqual(['Failed to get Resource Custom Attributes list (403): Access Denied']);
        });

        test('says once that Core refused the key custom attributes, whatever refusal the store still held', async ({
            mount,
            page: browser,
        }) => {
            const dispatched: UnknownAction[] = [];
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    keyCustomAttributesErrorStatus={403}
                    earlierKeyCustomAttributesRefusal
                    onAction={(action) => dispatched.push(action)}
                />,
            );

            const errors = () => dispatched.filter(alertActions.error.match).length;
            await expect.poll(errors).toBe(1);
            await browser.waitForTimeout(200);
            expect(errors()).toBe(1);
        });

        test('sends the key custom attributes with the onboarding', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    keyCustomAttributes={[department]}
                    onAction={(action) => dispatched.push(action)}
                />,
            );
            await reviewKeys(browser, 'signer');

            await enterText(browser.getByTestId('text-input-__attributes__customOnboardKey__.department'), 'Payments');
            await button(browser, 'Onboard 1 key').click();

            const sentAttributes = () =>
                dispatched
                    .filter(tokenKeyActions.onboardTokenKeys.match)
                    .flatMap((action) => action.payload.customAttributes ?? [])
                    .map((attribute) => [attribute.name, attribute.content?.[0]?.data]);
            await expect.poll(sentAttributes).toEqual([['department', 'Payments']]);
        });

        test('sends the caption of each key, which names a refused key once the wizard has closed', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} onAction={(action) => dispatched.push(action)} />);
            await reviewKeys(browser, 'signer');

            await button(browser, 'Onboard 1 key').click();

            const sentCaptions = () => dispatched.filter(tokenKeyActions.onboardTokenKeys.match).map((action) => action.payload.captions);
            await expect.poll(sentCaptions).toEqual([{ [handleOf(keyPairMeta('onboardable'))]: 'signer' }]);
        });

        test('holds the onboarding back while a required key custom attribute is empty', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    keyCustomAttributes={[department]}
                    onAction={(action) => dispatched.push(action)}
                />,
            );
            await reviewKeys(browser, 'signer');

            await button(browser, 'Onboard 1 key').click();

            await expect(browser.getByText('Required Field')).toBeVisible();
            expect(sentKeys(dispatched)).toEqual([]);
        });

        test('asks the key custom attributes when every key joins an existing key', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    keyCustomAttributes={[department]}
                    onAction={(action) => dispatched.push(action)}
                />,
            );
            await reviewKeys(browser, 'certified');

            await enterText(browser.getByTestId('text-input-__attributes__customOnboardKey__.department'), 'Payments');
            await button(browser, 'Onboard 1 key').click();

            await expect.poll(() => sentKeys(dispatched)).toEqual([[{ keyPairMeta: keyPairMeta('into') }]]);
        });

        test('keeps the key custom attributes entered while every key left is blocked', async ({ mount, page: browser }) => {
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    keyCustomAttributes={[department]}
                    onboardingResults={[
                        {
                            keyPairMeta: keyPairMeta('onboardable'),
                            outcome: TokenKeyOnboardingOutcome.Blocked,
                            reason: 'The key is locked.',
                        },
                    ]}
                />,
            );
            await reviewKeys(browser, 'signer');
            await enterText(browser.getByTestId('text-input-__attributes__customOnboardKey__.department'), 'Payments');
            await button(browser, 'Onboard 1 key').click();

            await button(browser, 'Back to review').click();

            await expect(browser.getByText('This key cannot be onboarded. Remove it, or go back to pick another key.')).toBeVisible();
            await expect(browser.getByTestId('text-input-__attributes__customOnboardKey__.department')).toHaveValue('Payments');
        });

        test('starts with empty key custom attributes on the next visit', async ({ mount, page: browser }) => {
            const wizard = await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} keyCustomAttributes={[department]} />);
            await reviewKeys(browser, 'signer');
            await enterText(browser.getByTestId('text-input-__attributes__customOnboardKey__.department'), 'Payments');
            await wizard.unmount();

            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} keyCustomAttributes={[department]} />);
            await reviewKeys(browser, 'signer');

            await expect(browser.getByTestId('text-input-__attributes__customOnboardKey__.department')).toHaveValue('');
        });

        test('holds the names, the keys and the steps while an onboarding runs', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await reviewKeys(browser, 'signer');

            await button(browser, 'Onboard 1 key').click();

            await expect(button(browser, /Onboarding\.\.\.$/)).toBeDisabled();
            await expect(browser.getByRole('textbox', { name: 'Name for signer' })).toBeDisabled();
            await expect(button(browser, 'Remove signer')).toBeDisabled();
            await expect(button(browser, 'Back')).toBeDisabled();
            await expect(button(browser, 'Cancel')).toBeDisabled();
            await expect(browser.getByRole('navigation', { name: 'Onboarding steps' }).getByRole('button')).toHaveCount(0);
        });

        test('holds the key custom attributes while an onboarding runs', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} keyCustomAttributes={[department]} />);
            await reviewKeys(browser, 'signer');
            const departmentField = browser.getByTestId('text-input-__attributes__customOnboardKey__.department');
            await enterText(departmentField, 'Payments');

            await button(browser, 'Onboard 1 key').click();

            await expect(button(browser, /Onboarding\.\.\.$/)).toBeVisible();
            await expect(departmentField).toBeDisabled();
        });

        test('closes an open date picker when an onboarding starts, for good once Core refuses it', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} keyCustomAttributes={[validFrom]} />);
            await reviewKeys(browser, 'signer');
            await browser.locator('[id="__attributes__customOnboardKey__.validFrom"]').click();
            const calendar = browser.locator('div.fixed.w-80');
            await calendar.getByRole('button', { name: '15', exact: true }).first().click();

            await button(browser, 'Onboard 1 key').press('Enter');
            await expect(calendar).toBeHidden();
            await refuseOnboarding(browser, 'Failed to onboard the keys.');

            await expect(button(browser, 'Onboard 1 key')).toBeEnabled();
            await expect(calendar).toBeHidden();
        });

        test('shows why Core refused an onboarding beside the actions, and keeps the selection', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} />);
            await reviewKeys(browser, 'signer');
            await button(browser, 'Onboard 1 key').click();

            await refuseOnboarding(browser, 'Failed to onboard the keys. The connector failed to resolve the key pairs.');

            await expect(browser.getByRole('alert')).toHaveText(
                'Failed to onboard the keys. The connector failed to resolve the key pairs.',
            );
            await expect(button(browser, 'Onboard 1 key')).toBeEnabled();
            await expect(browser.getByRole('textbox', { name: 'Name for signer' })).toBeVisible();
        });

        function crowdedPage(count: number): TokenKeyListResponseDto {
            return {
                items: Array.from({ length: count }, (_, index) => ({
                    keyPairMeta: keyPairMeta(`key-${index}`),
                    storageName: `key-${index}`,
                    status: TokenKeyStatus.Onboardable,
                })),
                itemsPerPage: count,
                pageNumber: 1,
                totalPages: 1,
                totalItems: count,
            };
        }

        test('onboards a selection of as many keys as Core onboards at once', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={crowdedPage(1000)} />);
            await button(browser, 'Next').click();
            await browser.getByRole('checkbox', { name: 'Select all onboardable keys on this page' }).click();

            await button(browser, 'Review 1000 keys').click();

            await expect(browser.getByText(/Core onboards at most/)).toHaveCount(0);
            await expect(button(browser, 'Onboard 1000 keys')).toBeEnabled();
        });

        test('says how many keys to remove from a selection larger than Core onboards at once', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={crowdedPage(1001)} />);
            await button(browser, 'Next').click();
            await browser.getByRole('checkbox', { name: 'Select all onboardable keys on this page' }).click();

            await button(browser, 'Review 1001 keys').click();

            await expect(browser.getByText('Core onboards at most 1000 keys at once. Remove 1 key from the selection.')).toBeVisible();
            await expect(button(browser, 'Onboard 1001 keys')).toBeDisabled();
        });
    });

    test.describe('after an onboarding', () => {
        const takenReason = "A key 'Payments signer' already exists.";

        test('reports each key with what became of it', async ({ mount, page: browser }) => {
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={twoPages}
                    secondPage={secondPage}
                    onboardingResults={[
                        onboardedSigner,
                        {
                            keyPairMeta: keyPairMeta('into'),
                            outcome: TokenKeyOnboardingOutcome.JoinedExistingKey,
                            keyUuid: 'record',
                            keyName: 'certificate key',
                        },
                        {
                            keyPairMeta: keyPairMeta('archiving'),
                            outcome: TokenKeyOnboardingOutcome.Failed,
                            reason: 'The connector is unavailable.',
                            diagnostic: 'Session closed.',
                        },
                    ]}
                />,
            );
            await button(browser, 'Next').click();
            await browser.getByRole('checkbox', { name: 'Select signer' }).click();
            await browser.getByRole('checkbox', { name: 'Select certified' }).click();
            await browser.getByTestId('pagination-next').click();
            await browser.getByRole('checkbox', { name: 'Select archiver' }).click();
            await button(browser, 'Review 3 keys').click();

            await button(browser, 'Onboard 3 keys').click();

            await expect(browser.getByText('Onboarded 2 of 3 keys.')).toBeVisible();
            const rows = browser.getByRole('region', { name: 'Onboarding results' }).getByRole('listitem');
            await expect(rows).toHaveCount(3);
            await expect(rows.filter({ hasText: 'signer' })).toContainText(TokenKeyOnboardingOutcome.Onboarded);
            await expect(browser.getByRole('link', { name: 'certificate key' })).toHaveAttribute('href', '/keys/detail/record');
            await expect(rows.filter({ hasText: 'archiver' })).toContainText('The connector is unavailable.Connector: Session closed.');
        });

        test('keeps a key whose name is taken and puts the reason on its name', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    onboardingResults={[
                        { keyPairMeta: keyPairMeta('onboardable'), outcome: TokenKeyOnboardingOutcome.NameTaken, reason: takenReason },
                    ]}
                    onAction={(action) => dispatched.push(action)}
                />,
            );
            await reviewKeys(browser, 'signer');
            await enterText(browser.getByRole('textbox', { name: 'Name for signer' }), 'Payments signer');
            await button(browser, 'Onboard 1 key').click();

            await button(browser, 'Back to review').click();

            const name = browser.getByRole('textbox', { name: 'Name for signer' });
            await expect(name).toHaveValue('Payments signer');
            await expect(name).toHaveAttribute('aria-invalid', 'true');
            await expect(name).toHaveAccessibleDescription(takenReason);
            await enterText(name, 'Payments signer 2');
            await expect(name).not.toHaveAttribute('aria-invalid');
        });

        test('explains a taken name Core gave no reason for', async ({ mount, page: browser }) => {
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    onboardingResults={[{ keyPairMeta: keyPairMeta('onboardable'), outcome: TokenKeyOnboardingOutcome.NameTaken }]}
                />,
            );
            await reviewKeys(browser, 'signer');
            await button(browser, 'Onboard 1 key').click();

            await button(browser, 'Back to review').click();

            await expect(browser.getByRole('textbox', { name: 'Name for signer' })).toHaveAccessibleDescription(
                'Another key already has this name.',
            );
        });

        test('keeps a failed key with its reason, ready to be sent again', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    onboardingResults={[
                        {
                            keyPairMeta: keyPairMeta('onboardable'),
                            outcome: TokenKeyOnboardingOutcome.Failed,
                            reason: 'The connector is unavailable.',
                        },
                    ]}
                    onAction={(action) => dispatched.push(action)}
                />,
            );
            await reviewKeys(browser, 'signer');
            await button(browser, 'Onboard 1 key').click();

            await button(browser, 'Back to review').click();

            await expect(browser.getByRole('listitem').filter({ hasText: 'signer' })).toContainText('The connector is unavailable.');
            await button(browser, 'Onboard 1 key').click();
            await expect.poll(() => sentKeys(dispatched)).toHaveLength(2);
        });

        test("shows Core's reason for a key blocked without a status", async ({ mount, page: browser }) => {
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    onboardingResults={[
                        {
                            keyPairMeta: keyPairMeta('onboardable'),
                            outcome: TokenKeyOnboardingOutcome.Blocked,
                            reason: 'The key is locked.',
                        },
                    ]}
                />,
            );
            await reviewKeys(browser, 'signer');
            await button(browser, 'Onboard 1 key').click();

            await button(browser, 'Back to review').click();

            const blocked = browser.getByRole('listitem').filter({ hasText: 'signer' });
            await expect(blocked.getByText(TokenKeyOnboardingOutcome.Blocked, { exact: true })).toBeVisible();
            await expect(blocked.getByText('The key is locked.')).toBeVisible();
            await expect(blocked.getByText(TokenKeyStatus.Onboardable, { exact: true })).toHaveCount(0);
            await expect(button(browser, 'Onboard 1 key')).toBeDisabled();
        });

        test('offers only Remove for a blocked key, and holds Onboard until it is removed', async ({ mount, page: browser }) => {
            const dispatched: UnknownAction[] = [];
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    relistedPage={relistedSigner({ status: TokenKeyStatus.ImportInProgress })}
                    onboardingResults={[
                        {
                            keyPairMeta: keyPairMeta('onboardable'),
                            outcome: TokenKeyOnboardingOutcome.Blocked,
                            status: TokenKeyStatus.ImportInProgress,
                            reason: 'An import of this key pair is in progress.',
                        },
                        { keyPairMeta: keyPairMeta('into'), outcome: TokenKeyOnboardingOutcome.Failed, reason: 'The key changed.' },
                    ]}
                    onAction={(action) => dispatched.push(action)}
                />,
            );
            await reviewKeys(browser, 'signer', 'certified');
            await button(browser, 'Onboard 2 keys').click();

            await button(browser, 'Back to review').click();

            const blocked = browser.getByRole('listitem').filter({ hasText: 'signer' });
            await expect(blocked.getByText(TokenKeyStatus.ImportInProgress, { exact: true })).toBeVisible();
            await expect(browser.getByRole('textbox', { name: 'Name for signer' })).toHaveCount(0);
            await expect(blocked.getByRole('button', { name: /^Remove/ })).toBeVisible();
            await expect(button(browser, 'Onboard 2 keys')).toBeDisabled();
            await button(browser, 'Remove signer').click();
            await button(browser, 'Onboard 1 key').click();
            await expect
                .poll(() => sentKeys(dispatched))
                .toEqual([
                    [{ keyPairMeta: keyPairMeta('onboardable') }, { keyPairMeta: keyPairMeta('into') }],
                    [{ keyPairMeta: keyPairMeta('into') }],
                ]);
        });

        test('asks to remove the blocked key to onboard the rest', async ({ mount, page: browser }) => {
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    onboardingResults={[
                        {
                            keyPairMeta: keyPairMeta('onboardable'),
                            outcome: TokenKeyOnboardingOutcome.Blocked,
                            reason: 'The key is locked.',
                        },
                        { keyPairMeta: keyPairMeta('into'), outcome: TokenKeyOnboardingOutcome.Failed },
                    ]}
                />,
            );
            await reviewKeys(browser, 'signer', 'certified');
            await button(browser, 'Onboard 2 keys').click();

            await button(browser, 'Back to review').click();

            await expect(browser.getByText('Remove the blocked key to onboard the rest.')).toBeVisible();
        });

        test('names and links in a new tab the inventory key that blocked a key', async ({ mount, page: browser }) => {
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    relistedPage={relistedSigner({
                        status: TokenKeyStatus.InInventory,
                        inventoryKeyUuid: 'key-9',
                        inventoryKeyName: 'payments signer',
                    })}
                    onboardingResults={[
                        {
                            keyPairMeta: keyPairMeta('onboardable'),
                            outcome: TokenKeyOnboardingOutcome.Blocked,
                            status: TokenKeyStatus.InInventory,
                            keyUuid: 'key-9',
                            keyName: 'payments signer',
                        },
                    ]}
                />,
            );
            await reviewKeys(browser, 'signer');
            await button(browser, 'Onboard 1 key').click();

            await button(browser, 'Back to review').click();

            const holder = browser.getByRole('listitem').filter({ hasText: 'signer' }).getByRole('link', { name: 'payments signer' });
            await expect(holder).toHaveAttribute('href', '/keys/detail/key-9');
            await expect(holder).toHaveAttribute('target', '_blank');
            await expect(browser.getByText('This key cannot be onboarded. Remove it, or go back to pick another key.')).toBeVisible();
        });

        test('blocks a selected key that a later listing finds in the inventory', async ({ mount, page: browser }) => {
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    relistedPage={relistedSigner({ status: TokenKeyStatus.InInventory, inventoryKeyName: 'signer' })}
                    onboardingResults={[{ keyPairMeta: keyPairMeta('onboardable'), outcome: TokenKeyOnboardingOutcome.Failed }]}
                />,
            );
            await reviewKeys(browser, 'signer');
            await button(browser, 'Onboard 1 key').click();

            await button(browser, 'Back to review').click();

            await expect(
                browser.getByRole('listitem').filter({ hasText: 'signer' }).getByText(TokenKeyStatus.InInventory, { exact: true }),
            ).toBeVisible();
            await expect(button(browser, 'Onboard 1 key')).toBeDisabled();
        });

        test('drops the onboarded keys and offers to select more', async ({ mount, page: browser }) => {
            await mount(<OnboardFromTokenWithStore profiles={[profile]} page={page} onboardingResults={[onboardedSigner]} />);
            await reviewKeys(browser, 'signer');
            await button(browser, 'Onboard 1 key').click();
            await expect(button(browser, 'Back to review')).toHaveCount(0);

            await button(browser, 'Select more keys').click();

            await expect(browser.getByRole('checkbox', { name: 'Select signer' })).not.toBeChecked();
        });

        test('closes as done when an earlier batch onboarded a key and a later one onboarded none', async ({ mount, page: browser }) => {
            let cancelled = false;
            let done = false;
            const failedCertified = { keyPairMeta: keyPairMeta('into'), outcome: TokenKeyOnboardingOutcome.Failed };
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    onCancel={() => {
                        cancelled = true;
                    }}
                    onDone={() => {
                        done = true;
                    }}
                />,
            );
            await reviewKeys(browser, 'signer', 'certified');
            await button(browser, 'Onboard 2 keys').click();
            await answerOnboarding(browser, [onboardedSigner, failedCertified]);
            await button(browser, 'Back to review').click();
            await button(browser, 'Onboard 1 key').click();
            await answerOnboarding(browser, [failedCertified]);

            await button(browser, 'Done').click();

            await expect.poll(() => done).toBe(true);
            expect(cancelled).toBe(false);
        });

        test('closes as cancelled when no key was onboarded', async ({ mount, page: browser }) => {
            let cancelled = false;
            let done = false;
            await mount(
                <OnboardFromTokenWithStore
                    profiles={[profile]}
                    page={page}
                    onboardingResults={[{ keyPairMeta: keyPairMeta('onboardable'), outcome: TokenKeyOnboardingOutcome.Failed }]}
                    onCancel={() => {
                        cancelled = true;
                    }}
                    onDone={() => {
                        done = true;
                    }}
                />,
            );
            await reviewKeys(browser, 'signer');
            await button(browser, 'Onboard 1 key').click();

            await button(browser, 'Done').click();

            await expect.poll(() => cancelled).toBe(true);
            expect(done).toBe(false);
        });
    });

    test('works through the steps with the keyboard', async ({ mount, page: browser }) => {
        const dispatched: UnknownAction[] = [];
        await mount(
            <OnboardFromTokenWithStore
                profiles={[profile]}
                page={page}
                onboardingResults={[onboardedSigner]}
                onAction={(action) => dispatched.push(action)}
            />,
        );

        await button(browser, 'Next').focus();
        await browser.keyboard.press('Enter');
        await browser.getByRole('checkbox', { name: 'Select signer' }).focus();
        await browser.keyboard.press('Space');
        await button(browser, 'Review 1 key').focus();
        await browser.keyboard.press('Enter');
        await browser
            .getByRole('navigation', { name: 'Onboarding steps' })
            .getByRole('button', { name: /Select keys/ })
            .focus();
        await browser.keyboard.press('Enter');
        await expect(browser.getByRole('checkbox', { name: 'Select signer' })).toBeChecked();
        await button(browser, 'Review 1 key').focus();
        await browser.keyboard.press('Enter');
        await button(browser, 'Onboard 1 key').focus();
        await browser.keyboard.press('Enter');

        await expect(browser.getByRole('link', { name: 'signer' })).toBeVisible();
        expect(sentKeys(dispatched)).toEqual([[{ keyPairMeta: keyPairMeta('onboardable') }]]);
    });

    test('onboards a selected key and links the key it became in a new tab', async ({ mount, page: browser }) => {
        const dispatched: UnknownAction[] = [];
        let done = false;
        await mount(
            <OnboardFromTokenWithStore
                profiles={[profile]}
                page={page}
                onboardingResults={[onboardedSigner]}
                onAction={(action) => dispatched.push(action)}
                onDone={() => {
                    done = true;
                }}
            />,
        );

        await reviewKeys(browser, 'signer');
        await expect(browser.getByRole('textbox', { name: 'Name for signer' })).toHaveValue('signer');
        await button(browser, 'Onboard 1 key').click();

        await expect(browser.getByRole('link', { name: 'signer' })).toHaveAttribute('href', '/keys/detail/key-1');
        await expect(browser.getByRole('link', { name: 'signer' })).toHaveAttribute('target', '_blank');
        expect(sentKeys(dispatched)).toEqual([[{ keyPairMeta: keyPairMeta('onboardable') }]]);
        await button(browser, 'Done').click();
        await expect.poll(() => done).toBe(true);
    });

    test('cancels', async ({ mount, page: browser }) => {
        let cancelled = false;
        await mount(
            <OnboardFromTokenWithStore
                profiles={[profile]}
                page={page}
                onCancel={() => {
                    cancelled = true;
                }}
            />,
        );

        await button(browser, 'Cancel').click();

        await expect.poll(() => cancelled).toBe(true);
    });
});
