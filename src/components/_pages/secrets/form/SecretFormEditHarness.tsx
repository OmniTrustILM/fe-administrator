import { useMemo, useState } from 'react';
import { testReducers } from 'ducks/test-reducers';
import secretsReducer, { actions as secretsActions, initialState } from 'ducks/secrets';
import { type SecretDetailDto, SecretType } from 'types/openapi';
import { createMockStore, withProviders } from 'utils/test-helpers';
import SecretForm from '.';

const VAULT_PROFILE = { uuid: 'vp-1', name: 'Vault One', enabled: true, vaultInstance: { uuid: 'vault-1', name: 'Vault' } };

const EDITED = {
    uuid: 'edited',
    name: 'Edited',
    description: 'Old description',
    type: SecretType.Generic,
    sourceVaultProfile: { uuid: 'vp-1', name: 'Vault One' },
    attributes: [],
    customAttributes: [],
} as unknown as SecretDetailDto;

const ANSWERS = {
    'refuse-other': secretsActions.updateSecretObjectsFailure({ uuid: 'other', error: 'refused' }),
    'accept-edited': secretsActions.updateSecretSuccess({ secret: EDITED }),
    'refuse-edited': secretsActions.updateSecretFailure({ uuid: 'edited', error: 'refused' }),
};

/** The edit form over the real secrets slice, while an update of another secret is still pending. */
export default function SecretFormEditHarness() {
    const [closed, setClosed] = useState(0);
    const [submitted, setSubmitted] = useState(0);
    const store = useMemo(() => {
        const created = createMockStore({
            vaultProfiles: { vaultProfiles: [VAULT_PROFILE] },
            secrets: { ...initialState, secret: EDITED } as never,
        });
        created.replaceReducer(((state: Parameters<typeof testReducers>[0], action: Parameters<typeof testReducers>[1]) => ({
            ...testReducers(state, action),
            secrets: secretsReducer(state?.secrets as never, action),
        })) as never);
        const dispatch = created.dispatch;
        created.dispatch = ((action: Parameters<typeof dispatch>[0]) => {
            const result = dispatch(action);
            if (secretsActions.listSecretAttributes.match(action)) {
                setTimeout(() => created.dispatch(secretsActions.listSecretAttributesSuccess({ descriptors: [] })), 0);
            }
            if (secretsActions.updateSecret.match(action)) setSubmitted((count) => count + 1);
            return result;
        }) as typeof dispatch;
        dispatch(secretsActions.updateSecretObjects({ uuid: 'other', update: { ownerUuid: 'u-1' } }));
        return created;
    }, []);

    return withProviders(
        <div>
            {Object.entries(ANSWERS).map(([name, answer]) => (
                <button key={name} type="button" data-testid={name} onClick={() => store.dispatch(answer)}>
                    {name}
                </button>
            ))}
            <span data-testid="submitted">{submitted}</span>
            <span data-testid="closed">{closed}</span>
            <SecretForm initialSecret={EDITED} onSuccess={() => setClosed((count) => count + 1)} />
        </div>,
        { store },
    );
}
