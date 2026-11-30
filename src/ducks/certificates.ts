import { createSelector, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AttributeDescriptorModel, AttributeRequestModel } from 'types/attributes';
import type {
    CertificateBulkDeleteRequestModel,
    CertificateBulkDeleteResponseModel,
    CertificateBulkObjectModel,
    CertificateChainResponseModel,
    CertificateComplianceCheckModel,
    CertificateContentResponseModel,
    CertificateDetailResponseModel,
    CertificateHistoryModel,
    CertificateListResponseModel,
    CertificateObjectModel,
    CertificateRegistrationRequestModel,
    CertificateRekeyRequestModel,
    CertificateRenewRequestModel,
    CertificateRevokeRequestModel,
    CertificateSignRequestModel,
    CertificateUploadModel,
    DownloadCertificateChainResponseModel,
    DownloadCertificateResponseModel,
    SearchRequestModel,
    ValidationCertificateResultModel,
} from 'types/certificate';
import type { LocationResponseModel } from 'types/locations';
import { BulkOperationResponseStatusEnum } from 'types/openapi';
import type {
    ApprovalDto,
    BulkEarlyRenewalRequestDto,
    BulkOperationResponse,
    CertificateImportRequestDto,
    CertificateImportResultDto,
    CertificateKeystoreRequestDto,
    CertificateRelationsDto,
    CertificateRequestFormat,
    CertificateType,
    DownloadCertificateChainRequest,
    DownloadCertificateRequest,
    ListCertificateApprovalsRequest,
    ManuallyIssueCertificateRequestDto,
} from 'types/openapi';
import type { RaProfileResponseModel } from 'types/ra-profiles';
import type { UserResponseModel } from 'types/users';
import { downloadFileZip } from 'utils/download';
import { resetSliceState } from 'ducks/reducerUtils';
import type { AppState } from 'ducks';

/**
 * Project a CertificateDetailResponseModel into a CertificateListResponseModel-shaped row.
 * Avoids storing detail-only fields (certificateContent, metadata, locations, …) in the
 * list cache and preserves any list-only fields already present on the row.
 */
function pickListFieldsFromDetail(
    detail: CertificateDetailResponseModel,
    existing: CertificateListResponseModel,
): CertificateListResponseModel {
    return {
        ...existing,
        uuid: detail.uuid,
        displayName: detail.displayName,
        commonName: detail.commonName,
        serialNumber: detail.serialNumber,
        issuerCommonName: detail.issuerCommonName,
        issuerDn: detail.issuerDn,
        issuerSerialNumber: detail.issuerSerialNumber,
        issuerCertificateUuid: detail.issuerCertificateUuid,
        subjectDn: detail.subjectDn,
        notBefore: detail.notBefore,
        notAfter: detail.notAfter,
        publicKeyAlgorithm: detail.publicKeyAlgorithm,
        signatureAlgorithm: detail.signatureAlgorithm,
        keySize: detail.keySize,
        state: detail.state,
        validationStatus: detail.validationStatus,
        complianceStatus: detail.complianceStatus,
        fingerprint: detail.fingerprint,
        certificateType: detail.certificateType,
        privateKeyAvailability: detail.privateKeyAvailability,
        archived: detail.archived,
        trustedCa: detail.trustedCa,
        hybridCertificate: detail.hybridCertificate,
        altKeySize: detail.altKeySize,
        altPublicKeyAlgorithm: detail.altPublicKeyAlgorithm,
        altSignatureAlgorithm: detail.altSignatureAlgorithm,
        raProfile: detail.raProfile,
        groups: detail.groups,
        owner: detail.owner,
        ownerUuid: detail.ownerUuid,
    };
}

export type IssueWarnings = {
    certificateUuid: string;
    messages: string[];
};

export type State = {
    deleteErrorMessage: string;

    certificates: CertificateListResponseModel[];

    certificateDetail?: CertificateDetailResponseModel;
    certificateRelations?: CertificateRelationsDto;
    certificateHistory?: CertificateHistoryModel[];
    certificateLocations?: LocationResponseModel[];
    issuanceAttributes: { [raProfileId: string]: AttributeDescriptorModel[] };
    registerAttributes: { [raProfileId: string]: AttributeDescriptorModel[] };
    /** The certificate types each RA profile issues, as loaded; a profile whose types are not loaded has no entry. */
    supportedCertificateTypes: { [raProfileId: string]: CertificateType[] };
    isFetchingSupportedCertificateTypes: { [raProfileId: string]: boolean };
    revocationAttributes: AttributeDescriptorModel[];
    renewAttributes: AttributeDescriptorModel[];
    identifyAttributes: AttributeDescriptorModel[];
    validationResult?: ValidationCertificateResultModel;
    approvals?: ApprovalDto[];
    certificateChain?: CertificateChainResponseModel;
    certificateChainDownloadContent?: DownloadCertificateChainResponseModel;
    certificateDownloadContent?: DownloadCertificateResponseModel;

    importResults?: CertificateImportResultDto[];
    isImporting: boolean;
    isDownloadingKeystore: boolean;
    downloadKeystoreSucceeded: boolean;
    downloadKeystoreError?: string;

    isFetchingValidationResult: boolean;

    isFetchingDetail: boolean;
    isFetchingRelations: boolean;
    isAssociating: boolean;
    isDeassociating: boolean;
    isFetchingHistory: boolean;
    isFetchingLocations: boolean;
    isFetchingApprovals: boolean;
    isFetchingCertificateChain: boolean;
    isFetchingCertificateDownloadContent: boolean;
    isFetchingCertificateChainDownloadContent: boolean;

    isIssuing: boolean;
    issueValidationErrors?: string[];
    issueErrorMessage?: string;
    issueWarnings?: IssueWarnings;
    isRegistering: boolean;
    registerErrorMessage?: string;
    isRevoking: boolean;
    isRenewing: boolean;
    renewErrorMessage?: string;
    isRekeying: boolean;
    rekeyErrorMessage?: string;

    finalizingIssueCertificateUuids: string[];
    confirmingRevokeCertificateUuids: string[];
    cancelingPendingCertificateUuids: string[];

    isDeleting: boolean;
    isBulkDeleting: boolean;
    isRequestingEarlyRenewal: boolean;

    isUpdatingGroup: boolean;
    isUpdatingRaProfile: boolean;
    isUpdatingOwner: boolean;
    isUpdatingTrustedStatus: boolean;

    /** Bumped whenever a mutation needs the listing re-read; the page forwards it as `refreshToken`. */
    listRefreshToken: number;
    /** Bumped for a re-read the user did not ask for; the page forwards it as `backgroundRefreshToken`. */
    listBackgroundRefreshToken: number;

    isBulkUpdatingGroup: boolean;
    isBulkUpdatingRaProfile: boolean;
    isBulkUpdatingOwner: boolean;

    isUploading: boolean;

    isFetchingIssuanceAttributes: boolean;
    isFetchingRegisterAttributes: boolean;
    isFetchingRevocationAttributes: boolean;
    isFetchingRenewAttributes: boolean;
    isFetchingIdentifyAttributes: boolean;

    isCheckingCompliance: boolean;

    isFetchingCsrAttributes: boolean;
    csrAttributesError?: string;

    csrAttributeDescriptors: AttributeDescriptorModel[];

    isFetchingContents: boolean;

    isIncludeArchived: boolean;
    isArchiving: boolean;
    isBulkArchiving: boolean;
    isBulkUnarchiving: boolean;
};

