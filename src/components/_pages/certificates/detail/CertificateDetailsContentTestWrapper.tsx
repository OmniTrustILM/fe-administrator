import { useCallback, useMemo, useState } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';

import certificatesReducer, { actions as certificateActions } from 'ducks/certificates';
import { actions as filterActions } from 'ducks/filters';
import { testInitialState } from 'ducks/test-reducers';

import type { CertificateDetailResponseModel } from 'types/certificate';
import type { UserProfileDetailModel } from 'types/auth';
import {
    type CertificateRegistrationState,
    CertificateState,
    CertificateType,
    PlatformEnum,
    Resource,
    ResourceAction,
} from 'types/openapi';
import { resolveAvailability } from 'utils/availability';
import type { ActionAvailability } from 'utils/useActionAvailability';
import { overlaySliceReducer, useRecordingStore } from 'utils/test-helpers';

import CertificateDetailsContent from './CertificateDetailsContent';

export type CertificateDetailsContentTestWrapperProps = Readonly<{
    /** State of the certificate's registration authorization; omitted means the certificate has none. */
    registrationState?: CertificateRegistrationState;
    /** What the allowed-actions endpoint answered for the certificate; omitted means every action. */
    allowedActions?: ResourceAction[];
    /** Fields that replace the test certificate's own, such as a pending state or its trust. */
    certificateOverrides?: Partial<CertificateDetailResponseModel>;
    /** The profile's grants on trusted certificates, which the trust row reads from the store. */
    trustActions?: ResourceAction[];
    /** Whether the profile may list trusted certificates, which the section the trust row links to needs. */
    trustListing?: boolean;
    /** The one list behind the owner, group and RA profile updates that the profile may not read. */
    withheldListing?: Resource;
}>;

const testCertificate = (registrationState: CertificateRegistrationState | undefined): CertificateDetailResponseModel =>
    ({
        uuid: 'source-uuid',
        displayName: 'app.example',
        commonName: 'app.example',
        subjectDn: 'CN=app.example',
        certificateType: CertificateType.X509,
        state: CertificateState.Issued,
        privateKeyAvailability: true,
        raProfile: { uuid: 'ra-profile-uuid', name: 'Test RA Profile', authorityInstanceUuid: 'authority-uuid' },
        registration: registrationState ? { state: registrationState, failedAttempts: 0 } : undefined,
    }) as unknown as CertificateDetailResponseModel;

// The operation transitions the dialogs react to run through the real certificates reducer; everything else
// stays a no-op on the stubbed slice.
const dialogActions = [
    certificateActions.renewCertificate,
    certificateActions.renewCertificateSuccess,
    certificateActions.renewCertificateFailure,
    certificateActions.clearRenewErrors,
    certificateActions.rekeyCertificate,
    certificateActions.rekeyCertificateFailure,
    certificateActions.clearRekeyErrors,
    certificateActions.registerCertificate,
    certificateActions.registerCertificateFailure,
    certificateActions.clearRegisterErrors,
];

// Register waits for the RA profile's register schema; stand in a loaded, empty one unless a test brings its own.
const loadedRegisterSchema = { certificates: { ...testInitialState.certificates, registerAttributes: { 'ra-profile-uuid': [] } } };

const trustEnums = {
    platformEnums: {
        [PlatformEnum.TrustedCertificatePurpose]: {
            validation: { code: 'validation', label: 'Validation' },
            platform: { code: 'platform', label: 'Platform' },
        },
        [PlatformEnum.TrustedCertificatePlatformState]: {
            applied: { code: 'applied', label: 'Applied' },
            removing: { code: 'removing', label: 'Removing' },
        },
    },
};

const NO_TRUST_ACTIONS: ResourceAction[] = [];

const UPDATE_LISTINGS = [Resource.Users, Resource.Groups, Resource.RaProfiles, Resource.Authorities];

const rootReducer = overlaySliceReducer('certificates', certificatesReducer, dialogActions);

// The certificate operations, and the filters the trust row's Manage link hands to the trusted certificate list.
const recorded = {
    match: (action: unknown) =>
        (action as { type: string }).type.startsWith('certificates/') || filterActions.setDrillDownFilters.match(action),
};

const profile = { username: 'user' } as UserProfileDetailModel;

export function CertificateDetailsContentTestWrapper({
    registrationState,
    allowedActions,
    certificateOverrides,
    trustActions = NO_TRUST_ACTIONS,
    trustListing = false,
    withheldListing,
}: CertificateDetailsContentTestWrapperProps) {
    const certificate = useMemo(
        () => ({ ...testCertificate(registrationState), ...certificateOverrides }),
        [registrationState, certificateOverrides],
    );
    const can: ActionAvailability = useCallback(
        (action) =>
            allowedActions
                ? resolveAvailability({
                      rule: { resource: Resource.Certificates, action },
                      profile,
                      objectAnswer: { status: 'loaded', allowedActions },
                      labels: { resource: 'Certificates', action },
                  })
                : { available: true, hidden: false, loading: false },
        [allowedActions],
    );
    const [refetches, setRefetches] = useState(0);

    const preloaded = useMemo(
        () => ({
            ...loadedRegisterSchema,
            enums: trustEnums,
            auth: {
                ...testInitialState.auth,
                profile: {
                    ...profile,
                    permissions: {
                        // Core reports users as listable to any group member, so that entry stays without the grant.
                        allowedListings: [
                            ...UPDATE_LISTINGS.filter((resource) => resource === Resource.Users || resource !== withheldListing),
                            ...(trustListing ? [Resource.TrustedCertificates] : []),
                        ],
                        allowedActions: [
                            { resource: Resource.TrustedCertificates, actions: trustActions },
                            { resource: Resource.Users, actions: withheldListing === Resource.Users ? [] : [ResourceAction.List] },
                        ],
                    },
                },
            },
        }),
        [trustActions, trustListing, withheldListing],
    );
    const { store, dispatched } = useRecordingStore(preloaded as never, recorded, rootReducer);

    return (
        <Provider store={store}>
            <MemoryRouter>
                <CertificateDetailsContent
                    certificate={certificate}
                    validationResult={undefined}
                    isBusy={false}
                    getFreshCertificateDetail={() => setRefetches((count) => count + 1)}
                    can={can}
                />
                {/* Stand-ins for the epics' outcomes. */}
                <button
                    type="button"
                    data-testid="simulate-renew-failure"
                    onClick={() => store.dispatch(certificateActions.renewCertificateFailure({ error: 'challenge is invalid' }))}
                >
                    renew failure
                </button>
                <button
                    type="button"
                    data-testid="simulate-renew-success"
                    onClick={() => store.dispatch(certificateActions.renewCertificateSuccess({ uuid: 'successor-uuid' }))}
                >
                    renew success
                </button>
                <button
                    type="button"
                    data-testid="simulate-rekey-failure"
                    onClick={() => store.dispatch(certificateActions.rekeyCertificateFailure({ error: 'challenge is invalid' }))}
                >
                    rekey failure
                </button>
                <div data-testid="refetches">{refetches}</div>
                <div data-testid="dispatched">{JSON.stringify(dispatched)}</div>
            </MemoryRouter>
        </Provider>
    );
}

export default CertificateDetailsContentTestWrapper;
