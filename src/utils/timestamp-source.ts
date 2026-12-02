import { type SigningProfileDto, SigningRecordPersistenceMode, type SigningRecordPolicyDto } from 'types/openapi';
import { isStaticKeyManagedSigning, isTimestampingWorkflow } from 'utils/type-guards';

const durablePersistenceModes: ReadonlySet<SigningRecordPersistenceMode> = new Set([
    SigningRecordPersistenceMode.Immediate,
    SigningRecordPersistenceMode.DeferredDurable,
]);

function recordsEveryTokenDurably(recordPolicy: SigningRecordPolicyDto | undefined): boolean {
    const persistenceMode = recordPolicy?.persistenceMode;
    return recordPolicy?.recordingEnabled === true && persistenceMode !== undefined && durablePersistenceModes.has(persistenceMode);
}

/**
 * Whether Core accepts the profile as a content-signing profile's timestamp source: an enabled ILM-managed static-key
 * TIMESTAMPING profile that records every token durably and has a default policy ID, because the timestamp requests name no policy.
 */
export function isEligibleTimestampSource(profile: SigningProfileDto): boolean {
    return (
        profile.enabled &&
        isTimestampingWorkflow(profile.workflow) &&
        (profile.workflow.defaultPolicyId?.trim() ?? '') !== '' &&
        isStaticKeyManagedSigning(profile.signingScheme) &&
        recordsEveryTokenDurably(profile.recordPolicy)
    );
}
