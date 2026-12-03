import { handleOf, isOnboarded } from 'ducks/transform/token-keys';
import {
    type MetadataAttribute,
    type TokenKeyDto,
    TokenKeyOnboardingOutcome,
    type TokenKeyOnboardingResultDto,
    type TokenKeySelectionDto,
    TokenKeyStatus,
} from 'types/openapi';

/**
 * A key picked for onboarding, as last listed, so Review shows keys picked on other pages too.
 * It carries any name the operator typed and the last onboarding's refusal.
 */
export type Selection = Readonly<{
    handle: string;
    listed: AddressableKey;
    name?: string;
    refusal?: TokenKeyOnboardingResultDto;
}>;

export type SelectionsByHandle = ReadonlyMap<string, Selection>;

/** Core refuses a larger batch as a whole. */
export const MAX_KEYS_PER_ONBOARDING = 1000;

/** A listed key with the metadata Core addresses it by. Its status may since have changed. */
export type AddressableKey = TokenKeyDto & { keyPairMeta: MetadataAttribute[] };

const UNEXPLAINED_NAME_CONFLICT_ERROR = 'Another key already has this name.';

/** A storage name is optional, so a key without one goes by its fingerprint, or by Core's suggested name when it is private-only. */
export function captionOf(key: TokenKeyDto): string {
    return key.storageName || key.fingerprint || key.suggestedName || '';
}

export function isAddressable(key: TokenKeyDto): key is AddressableKey {
    return !!key.keyPairMeta?.length;
}

/** The operator may pick a key Core can onboard and address by its metadata. */
export function isSelectable(key: TokenKeyDto): key is AddressableKey {
    return isOnboardable(key) && isAddressable(key);
}

export function selectionOf(key: AddressableKey): Selection {
    return { handle: handleOf(key.keyPairMeta), listed: key };
}

/** The key's public key is already in the inventory, so the key joins that inventory key and keeps its name. */
export function joinsExistingKey(selection: Selection): boolean {
    return selection.listed.status === TokenKeyStatus.OnboardableIntoKey;
}

/** The key cannot be onboarded now: Core blocked it in the last onboarding, or its latest listing reports it as not onboardable. */
export function isBlocked(selection: Selection): boolean {
    return blockingRefusalOf(selection) !== undefined || !isOnboardable(selection.listed);
}

/** The inventory key that holds a blocked key, as Core's refusal names it, else as the latest listing does. */
export type HoldingKey = Readonly<{ uuid?: string; name: string }>;

export function holdingKeyOf(selection: Selection): HoldingKey | undefined {
    const blockedBy = blockingRefusalOf(selection);
    if (blockedBy) return blockedBy.keyName ? { uuid: blockedBy.keyUuid, name: blockedBy.keyName } : undefined;
    const { listed } = selection;
    if (isOnboardable(listed) || !listed.inventoryKeyName) return undefined;
    return { uuid: listed.inventoryKeyUuid, name: listed.inventoryKeyName };
}

/** Asks for the blocked keys to be removed. With every key blocked, nothing is left to onboard. */
export function blockedKeysNotice(blocked: number, selected: number): string {
    if (blocked < selected)
        return blocked === 1 ? 'Remove the blocked key to onboard the rest.' : 'Remove the blocked keys to onboard the rest.';
    return selected === 1
        ? 'This key cannot be onboarded. Remove it, or go back to pick another key.'
        : 'None of these keys can be onboarded. Remove them, or go back to pick other keys.';
}

/** Only a new key takes the name the operator typed and the key custom attributes. */
export function becomesNewKey(selection: Selection): boolean {
    return !isBlocked(selection) && !joinsExistingKey(selection);
}

/** The last onboarding's refusal, when it blocks the key until a newer listing clears it. */
export function blockingRefusalOf(selection: Selection): TokenKeyOnboardingResultDto | undefined {
    return selection.refusal?.outcome === TokenKeyOnboardingOutcome.Blocked ? selection.refusal : undefined;
}

/** The refusal Review prints under the key's caption: a failure, or a block without a status for a badge to show. */
export function captionRefusalOf(selection: Selection): TokenKeyOnboardingResultDto | undefined {
    const { refusal } = selection;
    if (refusal?.outcome === TokenKeyOnboardingOutcome.Failed) return refusal;
    if (refusal?.outcome === TokenKeyOnboardingOutcome.Blocked && !refusal.status) return refusal;
    return undefined;
}

/** The name Review shows: the one the operator typed, else Core's suggestion. */
export function shownName(selection: Selection): string {
    return selection.name ?? selection.listed.suggestedName ?? '';
}

/** Why Core refused the name the key was sent with, in Core's words when it gave a reason. */
export function nameConflictOf(selection: Selection): string | undefined {
    if (selection.refusal?.outcome !== TokenKeyOnboardingOutcome.NameTaken) return undefined;
    return selection.refusal.reason || UNEXPLAINED_NAME_CONFLICT_ERROR;
}

/** A key that joins an existing key keeps that key's name. Any other key without a typed name gets a free name from Core. */
export function toSelectionDto(selection: Selection): TokenKeySelectionDto {
    const name = nameForCore(selection);
    const { keyPairMeta } = selection.listed;
    return name ? { keyPairMeta, name } : { keyPairMeta };
}

/** Names typed for more than one key, which Review refuses before anything is sent. */
export function clashingNames(selections: readonly Selection[]): ReadonlySet<string> {
    const seen = new Set<string>();
    const clashing = new Set<string>();
    for (const name of selections.map(nameForCore)) {
        if (!name) continue;
        if (seen.has(name)) clashing.add(name);
        seen.add(name);
    }
    return clashing;
}

/** An onboarded key leaves the selection, and a refused key keeps its refusal. Any other key stays as it was. */
export function withOnboardingResults(selections: SelectionsByHandle, results: readonly TokenKeyOnboardingResultDto[]): SelectionsByHandle {
    const next = new Map(selections);
    for (const result of results) {
        const handle = handleOf(result.keyPairMeta);
        const selection = next.get(handle);
        if (!selection) continue;
        if (isOnboarded(result)) next.delete(handle);
        else next.set(handle, { ...selection, refusal: result });
    }
    return next;
}

/**
 * A selected key on the listed page takes its fresh listing. A blocked verdict stays until the listing reports a new status,
 * because the listing right after an onboarding still shows the key as before.
 */
export function withRelisted(selections: SelectionsByHandle, pageKeys: readonly TokenKeyDto[]): SelectionsByHandle {
    const next = new Map(selections);
    for (const key of pageKeys) {
        if (!isAddressable(key)) continue;
        const handle = handleOf(key.keyPairMeta);
        const selection = next.get(handle);
        if (!selection) continue;
        const verdictOutdated = blockingRefusalOf(selection) !== undefined && key.status !== selection.listed.status;
        next.set(handle, { ...selection, listed: key, refusal: verdictOutdated ? undefined : selection.refusal });
    }
    return next;
}

/** A new name drops Core's verdict on the old one. */
export function withName(selection: Selection, name: string): Selection {
    const refusal = selection.refusal?.outcome === TokenKeyOnboardingOutcome.NameTaken ? undefined : selection.refusal;
    return { ...selection, name, refusal };
}

export function isOnboardable(key: TokenKeyDto): boolean {
    return key.status === TokenKeyStatus.Onboardable || key.status === TokenKeyStatus.OnboardableIntoKey;
}

/** The trimmed name the operator typed for a key that becomes a new inventory key. */
export function nameForCore(selection: Selection): string | undefined {
    if (!becomesNewKey(selection)) return undefined;
    return selection.name?.trim() || undefined;
}
