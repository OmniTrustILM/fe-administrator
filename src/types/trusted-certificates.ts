import type {
    TrustedCertificateAddRequestDto,
    TrustedCertificateApplyRequestDto,
    TrustedCertificateBulkResultDto,
    TrustedCertificateLastApplyDto,
    TrustedCertificateListDto,
    TrustedCertificatePlatformDto,
    TrustedCertificateRemoveRequestDto,
    TrustedCertificateUpdateRequestDto,
} from './openapi';

/** A row of the trusted certificate list; the certificate content comes only with the detail. */
export type TrustedCertificateModel = TrustedCertificateListDto;

export type TrustedCertificatePlatformModel = TrustedCertificatePlatformDto;

export type TrustedCertificateLastApplyModel = TrustedCertificateLastApplyDto;

export type TrustedCertificateBulkResultModel = TrustedCertificateBulkResultDto;

export type TrustedCertificateAddRequestModel = TrustedCertificateAddRequestDto;

export type TrustedCertificateUpdateRequestModel = TrustedCertificateUpdateRequestDto;

export type TrustedCertificateRemoveRequestModel = TrustedCertificateRemoveRequestDto;

export type TrustedCertificateApplyRequestModel = TrustedCertificateApplyRequestDto;
