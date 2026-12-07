import type { SigningProfileDto } from 'types/openapi';
import { isStaticKeyManagedSigning, isTimestampingWorkflow } from 'utils/type-guards';

/**
 * Whether Core accepts the profile as a content-signing profile's timestamp source: an enabled ILM-managed static-key
 * TIMESTAMPING profile with a default policy ID, because the timestamp requests name no policy.
 */
export function isEligibleTimestampSource(profile: SigningProfileDto): boolean {
    return (
        profile.enabled &&
        isTimestampingWorkflow(profile.workflow) &&
        (profile.workflow.defaultPolicyId?.trim() ?? '') !== '' &&
        isStaticKeyManagedSigning(profile.signingScheme)
    );
}
