import { createSelector, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AppState } from 'ducks';
import { resetSliceState } from 'ducks/reducerUtils';
import type { AttributeDescriptorModel } from 'types/attributes';
import type {
    CryptographicKeyRandomDataRequestModel,
    CryptographicKeyRandomDataResponseModel,
    CryptographicKeySignDataRequestModel,
    CryptographicKeySignResponseModel,
    CryptographicKeyVerifyDataRequestModel,
    CryptographicKeyVerifyResponseModel,
} from 'types/cryptographic-operations';
import { downloadFile } from 'utils/download';
import { type SignatureAttributeFields, toSignatureAttributeFields } from 'utils/attributes/signatureAlgorithm';

export type State = {
    signatureAttributeDescriptors?: AttributeDescriptorModel[];
    altSignatureAttributeDescriptors?: AttributeDescriptorModel[];
    randomDataAttributeDescriptors?: AttributeDescriptorModel[];

    isEncrypting: boolean;
    isDecrypting: boolean;
    isSigning: boolean;
    isVerifying: boolean;
    isGeneratingRandomData: boolean;

    isFetchingSignatureAttributes: boolean;
    isFetchingRandomDataAttributes: boolean;
    signatureAttributesLoaded: boolean;
};

export const initialState: State = {
    signatureAttributeDescriptors: [],
    altSignatureAttributeDescriptors: [],
    randomDataAttributeDescriptors: [],

    isEncrypting: false,
    isDecrypting: false,
    isSigning: false,
    isVerifying: false,
    isGeneratingRandomData: false,

    isFetchingSignatureAttributes: false,
    isFetchingRandomDataAttributes: false,
    signatureAttributesLoaded: false,
};

export const slice = createSlice({
    name: 'cryptographicOperations',

    initialState,

    reducers: {
        resetState: (state, action: PayloadAction<void>) => {
            resetSliceState(state, initialState);
        },

        clearSignatureAttributeDescriptors: (state, action: PayloadAction<'alt' | 'normal' | undefined>) => {
            if (action.payload === 'alt') {
                state.altSignatureAttributeDescriptors = [];
            } else {
                state.signatureAttributeDescriptors = [];
            }
        },

        clearRandomDataAttributeDescriptors: (state, action: PayloadAction<void>) => {
            state.randomDataAttributeDescriptors = [];
        },

        listSignatureAttributeDescriptors: (
            state,
            action: PayloadAction<{
                tokenInstanceUuid: string;
                tokenProfileUuid: string;
                uuid: string;
                keyItemUuid: string;
                operation: 'sign' | 'verify';
                store?: 'alt' | 'normal';
            }>,
        ) => {
            state.isFetchingSignatureAttributes = true;
            if (action.payload.store !== 'alt') {
                state.signatureAttributesLoaded = false;
            }
        },

        listSignatureAttributeDescriptorsSuccess: (
            state,
            action: PayloadAction<{ uuid: string; attributeDescriptors: AttributeDescriptorModel[]; store?: 'alt' | 'normal' }>,
        ) => {
            state.isFetchingSignatureAttributes = false;
            if (action.payload.store === 'alt') {
                state.altSignatureAttributeDescriptors = action.payload.attributeDescriptors;
            } else {
                state.signatureAttributeDescriptors = action.payload.attributeDescriptors;
                state.signatureAttributesLoaded = true;
            }
        },

        listSignatureAttributesFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingSignatureAttributes = false;
        },

        listRandomAttributeDescriptors: (state, action: PayloadAction<{ tokenInstanceUuid: string }>) => {
            state.isFetchingRandomDataAttributes = true;
        },

        listRandomAttributeDescriptorsSuccess: (
            state,
            action: PayloadAction<{ uuid: string; attributeDescriptors: AttributeDescriptorModel[] }>,
        ) => {
            state.isFetchingRandomDataAttributes = false;

            state.randomDataAttributeDescriptors = action.payload.attributeDescriptors;
        },

        listRandomAttributesFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isFetchingRandomDataAttributes = false;
        },

        signData: (
            state,
            action: PayloadAction<{
                tokenInstanceUuid: string;
                tokenProfileUuid: string;
                uuid: string;
                keyItemUuid: string;
                request: CryptographicKeySignDataRequestModel;
            }>,
        ) => {
            state.isSigning = true;
        },

        signDataSuccess: (state, action: PayloadAction<{ uuid: string; signature: CryptographicKeySignResponseModel }>) => {
            state.isSigning = false;
            downloadFile(atob(action.payload.signature?.signatures[0]?.data), 'signature.sign', 'application/octet-stream');
        },

        signDataFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isSigning = false;
        },

        verifyData: (
            state,
            action: PayloadAction<{
                tokenInstanceUuid: string;
                tokenProfileUuid: string;
                uuid: string;
                keyItemUuid: string;
                request: CryptographicKeyVerifyDataRequestModel;
            }>,
        ) => {
            state.isVerifying = true;
        },

        verifyDataSuccess: (state, action: PayloadAction<{ uuid: string; signature: CryptographicKeyVerifyResponseModel }>) => {
            state.isVerifying = false;
            downloadFile(JSON.stringify(action.payload.signature), 'verification-result.json');
        },

        verifyDataFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isVerifying = false;
        },

        generateRandomData: (
            state,
            action: PayloadAction<{ tokenInstanceUuid: string; request: CryptographicKeyRandomDataRequestModel }>,
        ) => {
            state.isGeneratingRandomData = true;
        },

        generateRandomDataSuccess: (
            state,
            action: PayloadAction<{ uuid: string; randomData: CryptographicKeyRandomDataResponseModel }>,
        ) => {
            state.isGeneratingRandomData = false;
            downloadFile(atob(action.payload.randomData.data), 'generated-random-data');
        },

        generateRandomDataFailure: (state, action: PayloadAction<{ error: string | undefined }>) => {
            state.isGeneratingRandomData = false;
        },
    },
});