export const initialState: State = {
    deleteErrorMessage: '',

    certificates: [],

    issuanceAttributes: {},
    registerAttributes: {},
    supportedCertificateTypes: {},
    isFetchingSupportedCertificateTypes: {},
    revocationAttributes: [],
    renewAttributes: [],
    identifyAttributes: [],
    approvals: [],

    isImporting: false,
    isDownloadingKeystore: false,
    downloadKeystoreSucceeded: false,

    isFetchingValidationResult: false,

    isFetchingApprovals: false,
    isFetchingDetail: false,
    isFetchingHistory: false,
    isFetchingLocations: false,
    isFetchingRelations: false,
    isAssociating: false,
    isDeassociating: false,
    isFetchingCertificateChain: false,
    isFetchingCertificateDownloadContent: false,
    isFetchingCertificateChainDownloadContent: false,

    isIssuing: false,
    isRegistering: false,
    isRevoking: false,
    isRenewing: false,
    isRekeying: false,

    finalizingIssueCertificateUuids: [],
    confirmingRevokeCertificateUuids: [],
    cancelingPendingCertificateUuids: [],

    isDeleting: false,
    isBulkDeleting: false,
    isRequestingEarlyRenewal: false,

    isUpdatingGroup: false,
    isUpdatingRaProfile: false,
    isUpdatingOwner: false,
    isUpdatingTrustedStatus: false,

    listRefreshToken: 0,
    listBackgroundRefreshToken: 0,

    isBulkUpdatingGroup: false,
    isBulkUpdatingRaProfile: false,
    isBulkUpdatingOwner: false,

    isUploading: false,

    isFetchingIssuanceAttributes: false,
    isFetchingRegisterAttributes: false,
    isFetchingRevocationAttributes: false,
    isFetchingRenewAttributes: false,
    isFetchingIdentifyAttributes: false,

    isCheckingCompliance: false,

    isFetchingCsrAttributes: false,
    csrAttributesError: undefined,

    csrAttributeDescriptors: [],

    isFetchingContents: false,

    isIncludeArchived: false,
    isArchiving: false,
    isBulkArchiving: false,
    isBulkUnarchiving: false,
};

