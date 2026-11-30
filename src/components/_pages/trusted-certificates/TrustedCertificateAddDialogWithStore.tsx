import { useMemo, useState } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';

import trustedCertificatesReducer, { actions as trustedCertificatesActions } from 'ducks/trusted-certificates';
import { testInitialState } from 'ducks/test-reducers';
import type { CertificateListResponseModel } from 'types/certificate';
import { PlatformEnum, Resource, type ResourceAction } from 'types/openapi';
import type { TrustedCertificateBulkResultModel, TrustedCertificatePlatformModel } from 'types/trusted-certificates';
import { overlaySliceReducer, useRecordingStore } from 'utils/test-helpers';

import TrustedCertificateAddDialog from './TrustedCertificateAddDialog';

export type TrustedCertificateAddDialogWithStoreProps = Readonly<{
    platform?: TrustedCertificatePlatformModel;
    candidates?: CertificateListResponseModel[];
    /** How many candidates the search matched, across every page; the candidates passed by default. */
    candidatesTotal?: number;
    preselectedCandidate?: CertificateListResponseModel;
    isAdding?: boolean;
    lastResult?: TrustedCertificateBulkResultModel;
    trustActions?: ResourceAction[];
    certificateActions?: ResourceAction[];
    preselect?: string;
    /** Result the "simulate-add-result" button hands to the slice, as the add epic would. */
    simulatedResult?: TrustedCertificateBulkResultModel;
}>;

const purposeEnum = {
    validation: { code: 'validation', label: 'Validation' },
    platform: { code: 'platform', label: 'Platform' },
};

// A bulk result reaches the dialog through the real reducer; every other action stays a no-op on the stubbed slice.
const rootReducer = overlaySliceReducer('trustedCertificates', trustedCertificatesReducer, [
    trustedCertificatesActions.addTrustedCertificatesSuccess,
]);

const NONE: never[] = [];

export default function TrustedCertificateAddDialogWithStore({
    platform,
    candidates = NONE,
    candidatesTotal,
    preselectedCandidate,
    isAdding = false,
    lastResult,
    trustActions = NONE,
    certificateActions = NONE,
    preselect,
    simulatedResult,
}: TrustedCertificateAddDialogWithStoreProps) {
    const preloaded = useMemo(
        () => ({
            trustedCertificates: {
                ...testInitialState.trustedCertificates,
                platform,
                candidates,
                candidatesTotal: candidatesTotal ?? candidates.length,
                preselectedCandidate,
                isAdding,
                lastResult,
            },
            enums: { platformEnums: { [PlatformEnum.TrustedCertificatePurpose]: purposeEnum } },
            auth: {
                ...testInitialState.auth,
                profile: {
                    username: 'user',
                    permissions: {
                        allowedListings: [Resource.TrustedCertificates],
                        allowedActions: [
                            { resource: Resource.TrustedCertificates, actions: trustActions },
                            { resource: Resource.Certificates, actions: certificateActions },
                        ],
                    },
                },
            },
        }),
        [platform, candidates, candidatesTotal, preselectedCandidate, isAdding, lastResult, trustActions, certificateActions],
    );
    const { store, dispatched } = useRecordingStore(preloaded as never, 'trustedCertificates/', rootReducer);
    const [closed, setClosed] = useState(0);

    return (
        <Provider store={store}>
            <MemoryRouter>
                <TrustedCertificateAddDialog isOpen={closed === 0} onClose={() => setClosed((count) => count + 1)} preselect={preselect} />
                <button
                    type="button"
                    data-testid="simulate-add-result"
                    onClick={() =>
                        simulatedResult &&
                        store.dispatch(trustedCertificatesActions.addTrustedCertificatesSuccess({ result: simulatedResult }))
                    }
                >
                    add result
                </button>
                <div data-testid="closed">{closed}</div>
                <div data-testid="dispatched">{JSON.stringify(dispatched)}</div>
            </MemoryRouter>
        </Provider>
    );
}
