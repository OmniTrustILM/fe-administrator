import { useMemo } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { administrator, scenarioState } from 'components/_pages/test-utils/permissionScenarios';
import { actions as groupActions } from 'ducks/certificateGroups';
import { actions as certificateActions, initialState as certificatesInitialState } from 'ducks/certificates';
import { actions as raProfileActions } from 'ducks/ra-profiles';
import { testInitialState } from 'ducks/test-reducers';
import { actions as userActions } from 'ducks/users';
import type { CertificateListResponseModel } from 'types/certificate';
import { CertificateState, CertificateValidationStatus, Resource } from 'types/openapi';
import { useRecordingStore } from 'utils/test-helpers';
import CertificateList from './index';

const certificate = {
    uuid: 'cert-1',
    displayName: 'Certificate one',
    commonName: 'Certificate one',
    subjectDn: 'CN=Certificate one',
    state: CertificateState.Issued,
    validationStatus: CertificateValidationStatus.Valid,
} as unknown as CertificateListResponseModel;

const kept = [
    userActions.list,
    groupActions.listGroups,
    raProfileActions.listRaProfiles,
    certificateActions.bulkDeleteOwner,
    certificateActions.bulkDeleteGroup,
    certificateActions.bulkDeleteRaProfile,
];
const recorded = { match: (action: unknown) => kept.some((creator) => creator.match(action)) };

// The options are in the store from the start, as after another page listed them, so an empty list disables nothing here.
const cachedOptions = {
    users: { ...testInitialState.users, users: [{ uuid: 'user-1', username: 'Option one' }] },
    certificateGroups: { ...testInitialState.certificateGroups, certificateGroups: [{ uuid: 'group-1', name: 'Option one' }] },
    raprofiles: { ...testInitialState.raprofiles, raProfiles: [{ uuid: 'ra-1', name: 'Option one', authorityInstanceUuid: 'auth-1' }] },
};

/** The certificate inventory of an administrator who may not read the withheld list, recording list and removal requests. */
export default function CertificateListUpdateDialogsWithStore({ withheld }: Readonly<{ withheld?: Resource }>) {
    const preloaded = useMemo(
        () => ({
            ...scenarioState({
                ...administrator,
                // Core reports users as listable to any group member, so that entry stays without the grant.
                allowedListings: administrator.allowedListings.filter((resource) => resource === Resource.Users || resource !== withheld),
                grants: administrator.grants.filter(({ resource }) => resource !== withheld),
            }),
            ...cachedOptions,
            certificates: { ...certificatesInitialState, ...testInitialState.certificates, certificates: [certificate] },
        }),
        [withheld],
    );
    const { store, dispatched } = useRecordingStore(preloaded as never, recorded);

    return (
        <Provider store={store}>
            <MemoryRouter initialEntries={['/certificates']}>
                <CertificateList />
                <div data-testid="dispatched">{dispatched.map(({ type }) => type).join(' ')}</div>
            </MemoryRouter>
        </Provider>
    );
}