export const slice = createSlice({
    name: 'certificates',

    initialState,

    reducers: {
        resetState: (state, action: PayloadAction<void>) => {
            resetSliceState(state, initialState);
        },

        clearDeleteErrorMessages: (state, action: PayloadAction<void>) => {
            state.deleteErrorMessage = '';
        },

        clearCertificateDetail: (state, action: PayloadAction<void>) => {
            state.certificateDetail = undefined;
            state.certificateChain = undefined;
        },

        setIncludeArchived: (state, action: PayloadAction<boolean>) => {
            state.isIncludeArchived = action.payload;
        },

        listCertificates: (state, action: PayloadAction<SearchRequestModel>) => {
            state.certificates = [];
        },

        listCertificatesSuccess: (state, action: PayloadAction<CertificateListResponseModel[]>) => {
            state.certificates = action.payload;
        },

        getCertificateDetail: (state, action: PayloadAction<{ uuid: string }>) => {
            state.certificateDetail = undefined;
            state.isFetchingDetail = true;
        },

        getCertificateDetailSuccess: (state, action: PayloadAction<{ certificate: CertificateDetailResponseModel }>) => {
            state.isFetchingDetail = false;
            state.certificateDetail = action.payload.certificate;
            const idx = state.certificates.findIndex((c) => c.uuid === action.payload.certificate.uuid);
            if (idx >= 0) {
                state.certificates[idx] = pickListFieldsFromDetail(action.payload.certificate, state.certificates[idx]);
            }
        },

        getCertificateDetailFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingDetail = false;
        },

        getCertificateRelations: (state, action: PayloadAction<{ uuid: string }>) => {
            state.certificateRelations = undefined;
            state.isFetchingRelations = true;
        },

        getCertificateRelationsSuccess: (state, action: PayloadAction<{ certificateRelations: CertificateRelationsDto }>) => {
            state.isFetchingRelations = false;
            state.certificateRelations = action.payload.certificateRelations;
        },

        getCertificateRelationsFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingRelations = false;
        },

        associateCertificate: (
            state,
            action: PayloadAction<{ uuid: string; certificateUuid: string; relation: 'predecessor' | 'successor' }>,
        ) => {
            state.isAssociating = true;
        },

        associateCertificateSuccess: (
            state,
            action: PayloadAction<{ uuid: string; certificateUuid: string; relation: 'predecessor' | 'successor' }>,
        ) => {
            state.isAssociating = false;
        },

        associateCertificateFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isAssociating = false;
        },

        deassociateCertificate: (
            state,
            action: PayloadAction<{ uuid: string; certificateUuid: string; relation: 'predecessor' | 'successor' }>,
        ) => {
            state.isDeassociating = true;
        },

        deassociateCertificateSuccess: (
            state,
            action: PayloadAction<{ uuid: string; certificateUuid: string; relation: 'predecessor' | 'successor' }>,
        ) => {
            state.isDeassociating = false;
        },

        deassociateCertificateFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isDeassociating = false;
        },

        getCertificateValidationResult: (state, action: PayloadAction<{ uuid: string }>) => {
            state.validationResult = undefined;
            state.isFetchingValidationResult = true;
        },

        getCertificateValidationResultSuccess: (state, action: PayloadAction<ValidationCertificateResultModel>) => {
            state.isFetchingValidationResult = false;
            state.validationResult = action.payload;
        },

        getCertificateValidationResultFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingValidationResult = false;
        },

        issueCertificate: (
            state,
            action: PayloadAction<{
                authorityUuid: string;
                raProfileUuid: string;
                signRequest: CertificateSignRequestModel;
            }>,
        ) => {
            state.isIssuing = true;
            state.issueValidationErrors = undefined;
            state.issueErrorMessage = undefined;
            state.issueWarnings = undefined;
        },

        issueCertificateNew: (
            state,
            action: PayloadAction<{
                authorityUuid: string;
                raProfileUuid: string;
                certificateUuid: string;
            }>,
        ) => {
            state.isIssuing = true;
        },

        issueCertificateSuccess: (
            state,
            action: PayloadAction<{
                uuid: string;
                certificateData?: string;
                requestAttributeWarnings?: string[];
            }>,
        ) => {
            state.isIssuing = false;
            const warnings = action.payload.requestAttributeWarnings ?? [];
            state.issueWarnings = warnings.length > 0 ? { certificateUuid: action.payload.uuid, messages: warnings } : undefined;
        },

        issueCertificateFailure: (state, action: PayloadAction<{ error: string | undefined; validationErrors?: string[] }>) => {
            state.isIssuing = false;
            state.issueValidationErrors = action.payload.validationErrors;
            state.issueErrorMessage = action.payload.error;
        },

        clearIssueErrors: (state) => {
            state.issueValidationErrors = undefined;
            state.issueErrorMessage = undefined;
        },

        clearIssueWarnings: (state) => {
            state.issueWarnings = undefined;
        },

        registerCertificate: (
            state,
            action: PayloadAction<{
                authorityUuid: string;
                raProfileUuid: string;
                registerRequest: CertificateRegistrationRequestModel;
                // Set by a caller that renders registerErrorMessage itself, so no global toast repeats it.
                inlineErrors?: boolean;
            }>,
        ) => {
            state.isRegistering = true;
            state.issueValidationErrors = undefined;
            state.registerErrorMessage = undefined;
        },

        registerCertificateSuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isRegistering = false;
        },

        registerCertificateFailure: (state, action: PayloadAction<{ error: string | undefined; validationErrors?: string[] }>) => {
            state.isRegistering = false;
            state.issueValidationErrors = action.payload.validationErrors;
            state.registerErrorMessage = action.payload.error;
        },

        clearRegisterErrors: (state) => {
            state.registerErrorMessage = undefined;
            state.issueValidationErrors = undefined;
        },

        completeRegisteredCertificate: (
            state,
            action: PayloadAction<{
                authorityUuid: string;
                raProfileUuid: string;
                certificateUuid: string;
                request: string;
                format?: CertificateRequestFormat;
                // A certificate pre-registered without a challenge has no secret to prove, and Core
                // ignores the field for certificates without an active registration.
                authorizationSecret?: string;
                attributes?: Array<AttributeRequestModel>;
                tokenProfileUuid?: string;
                keyUuid?: string;
                signatureAttributes?: Array<AttributeRequestModel>;
                csrAttributes?: Array<AttributeRequestModel>;
            }>,
        ) => {
            state.isIssuing = true;
            state.issueValidationErrors = undefined;
            state.issueErrorMessage = undefined;
        },

        revokeCertificate: (
            state,
            action: PayloadAction<{
                authorityUuid: string;
                raProfileUuid: string;
                uuid: string;
                revokeRequest: CertificateRevokeRequestModel;
            }>,
        ) => {
            state.isRevoking = true;
        },

        revokeCertificateSuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isRevoking = false;

            const cerificateIndex = state.certificates.findIndex((certificate) => certificate.uuid === action.payload.uuid);

            if (cerificateIndex >= 0) state.certificates.splice(cerificateIndex, 1);
        },

        revokeCertificateFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isRevoking = false;
        },

        manuallyIssueCertificate: (
            state,
            action: PayloadAction<{
                authorityUuid: string;
                raProfileUuid: string;
                uuid: string;
                uploadRequest: ManuallyIssueCertificateRequestDto;
            }>,
        ) => {
            if (!state.finalizingIssueCertificateUuids.includes(action.payload.uuid)) {
                state.finalizingIssueCertificateUuids.push(action.payload.uuid);
            }
        },

        manuallyIssueCertificateSuccess: (state, action: PayloadAction<{ uuid: string; certificate: CertificateDetailResponseModel }>) => {
            state.finalizingIssueCertificateUuids = state.finalizingIssueCertificateUuids.filter((id) => id !== action.payload.uuid);
            // No state mutation beyond clearing the loading flag: the epic dispatches getCertificateDetail to pull server truth.
        },

        manuallyIssueCertificateFailure: (state, action: PayloadAction<{ uuid: string; error: string | undefined }>) => {
            state.finalizingIssueCertificateUuids = state.finalizingIssueCertificateUuids.filter((id) => id !== action.payload.uuid);
        },

        manuallyConfirmRevoke: (
            state,
            action: PayloadAction<{
                authorityUuid: string;
                raProfileUuid: string;
                uuid: string;
            }>,
        ) => {
            if (!state.confirmingRevokeCertificateUuids.includes(action.payload.uuid)) {
                state.confirmingRevokeCertificateUuids.push(action.payload.uuid);
            }
        },

        manuallyConfirmRevokeSuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.confirmingRevokeCertificateUuids = state.confirmingRevokeCertificateUuids.filter((id) => id !== action.payload.uuid);
            // No state mutation: the epic dispatches getCertificateDetail to pull server truth.
        },

        manuallyConfirmRevokeFailure: (state, action: PayloadAction<{ uuid: string; error: string | undefined }>) => {
            state.confirmingRevokeCertificateUuids = state.confirmingRevokeCertificateUuids.filter((id) => id !== action.payload.uuid);
        },

        cancelPendingCertificateOperation: (
            state,
            action: PayloadAction<{
                authorityUuid: string;
                raProfileUuid: string;
                uuid: string;
                reason: string | undefined;
            }>,
        ) => {
            if (!state.cancelingPendingCertificateUuids.includes(action.payload.uuid)) {
                state.cancelingPendingCertificateUuids.push(action.payload.uuid);
            }
        },

        cancelPendingCertificateOperationSuccess: (
            state,
            action: PayloadAction<{ uuid: string; certificate: CertificateDetailResponseModel }>,
        ) => {
            state.cancelingPendingCertificateUuids = state.cancelingPendingCertificateUuids.filter((id) => id !== action.payload.uuid);
            // No state mutation beyond clearing the loading flag: the epic dispatches getCertificateDetail to pull server truth.
        },

        cancelPendingCertificateOperationFailure: (state, action: PayloadAction<{ uuid: string; error: string | undefined }>) => {
            state.cancelingPendingCertificateUuids = state.cancelingPendingCertificateUuids.filter((id) => id !== action.payload.uuid);
        },

        renewCertificate: (
            state,
            action: PayloadAction<{
                authorityUuid: string;
                raProfileUuid: string;
                uuid: string;
                renewRequest: CertificateRenewRequestModel;
            }>,
        ) => {
            state.isRenewing = true;
            state.renewErrorMessage = undefined;
        },

        renewCertificateSuccess: (
            state,
            action: PayloadAction<{
                uuid: string;
            }>,
        ) => {
            state.isRenewing = false;
        },

        renewCertificateFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isRenewing = false;
            state.renewErrorMessage = action.payload.error;
        },

        clearRenewErrors: (state) => {
            state.renewErrorMessage = undefined;
        },

        rekeyCertificate: (
            state,
            action: PayloadAction<{
                authorityUuid: string;
                raProfileUuid: string;
                uuid: string;
                rekey: CertificateRekeyRequestModel;
            }>,
        ) => {
            state.isRekeying = true;
            state.rekeyErrorMessage = undefined;
        },

        rekeyCertificateSuccess: (
            state,
            action: PayloadAction<{
                uuid: string;
            }>,
        ) => {
            state.isRekeying = false;
        },

        rekeyCertificateFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isRekeying = false;
            state.rekeyErrorMessage = action.payload.error;
        },

        clearRekeyErrors: (state) => {
            state.rekeyErrorMessage = undefined;
        },

        getCertificateHistory: (state, action: PayloadAction<{ uuid: string }>) => {
            state.certificateHistory = [];
            state.isFetchingHistory = true;
        },

        getCertificateHistorySuccess: (state, action: PayloadAction<{ certificateHistory: CertificateHistoryModel[] }>) => {
            state.isFetchingHistory = false;
            state.certificateHistory = action.payload.certificateHistory;
        },

        getCertificateHistoryFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingHistory = false;
        },

        listCertificateLocations: (state, action: PayloadAction<{ uuid: string }>) => {
            state.certificateLocations = [];
            state.isFetchingLocations = true;
        },

        listCertificateLocationsSuccess: (state, action: PayloadAction<{ certificateLocations: LocationResponseModel[] }>) => {
            state.isFetchingLocations = false;
            state.certificateLocations = action.payload.certificateLocations;
        },

        listCertificateLocationsFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingLocations = false;
        },

        deleteCertificate: (state, action: PayloadAction<{ uuid: string }>) => {
            state.deleteErrorMessage = '';
            state.isDeleting = true;
        },

        deleteCertificateSuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isDeleting = false;

            const certificateIndex = state.certificates.findIndex((certificate) => certificate.uuid === action.payload.uuid);

            if (certificateIndex >= 0) state.certificates.splice(certificateIndex, 1);

            if (state.certificateDetail?.uuid === action.payload.uuid) state.certificateDetail = undefined;
        },

        deleteCertificateFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isDeleting = false;
            state.deleteErrorMessage = action.payload.error || 'Unknown error';
        },

        updateGroup: (state, action: PayloadAction<{ uuid: string; updateGroupRequest: CertificateObjectModel }>) => {
            state.isUpdatingGroup = true;
        },

        updateGroupSuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isUpdatingGroup = false;
        },

        updateGroupFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isUpdatingGroup = false;
        },

        deleteGroups: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isUpdatingGroup = true;
        },

        deleteGroupsSuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isUpdatingGroup = false;
        },

        deleteGroupsFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isUpdatingGroup = false;
        },

        updateCertificateTrustedStatus: (
            state,
            action: PayloadAction<{ uuid: string; updateCertificateTrustedStatusRequest: CertificateObjectModel }>,
        ) => {
            state.isUpdatingTrustedStatus = true;
        },

        updateCertificateTrustedStatusSuccess: (state, action: PayloadAction<{ uuid: string; trustedCa?: boolean }>) => {
            state.isUpdatingTrustedStatus = false;

            const certificateIndex = state.certificates.findIndex((certificate) => certificate.uuid === action.payload.uuid);

            if (certificateIndex >= 0) state.certificates[certificateIndex].trustedCa = action.payload.trustedCa ?? false;

            if (state.certificateDetail?.uuid === action.payload.uuid)
                state.certificateDetail.trustedCa = action.payload.trustedCa ?? false;
        },

        updateCertificateTrustedStatusFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isUpdatingTrustedStatus = false;
        },

        updateRaProfile: (
            state,
            action: PayloadAction<{ uuid: string; authorityUuid: string; updateRaProfileRequest: CertificateObjectModel }>,
        ) => {
            state.isUpdatingRaProfile = true;
        },

        updateRaProfileSuccess: (
            state,
            action: PayloadAction<{ uuid: string; raProfileUuid: string; raProfile: RaProfileResponseModel }>,
        ) => {
            state.isUpdatingRaProfile = false;

            const certificateIndex = state.certificates.findIndex((certificate) => certificate.uuid === action.payload.uuid);

            if (certificateIndex >= 0) state.certificates[certificateIndex].raProfile = action.payload.raProfile;

            if (state.certificateDetail?.uuid === action.payload.uuid) state.certificateDetail.raProfile = action.payload.raProfile;
        },

        updateRaProfileFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isUpdatingRaProfile = false;
        },

        deleteRaProfile: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isUpdatingRaProfile = true;
        },

        deleteRaProfileSuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isUpdatingRaProfile = false;

            const certificateIndex = state.certificates.findIndex((certificate) => certificate.uuid === action.payload.uuid);

            if (certificateIndex >= 0) state.certificates[certificateIndex].raProfile = undefined;

            if (state.certificateDetail?.uuid === action.payload.uuid) state.certificateDetail.raProfile = undefined;
        },

        deleteRaProfileFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isUpdatingRaProfile = false;
        },

        updateOwner: (
            state,
            action: PayloadAction<{ uuid: string; user: UserResponseModel; updateOwnerRequest: CertificateObjectModel }>,
        ) => {
            state.isUpdatingOwner = true;
        },

        updateOwnerSuccess: (state, action: PayloadAction<{ uuid: string; user: UserResponseModel }>) => {
            state.isUpdatingOwner = false;

            const certificateIndex = state.certificates.findIndex((certificate) => certificate.uuid === action.payload.uuid);

            if (certificateIndex >= 0) state.certificates[certificateIndex].owner = action.payload.user.username;

            if (state.certificateDetail?.uuid === action.payload.uuid) {
                state.certificateDetail.owner = action.payload.user.username;
                state.certificateDetail.ownerUuid = action.payload.user.uuid;
            }
        },

        updateOwnerFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isUpdatingOwner = false;
        },

        deleteOwner: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isUpdatingOwner = true;
        },

        deleteOwnerSuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isUpdatingOwner = false;

            const certificateIndex = state.certificates.findIndex((certificate) => certificate.uuid === action.payload.uuid);

            if (certificateIndex >= 0) {
                state.certificates[certificateIndex].owner = undefined;
                state.certificates[certificateIndex].ownerUuid = undefined;
            }

            if (state.certificateDetail?.uuid === action.payload.uuid) {
                state.certificateDetail.ownerUuid = undefined;
                state.certificateDetail.owner = undefined;
            }
        },

        deleteOwnerFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isUpdatingOwner = false;
        },

        bulkUpdateGroup: (state, action: PayloadAction<CertificateBulkObjectModel>) => {
            state.isBulkUpdatingGroup = true;
        },

        bulkUpdateGroupSuccess: (state, action: PayloadAction<{ uuids: string[] }>) => {
            state.isBulkUpdatingGroup = false;
            state.listRefreshToken += 1;
        },

        bulkDeleteGroup: (state, action: PayloadAction<{ certificateUuids: string[] }>) => {
            state.isBulkUpdatingGroup = true;
        },

        bulkDeleteGroupSuccess: (state, action: PayloadAction<{ uuids: string[] }>) => {
            state.isBulkUpdatingGroup = false;
            state.listRefreshToken += 1;
        },

        bulkUpdateGroupFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isBulkUpdatingGroup = false;
        },

        bulkUpdateRaProfile: (
            state,
            action: PayloadAction<{
                authorityUuid: string;
                raProfileRequest: CertificateBulkObjectModel;
            }>,
        ) => {
            state.isBulkUpdatingRaProfile = true;
        },

        bulkUpdateRaProfileSuccess: (state, action: PayloadAction<{ uuids: string[] }>) => {
            state.isBulkUpdatingRaProfile = false;
            state.listRefreshToken += 1;
        },

        bulkDeleteRaProfile: (state, action: PayloadAction<{ certificateUuids: string[] }>) => {
            state.isBulkUpdatingRaProfile = true;
        },

        bulkDeleteRaProfileSuccess: (state, action: PayloadAction<{ uuids: string[] }>) => {
            state.isBulkUpdatingRaProfile = false;

            action.payload.uuids.forEach((uuid) => {
                const certificateIndex = state.certificates.findIndex((certificate) => certificate.uuid === uuid);

                if (certificateIndex >= 0) state.certificates[certificateIndex].raProfile = undefined;

                if (state.certificateDetail?.uuid === uuid) state.certificateDetail.raProfile = undefined;
            });
        },

        bulkDeleteRaProfileFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isBulkUpdatingRaProfile = false;
        },

        bulkUpdateRaProfileFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isBulkUpdatingRaProfile = false;
        },

        bulkUpdateOwner: (state, action: PayloadAction<{ user: UserResponseModel; request: CertificateBulkObjectModel }>) => {
            state.isBulkUpdatingOwner = true;
        },

        bulkUpdateOwnerSuccess: (state, action: PayloadAction<{ uuids: string[]; user: UserResponseModel }>) => {
            state.isBulkUpdatingOwner = false;

            action.payload.uuids.forEach((uuid) => {
                const certificateIndex = state.certificates.findIndex((certificate) => certificate.uuid === uuid);

                if (certificateIndex >= 0) {
                    state.certificates[certificateIndex].owner = action.payload.user.username;
                    state.certificates[certificateIndex].ownerUuid = action.payload.user.uuid;
                }

                if (state.certificateDetail?.uuid === uuid) {
                    state.certificateDetail.owner = action.payload.user.username;
                    state.certificateDetail.ownerUuid = action.payload.user.uuid;
                }
            });
        },

        bulkUpdateOwnerFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isBulkUpdatingOwner = false;
        },

        bulkDeleteOwner: (state, action: PayloadAction<{ certificateUuids: string[] }>) => {
            state.isBulkUpdatingOwner = true;
        },

        bulkDeleteOwnerSuccess: (state, action: PayloadAction<{ uuids: string[] }>) => {
            state.isBulkUpdatingOwner = false;

            action.payload.uuids.forEach((uuid) => {
                const certificateIndex = state.certificates.findIndex((certificate) => certificate.uuid === uuid);

                if (certificateIndex >= 0) {
                    state.certificates[certificateIndex].owner = undefined;
                    state.certificates[certificateIndex].ownerUuid = undefined;
                }

                if (state.certificateDetail?.uuid === uuid) {
                    state.certificateDetail.ownerUuid = undefined;
                    state.certificateDetail.owner = undefined;
                }
            });
        },

        bulkDeleteOwnerFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isBulkUpdatingOwner = false;
        },

        bulkDelete: (state, action: PayloadAction<CertificateBulkDeleteRequestModel>) => {
            state.deleteErrorMessage = '';
            state.isBulkDeleting = true;
        },

        bulkDeleteSuccess: (state, action: PayloadAction<{ response: CertificateBulkDeleteResponseModel }>) => {
            state.isBulkDeleting = false;
            state.listRefreshToken += 1;
        },

        bulkRequestEarlyRenewal: (state, action: PayloadAction<BulkEarlyRenewalRequestDto>) => {
            state.isRequestingEarlyRenewal = true;
        },

        bulkRequestEarlyRenewalSuccess: (state, action: PayloadAction<{ response: BulkOperationResponse }>) => {
            state.isRequestingEarlyRenewal = false;
            if (action.payload.response.status === BulkOperationResponseStatusEnum.Success) {
                state.listRefreshToken += 1;
            } else {
                state.listBackgroundRefreshToken += 1;
            }
        },

        bulkRequestEarlyRenewalFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isRequestingEarlyRenewal = false;
        },

        refreshListInBackground: (state) => {
            state.listBackgroundRefreshToken += 1;
        },

        bulkDeleteFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isBulkDeleting = false;
            state.deleteErrorMessage = action.payload.error || 'Unknown error';
        },

        uploadCertificate: (state, action: PayloadAction<CertificateUploadModel>) => {
            state.isUploading = true;
        },

        uploadCertificateSuccess: (state) => {
            state.isUploading = false;
            state.listRefreshToken += 1;
        },

        uploadCertificateFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isUploading = false;
        },

        getIssuanceAttributes: (state, action: PayloadAction<{ raProfileUuid: string; authorityUuid: string }>) => {
            state.isFetchingIssuanceAttributes = true;
        },

        getIssuanceAttributesSuccess: (
            state,
            action: PayloadAction<{ raProfileUuid: string; issuanceAttributes: AttributeDescriptorModel[] }>,
        ) => {
            state.isFetchingIssuanceAttributes = false;
            state.issuanceAttributes[action.payload.raProfileUuid] = action.payload.issuanceAttributes;
        },

        getIssuanceAttributesFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingIssuanceAttributes = false;
        },

        getRegisterAttributes: (state, action: PayloadAction<{ raProfileUuid: string; authorityUuid: string }>) => {
            state.isFetchingRegisterAttributes = true;
        },

        getRegisterAttributesSuccess: (
            state,
            action: PayloadAction<{ raProfileUuid: string; registerAttributes: AttributeDescriptorModel[] }>,
        ) => {
            state.isFetchingRegisterAttributes = false;
            state.registerAttributes[action.payload.raProfileUuid] = action.payload.registerAttributes;
        },

        getRegisterAttributesFailure: (state, action: PayloadAction<{ raProfileUuid?: string; error: string | undefined }>) => {
            state.isFetchingRegisterAttributes = false;
            // Drop any previously loaded descriptors for this profile: keeping them would let the form
            // render a stale editor (or the "no connector attributes" empty state) as if the load had
            // succeeded, and submit an attribute set that doesn't match the authority.
            if (action.payload.raProfileUuid) {
                delete state.registerAttributes[action.payload.raProfileUuid];
            }
        },

        // The types already loaded for the profile stay until the answer arrives: they rarely change.
        listSupportedCertificateTypes: (state, action: PayloadAction<{ raProfileUuid: string; authorityUuid: string }>) => {
            state.isFetchingSupportedCertificateTypes[action.payload.raProfileUuid] = true;
        },

        listSupportedCertificateTypesSuccess: (
            state,
            action: PayloadAction<{ raProfileUuid: string; certificateTypes: CertificateType[] }>,
        ) => {
            state.supportedCertificateTypes[action.payload.raProfileUuid] = action.payload.certificateTypes;
            delete state.isFetchingSupportedCertificateTypes[action.payload.raProfileUuid];
        },

        listSupportedCertificateTypesFailure: (state, action: PayloadAction<{ raProfileUuid: string; error: string | undefined }>) => {
            delete state.supportedCertificateTypes[action.payload.raProfileUuid];
            delete state.isFetchingSupportedCertificateTypes[action.payload.raProfileUuid];
        },

        cancelListSupportedCertificateTypes: (state, action: PayloadAction<{ raProfileUuid: string }>) => {
            delete state.isFetchingSupportedCertificateTypes[action.payload.raProfileUuid];
        },

        getRevocationAttributes: (state, action: PayloadAction<{ raProfileUuid: string; authorityUuid: string }>) => {
            state.isFetchingRevocationAttributes = true;
        },

        getRevocationAttributesSuccess: (
            state,
            action: PayloadAction<{ raProfileUuid: string; revocationAttributes: AttributeDescriptorModel[] }>,
        ) => {
            state.isFetchingRevocationAttributes = false;
            state.revocationAttributes = action.payload.revocationAttributes;
        },

        getRevocationAttributesFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingRevocationAttributes = false;
            state.revocationAttributes = [];
        },

        clearRevocationAttributes: (state) => {
            state.revocationAttributes = [];
            state.isFetchingRevocationAttributes = false;
        },

        getRenewAttributes: (state, action: PayloadAction<{ raProfileUuid: string; authorityUuid: string }>) => {
            state.isFetchingRenewAttributes = true;
            state.renewAttributes = [];
        },

        getRenewAttributesSuccess: (state, action: PayloadAction<{ renewAttributes: AttributeDescriptorModel[] }>) => {
            state.isFetchingRenewAttributes = false;
            state.renewAttributes = action.payload.renewAttributes;
        },

        getRenewAttributesFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingRenewAttributes = false;
            state.renewAttributes = [];
        },

        clearRenewAttributes: (state) => {
            state.renewAttributes = [];
            state.isFetchingRenewAttributes = false;
        },

        getIdentifyAttributes: (state, action: PayloadAction<{ raProfileUuid: string; authorityUuid: string }>) => {
            state.isFetchingIdentifyAttributes = true;
            state.identifyAttributes = [];
        },

        getIdentifyAttributesSuccess: (state, action: PayloadAction<{ identifyAttributes: AttributeDescriptorModel[] }>) => {
            state.isFetchingIdentifyAttributes = false;
            state.identifyAttributes = action.payload.identifyAttributes;
        },

        getIdentifyAttributesFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingIdentifyAttributes = false;
            state.identifyAttributes = [];
        },

        clearIdentifyAttributes: (state) => {
            state.identifyAttributes = [];
            state.isFetchingIdentifyAttributes = false;
        },

        checkCompliance: (state, action: PayloadAction<CertificateComplianceCheckModel>) => {
            state.isCheckingCompliance = true;
        },

        checkComplianceSuccess: (state, action: PayloadAction<void>) => {
            state.isCheckingCompliance = false;
        },

        checkComplianceFailed: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isCheckingCompliance = false;
        },

        getCsrAttributes: (state, action: PayloadAction<{ raProfileUuid: string }>) => {
            state.isFetchingCsrAttributes = true;
            state.csrAttributesError = undefined;
            state.csrAttributeDescriptors = [];
        },

        getCsrAttributesSuccess: (state, action: PayloadAction<{ csrAttributes: AttributeDescriptorModel[] }>) => {
            state.isFetchingCsrAttributes = false;
            state.csrAttributeDescriptors = action.payload.csrAttributes;
        },

        getCsrAttributesFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingCsrAttributes = false;
            state.csrAttributesError = action.payload.error ?? 'Failed to load the resolved request-attribute set.';
        },

        clearCsrAttributes: (state) => {
            state.csrAttributeDescriptors = [];
            state.isFetchingCsrAttributes = false;
            state.csrAttributesError = undefined;
        },

        getCertificateContents: (state, action: PayloadAction<{ uuids: string[]; format: string }>) => {
            state.isFetchingContents = true;
        },

        getCertificateContentsSuccess: (
            state,
            action: PayloadAction<{ uuids: string[]; format: string; contents: CertificateContentResponseModel[] }>,
        ) => {
            state.isFetchingContents = false;
            downloadFileZip(action.payload.uuids, action.payload.contents, action.payload.format);
        },

        getCertificateContentsFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingContents = false;
        },

        listCertificateApprovals: (state, action: PayloadAction<ListCertificateApprovalsRequest>) => {
            state.isFetchingApprovals = true;
        },

        listCertificateApprovalsSuccess: (state, action: PayloadAction<{ approvals: ApprovalDto[] }>) => {
            state.isFetchingApprovals = false;
            state.approvals = action.payload.approvals;
        },

        listCertificateApprovalsFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingApprovals = false;
        },

        getCertificateChain: (state, action: PayloadAction<{ uuid: string; withEndCertificate: boolean }>) => {
            state.isFetchingCertificateChain = true;
        },

        getCertificateChainSuccess: (state, action: PayloadAction<{ certificateChain: CertificateChainResponseModel }>) => {
            state.isFetchingCertificateChain = false;
            state.certificateChain = action.payload.certificateChain;
        },

        getCertificateChainFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingCertificateChain = false;
        },

        downloadCertificateChain: (state, action: PayloadAction<DownloadCertificateChainRequest>) => {
            state.certificateChainDownloadContent = undefined;
            state.isFetchingCertificateChainDownloadContent = true;
        },

        downloadCertificateChainSuccess: (
            state,
            action: PayloadAction<{ certificateChainDownloadContent: DownloadCertificateChainResponseModel }>,
        ) => {
            state.isFetchingCertificateChainDownloadContent = false;
            state.certificateChainDownloadContent = action.payload.certificateChainDownloadContent;
        },

        downloadCertificateChainFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingCertificateChainDownloadContent = false;
        },

        downloadCertificate: (state, action: PayloadAction<DownloadCertificateRequest>) => {
            state.certificateDownloadContent = undefined;
            state.isFetchingCertificateDownloadContent = true;
        },

        downloadCertificateSuccess: (state, action: PayloadAction<{ certificateDownloadContent: DownloadCertificateResponseModel }>) => {
            state.certificateDownloadContent = action.payload.certificateDownloadContent;
            state.isFetchingCertificateDownloadContent = false;
        },

        downloadCertificateFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.certificateDownloadContent = undefined;
            state.isFetchingCertificateDownloadContent = false;
        },

        importCertificates: (state, action: PayloadAction<{ certificateImportRequestDto: CertificateImportRequestDto }>) => {
            state.importResults = undefined;
            state.isImporting = true;
        },

        importCertificatesSuccess: (state, action: PayloadAction<{ results: CertificateImportResultDto[] }>) => {
            state.isImporting = false;
            state.importResults = action.payload.results;
            state.listRefreshToken += 1;
        },

        importCertificatesFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isImporting = false;
        },

        downloadKeystore: (
            state,
            action: PayloadAction<{ uuid: string; certificateKeystoreRequestDto: CertificateKeystoreRequestDto; fallbackName: string }>,
        ) => {
            state.isDownloadingKeystore = true;
            state.downloadKeystoreSucceeded = false;
            state.downloadKeystoreError = undefined;
        },

        downloadKeystoreSuccess: (state, action: PayloadAction<void>) => {
            state.isDownloadingKeystore = false;
            state.downloadKeystoreSucceeded = true;
        },

        downloadKeystoreFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isDownloadingKeystore = false;
            state.downloadKeystoreError = action.payload.error;
        },

        archiveCertificate: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isArchiving = true;
        },

        archiveCertificateSuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isArchiving = false;

            if (state.certificateDetail?.uuid === action.payload.uuid) {
                state.certificateDetail.archived = true;
            }
            const certificateIndex = state.certificates.findIndex((certificate) => certificate.uuid === action.payload.uuid);
            if (certificateIndex >= 0) {
                state.certificates[certificateIndex].archived = true;
            }
        },

        archiveCertificateFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isArchiving = false;
        },

        unarchiveCertificate: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isArchiving = true;
        },

        unarchiveCertificateSuccess: (state, action: PayloadAction<{ uuid: string }>) => {
            state.isArchiving = false;

            if (state.certificateDetail?.uuid === action.payload.uuid) {
                state.certificateDetail.archived = false;
            }
            const certificateIndex = state.certificates.findIndex((certificate) => certificate.uuid === action.payload.uuid);
            if (certificateIndex >= 0) {
                state.certificates[certificateIndex].archived = false;
            }
        },

        unarchiveCertificateFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isArchiving = false;
        },

        bulkArchiveCertificate: (state, action: PayloadAction<{ uuids: string[]; filters: SearchRequestModel | undefined }>) => {
            state.isBulkArchiving = true;
        },

        bulkArchiveCertificateSuccess: (state, action: PayloadAction<{ uuids: string[] }>) => {
            state.isBulkArchiving = false;
        },

        bulkArchiveCertificateFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isBulkArchiving = false;
        },

        bulkUnarchiveCertificate: (state, action: PayloadAction<{ uuids: string[]; filters: SearchRequestModel | undefined }>) => {
            state.isBulkUnarchiving = true;
        },

        bulkUnarchiveCertificateSuccess: (state, action: PayloadAction<{ uuids: string[] }>) => {
            state.isBulkUnarchiving = false;
        },

        bulkUnarchiveCertificateFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isBulkUnarchiving = false;
        },
    },
});

