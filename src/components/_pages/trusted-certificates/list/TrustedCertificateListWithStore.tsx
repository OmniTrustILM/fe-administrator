import { useMemo } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';

import trustedCertificatesReducer, { actions as trustedCertificatesActions } from 'ducks/trusted-certificates';
import { testInitialState } from 'ducks/test-reducers';
import type { CertificateListResponseModel } from 'types/certificate';
import { PlatformEnum, Resource, type ResourceAction } from 'types/openapi';
import type {
    TrustedCertificateBulkResultModel,
    TrustedCertificateModel,
    TrustedCertificatePlatformModel,
} from 'types/trusted-certificates';
import { overlaySliceReducer, useRecordingStore } from 'utils/test-helpers';

import { TrustedCertificatesList } from './TrustedCertificateList';

export type TrustedCertificateListWithStoreProps = Readonly<{
    platform?: TrustedCertificatePlatformModel;
    platformUnavailable?: boolean;
    rows?: TrustedCertificateModel[];
    candidates?: CertificateListResponseModel[];
    lastResult?: TrustedCertificateBulkResultModel;
    isApplying?: boolean;
    trustActions?: ResourceAction[];
    initialRoute?: string;
}>;

const NONE: never[] = [];

const platformEnums = {
    [PlatformEnum.TrustedCertificatePurpose]: {
        validation: { code: 'validation', label: 'Validation' },
        platform: { code: 'platform', label: 'Platform' },
    },
    [PlatformEnum.TrustedCertificatePlatformState]: {
        pending: { code: 'pending', label: 'Pending' },
        applying: { code: 'applying', label: 'Applying' },
        applied: { code: 'applied', label: 'Applied' },
        failed: { code: 'failed', label: 'Failed' },
        removing: { code: 'removing', label: 'Removing' },
        removalFailed: { code: 'removalFailed', label: 'Removal failed' },
        missing: { code: 'missing', label: 'Missing on platform' },
        unknown: { code: 'unknown', label: 'Unknown' },
    },
};

// The selection runs through the real reducer so ticking rows enables the buttons; every other action stays a no-op.
const rootReducer = overlaySliceReducer('trustedCertificates', trustedCertificatesReducer, [trustedCertificatesActions.setCheckedRows]);

export default function TrustedCertificateListWithStore({
    platform,
    platformUnavailable = false,
    rows = NONE,
    candidates = NONE,
    lastResult,
    isApplying = false,
    trustActions = NONE,
    initialRoute = '/trustedcertificates',
}: TrustedCertificateListWithStoreProps) {
    const preloaded = useMemo(
        () => ({
            trustedCertificates: {
                ...testInitialState.trustedCertificates,
                platform,
                platformUnavailable,
                trustedCertificates: rows,
                candidates,
                lastResult,
                isApplying,
            },
            enums: { platformEnums },
            auth: {
                ...testInitialState.auth,
                profile: {
                    username: 'user',
                    permissions: {
                        allowedListings: [Resource.TrustedCertificates],
                        allowedActions: [{ resource: Resource.TrustedCertificates, actions: trustActions }],
                    },
                },
            },
        }),
        [platform, platformUnavailable, rows, candidates, lastResult, isApplying, trustActions],
    );
    const { store, dispatched } = useRecordingStore(preloaded as never, 'trustedCertificates/', rootReducer);

    return (
        <Provider store={store}>
            <MemoryRouter initialEntries={[initialRoute]}>
                <TrustedCertificatesList />
                <div data-testid="dispatched">{JSON.stringify(dispatched)}</div>
            </MemoryRouter>
        </Provider>
    );
}
