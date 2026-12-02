import AttributeEditor from 'components/Attributes/AttributeEditor';
import Badge from 'components/Badge';
import Button from 'components/Button';
import Callout from 'components/Callout';
import RetryCallout from 'components/RetryCallout';
import TextInput from 'components/TextInput';
import WizardSection from 'components/_pages/certificates/ImportWizard/WizardSection';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { explanationOf } from 'ducks/transform/token-keys';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { useSelector } from 'react-redux';
import type { AttributeDescriptorModel } from 'types/attributes';
import { PlatformEnum, TokenKeyOnboardingOutcome } from 'types/openapi';
import { formatKeyCount } from 'utils/keyCount';
import InventoryKeyLink from './InventoryKeyLink';
import KeyItemsIcon from './KeyItemsIcon';
import {
    blockedKeysNotice,
    blockingRefusalOf,
    captionOf,
    captionRefusalOf,
    holdingKeyOf,
    isBlocked,
    isOnboardable,
    joinsExistingKey,
    MAX_KEYS_PER_ONBOARDING,
    nameConflictOf,
    nameForCore,
    type Selection,
    shownName,
} from './selection';
import TokenKeyStatusBadge from './TokenKeyStatusBadge';

export const KEY_CUSTOM_ATTRIBUTES_ID = 'customOnboardKey';

const REVIEW_TITLE_ID = 'onboardReview';

const CLASHING_NAME_ERROR = 'Another selected key has this name.';

type Props = Readonly<{
    selections: readonly Selection[];
    clashes: ReadonlySet<string>;
    onRename: (handle: string, name: string) => void;
    onRemove: (handle: string) => void;
    isOnboarding: boolean;
    focusTitle: boolean;
    keyCustomAttributeDescriptors: AttributeDescriptorModel[];
    keyCustomAttributesError?: string;
    onRetryKeyCustomAttributes: () => void;
}>;