const state = (reduxStore: AppState): State => reduxStore?.[slice.name];

const deleteErrorMessage = createSelector(state, (state) => state.deleteErrorMessage);

const certificates = createSelector(state, (state) => state.certificates);
const listRefreshToken = createSelector(state, (state) => state.listRefreshToken);
const listBackgroundRefreshToken = createSelector(state, (state) => state.listBackgroundRefreshToken);
const certificateChain = createSelector(state, (state) => state.certificateChain);

const certificateDetail = createSelector(state, (state) => state.certificateDetail);
const certificateRelations = createSelector(state, (state) => state.certificateRelations);
const certificateChainDownloadContent = createSelector(state, (state) => state.certificateChainDownloadContent);
const certificateDownloadContent = createSelector(state, (state) => state.certificateDownloadContent);
const certificateHistory = createSelector(state, (state) => state.certificateHistory);
const certificateLocations = createSelector(state, (state) => state.certificateLocations);
const issuanceAttributes = createSelector(state, (state) => state.issuanceAttributes);
const registerAttributes = createSelector(state, (state) => state.registerAttributes);
const supportedCertificateTypes = createSelector(state, (state) => state.supportedCertificateTypes);
const isFetchingSupportedCertificateTypes = createSelector(state, (state) => state.isFetchingSupportedCertificateTypes);
const revocationAttributes = createSelector(state, (state) => state.revocationAttributes);
const renewAttributes = createSelector(state, (state) => state.renewAttributes);
const identifyAttributes = createSelector(state, (state) => state.identifyAttributes);
const approvals = createSelector(state, (state) => state.approvals);

