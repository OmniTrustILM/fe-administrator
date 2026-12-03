import Callout from 'components/Callout';
import RetryCallout from 'components/RetryCallout';
import Select from 'components/Select';
import WizardSection from 'components/_pages/certificates/ImportWizard/WizardSection';
import { useMemo } from 'react';
import type { TokenProfileDto } from 'types/openapi';

type Props = Readonly<{
    /** Enabled profiles whose connector lists keys. */
    profiles: TokenProfileDto[];
    /** Once set, an empty list means no profile qualifies. */
    profilesListedThisVisit: boolean;
    profilesError?: string;
    onRetryProfiles: () => void;
    profile?: TokenProfileDto;
    onProfileChange: (profile: TokenProfileDto) => void;
    focusTitle: boolean;
}>;

/** The token profile decides the token instance whose key storage is listed. */
export default function TokenProfileStep({
    profiles,
    profilesListedThisVisit,
    profilesError,
    onRetryProfiles,
    profile,
    onProfileChange,
    focusTitle,
}: Props) {
    const options = useMemo(
        () => profiles.map((each) => ({ value: each.uuid, label: `${each.tokenInstanceName} / ${each.name}` })),
        [profiles],
    );

    return (
        <WizardSection id="onboardTokenProfile" title="Token profile" focusTitle={focusTitle}>
            <p className="text-sm text-content-muted">Onboarded keys stay in the key storage.</p>
            <Select
                id="onboardTokenProfileSelect"
                label="Token profile"
                value={profile?.uuid ?? ''}
                options={options}
                placeholder="Select token profile"
                placement="bottom"
                onChange={(uuid) => {
                    const chosen = profiles.find((each) => each.uuid === uuid);
                    if (chosen) onProfileChange(chosen);
                }}
            />
            {profilesError && <RetryCallout message={profilesError} onRetry={onRetryProfiles} />}
            {!profilesError && profilesListedThisVisit && profiles.length === 0 && (
                <Callout severity="warning">No enabled token profile lists the keys in its key storage.</Callout>
            )}
        </WizardSection>
    );
}
