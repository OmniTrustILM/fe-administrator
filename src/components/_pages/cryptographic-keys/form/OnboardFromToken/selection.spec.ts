import { keyPairMeta } from 'ducks/__fixtures__/token-keys';
import { handleOf } from 'ducks/transform/token-keys';
import { type TokenKeyDto, TokenKeyOnboardingOutcome, type TokenKeyOnboardingResultDto, TokenKeyStatus } from 'types/openapi';
import {
    becomesNewKey,
    blockedKeysNotice,
    captionOf,
    captionRefusalOf,
    clashingNames,
    holdingKeyOf,
    isBlocked,
    isSelectable,
    joinsExistingKey,
    nameConflictOf,
    type AddressableKey,
    type Selection,
    type SelectionsByHandle,
    selectionOf,
    shownName,
    toSelectionDto,
    withName,
    withOnboardingResults,
    withRelisted,
} from './selection';

describe('captionOf', () => {
    test('names a key by its storage name', () => {
        expect(captionOf(listed('a', { storageName: 'signer', fingerprint: 'f-a' }))).toBe('signer');
    });

    test('names a key without a storage name by its fingerprint', () => {
        expect(captionOf(listed('a', { storageName: undefined, fingerprint: 'f-a' }))).toBe('f-a');
    });

    test('names a private-only key without a storage name by its suggested name', () => {
        const key = listed('a', { privateOnly: true, storageName: undefined, fingerprint: undefined, suggestedName: 'key-3f2a9c' });
        expect(captionOf(key)).toBe('key-3f2a9c');
    });
});

describe('isSelectable', () => {
    test.each([TokenKeyStatus.Onboardable, TokenKeyStatus.OnboardableIntoKey])('selects a %s key', (status) => {
        expect(isSelectable(listed('a', { status }))).toBe(true);
    });

    test.each([TokenKeyStatus.InInventory, TokenKeyStatus.Unaddressable, TokenKeyStatus.Gone])('refuses a %s key', (status) => {
        expect(isSelectable(listed('a', { status }))).toBe(false);
    });

    test('refuses a key without metadata to send back', () => {
        expect(isSelectable({ ...listed('a'), keyPairMeta: undefined })).toBe(false);
    });
});

describe('selectionOf', () => {
    test('keys the selection by the pair handle and keeps the listing', () => {
        const key = listed('a');

        const selection = selectionOf(key);

        expect(selection).toEqual({ handle: handleOf(key.keyPairMeta), listed: key });
    });
});

describe('joinsExistingKey', () => {
    test('joins when the listing reports the public key in the inventory', () => {
        expect(joinsExistingKey(selected('a', { status: TokenKeyStatus.OnboardableIntoKey }))).toBe(true);
    });

    test('creates a new key otherwise', () => {
        expect(joinsExistingKey(selected('a'))).toBe(false);
    });
});

describe('isBlocked', () => {
    test('blocks a key Core refused for good', () => {
        expect(isBlocked({ ...selected('a'), refusal: refusal('a', TokenKeyOnboardingOutcome.Blocked) })).toBe(true);
    });

    test('blocks a key a later listing reports as no longer onboardable', () => {
        expect(isBlocked(selected('a', { status: TokenKeyStatus.Gone }))).toBe(true);
    });

    test('lets a failed key be onboarded again', () => {
        expect(isBlocked({ ...selected('a'), refusal: refusal('a', TokenKeyOnboardingOutcome.Failed) })).toBe(false);
    });
});

describe('captionRefusalOf', () => {
    test('returns a failure', () => {
        const failed = refusal('a', TokenKeyOnboardingOutcome.Failed);

        expect(captionRefusalOf({ ...selected('a'), refusal: failed })).toEqual(failed);
    });

    test('returns a block without a status', () => {
        const blocked = refusal('a', TokenKeyOnboardingOutcome.Blocked);

        expect(captionRefusalOf({ ...selected('a'), refusal: blocked })).toEqual(blocked);
    });

    test('leaves a block with a status to the status badge', () => {
        const blocked = { ...refusal('a', TokenKeyOnboardingOutcome.Blocked), status: TokenKeyStatus.ImportInProgress };

        expect(captionRefusalOf({ ...selected('a'), refusal: blocked })).toBeUndefined();
    });
});

describe('blockedKeysNotice', () => {
    test.each([
        { blocked: 1, selected: 2, notice: 'Remove the blocked key to onboard the rest.' },
        { blocked: 2, selected: 3, notice: 'Remove the blocked keys to onboard the rest.' },
        { blocked: 1, selected: 1, notice: 'This key cannot be onboarded. Remove it, or go back to pick another key.' },
        { blocked: 2, selected: 2, notice: 'None of these keys can be onboarded. Remove them, or go back to pick other keys.' },
    ])('asks to remove $blocked blocked of $selected selected keys', ({ blocked, selected, notice }) => {
        expect(blockedKeysNotice(blocked, selected)).toBe(notice);
    });
});

