import { createSelector, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AppState } from 'ducks';
import { resetSliceState } from 'ducks/reducerUtils';
import {
    type SignDocumentItem,
    type SignDocumentRequestBody,
    type SignDocumentResult,
    type SigningProfileListDto,
    SigningProtocol,
} from 'types/openapi';
import type { Refusal } from 'utils/refusal';

/** How a signing request ended. A request that Core did not answer may still have signed, so its outcome is unknown. */
export type SignDocumentOutcome =
    | { kind: 'signed'; result: SignDocumentResult }
    | { kind: 'failed'; status: number; refusal: Refusal }
    | { kind: 'unknown'; refusal?: Refusal };

const firstServerError = 500;

/** Tells whether the request was refused before anything was signed, so its outcome is a failure rather than unknown. */
export const isRefusal = (status: number) => status < firstServerError;

/** A signing request for one document, so its outcome is the one result Core returns. */
export type SingleDocumentRequest = Omit<SignDocumentRequestBody, 'items'> & { items: [SignDocumentItem] };

/** Tells whether a profile is enabled and has the ILM Native API active; a content-signing profile then signs documents. */
export function isEnabledWithIlmNative(
    profile: Pick<SigningProfileListDto, 'enabled'> & { enabledProtocols?: SigningProtocol[] },
): boolean {
    return profile.enabled && (profile.enabledProtocols?.includes(SigningProtocol.IlmNative) ?? false);
}

export type State = {
    signableProfiles: SigningProfileListDto[];
    failedSignableProfilesFetch?: { reason?: string };
    signDocumentOutcome?: SignDocumentOutcome;

    isFetchingSignableProfiles: boolean;
    isSigningDocument: boolean;
};

export const initialState: State = {
    signableProfiles: [],

    isFetchingSignableProfiles: false,
    isSigningDocument: false,
};

export const slice = createSlice({
    name: 'nativeSigning',

    initialState,

    reducers: {
        resetState: (state) => {
            resetSliceState(state, initialState);
        },

        /** Lists the enabled content-signing profiles that have the ILM Native API active. */
        listSignableProfiles: (state) => {
            state.isFetchingSignableProfiles = true;
            state.failedSignableProfilesFetch = undefined;
        },

        listSignableProfilesSuccess: (state, action: PayloadAction<{ signingProfiles: SigningProfileListDto[] }>) => {
            state.isFetchingSignableProfiles = false;
            state.signableProfiles = action.payload.signingProfiles;
        },

        listSignableProfilesFailure: (state, action: PayloadAction<{ reason?: string }>) => {
            state.isFetchingSignableProfiles = false;
            state.signableProfiles = [];
            state.failedSignableProfilesFetch = action.payload;
        },

        signDocument: (state, action: PayloadAction<{ signingProfileUuid: string; request: SingleDocumentRequest }>) => {
            state.isSigningDocument = true;
            state.signDocumentOutcome = undefined;
        },

        signDocumentSuccess: (state, action: PayloadAction<{ result: SignDocumentResult }>) => {
            state.isSigningDocument = false;
            state.signDocumentOutcome = { kind: 'signed', result: action.payload.result };
        },

        signDocumentFailure: (state, action: PayloadAction<{ outcome: Exclude<SignDocumentOutcome, { kind: 'signed' }> }>) => {
            state.isSigningDocument = false;
            state.signDocumentOutcome = action.payload.outcome;
        },

        /** A request still in flight is abandoned. Its outcome is unknown, because Core may still sign it. */
        clearSignDocumentOutcome: (state) => {
            state.signDocumentOutcome = state.isSigningDocument ? { kind: 'unknown' } : undefined;
            state.isSigningDocument = false;
        },
    },
});

const featureSelector = (reduxStore: AppState): State => reduxStore.nativeSigning;

const signableProfiles = createSelector(featureSelector, (state) => state.signableProfiles);
const failedSignableProfilesFetch = createSelector(featureSelector, (state) => state.failedSignableProfilesFetch);
const isFetchingSignableProfiles = createSelector(featureSelector, (state) => state.isFetchingSignableProfiles);
const signDocumentOutcome = createSelector(featureSelector, (state) => state.signDocumentOutcome);
const isSigningDocument = createSelector(featureSelector, (state) => state.isSigningDocument);

export const selectors = {
    signableProfiles,
    failedSignableProfilesFetch,
    isFetchingSignableProfiles,
    signDocumentOutcome,
    isSigningDocument,
};

export const { actions } = slice;
export default slice.reducer;
