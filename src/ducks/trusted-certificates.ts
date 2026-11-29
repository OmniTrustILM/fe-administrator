import { createSelector, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AppState } from 'ducks';
import { resetSliceState } from 'ducks/reducerUtils';
import type { CertificateListResponseModel } from 'types/certificate';
import type {
    TrustedCertificateAddRequestModel,
    TrustedCertificateApplyRequestModel,
    TrustedCertificateBulkResultModel,
    TrustedCertificateModel,
    TrustedCertificatePlatformModel,
    TrustedCertificateRemoveRequestModel,
    TrustedCertificateUpdateRequestModel,
} from 'types/trusted-certificates';

export type State = {
    trustedCertificates: TrustedCertificateModel[];
    platform?: TrustedCertificatePlatformModel;
    platformUnavailable: boolean;
    candidates: CertificateListResponseModel[];
    /** More certificates matched the search than one page holds. */
    candidatesTruncated: boolean;
    /** The certificate the detail page asked to trust, read on its own since the candidate search may not list it. */
    preselectedCandidate?: CertificateListResponseModel;
    checkedRows: string[];
    lastResult?: TrustedCertificateBulkResultModel;
    isFetchingList: boolean;
    isFetchingPlatform: boolean;
    isFetchingCandidates: boolean;
    isAdding: boolean;
    isUpdating: boolean;
    isRemoving: boolean;
    isApplying: boolean;
};

export const initialState: State = {
    trustedCertificates: [],
    platformUnavailable: false,
    candidates: [],
    candidatesTruncated: false,
    checkedRows: [],
    isFetchingList: false,
    isFetchingPlatform: false,
    isFetchingCandidates: false,
    isAdding: false,
    isUpdating: false,
    isRemoving: false,
    isApplying: false,
};

type Failure = PayloadAction<{ error: string | undefined }>;
type BulkSuccess = PayloadAction<{ result: TrustedCertificateBulkResultModel }>;

// Add, Update and Remove act on the selection, so their result clears it; Re-apply acts on one row's link.
const storeBulkResult = (state: State, result: TrustedCertificateBulkResultModel, clearsSelection = true) => {
    state.lastResult = result;
    if (clearsSelection) state.checkedRows = [];
};

