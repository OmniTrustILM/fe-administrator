import type {
    TrustedCertificateAddRequestDto,
    TrustedCertificateApplyRequestDto,
    TrustedCertificateBulkResultDto,
    TrustedCertificateListDto,
    TrustedCertificatePlatformDto,
    TrustedCertificateRemoveRequestDto,
    TrustedCertificateUpdateRequestDto,
} from 'types/openapi';
import type {
    TrustedCertificateAddRequestModel,
    TrustedCertificateApplyRequestModel,
    TrustedCertificateBulkResultModel,
    TrustedCertificateModel,
    TrustedCertificatePlatformModel,
    TrustedCertificateRemoveRequestModel,
    TrustedCertificateUpdateRequestModel,
} from 'types/trusted-certificates';

export function transformTrustedCertificateDtoToModel(trustedCertificate: TrustedCertificateListDto): TrustedCertificateModel {
    return { ...trustedCertificate, purposes: [...trustedCertificate.purposes] };
}

export function transformTrustedCertificatePlatformDtoToModel(platform: TrustedCertificatePlatformDto): TrustedCertificatePlatformModel {
    return {
        ...platform,
        certificates: platform.certificates.map((certificate) => ({ ...certificate })),
        sync: platform.sync
            ? { ...platform.sync, lastApply: platform.sync.lastApply ? { ...platform.sync.lastApply } : undefined }
            : undefined,
    };
}

export function transformTrustedCertificateBulkResultDtoToModel(
    result: TrustedCertificateBulkResultDto,
): TrustedCertificateBulkResultModel {
    return { items: result.items.map((item) => ({ ...item })) };
}

export function transformTrustedCertificateAddRequestModelToDto(
    request: TrustedCertificateAddRequestModel,
): TrustedCertificateAddRequestDto {
    return { ...request };
}

export function transformTrustedCertificateUpdateRequestModelToDto(
    request: TrustedCertificateUpdateRequestModel,
): TrustedCertificateUpdateRequestDto {
    return { ...request };
}

export function transformTrustedCertificateRemoveRequestModelToDto(
    request: TrustedCertificateRemoveRequestModel,
): TrustedCertificateRemoveRequestDto {
    return { ...request };
}

export function transformTrustedCertificateApplyRequestModelToDto(
    request: TrustedCertificateApplyRequestModel,
): TrustedCertificateApplyRequestDto {
    return { ...request };
}
