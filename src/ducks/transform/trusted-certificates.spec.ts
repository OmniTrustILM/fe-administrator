import { describe, expect, test } from 'vitest';
import { TrustedCertificateApplyState, TrustedCertificatePlatformSource, TrustedCertificatePurpose } from 'types/openapi';
import {
    transformTrustedCertificateAddRequestModelToDto,
    transformTrustedCertificateApplyRequestModelToDto,
    transformTrustedCertificateBulkResultDtoToModel,
    transformTrustedCertificateDtoToModel,
    transformTrustedCertificatePlatformDtoToModel,
    transformTrustedCertificateRemoveRequestModelToDto,
    transformTrustedCertificateUpdateRequestModelToDto,
} from './trusted-certificates';

describe('trusted-certificates transforms', () => {
    test('transformTrustedCertificateDtoToModel copies fields', () => {
        const dto = {
            uuid: 'tc-1',
            certificateUuid: 'cert-1',
            purposes: [TrustedCertificatePurpose.Validation],
            expiring: true,
            archived: false,
        };
        const result = transformTrustedCertificateDtoToModel(dto);
        expect(result).toEqual(dto);
        expect(result).not.toBe(dto);
        expect(result.purposes).not.toBe(dto.purposes);
    });

    test('transformTrustedCertificatePlatformDtoToModel copies the sync of the deployment configuration', () => {
        const dto = {
            managed: false,
            source: TrustedCertificatePlatformSource.Deployment,
            sync: { initialImportDone: false, lastError: 'Some certificates of the deployment configuration could not be synced' },
        };
        const result = transformTrustedCertificatePlatformDtoToModel(dto);
        expect(result).toEqual(dto);
        expect(result.sync).not.toBe(dto.sync);
    });

    test('transformTrustedCertificatePlatformDtoToModel copies the sync health and its last deployment', () => {
        const dto = {
            managed: true,
            source: TrustedCertificatePlatformSource.Provisioning,
            sync: {
                initialImportDone: true,
                lastApply: { deploymentId: 'dep-7', state: TrustedCertificateApplyState.Failed, startedAt: '2026-11-30T10:00:00Z' },
            },
        };
        const result = transformTrustedCertificatePlatformDtoToModel(dto);
        expect(result).toEqual(dto);
        expect(result.sync).not.toBe(dto.sync);
        expect(result.sync?.lastApply).not.toBe(dto.sync.lastApply);
    });

    test('transformTrustedCertificateBulkResultDtoToModel copies every item', () => {
        const dto = { items: [{ reference: 'cert-1', success: false, message: 'Archived' }] };
        const result = transformTrustedCertificateBulkResultDtoToModel(dto);
        expect(result).toEqual(dto);
        expect(result.items).not.toBe(dto.items);
    });

    test('request transforms copy their requests', () => {
        const add = { certificateUuids: ['cert-1'], purposes: [TrustedCertificatePurpose.Platform] };
        const update = { uuids: ['tc-1'], purposes: [TrustedCertificatePurpose.Validation] };
        const remove = { uuids: ['tc-1'] };
        const apply = { uuids: ['tc-1'] };

        expect(transformTrustedCertificateAddRequestModelToDto(add)).toEqual(add);
        expect(transformTrustedCertificateUpdateRequestModelToDto(update)).toEqual(update);
        expect(transformTrustedCertificateRemoveRequestModelToDto(remove)).toEqual(remove);
        expect(transformTrustedCertificateApplyRequestModelToDto(apply)).toEqual(apply);
        expect(transformTrustedCertificateAddRequestModelToDto(add)).not.toBe(add);
    });
});