export const slice = createSlice({
    name: 'trustedCertificates',
    initialState,

    reducers: {
        resetState: (state, _action: PayloadAction<void>) => {
            resetSliceState(state, initialState);
        },

        setCheckedRows: (state, action: PayloadAction<{ checkedRows: string[] }>) => {
            state.checkedRows = action.payload.checkedRows;
        },

        listTrustedCertificates: (state, _action: PayloadAction<void>) => {
            state.isFetchingList = true;
        },

        listTrustedCertificatesSuccess: (state, action: PayloadAction<{ trustedCertificates: TrustedCertificateModel[] }>) => {
            state.trustedCertificates = action.payload.trustedCertificates;
            const listed = new Set(action.payload.trustedCertificates.map((trustedCertificate) => trustedCertificate.uuid));
            state.checkedRows = state.checkedRows.filter((uuid) => listed.has(uuid));
            state.isFetchingList = false;
        },

        listTrustedCertificatesFailure: (state, _action: Failure) => {
            state.isFetchingList = false;
        },

        getPlatformTrust: (state, _action: PayloadAction<void>) => {
            state.isFetchingPlatform = true;
        },

        getPlatformTrustSuccess: (state, action: PayloadAction<{ platform: TrustedCertificatePlatformModel }>) => {
            state.platform = action.payload.platform;
            state.platformUnavailable = false;
            state.isFetchingPlatform = false;
        },

        getPlatformTrustFailure: (state, _action: Failure) => {
            state.platform = undefined;
            state.platformUnavailable = true;
            state.isFetchingPlatform = false;
        },

        listCandidates: (state, _action: PayloadAction<{ search: string }>) => {
            state.isFetchingCandidates = true;
        },

        listCandidatesSuccess: (state, action: PayloadAction<{ candidates: CertificateListResponseModel[]; truncated: boolean }>) => {
            state.candidates = action.payload.candidates;
            state.candidatesTruncated = action.payload.truncated;
            state.isFetchingCandidates = false;
        },

        listCandidatesFailure: (state, _action: Failure) => {
            state.isFetchingCandidates = false;
        },

        getPreselectedCandidate: (state, _action: PayloadAction<{ uuid: string }>) => {
            state.preselectedCandidate = undefined;
        },

        getPreselectedCandidateSuccess: (state, action: PayloadAction<{ candidate: CertificateListResponseModel }>) => {
            state.preselectedCandidate = action.payload.candidate;
        },

        getPreselectedCandidateFailure: (state, _action: Failure) => {
            state.preselectedCandidate = undefined;
        },

        addTrustedCertificates: (state, _action: PayloadAction<{ request: TrustedCertificateAddRequestModel }>) => {
            state.isAdding = true;
        },

        addTrustedCertificatesSuccess: (state, action: BulkSuccess) => {
            storeBulkResult(state, action.payload.result);
            state.isAdding = false;
        },

        addTrustedCertificatesFailure: (state, _action: Failure) => {
            state.isAdding = false;
        },

        updateTrustedCertificates: (state, _action: PayloadAction<{ request: TrustedCertificateUpdateRequestModel }>) => {
            state.isUpdating = true;
        },

        updateTrustedCertificatesSuccess: (state, action: BulkSuccess) => {
            storeBulkResult(state, action.payload.result);
            state.isUpdating = false;
        },

        updateTrustedCertificatesFailure: (state, _action: Failure) => {
            state.isUpdating = false;
        },

        removeTrustedCertificates: (state, _action: PayloadAction<{ request: TrustedCertificateRemoveRequestModel }>) => {
            state.isRemoving = true;
        },

        removeTrustedCertificatesSuccess: (state, action: BulkSuccess) => {
            storeBulkResult(state, action.payload.result);
            state.isRemoving = false;
        },

        removeTrustedCertificatesFailure: (state, _action: Failure) => {
            state.isRemoving = false;
        },

        applyTrustedCertificates: (state, _action: PayloadAction<{ request: TrustedCertificateApplyRequestModel }>) => {
            state.isApplying = true;
        },

        applyTrustedCertificatesSuccess: (state, action: BulkSuccess) => {
            storeBulkResult(state, action.payload.result, false);
            state.isApplying = false;
        },

        applyTrustedCertificatesFailure: (state, _action: Failure) => {
            state.isApplying = false;
        },

        clearLastResult: (state, _action: PayloadAction<void>) => {
            state.lastResult = undefined;
        },
    },
});

const state = (reduxStore: AppState): State => reduxStore?.[slice.name];

const trustedCertificates = createSelector(state, (state) => state.trustedCertificates);
const platform = createSelector(state, (state) => state.platform);
const platformUnavailable = createSelector(state, (state) => state.platformUnavailable);
const candidates = createSelector(state, (state) => state.candidates);
const candidatesTruncated = createSelector(state, (state) => state.candidatesTruncated);
const preselectedCandidate = createSelector(state, (state) => state.preselectedCandidate);
const checkedRows = createSelector(state, (state) => state.checkedRows);
const lastResult = createSelector(state, (state) => state.lastResult);

const isFetchingList = createSelector(state, (state) => state.isFetchingList);
const isFetchingPlatform = createSelector(state, (state) => state.isFetchingPlatform);
const isFetchingCandidates = createSelector(state, (state) => state.isFetchingCandidates);
const isAdding = createSelector(state, (state) => state.isAdding);
const isUpdating = createSelector(state, (state) => state.isUpdating);
const isRemoving = createSelector(state, (state) => state.isRemoving);
const isApplying = createSelector(state, (state) => state.isApplying);

export const selectors = {
    state,
    trustedCertificates,
    platform,
    platformUnavailable,
    candidates,
    candidatesTruncated,
    preselectedCandidate,
    checkedRows,
    lastResult,
    isFetchingList,
    isFetchingPlatform,
    isFetchingCandidates,
    isAdding,
    isUpdating,
    isRemoving,
    isApplying,
};

export const actions = slice.actions;

export default slice.reducer;
