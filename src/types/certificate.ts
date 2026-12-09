import type { AttributeRequestModel, AttributeResponseModel } from './attributes';
import type { CertificateGroupResponseModel } from './certificateGroups';
import type { LocationResponseModel, MetadataModel } from './locations';
import type {
    CertificateChainResponseDto,
    CertificateComplianceResultDto,
    CertificateSearchRequestDto,
    CertificateValidationCheck,
    CertificateValidationCheckDto,
    CertificateValidationResultDto,
    CertificateValidationStatus,
    ClientCertificateIssueRequestDto,
    ClientCertificateRegistrationRequest,
    ClientCertificateRevocationDto,
    MultipleCertificateObjectUpdateDto,
    RemoveCertificateDto,
    SearchFieldDataByGroupDto,
    SearchFilterRequestDto,
} from './openapi';

export type {
    CertificateRegistrationDetailDto as CertificateRegistrationDetailModel,
    CertificateValidationCheckDto as ValidationCertificateCheckDto,
    CertificateValidationResultDto as ValidationCertificateResultDto,
    SearchFilterRequestDto as SearchFilterDto,
    SearchFilterRequestDto as SearchFilterModel,
    CertificateSearchRequestDto as SearchRequestDto,
    SimplifiedRaProfileDto as RaProfileSimplifiedDto,
    SimplifiedRaProfileDto as RaProfileSimplifiedModel,
    CertificateComplianceResultDto as CertificateComplianceResponseDto,
    CertificateDetailDto as CertificateDetailResponseDto,
    CertificateDto as CertificateListResponseDto,
    CertificateDto as CertificateListResponseModel,
    ClientCertificateIssueRequestDto as CertificateSignRequestDto,
    ClientCertificateRevocationDto as CertificateRevokeRequestDto,
    ClientCertificateRenewRequestDto as CertificateRenewRequestDto,
    ClientCertificateRenewRequestDto as CertificateRenewRequestModel,
    ClientCertificateRekeyRequestDto as CertificateRekeyRequestDto,
    ClientCertificateRekeyRequestDto as CertificateRekeyRequestModel,
    SearchFieldDataDto as SearchFieldDto,
    SearchFieldDataDto as SearchFieldModel,
    SearchFieldDataByGroupDto as SearchFieldListDto,
    CertificateEventHistoryDto as CertificateHistoryDto,
    CertificateEventHistoryDto as CertificateHistoryModel,
    CertificateUpdateObjectsDto as CertificateObjectDto,
    CertificateUpdateObjectsDto as CertificateObjectModel,
    MultipleCertificateObjectUpdateDto as CertificateBulkObjectDto,
    RemoveCertificateDto as CertificateBulkDeleteRequestDto,
    BulkOperationResponse as CertificateBulkDeleteResponseDto,
    BulkOperationResponse as CertificateBulkDeleteResponseModel,
    UploadCertificateRequestDto as CertificateUploadDto,
    UploadCertificateRequestDto as CertificateUploadModel,
    CertificateComplianceCheckDto as CertificateCheckComplianceDto,
    CertificateComplianceCheckDto as CertificateComplianceCheckModel,
    CertificateContentDto as CertificateContentResponseDto,
    CertificateContentDto as CertificateContentResponseModel,
    CertificateChainResponseDto as ChainCertificateResponseDto,
    CertificateChainDownloadResponseDto as DownloadChainCertificateResponseDto,
    CertificateChainDownloadResponseDto as DownloadCertificateChainResponseModel,
    CertificateDownloadResponseDto as DownloadCertificateResponseDto,
    CertificateDownloadResponseDto as DownloadCertificateResponseModel,
} from './openapi';

export type ValidationCertificateCheckModel = Omit<CertificateValidationCheckDto, 'validationCheck | status | message'> & {
    validationCheck: CertificateValidationCheck;
    status: CertificateValidationStatus;
    message?: string;
};

