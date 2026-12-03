import Badge, { type BadgeColor } from 'components/Badge';
import WizardSection from 'components/_pages/certificates/ImportWizard/WizardSection';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { explanationOf, handleOf, isOnboarded } from 'ducks/transform/token-keys';
import { useSelector } from 'react-redux';
import { PlatformEnum, TokenKeyOnboardingOutcome, type TokenKeyOnboardingResultDto } from 'types/openapi';
import { formatKeyCount } from 'utils/keyCount';
import InventoryKeyLink from './InventoryKeyLink';
import { captionOf, type Selection } from './selection';

const outcomeColors: Readonly<Record<TokenKeyOnboardingOutcome, BadgeColor>> = {
    [TokenKeyOnboardingOutcome.Onboarded]: 'success',
    [TokenKeyOnboardingOutcome.JoinedExistingKey]: 'success',
    [TokenKeyOnboardingOutcome.NameTaken]: 'warning',
    [TokenKeyOnboardingOutcome.Blocked]: 'danger',
    [TokenKeyOnboardingOutcome.Failed]: 'danger',
};

type Props = Readonly<{
    /** The keys as submitted. Their captions name the result rows. */
    submitted: readonly Selection[];
    results: readonly TokenKeyOnboardingResultDto[];
}>;

/** One row per attempted key with its outcome, Core's reason and a link to the inventory key Core names in the result. */
export default function ResultsStep({ submitted, results }: Props) {
    const outcomeEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.TokenKeyOnboardingOutcome));
    const captions = new Map(submitted.map((selection) => [selection.handle, captionOf(selection.listed)]));
    const onboarded = results.filter(isOnboarded).length;

    return (
        <WizardSection id="onboardResults" title="Onboarding results" focusTitle>
            <p className="text-sm text-content-muted">
                {`Onboarded ${onboarded} of ${formatKeyCount(results.length)}.`}
                {onboarded < results.length && ' The keys not onboarded stay selected.'}
            </p>
            <ul className="space-y-2">
                {results.map((result) => {
                    const handle = handleOf(result.keyPairMeta);
                    return (
                        <li key={handle} className="flex items-start justify-between gap-3 rounded-lg border border-outline px-4 py-3">
                            <div className="min-w-0 space-y-1 text-sm">
                                <p className="break-all font-medium text-content">{captions.get(handle)}</p>
                                {result.keyUuid && <InventoryKeyLink uuid={result.keyUuid} name={result.keyName ?? result.keyUuid} />}
                                {explanationOf(result).map((line) => (
                                    <p key={line} className="text-content-muted">
                                        {line}
                                    </p>
                                ))}
                            </div>
                            <Badge color={outcomeColors[result.outcome]}>{getEnumLabel(outcomeEnum, result.outcome)}</Badge>
                        </li>
                    );
                })}
            </ul>
        </WizardSection>
    );
}
