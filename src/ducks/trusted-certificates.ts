import { createSelector, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AppState } from 'ducks';
import { resetSliceState } from 'ducks/reducerUtils';
import type { CertificateListResponseModel, SearchRequestModel } from 'types/certificate';
import type {
    TrustedCertificateAddRequestModel,
    TrustedCertificateApplyRequestModel,
    TrustedCertificateBulkResultModel,
    TrustedCertificateModel,
    TrustedCertificatePlatformModel,
    TrustedCertificateRemoveRequestModel,
    TrustedCertificateUpdateRequestModel,
} from 'types/trusted-certificates';

/** How many certificates one page of the Add picker's inventory search holds. */
export const TRUST_CANDIDATES_PAGE_SIZE = 20;

export type State = {
    trustedCertificates: TrustedCertificateModel[];
    platform?: TrustedCertificatePlatformModel;
    platformUnavailable: boolean;
    /** One page of the candidate search. */
    candidates: CertificateListResponseModel[];
    /** How many certificates the candidate search matched, across all its pages. */
    candidatesTotal: number;
    /** The certificate the detail page asked to trust, read on its own since the candidate search may not list it. */
    preselectedCandidate?: CertificateListResponseModel;
    lastResult?: TrustedCertificateBulkResultModel;
    /** Bumped by Add, Update and Remove: the list and the picker list again, and the list's selection clears. */
    listRefreshToken: number;
    /** Bumped by a Re-apply, which acts on one row's link: the list lists again and keeps its selection. */
    listBackgroundRefreshToken: number;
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
    candidatesTotal: 0,
    listRefreshToken: 0,
    listBackgroundRefreshToken: 0,
    isFetchingCandidates: false,
    isAdding: false,
    isUpdating: false,
    isRemoving: false,
    isApplying: false,
};

type Failure = PayloadAction<{ error: string | undefined }>;
type BulkSuccess = PayloadAction<{ result: TrustedCertificateBulkResultModel }>;

// Add, Update and Remove act on the selection, so the list they ask for clears it; Re-apply acts on one row's link.
const storeBulkResult = (state: State, result: TrustedCertificateBulkResultModel, clearsSelection = true) => {
    state.lastResult = result;
    if (clearsSelection) {
        state.listRefreshToken += 1;
    } else {
        state.listBackgroundRefreshToken += 1;
    }
};

export const slice = createSlice({
    name: 'trustedCertificates',
    initialState,

    reducers: {
        resetState: (state, _action: PayloadAction<void>) => {
            // The tokens only count up: set back, they would read to the list as a new write and list a second time. A
            // write's request keeps running when the page is left, so its flag stays and no second write starts beside it.
            const { listRefreshToken, listBackgroundRefreshToken, isAdding, isUpdating, isRemoving, isApplying } = state;
            resetSliceState(state, initialState);
            Object.assign(state, { listRefreshToken, listBackgroundRefreshToken, isAdding, isUpdating, isRemoving, isApplying });
        },

        // The list's loading state is the paging slice's.
        listTrustedCertificates: (_state, _action: PayloadAction<SearchRequestModel>) => undefined,

        listTrustedCertificatesSuccess: (state, action: PayloadAction<{ trustedCertificates: TrustedCertificateModel[] }>) => {
            state.trustedCertificates = action.payload.trustedCertificates;
        },

        listTrustedCertificatesFailure: (_state, _action: Failure) => undefined,

        getPlatformTrust: (_state, _action: PayloadAction<void>) => undefined,

        getPlatformTrustSuccess: (state, action: PayloadAction<{ platform: TrustedCertificatePlatformModel }>) => {
            state.platform = action.payload.platform;
            state.platformUnavailable = false;
        },

        getPlatformTrustFailure: (state, _action: Failure) => {
            state.platform = undefined;
            state.platformUnavailable = true;
        },

        listCandidates: (state, _action: PayloadAction<{ search: string; pageNumber: number }>) => {
            state.isFetchingCandidates = true;
        },

        listCandidatesSuccess: (state, action: PayloadAction<{ candidates: CertificateListResponseModel[]; totalItems: number }>) => {
            state.candidates = action.payload.candidates;
            state.candidatesTotal = action.payload.totalItems;
            state.isFetchingCandidates = false;
        },

        // Rows of the search before would read as the answer to the one that failed.
        listCandidatesFailure: (state, _action: Failure) => {
            state.isFetchingCandidates = false;
            state.candidates = [];
            state.candidatesTotal = 0;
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

        /** Sends the requests one after the other and reports their results as one. */
        updateTrustedCertificates: (state, _action: PayloadAction<{ requests: TrustedCertificateUpdateRequestModel[] }>) => {
            state.isUpdating = true;
        },

        updateTrustedCertificatesSuccess: (state, action: BulkSuccess) => {
            storeBulkResult(state, action.payload.result);
            state.isUpdating = false;
        },

        // A split update may have applied its first request before a later one failed, so the list is read again.
        updateTrustedCertificatesFailure: (state, _action: Failure) => {
            state.isUpdating = false;
            state.listBackgroundRefreshToken += 1;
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
const candidatesTotal = createSelector(state, (state) => state.candidatesTotal);
const preselectedCandidate = createSelector(state, (state) => state.preselectedCandidate);
const lastResult = createSelector(state, (state) => state.lastResult);
const listRefreshToken = createSelector(state, (state) => state.listRefreshToken);
const listBackgroundRefreshToken = createSelector(state, (state) => state.listBackgroundRefreshToken);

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
    candidatesTotal,
    preselectedCandidate,
    lastResult,
    listRefreshToken,
    listBackgroundRefreshToken,
    isFetchingCandidates,
    isAdding,
    isUpdating,
    isRemoving,
    isApplying,
};

export const actions = slice.actions;

export default slice.reducer;