const importResults = createSelector(state, (state) => state.importResults);
const isImporting = createSelector(state, (state) => state.isImporting);
const isDownloadingKeystore = createSelector(state, (state) => state.isDownloadingKeystore);
const downloadKeystoreSucceeded = createSelector(state, (state) => state.downloadKeystoreSucceeded);
const downloadKeystoreError = createSelector(state, (state) => state.downloadKeystoreError);

const isFetchingApprovals = createSelector(state, (state) => state.isFetchingApprovals);
const isFetchingDetail = createSelector(state, (state) => state.isFetchingDetail);
const isFetchingHistory = createSelector(state, (state) => state.isFetchingHistory);
const isFetchingLocations = createSelector(state, (state) => state.isFetchingLocations);

const isIssuing = createSelector(state, (state) => state.isIssuing);
const issueValidationErrors = createSelector(state, (state) => state.issueValidationErrors);
const issueErrorMessage = createSelector(state, (state) => state.issueErrorMessage);
const issueWarnings = createSelector(state, (state) => state.issueWarnings);
const isRegistering = createSelector(state, (state) => state.isRegistering);
const registerErrorMessage = createSelector(state, (state) => state.registerErrorMessage);
const isRevoking = createSelector(state, (state) => state.isRevoking);
const isRenewing = createSelector(state, (state) => state.isRenewing);
const renewErrorMessage = createSelector(state, (state) => state.renewErrorMessage);
const isRekeying = createSelector(state, (state) => state.isRekeying);
const rekeyErrorMessage = createSelector(state, (state) => state.rekeyErrorMessage);