describe('holdingKeyOf', () => {
    test('names the inventory key Core blocked the key for', () => {
        const blocked = { ...refusal('a', TokenKeyOnboardingOutcome.Blocked), keyUuid: 'key-9', keyName: 'payments signer' };

        expect(holdingKeyOf({ ...selected('a'), refusal: blocked })).toEqual({ uuid: 'key-9', name: 'payments signer' });
    });

    test('names the inventory key a later listing found holding the key', () => {
        const held = selected('a', { status: TokenKeyStatus.InInventory, inventoryKeyUuid: 'key-7', inventoryKeyName: 'other signer' });

        expect(holdingKeyOf(held)).toEqual({ uuid: 'key-7', name: 'other signer' });
    });

    test('names none for a key Core blocked without naming a key', () => {
        const held = selected('a', { status: TokenKeyStatus.InInventory, inventoryKeyName: 'other signer' });

        expect(holdingKeyOf({ ...held, refusal: refusal('a', TokenKeyOnboardingOutcome.Blocked) })).toBeUndefined();
    });

    test('names none for a key that joins an existing key', () => {
        expect(holdingKeyOf(selected('a', { status: TokenKeyStatus.OnboardableIntoKey, inventoryKeyName: 'existing' }))).toBeUndefined();
    });
});

describe('becomesNewKey', () => {
    test('makes a new key of an onboardable key', () => {
        expect(becomesNewKey(selected('a'))).toBe(true);
    });

    test('joins a key whose public key is in the inventory', () => {
        expect(becomesNewKey(selected('a', { status: TokenKeyStatus.OnboardableIntoKey }))).toBe(false);
    });

    test('leaves out a blocked key', () => {
        expect(becomesNewKey(selected('a', { status: TokenKeyStatus.Gone }))).toBe(false);
    });
});

describe('shownName', () => {
    test('shows the typed name', () => {
        expect(shownName({ ...selected('a', { suggestedName: 'suggested' }), name: 'typed' })).toBe('typed');
    });

    test("shows Core's suggestion while nothing is typed", () => {
        expect(shownName(selected('a', { suggestedName: 'suggested' }))).toBe('suggested');
    });

    test('shows an empty name without either', () => {
        expect(shownName(selected('a', { suggestedName: undefined }))).toBe('');
    });
});

describe('nameConflictOf', () => {
    test("returns Core's reason for a taken name", () => {
        const taken = { ...refusal('a', TokenKeyOnboardingOutcome.NameTaken), reason: 'Name signer is taken' };

        expect(nameConflictOf({ ...selected('a'), refusal: taken })).toBe('Name signer is taken');
    });

    test('explains a taken name Core gave no reason for', () => {
        expect(nameConflictOf({ ...selected('a'), refusal: refusal('a', TokenKeyOnboardingOutcome.NameTaken) })).toBe(
            'Another key already has this name.',
        );
    });

    test('returns nothing for another refusal', () => {
        const failed = { ...refusal('a', TokenKeyOnboardingOutcome.Failed), reason: 'Connector unavailable' };

        expect(nameConflictOf({ ...selected('a'), refusal: failed })).toBeUndefined();
    });
});

describe('toSelectionDto', () => {
    test('sends the trimmed typed name', () => {
        const selection = { ...selected('a'), name: '  typed  ' };

        expect(toSelectionDto(selection)).toEqual({ keyPairMeta: selection.listed.keyPairMeta, name: 'typed' });
    });

    test('leaves the name to Core when nothing is typed', () => {
        const selection = selected('a', { suggestedName: 'suggested' });

        expect(toSelectionDto(selection)).toEqual({ keyPairMeta: selection.listed.keyPairMeta });
    });

    test('leaves the name to Core when the typed name is blank', () => {
        const selection = { ...selected('a'), name: '   ' };

        expect(toSelectionDto(selection)).toEqual({ keyPairMeta: selection.listed.keyPairMeta });
    });

    test('sends no name for a key that joins an existing key', () => {
        const selection = { ...selected('a', { status: TokenKeyStatus.OnboardableIntoKey }), name: 'typed' };

        expect(toSelectionDto(selection)).toEqual({ keyPairMeta: selection.listed.keyPairMeta });
    });
});

describe('clashingNames', () => {
    test('flags a name typed for two keys, ignoring surrounding spaces', () => {
        const clashes = clashingNames([
            { ...selected('a'), name: 'signer' },
            { ...selected('b'), name: ' signer ' },
            { ...selected('c'), name: 'other' },
        ]);

        expect([...clashes]).toEqual(['signer']);
    });

    test('leaves equal suggestions to Core', () => {
        const clashes = clashingNames([selected('a', { suggestedName: 'same' }), selected('b', { suggestedName: 'same' })]);

        expect(clashes.size).toBe(0);
    });

    test('ignores a name typed for a blocked key', () => {
        const clashes = clashingNames([
            { ...selected('a'), name: 'signer' },
            { ...selected('b', { status: TokenKeyStatus.Gone }), name: 'signer' },
        ]);

        expect(clashes.size).toBe(0);
    });

    test('ignores a name typed for a key that joins an existing key', () => {
        const clashes = clashingNames([
            { ...selected('a'), name: 'signer' },
            { ...selected('b', { status: TokenKeyStatus.OnboardableIntoKey }), name: 'signer' },
        ]);

        expect(clashes.size).toBe(0);
    });
});