export type ValidationCertificateResultModel = Omit<CertificateValidationResultDto, 'resultStatus' | 'validationCheckResults'> & {
    resultStatus: CertificateValidationStatus;
    validationCheckResults?: Array<ValidationCertificateCheckModel>;
};

export type SearchRequestModel = Omit<CertificateSearchRequestDto, 'filters'> & { filters?: Array<SearchFilterRequestDto> };

export type CertificateComplianceResponseModel = Omit<CertificateComplianceResultDto, 'attributes'> & {
    attributes?: Array<AttributeResponseModel>;
};

/** The request of a certificate of any type, with the fields of a type that another type lacks absent. */
export type CertificateRequestOfAnyType = Omit<import('./openapi').X509CertificateRequestDetail, 'certificateType'> & {
    certificateType: import('./openapi').CertificateType;
} & Partial<Pick<import('./openapi').CvcCertificateRequestDetail, 'holderReference' | 'authorityReference' | 'authenticatedBy'>>;

/**
 * The detail of a certificate of any type. The type specific fields that a type does not have are absent: an X.509
 * detail has no CVC fields, and a CVC detail has none of the X.509 fields that the shared parts of the detail read.
 */
type CertificateDetailOfAnyType = Omit<import('./openapi').X509CertificateDetail, 'certificateType' | 'certificateRequest'> & {
    certificateType: import('./openapi').CertificateType;
    certificateRequest?: CertificateRequestOfAnyType;
} & Partial<
        Pick<
            import('./openapi').CvcCertificateDetail,
            | 'holderReference'
            | 'authorityReference'
            | 'role'
            | 'terminalType'
            | 'terminalTypeName'
            | 'accessRights'
            | 'accessRightNames'
            | 'effectiveDate'
            | 'expirationDate'
        >
    >;

export type CertificateDetailResponseModel = Omit<
    CertificateDetailOfAnyType,
    'metadata' | 'raProfile' | 'locations' | 'groups' | 'nonCompliantRules' | 'customAttributes'
> & {
    metadata?: Array<MetadataModel>;
    raProfile?: import('./openapi').SimplifiedRaProfileDto;
    locations?: Array<LocationResponseModel>;
    groups?: Array<CertificateGroupResponseModel>;
    nonCompliantRules?: Array<CertificateComplianceResponseModel>;
    customAttributes?: Array<AttributeResponseModel>;
    registration?: import('./openapi').CertificateRegistrationDetailDto;
};

export type CertificateSignRequestModel = Omit<
    ClientCertificateIssueRequestDto,
    'attributes | customAttributes | csrAttributes | signatureAttributes'
> & {
    attributes: Array<AttributeRequestModel>;
    customAttributes?: Array<AttributeRequestModel>;
    csrAttributes?: Array<AttributeRequestModel>;
    signatureAttributes?: Array<AttributeRequestModel>;
    altSignatureAttributes?: Array<AttributeRequestModel>;
};

export type CertificateRevokeRequestModel = Omit<ClientCertificateRevocationDto, 'attributes'> & {
    attributes: Array<AttributeRequestModel>;
};

export type SearchFieldListModel = Omit<SearchFieldDataByGroupDto, 'searchFieldData'> & {
    searchFieldData?: Array<import('./openapi').SearchFieldDataDto>;
};

export type CertificateBulkObjectModel = Omit<MultipleCertificateObjectUpdateDto, 'filters'> & {
    filters?: Array<SearchFilterRequestDto>;
};

export type CertificateBulkDeleteRequestModel = Omit<RemoveCertificateDto, 'filters'> & { filters?: Array<SearchFilterRequestDto> };

export type CertificateChainResponseModel = Omit<CertificateChainResponseDto, 'certificates'> & {
    certificates?: Array<CertificateDetailResponseModel>;
};

export type CertificateRegistrationRequestModel = Omit<
    ClientCertificateRegistrationRequest,
    'attributes | customAttributes | csrAttributes'
> & {
    attributes?: Array<AttributeRequestModel>;
    customAttributes?: Array<AttributeRequestModel>;
    csrAttributes?: Array<AttributeRequestModel>;
};
