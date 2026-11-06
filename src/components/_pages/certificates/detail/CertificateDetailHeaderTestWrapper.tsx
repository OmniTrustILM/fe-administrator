import { useCallback, useMemo, useState } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';

import certificatesReducer, { actions as certificateActions } from 'ducks/certificates';
import { testInitialState } from 'ducks/test-reducers';

import type { CertificateDetailResponseModel } from 'types/certificate';
import type { UserProfileDetailModel } from 'types/auth';
import { type CertificateRegistrationState, CertificateState, CertificateType, Resource, type ResourceAction } from 'types/openapi';
import { resolveAvailability } from 'utils/availability';
import type { ActionAvailability } from 'utils/useActionAvailability';
import { overlaySliceReducer, useRecordingStore } from 'utils/test-helpers';

import CertificateDetailHeader from './CertificateDetailHeader';

export type CertificateDetailHeaderTestWrapperProps = Readonly<{
    /** State of the certificate's registration authorization; omitted means the certificate has none. */
    registrationState?: CertificateRegistrationState;
    /** What the allowed-actions endpoint answered for the certificate; omitted means every action. */
    allowedActions?: ResourceAction[];
    /** Fields that replace the test certificate's own, such as a pending state or a trusted flag. */
    certificateOverrides?: Partial<CertificateDetailResponseModel>;
}>;

const testCertificate = (registrationState: CertificateRegistrationState | undefined): CertificateDetailResponseModel =>
    ({
        uuid: 'source-uuid',
        displayName: 'app.example',
        commonName: 'app.example',
        subjectDn: 'CN=app.example',
        state: CertificateState.Issued,
        certificateType: CertificateType.X509,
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

const rootReducer = overlaySliceReducer('certificates', certificatesReducer, dialogActions);

const profile = { username: 'user' } as UserProfileDetailModel;

export function CertificateDetailHeaderTestWrapper({
    registrationState,
    allowedActions,
    certificateOverrides,
}: CertificateDetailHeaderTestWrapperProps) {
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

    const { store, dispatched } = useRecordingStore(loadedRegisterSchema, 'certificates/', rootReducer);

    return (
        <Provider store={store}>
            <MemoryRouter>
                <CertificateDetailHeader
                    certificate={certificate}
                    breadcrumbs={[{ label: 'Certificates', href: '/certificates' }, { label: certificate.displayName }]}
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

export default CertificateDetailHeaderTestWrapper;