const isDeleting = createSelector(state, (state) => state.isDeleting);
const isBulkDeleting = createSelector(state, (state) => state.isBulkDeleting);
const isRequestingEarlyRenewal = createSelector(state, (state) => state.isRequestingEarlyRenewal);

const isUpdatingGroup = createSelector(state, (state) => state.isUpdatingGroup);
const isUpdatingRaProfile = createSelector(state, (state) => state.isUpdatingRaProfile);
const isUpdatingOwner = createSelector(state, (state) => state.isUpdatingOwner);
const isUpdatingTrustedStatus = createSelector(state, (state) => state.isUpdatingTrustedStatus);

const isBulkUpdatingGroup = createSelector(state, (state) => state.isBulkUpdatingGroup);
const isBulkUpdatingRaProfile = createSelector(state, (state) => state.isBulkUpdatingRaProfile);
const isBulkUpdatingOwner = createSelector(state, (state) => state.isBulkUpdatingOwner);

const isUploading = createSelector(state, (state) => state.isUploading);

const isFetchingIssuanceAttributes = createSelector(state, (state) => state.isFetchingIssuanceAttributes);
const isFetchingRegisterAttributes = createSelector(state, (state) => state.isFetchingRegisterAttributes);
const isFetchingRevocationAttributes = createSelector(state, (state) => state.isFetchingRevocationAttributes);
const isFetchingRenewAttributes = createSelector(state, (state) => state.isFetchingRenewAttributes);
const isFetchingIdentifyAttributes = createSelector(state, (state) => state.isFetchingIdentifyAttributes);

