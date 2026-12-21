import { useCallback, useMemo } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';

import { actions as filterActions } from 'ducks/filters';
import { testInitialState } from 'ducks/test-reducers';

import type { CertificateDetailResponseModel } from 'types/certificate';
import type { UserProfileDetailModel } from 'types/auth';
import { CertificateState, CertificateType, PlatformEnum, Resource, type ResourceAction } from 'types/openapi';
import { resolveAvailability } from 'utils/availability';
import type { ActionAvailability } from 'utils/useActionAvailability';
import { useRecordingStore } from 'utils/test-helpers';

import CertificateDetailsContent from './CertificateDetailsContent';

export type CertificateDetailsContentTestWrapperProps = Readonly<{
    /** What the allowed-actions endpoint answered for the certificate; omitted means every action. */
    allowedActions?: ResourceAction[];
    /** Fields that replace the test certificate's own, such as a pending state or its trust. */
    certificateOverrides?: Partial<CertificateDetailResponseModel>;
    /** The profile's grants on trusted certificates, which the trust row reads from the store. */
    trustActions?: ResourceAction[];
    /** Whether the profile may list trusted certificates, which the section the trust row links to needs. */
    trustListing?: boolean;
}>;

const testCertificate = {
    uuid: 'source-uuid',
    displayName: 'app.example',
    commonName: 'app.example',
    subjectDn: 'CN=app.example',
    certificateType: CertificateType.X509,
    state: CertificateState.Issued,
    raProfile: { uuid: 'ra-profile-uuid', name: 'Test RA Profile', authorityInstanceUuid: 'authority-uuid' },
} as unknown as CertificateDetailResponseModel;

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

// The certificate operations, and the filters the trust row's Manage link hands to the trusted certificate list.
const recorded = {
    match: (action: unknown) =>
        (action as { type: string }).type.startsWith('certificates/') || filterActions.setDrillDownFilters.match(action),
};

const profile = { username: 'user' } as UserProfileDetailModel;

export function CertificateDetailsContentTestWrapper({
    allowedActions,
    certificateOverrides,
    trustActions = NO_TRUST_ACTIONS,
    trustListing = false,
}: CertificateDetailsContentTestWrapperProps) {
    const certificate = useMemo(() => ({ ...testCertificate, ...certificateOverrides }), [certificateOverrides]);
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

    const preloaded = useMemo(
        () => ({
            enums: trustEnums,
            auth: {
                ...testInitialState.auth,
                profile: {
                    ...profile,
                    permissions: {
                        allowedListings: trustListing ? [Resource.TrustedCertificates] : [],
                        allowedActions: [{ resource: Resource.TrustedCertificates, actions: trustActions }],
                    },
                },
            },
        }),
        [trustActions, trustListing],
    );
    const { store, dispatched } = useRecordingStore(preloaded as never, recorded);

    return (
        <Provider store={store}>
            <MemoryRouter>
                <CertificateDetailsContent
                    certificate={certificate}
                    validationResult={undefined}
                    isBusy={false}
                    getFreshCertificateDetail={() => {}}
                    can={can}
                />
                <div data-testid="dispatched">{JSON.stringify(dispatched)}</div>
            </MemoryRouter>
        </Provider>
    );
}

export default CertificateDetailsContentTestWrapper;