const state = (reduxStore: AppState): State => reduxStore?.[slice.name];

const offeredSignatureAttributeDescriptors = createSelector(state, (state: State) => state.signatureAttributeDescriptors);
const offeredAltSignatureAttributeDescriptors = createSelector(state, (state: State) => state.altSignatureAttributeDescriptors);
const unloadedSignatureAttributes: SignatureAttributeFields = { descriptors: undefined, fixed: [] };
const signatureAttributeFieldsOf = (offered: AttributeDescriptorModel[] | undefined): SignatureAttributeFields =>
    offered ? toSignatureAttributeFields(offered) : unloadedSignatureAttributes;
const signatureAttributeFields = createSelector(offeredSignatureAttributeDescriptors, signatureAttributeFieldsOf);
const altSignatureAttributeFields = createSelector(offeredAltSignatureAttributeDescriptors, signatureAttributeFieldsOf);
const signatureAttributeDescriptors = createSelector(signatureAttributeFields, (fields) => fields.descriptors);
const altSignatureAttributeDescriptors = createSelector(altSignatureAttributeFields, (fields) => fields.descriptors);
const randomDataAttributeDescriptors = createSelector(state, (state: State) => state.randomDataAttributeDescriptors);

const isSigning = createSelector(state, (state: State) => state.isSigning);
const isVerifying = createSelector(state, (state: State) => state.isVerifying);
const isGeneratingRandomData = createSelector(state, (state: State) => state.isGeneratingRandomData);
const isEncrypting = createSelector(state, (state: State) => state.isEncrypting);
const isDecrypting = createSelector(state, (state: State) => state.isDecrypting);

const isFetchingSignatureAttributes = createSelector(state, (state: State) => state.isFetchingSignatureAttributes);
const isFetchingRandomDataAttributes = createSelector(state, (state: State) => state.isFetchingRandomDataAttributes);
const signatureAttributesLoaded = createSelector(state, (state: State) => state.signatureAttributesLoaded);

export const selectors = {
    state,

    signatureAttributeDescriptors,
    altSignatureAttributeDescriptors,
    signatureAttributeFields,
    altSignatureAttributeFields,
    randomDataAttributeDescriptors,

    isSigning,
    isVerifying,
    isGeneratingRandomData,
    isEncrypting,
    isDecrypting,

    isFetchingSignatureAttributes,
    isFetchingRandomDataAttributes,
    signatureAttributesLoaded,
};

export const actions = slice.actions;

export default slice.reducer;