const isFetchingValidationResult = createSelector(state, (state) => state.isFetchingValidationResult);
const validationResult = createSelector(state, (state) => state.validationResult);

const isFetchingCsrAttributes = createSelector(state, (state) => state.isFetchingCsrAttributes);
const csrAttributesError = createSelector(state, (state) => state.csrAttributesError);
const csrAttributeDescriptors = createSelector(state, (state) => state.csrAttributeDescriptors);

const isFetchingContents = createSelector(state, (state) => state.isFetchingContents);
const isFetchingCertificateChain = createSelector(state, (state) => state.isFetchingCertificateChain);

const isFetchingRelations = createSelector(state, (state) => state.isFetchingRelations);
const isAssociating = createSelector(state, (state) => state.isAssociating);
const isDeassociating = createSelector(state, (state) => state.isDeassociating);

const isFetchingCertificateDownloadContent = createSelector(state, (state) => state.isFetchingCertificateDownloadContent);
const isFetchingCertificateChainDownloadContent = createSelector(state, (state) => state.isFetchingCertificateChainDownloadContent);

const isIncludeArchived = createSelector(state, (state) => state.isIncludeArchived);
const isArchiving = createSelector(state, (state) => state.isArchiving);

const finalizingIssueCertificateUuids = createSelector(state, (state) => state.finalizingIssueCertificateUuids);
const confirmingRevokeCertificateUuids = createSelector(state, (state) => state.confirmingRevokeCertificateUuids);
const cancelingPendingCertificateUuids = createSelector(state, (state) => state.cancelingPendingCertificateUuids);

