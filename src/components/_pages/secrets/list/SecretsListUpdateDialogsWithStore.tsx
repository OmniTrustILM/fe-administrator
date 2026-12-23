import { useMemo } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { administrator, scenarioState } from 'components/_pages/test-utils/permissionScenarios';
import { actions as groupActions } from 'ducks/certificateGroups';
import { actions as secretActions } from 'ducks/secrets';
import { testInitialState } from 'ducks/test-reducers';
import { actions as userActions } from 'ducks/users';
import { actions as vaultProfileActions } from 'ducks/vault-profiles';
import { Resource, type ResourceAction } from 'types/openapi';
import { useRecordingStore } from 'utils/test-helpers';
import SecretsList from './index';

const kept = [userActions.list, groupActions.listGroups, vaultProfileActions.listVaultProfiles, secretActions.updateSecretObjects];
const recorded = { match: (action: unknown) => kept.some((creator) => creator.match(action)) };

// The options are in the store from the start, as after another page listed them, so an empty list disables nothing here.
const cachedOptions = {
    users: { ...testInitialState.users, users: [{ uuid: 'user-1', username: 'Option one' }] },
    certificateGroups: { ...testInitialState.certificateGroups, certificateGroups: [{ uuid: 'group-1', name: 'Option one' }] },
    vaultProfiles: { ...testInitialState.vaultProfiles, vaultProfiles: [{ uuid: 'vp-1', name: 'Option one', enabled: true }] },
};

type Props = Readonly<{ withheld?: Resource; secretActions?: ResourceAction[] }>;

/** The secret inventory of an administrator without the withheld list, or limited to the given actions on secrets. */
export default function SecretsListUpdateDialogsWithStore({ withheld, secretActions: allowedSecretActions }: Props) {
    const preloaded = useMemo(
        () => ({
            ...scenarioState({
                ...administrator,
                // Core reports users as listable to any group member, so that entry stays without the grant.
                allowedListings: administrator.allowedListings.filter((resource) => resource === Resource.Users || resource !== withheld),
                grants: administrator.grants
                    .filter(({ resource }) => resource !== withheld)
                    .map((grant) =>
                        grant.resource === Resource.Secrets && allowedSecretActions ? { ...grant, actions: allowedSecretActions } : grant,
                    ),
            }),
            ...cachedOptions,
            secrets: { ...testInitialState.secrets, secrets: [{ uuid: 'secret-1', name: 'Secret one' }] },
        }),
        [withheld, allowedSecretActions],
    );
    const { store, dispatched } = useRecordingStore(preloaded as never, recorded);

    return (
        <Provider store={store}>
            <MemoryRouter initialEntries={['/secrets']}>
                <SecretsList />
                <div data-testid="dispatched">{JSON.stringify(dispatched)}</div>
            </MemoryRouter>
        </Provider>
    );
}
