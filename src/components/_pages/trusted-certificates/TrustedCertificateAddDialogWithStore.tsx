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
    /** Another write, such as a Re-apply started on the list, is still running. */
    isApplying?: boolean;
    lastResult?: TrustedCertificateBulkResultModel;
    trustActions?: ResourceAction[];
    certificateActions?: ResourceAction[];
    preselect?: string;
    /** Result the "simulate-add-result" button hands to the slice, as the add epic would. */
    simulatedResult?: TrustedCertificateBulkResultModel;
    /** The platform read failed before the dialog opened. */
    platformUnavailable?: boolean;
}>;

const purposeEnum = {
    validation: { code: 'validation', label: 'Validation' },
    platform: { code: 'platform', label: 'Platform' },
};

// A bulk result, a platform read's outcome and a candidate search's answer reach the dialog through the real reducer;
// every other action stays a no-op on the stubbed slice.
const rootReducer = overlaySliceReducer('trustedCertificates', trustedCertificatesReducer, [
    trustedCertificatesActions.addTrustedCertificatesSuccess,
    trustedCertificatesActions.listCandidatesSuccess,
    trustedCertificatesActions.getPlatformTrustSuccess,
    trustedCertificatesActions.getPlatformTrustFailure,
]);

const NONE: never[] = [];

export default function TrustedCertificateAddDialogWithStore({
    platform,
    candidates = NONE,
    candidatesTotal,
    preselectedCandidate,
    isAdding = false,
    isApplying = false,
    lastResult,
    trustActions = NONE,
    certificateActions = NONE,
    preselect,
    simulatedResult,
    platformUnavailable = false,
}: TrustedCertificateAddDialogWithStoreProps) {
    const preloaded = useMemo(
        () => ({
            trustedCertificates: {
                ...testInitialState.trustedCertificates,
                platform,
                platformUnavailable,
                candidates,
                candidatesTotal: candidatesTotal ?? candidates.length,
                preselectedCandidate,
                isAdding,
                isApplying,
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
        [
            platform,
            platformUnavailable,
            candidates,
            candidatesTotal,
            preselectedCandidate,
            isAdding,
            isApplying,
            lastResult,
            trustActions,
            certificateActions,
        ],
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
                {/* The list re-reads the platform after each list call, so a read can fail or answer while the dialog is open. */}
                <button
                    type="button"
                    data-testid="simulate-platform-failure"
                    onClick={() => store.dispatch(trustedCertificatesActions.getPlatformTrustFailure({ error: 'unavailable' }))}
                >
                    platform failure
                </button>
                <button
                    type="button"
                    data-testid="simulate-platform-success"
                    onClick={() => platform && store.dispatch(trustedCertificatesActions.getPlatformTrustSuccess({ platform }))}
                >
                    platform success
                </button>
                {/* The picker searches again after an add, and a certificate the add trusted is no longer among the answers. */}
                <button
                    type="button"
                    data-testid="simulate-empty-search"
                    onClick={() => store.dispatch(trustedCertificatesActions.listCandidatesSuccess({ candidates: [], totalItems: 0 }))}
                >
                    empty search
                </button>
                <div data-testid="closed">{closed}</div>
                <div data-testid="dispatched">{JSON.stringify(dispatched)}</div>
            </MemoryRouter>
        </Provider>
    );
}