export const selectors = {
    state,
    deleteErrorMessage,
    certificates,
    listRefreshToken,
    listBackgroundRefreshToken,
    certificateDetail,
    certificateRelations,
    isFetchingRelations,
    isAssociating,
    isDeassociating,
    certificateChainDownloadContent,
    isFetchingCertificateDownloadContent,
    isFetchingCertificateChainDownloadContent,
    certificateDownloadContent,
    importResults,
    isImporting,
    isDownloadingKeystore,
    downloadKeystoreSucceeded,
    downloadKeystoreError,
    certificateHistory,
    certificateLocations,
    issuanceAttributes,
    registerAttributes,
    supportedCertificateTypes,
    isFetchingSupportedCertificateTypes,
    revocationAttributes,
    renewAttributes,
    identifyAttributes,
    approvals,
    isFetchingDetail,
    isFetchingHistory,
    isFetchingLocations,
    isFetchingCertificateChain,
    isIssuing,
    issueValidationErrors,
    issueErrorMessage,
    issueWarnings,
    isRegistering,
    registerErrorMessage,
    isRevoking,
    isRenewing,
    renewErrorMessage,
    isRekeying,
    rekeyErrorMessage,
    isDeleting,
    isBulkDeleting,
    isRequestingEarlyRenewal,
    isUpdatingTrustedStatus,
    isUpdatingGroup,
    isUpdatingRaProfile,
    isUpdatingOwner,
    isBulkUpdatingGroup,
    isBulkUpdatingRaProfile,
    isBulkUpdatingOwner,
    isUploading,
    isFetchingIssuanceAttributes,
    isFetchingRegisterAttributes,
    isFetchingRevocationAttributes,
    isFetchingRenewAttributes,
    isFetchingIdentifyAttributes,
    isFetchingValidationResult,
    validationResult,
    isFetchingCsrAttributes,
    csrAttributesError,
    csrAttributeDescriptors,
    isFetchingContents,
    isFetchingApprovals,
    certificateChain,
    isIncludeArchived,
    isArchiving,
    finalizingIssueCertificateUuids,
    confirmingRevokeCertificateUuids,
    cancelingPendingCertificateUuids,
};

export const actions = slice.actions;

export default slice.reducer;