describe('withOnboardingResults', () => {
    test.each([TokenKeyOnboardingOutcome.Onboarded, TokenKeyOnboardingOutcome.JoinedExistingKey])('drops a key that was %s', (outcome) => {
        const selections = byHandle(selected('a'));

        expect(withOnboardingResults(selections, [refusal('a', outcome)]).size).toBe(0);
    });

    test('keeps a refused key with the result that refused it', () => {
        const nameTaken = refusal('a', TokenKeyOnboardingOutcome.NameTaken);

        const next = withOnboardingResults(byHandle(selected('a')), [nameTaken]);

        expect(next.get(handle('a'))?.refusal).toEqual(nameTaken);
    });

    test('keeps a key the results leave out as it was', () => {
        const unmentioned = selected('b');

        const next = withOnboardingResults(byHandle(selected('a'), unmentioned), [refusal('a', TokenKeyOnboardingOutcome.Onboarded)]);

        expect(next).toEqual(byHandle(unmentioned));
    });
});

describe('withRelisted', () => {
    test('takes the fresh listing of a selected key', () => {
        const fresh = listed('a', { suggestedName: 'fresh' });

        const next = withRelisted(byHandle(selected('a')), [fresh]);

        expect(next.get(handle('a'))?.listed).toEqual(fresh);
    });

    test('keeps a blocked verdict while the listing reports the same status', () => {
        const blockedBy = refusal('a', TokenKeyOnboardingOutcome.Blocked);
        const blocked = { ...selected('a'), refusal: blockedBy };

        const next = withRelisted(byHandle(blocked), [listed('a')]);

        expect(next.get(handle('a'))?.refusal).toEqual(blockedBy);
    });

    test('drops a blocked verdict once the listing reports a changed status', () => {
        const blocked = { ...selected('a'), refusal: refusal('a', TokenKeyOnboardingOutcome.Blocked) };

        const next = withRelisted(byHandle(blocked), [listed('a', { status: TokenKeyStatus.OnboardableIntoKey })]);

        expect(next.get(handle('a'))?.refusal).toBeUndefined();
    });

    test('keeps a taken-name verdict', () => {
        const nameTaken = refusal('a', TokenKeyOnboardingOutcome.NameTaken);

        const next = withRelisted(byHandle({ ...selected('a'), refusal: nameTaken }), [listed('a')]);

        expect(next.get(handle('a'))?.refusal).toEqual(nameTaken);
    });

    test('drops the typed name from the request once a newer listing has the key join an existing key', () => {
        const named = { ...selected('a'), name: 'typed' };

        const next = withRelisted(byHandle(named), [listed('a', { status: TokenKeyStatus.OnboardableIntoKey })]);

        expect(toSelectionDto(next.get(handle('a')) as Selection)).toEqual({ keyPairMeta: keyPairMeta('a') });
    });

    test('sends the typed name again once a newer listing has the key become a new key', () => {
        const named = { ...selected('a', { status: TokenKeyStatus.OnboardableIntoKey }), name: 'typed' };

        const next = withRelisted(byHandle(named), [listed('a')]);

        expect(toSelectionDto(next.get(handle('a')) as Selection)).toEqual({ keyPairMeta: keyPairMeta('a'), name: 'typed' });
    });

    test('keeps a key listed on another page as it was', () => {
        const elsewhere = selected('a');

        expect(withRelisted(byHandle(elsewhere), [listed('b')])).toEqual(byHandle(elsewhere));
    });
});

describe('withName', () => {
    test('drops the verdict on the old name', () => {
        const taken = { ...selected('a'), refusal: refusal('a', TokenKeyOnboardingOutcome.NameTaken) };

        expect(withName(taken, 'renamed')).toEqual({ ...selected('a'), name: 'renamed' });
    });

    test('keeps a failure', () => {
        const failed = refusal('a', TokenKeyOnboardingOutcome.Failed);

        expect(withName({ ...selected('a'), refusal: failed }, 'renamed').refusal).toEqual(failed);
    });
});

function listed(keyId: string, overrides: Partial<TokenKeyDto> = {}): AddressableKey {
    return {
        keyPairMeta: keyPairMeta(keyId),
        storageName: `key-${keyId}`,
        fingerprint: `f-${keyId}`,
        status: TokenKeyStatus.Onboardable,
        suggestedName: `key-${keyId}`,
        ...overrides,
    } as AddressableKey;
}

function selected(keyId: string, overrides: Partial<TokenKeyDto> = {}): Selection {
    const key = listed(keyId, overrides);
    return { handle: handleOf(key.keyPairMeta), listed: key };
}

function refusal(keyId: string, outcome: TokenKeyOnboardingOutcome): TokenKeyOnboardingResultDto {
    return { keyPairMeta: keyPairMeta(keyId), outcome };
}

function handle(keyId: string): string {
    return handleOf(keyPairMeta(keyId));
}

function byHandle(...selections: Selection[]): SelectionsByHandle {
    return new Map(selections.map((selection) => [selection.handle, selection]));
}