/** The selected keys, each as a named new key, a join to an existing key or a blocked key. The custom attributes every new key gets follow them. */
export default function ReviewStep({
    selections,
    clashes,
    onRename,
    onRemove,
    isOnboarding,
    focusTitle,
    keyCustomAttributeDescriptors,
    keyCustomAttributesError,
    onRetryKeyCustomAttributes,
}: Props) {
    const outcomeEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.TokenKeyOnboardingOutcome));
    const excess = selections.length - MAX_KEYS_PER_ONBOARDING;
    const blocked = selections.filter(isBlocked).length;
    const removeIdPrefix = useId();
    const removeIdAt = (index: number) => `${removeIdPrefix}remove-${index}`;
    const removedIndex = useRef<number | undefined>(undefined);

    // Removing a key unmounts its focused button, so focus moves to a neighbouring key's Remove, or to the heading once no key is left.
    useEffect(() => {
        const index = removedIndex.current;
        if (index === undefined) return;
        removedIndex.current = undefined;
        const neighbour = document.getElementById(removeIdAt(Math.min(index, selections.length - 1)));
        (neighbour ?? document.getElementById(REVIEW_TITLE_ID))?.focus();
    });

    const remove = (index: number, handle: string) => {
        removedIndex.current = index;
        onRemove(handle);
    };

    const withHoldingKey = (badge: ReactNode, selection: Selection): ReactNode => {
        const holdingKey = holdingKeyOf(selection);
        if (!holdingKey) return badge;
        return (
            <span className="flex flex-wrap items-center gap-2 text-sm text-content-muted">
                {badge}
                <InventoryKeyLink uuid={holdingKey.uuid} name={holdingKey.name} />
            </span>
        );
    };

    const onboardingPlanOf = (selection: Selection, caption: string): ReactNode => {
        const { listed } = selection;
        const blockedBy = blockingRefusalOf(selection);
        if (blockedBy) {
            const badge = blockedBy.status ? (
                <TokenKeyStatusBadge status={blockedBy.status} reason={blockedBy.reason} diagnostic={blockedBy.diagnostic} />
            ) : (
                <Badge color="danger">{getEnumLabel(outcomeEnum, TokenKeyOnboardingOutcome.Blocked)}</Badge>
            );
            return withHoldingKey(badge, selection);
        }
        if (!isOnboardable(listed)) {
            return withHoldingKey(
                <TokenKeyStatusBadge status={listed.status} reason={listed.reason} diagnostic={listed.diagnostic} />,
                selection,
            );
        }
        if (joinsExistingKey(selection)) {
            return (
                <p className="text-sm text-content-muted">
                    Joins <InventoryKeyLink uuid={listed.inventoryKeyUuid} name={listed.inventoryKeyName ?? 'the existing key'} />, which
                    keeps its name and attributes.
                </p>
            );
        }
        const sentName = nameForCore(selection);
        const nameError = sentName && clashes.has(sentName) ? CLASHING_NAME_ERROR : nameConflictOf(selection);
        return (
            <TextInput
                ariaLabel={`Name for ${caption}`}
                value={shownName(selection)}
                disabled={isOnboarding}
                invalid={nameError !== undefined}
                error={nameError}
                onChange={(name) => onRename(selection.handle, name)}
            />
        );
    };

    return (
        <div className="space-y-6">
            <WizardSection id={REVIEW_TITLE_ID} title="Keys to onboard" focusTitle={focusTitle}>
                <p className="text-sm text-content-muted">
                    A new key takes the name you type. Core names an untouched key at onboarding, starting from the suggestion shown.
                </p>
                <p aria-live="polite" className="text-sm font-medium text-content">{`${formatKeyCount(selections.length)} selected`}</p>
                {excess > 0 && (
                    <Callout severity="warning">
                        {`Core onboards at most ${MAX_KEYS_PER_ONBOARDING} keys at once. Remove ${formatKeyCount(excess)} from the selection.`}
                    </Callout>
                )}
                {blocked > 0 && <Callout severity="warning">{blockedKeysNotice(blocked, selections.length)}</Callout>}
                {selections.length === 0 && (
                    <p className="text-sm text-content-muted">No key is selected. Go back to pick the keys to onboard.</p>
                )}
                <ul className="space-y-2">
                    {selections.map((selection, index) => {
                        const caption = captionOf(selection.listed);
                        const captionRefusal = captionRefusalOf(selection);
                        const refusalLines = captionRefusal ? explanationOf(captionRefusal) : [];
                        return (
                            <li
                                key={selection.handle}
                                className="grid gap-3 rounded-lg border border-outline px-4 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center"
                            >
                                <div className="min-w-0 space-y-1 text-sm">
                                    <p className="flex items-center gap-2 font-medium text-content">
                                        <span className="break-all">{caption}</span>
                                        <KeyItemsIcon privateOnly={selection.listed.privateOnly} />
                                    </p>
                                    {refusalLines.map((line) => (
                                        <p key={line} className="text-danger">
                                            {line}
                                        </p>
                                    ))}
                                </div>
                                <div className="min-w-0">{onboardingPlanOf(selection, caption)}</div>
                                <Button
                                    id={removeIdAt(index)}
                                    variant="outline"
                                    type="button"
                                    aria-label={`Remove ${caption}`}
                                    disabled={isOnboarding}
                                    onClick={() => remove(index, selection.handle)}
                                >
                                    Remove
                                </Button>
                            </li>
                        );
                    })}
                </ul>
            </WizardSection>
            {(keyCustomAttributesError || keyCustomAttributeDescriptors.length > 0) && (
                <WizardSection id="onboardKeyCustomAttributes" title="Key custom attributes">
                    <p className="text-sm text-content-muted">Every new key gets these attributes.</p>
                    {keyCustomAttributesError ? (
                        <RetryCallout message={keyCustomAttributesError} onRetry={onRetryKeyCustomAttributes} />
                    ) : (
                        <fieldset disabled={isOnboarding} className="min-w-0">
                            <AttributeEditor
                                id={KEY_CUSTOM_ATTRIBUTES_ID}
                                attributeDescriptors={keyCustomAttributeDescriptors}
                                disabled={isOnboarding}
                            />
                        </fieldset>
                    )}
                </WizardSection>
            )}
        </div>
    );
}
