import { describe, expect, test } from 'vitest';
import {
    ManagedSigningType,
    type SigningProfileDto,
    SigningRecordPersistenceMode,
    SigningScheme,
    SigningWorkflowType,
} from 'types/openapi';
import { isEligibleTimestampSource } from './timestamp-source';

const timestampingProfile = {
    uuid: 'tsa-1',
    name: 'TSA',
    version: 1,
    enabled: true,
    workflow: { type: SigningWorkflowType.Timestamping, defaultPolicyId: '1.2.3.4.5' },
    signingScheme: { signingScheme: SigningScheme.Managed, managedSigningType: ManagedSigningType.StaticKey },
    recordPolicy: { recordingEnabled: true, persistenceMode: SigningRecordPersistenceMode.Immediate },
} as SigningProfileDto;

describe('isEligibleTimestampSource', () => {
    test.each([
        ['records immediately', { recordingEnabled: true, persistenceMode: SigningRecordPersistenceMode.Immediate }],
        ['records durably deferred', { recordingEnabled: true, persistenceMode: SigningRecordPersistenceMode.DeferredDurable }],
        ['records on a best-effort basis', { recordingEnabled: true, persistenceMode: SigningRecordPersistenceMode.BestEffort }],
        ['records nothing', { recordingEnabled: false, persistenceMode: SigningRecordPersistenceMode.Immediate }],
        ['has no record policy', undefined],
    ])('accepts a managed static-key TIMESTAMPING profile that %s', (_, recordPolicy) => {
        expect(isEligibleTimestampSource({ ...timestampingProfile, recordPolicy })).toBe(true);
    });

    test('rejects a profile of another workflow, a delegated scheme or a one-time key', () => {
        expect(isEligibleTimestampSource({ ...timestampingProfile, workflow: { type: SigningWorkflowType.DocumentSigning } })).toBe(false);
        expect(isEligibleTimestampSource({ ...timestampingProfile, signingScheme: { signingScheme: SigningScheme.Delegated } })).toBe(
            false,
        );
        expect(
            isEligibleTimestampSource({
                ...timestampingProfile,
                signingScheme: { signingScheme: SigningScheme.Managed, managedSigningType: ManagedSigningType.OneTimeKey },
            } as SigningProfileDto),
        ).toBe(false);
    });

    test('rejects a disabled profile, because signing refuses a disabled timestamp source', () => {
        expect(isEligibleTimestampSource({ ...timestampingProfile, enabled: false })).toBe(false);
    });

    test.each([undefined, '', '  '])('rejects a profile whose default policy ID is %j', (defaultPolicyId) => {
        expect(
            isEligibleTimestampSource({
                ...timestampingProfile,
                workflow: { type: SigningWorkflowType.Timestamping, defaultPolicyId },
            } as SigningProfileDto),
        ).toBe(false);
    });
});
