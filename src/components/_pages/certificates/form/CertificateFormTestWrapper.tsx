import { configureStore, type Middleware } from '@reduxjs/toolkit';
import { useMemo, useState } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router';

import certificatesReducer, { actions as certificateActions } from 'ducks/certificates';
import cryptographicOperationsReducer, { actions as cryptographyOperationActions } from 'ducks/cryptographic-operations';
import { testInitialState, type testReducers } from 'ducks/test-reducers';
import type { AttributeDescriptorModel } from 'types/attributes';
import type { CertificateType, InspectionResponseDto } from 'types/openapi';
import { overlaySliceReducer } from 'utils/test-helpers';
import { InspectionOutcomes, profileWith, uploadPreviewReducer } from 'utils/useUploadPreview-harness';

import CertificateForm from './index';

export type CertificateFormTestWrapperProps = Readonly<{
    onCancel?: () => void;
    preloadedState?: Partial<ReturnType<typeof testReducers>>;
    onAction?: (action: { type: string; payload?: unknown }) => void;
    /** The certificate types that the `simulate-types-reload` button answers for RA profile `ra-1`, standing in for the epic. */
    reloadedCertificateTypes?: CertificateType[];
    /** Keeps the types of an RA profile loading from their request until an answer, as they are with no epic to answer. */
    awaitsCertificateTypes?: boolean;
    /** The signature attributes Core offers for each key, by key UUID. */
    signatureAttributesByKey?: Record<string, AttributeDescriptorModel[]>;
    /** What the signed-in user holds. */
    granted?: Parameters<typeof profileWith>;
    /** The answer the "inspection answer" button gives the running inspection. */
    inspection?: InspectionResponseDto;
}>;

/**
 * Playwright CT cannot carry a live Redux store instance created in the test file across the
 * Node/browser boundary — a store built there and passed in as a prop mounts fine (Provider
 * renders), but the first `useSelector` read inside the tree sees an undefined snapshot and
 * throws. Building the store inside the mounted component (as done here) avoids that entirely.
 * See RequestValidationDialogBodyTestWrapper.tsx for the established precedent.
 */
// The certificates slice is a stub here, so the answers to the type lookup run through the real reducer.
const typeLookupAnswers = [
    certificateActions.listSupportedCertificateTypesSuccess,
    certificateActions.listSupportedCertificateTypesFailure,
];
const withTypeLookupAnswers = overlaySliceReducer('certificates', certificatesReducer, typeLookupAnswers, uploadPreviewReducer);
// No epic answers the request here, so it is left out unless the test answers it.
const withTypeLookup = overlaySliceReducer(
    'certificates',
    certificatesReducer,
    [certificateActions.listSupportedCertificateTypes, certificateActions.cancelListSupportedCertificateTypes, ...typeLookupAnswers],
    uploadPreviewReducer,
);

function LocationProbe() {
    const { pathname } = useLocation();
    return (
        <span data-testid="current-location" hidden>
            {pathname}
        </span>
    );
}

// The cryptographic operations slice is a stub too, so a test that answers signature lookups runs them through the real reducer.
const signatureLookupAnswers = [
    cryptographyOperationActions.clearSignatureAttributeDescriptors,
    cryptographyOperationActions.listSignatureAttributeDescriptorsSuccess,
];

export function CertificateFormTestWrapper({
    onCancel,
    preloadedState,
    onAction,
    reloadedCertificateTypes,
    awaitsCertificateTypes,
    signatureAttributesByKey,
    granted = ['createCertificates'],
    inspection,
}: CertificateFormTestWrapperProps) {
    const [profile] = useState(() => profileWith(...granted));
    const store = useMemo(() => {
        const typeLookup = awaitsCertificateTypes ? withTypeLookup : withTypeLookupAnswers;
        const onActionMiddleware: Middleware = (api) => (next) => (action) => {
            onAction?.(action as { type: string; payload?: unknown });
            const result = next(action);
            if (signatureAttributesByKey && cryptographyOperationActions.listSignatureAttributeDescriptors.match(action)) {
                const { uuid, store } = action.payload;
                api.dispatch(
                    cryptographyOperationActions.listSignatureAttributeDescriptorsSuccess({
                        uuid,
                        attributeDescriptors: signatureAttributesByKey[uuid] ?? [],
                        store,
                    }),
                );
            }
            return result;
        };
        return configureStore({
            reducer: signatureAttributesByKey
                ? overlaySliceReducer('cryptographicOperations', cryptographicOperationsReducer, signatureLookupAnswers, typeLookup)
                : typeLookup,
            middleware: (getDefaultMiddleware) => getDefaultMiddleware({ serializableCheck: false }).concat(onActionMiddleware),
            preloadedState: { ...testInitialState, auth: { ...testInitialState.auth, profile }, ...preloadedState },
        });
    }, [preloadedState, onAction, awaitsCertificateTypes, signatureAttributesByKey, profile]);

    return (
        <Provider store={store}>
            <MemoryRouter>
                <CertificateForm onCancel={onCancel} />
                <LocationProbe />
                <InspectionOutcomes inspection={inspection} />
                {reloadedCertificateTypes && (
                    <button
                        type="button"
                        data-testid="simulate-types-reload"
                        onClick={() =>
                            store.dispatch(
                                certificateActions.listSupportedCertificateTypesSuccess({
                                    raProfileUuid: 'ra-1',
                                    certificateTypes: reloadedCertificateTypes,
                                }),
                            )
                        }
                    >
                        types reload
                    </button>
                )}
            </MemoryRouter>
        </Provider>
    );
}

export default CertificateFormTestWrapper;
