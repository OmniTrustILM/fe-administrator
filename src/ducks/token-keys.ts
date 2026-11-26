import type { AppState } from 'ducks';
import { createSelector, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { RequestAttribute, TokenKeyListResponseDto, TokenKeyOnboardingResultDto, TokenKeySelectionDto } from 'types/openapi';

export type State = {
    tokenKeys?: TokenKeyListResponseDto;
    /** Why the last listing of key pairs failed. */
    tokenKeysError?: string;
    tokenKeyOnboardingResults?: TokenKeyOnboardingResultDto[];
    /** Why Core refused the last onboarding as a whole. */
    tokenKeyOnboardingError?: string;

    isListingTokenKeys: boolean;
    isOnboardingTokenKeys: boolean;
};

export const initialState: State = {
    isListingTokenKeys: false,
    isOnboardingTokenKeys: false,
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

        onboardTokenKeys: (
            state,
            action: PayloadAction<{
                tokenInstanceUuid: string;
                tokenProfileUuid: string;
                keys: TokenKeySelectionDto[];
                customAttributes?: RequestAttribute[];
            }>,
        ) => {
            state.isOnboardingTokenKeys = true;
            state.tokenKeyOnboardingResults = undefined;
            state.tokenKeyOnboardingError = undefined;
        },

        onboardTokenKeysSuccess: (state, action: PayloadAction<{ results: TokenKeyOnboardingResultDto[] }>) => {
            if (!state.isOnboardingTokenKeys) return;

            state.isOnboardingTokenKeys = false;
            state.tokenKeyOnboardingResults = action.payload.results;
        },

        onboardTokenKeysFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            if (!state.isOnboardingTokenKeys) return;

            state.isOnboardingTokenKeys = false;
            state.tokenKeyOnboardingError = action.payload.error;
        },

        clearTokenKeys: (state, action: PayloadAction<void>) => {
            state.tokenKeys = undefined;
            state.tokenKeysError = undefined;
            state.isListingTokenKeys = false;
            state.isOnboardingTokenKeys = false;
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
const isOnboardingTokenKeys = createSelector(state, (state: State) => state.isOnboardingTokenKeys);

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
