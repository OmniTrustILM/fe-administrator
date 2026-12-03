import type { AppState } from 'ducks';
import { createSelector, createSlice, nanoid, type PayloadAction } from '@reduxjs/toolkit';
import type { RequestAttribute, TokenKeyListResponseDto, TokenKeyOnboardingResultDto, TokenKeySelectionDto } from 'types/openapi';
import type { CaptionsByHandle } from './transform/token-keys';

export type State = {
    tokenKeys?: TokenKeyListResponseDto;
    /** Why the last listing of key pairs failed. */
    tokenKeysError?: string;
    tokenKeyOnboardingResults?: TokenKeyOnboardingResultDto[];
    /** Why Core refused the last onboarding as a whole. */
    tokenKeyOnboardingError?: string;

    isListingTokenKeys: boolean;
    /** The onboarding the wizard waits for. Any other onboarding reports its outcome in an alert. */
    onboardingRequestId?: string;
};

export const initialState: State = {
    isListingTokenKeys: false,
};

export type OnboardTokenKeysRequest = {
    tokenInstanceUuid: string;
    tokenProfileUuid: string;
    keys: TokenKeySelectionDto[];
    /** The captions an alert names refused keys by, once the wizard has stopped waiting. */
    captions: CaptionsByHandle;
    customAttributes?: RequestAttribute[];
};

export const slice = createSlice({
    name: 'tokenKeys',

    initialState,

    reducers: {
        listTokenKeys: (
            state,
            action: PayloadAction<{ tokenInstanceUuid: string; tokenProfileUuid: string; pageNumber: number; itemsPerPage: number }>,
        ) => {
            state.isListingTokenKeys = true;
            state.tokenKeysError = undefined;
        },

        listTokenKeysSuccess: (state, action: PayloadAction<{ tokenKeys: TokenKeyListResponseDto }>) => {
            if (!state.isListingTokenKeys) return;

            state.isListingTokenKeys = false;
            state.tokenKeys = action.payload.tokenKeys;
        },

        listTokenKeysFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            if (!state.isListingTokenKeys) return;

            state.isListingTokenKeys = false;
            state.tokenKeys = undefined;
            state.tokenKeysError = action.payload.error;
        },

        onboardTokenKeys: {
            reducer: (state, action: PayloadAction<OnboardTokenKeysRequest, string, { requestId: string }>) => {
                state.onboardingRequestId = action.meta.requestId;
                state.tokenKeyOnboardingResults = undefined;
                state.tokenKeyOnboardingError = undefined;
            },
            prepare: (request: OnboardTokenKeysRequest) => ({ payload: request, meta: { requestId: nanoid() } }),
        },

        onboardTokenKeysSuccess: (state, action: PayloadAction<{ requestId: string; results: TokenKeyOnboardingResultDto[] }>) => {
            if (action.payload.requestId !== state.onboardingRequestId) return;

            state.onboardingRequestId = undefined;
            state.tokenKeyOnboardingResults = action.payload.results;
        },

        onboardTokenKeysFailure: (state, action: PayloadAction<{ requestId: string; error: string | undefined }>) => {
            if (action.payload.requestId !== state.onboardingRequestId) return;

            state.onboardingRequestId = undefined;
            state.tokenKeyOnboardingError = action.payload.error;
        },

        clearTokenKeys: (state, action: PayloadAction<void>) => {
            state.tokenKeys = undefined;
            state.tokenKeysError = undefined;
            state.isListingTokenKeys = false;
            state.onboardingRequestId = undefined;
            state.tokenKeyOnboardingResults = undefined;
            state.tokenKeyOnboardingError = undefined;
        },
    },
});

const state = (reduxStore: AppState): State => reduxStore?.[slice.name];

const tokenKeys = createSelector(state, (state: State) => state.tokenKeys);
const tokenKeysError = createSelector(state, (state: State) => state.tokenKeysError);
const tokenKeyOnboardingResults = createSelector(state, (state: State) => state.tokenKeyOnboardingResults);
const tokenKeyOnboardingError = createSelector(state, (state: State) => state.tokenKeyOnboardingError);
const isListingTokenKeys = createSelector(state, (state: State) => state.isListingTokenKeys);
const isOnboardingTokenKeys = createSelector(state, (state: State) => state.onboardingRequestId !== undefined);

export const selectors = {
    state,

    tokenKeys,
    tokenKeysError,
    tokenKeyOnboardingResults,
    tokenKeyOnboardingError,
    isListingTokenKeys,
    isOnboardingTokenKeys,
};

export const actions = slice.actions;

export default slice.reducer;
