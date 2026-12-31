import { VAULT_PATH_ATTRIBUTE } from 'components/_pages/acme-profiles/eab/eabKeyFixture';
import { useMemo, useState } from 'react';
import { of } from 'rxjs';
import type { AttributeDescriptorModel } from 'types/attributes';
import { type CreateSecretRequest, Resource, ResourceAction, type SecretDetailDto, SecretType } from 'types/openapi';
import { testReducers } from 'ducks/test-reducers';
import secretsReducer, { actions as secretsActions } from 'ducks/secrets';
import vaultProfilesReducer, { actions as vaultProfileActions } from 'ducks/vault-profiles';
import { createMockStore, withProviders } from 'utils/test-helpers';
import SecretForm from '.';

type Preset = Readonly<{ type: SecretType; content?: string; allowedTypes?: SecretType[] }>;

const VAULT_PROFILE = { uuid: 'vp-1', name: 'Vault One', enabled: true, vaultInstance: { uuid: 'vault-1', name: 'Vault' } };

const TYPE_LABELS = {
    [SecretType.Generic]: { label: 'Generic' },
    [SecretType.PrivateKey]: { label: 'Private Key' },
    [SecretType.ApiKey]: { label: 'API Key' },
    [SecretType.SecretKey]: { label: 'Secret Key' },
};

// Requests hold the secret content, so they are kept off the page for the spec to read with `page.evaluate`.
const CREATE_REQUESTS = 'secretFormCreateRequests';

function recordRequest(request: CreateSecretRequest) {
    const target = globalThis as unknown as Record<string, CreateSecretRequest[]>;
    target[CREATE_REQUESTS] = [...(target[CREATE_REQUESTS] ?? []), request];
}

const ATTRIBUTE_LOADS = 'secretFormAttributeLoads';

function countAttributeLoad() {
    const target = globalThis as unknown as Record<string, number>;
    target[ATTRIBUTE_LOADS] = (target[ATTRIBUTE_LOADS] ?? 0) + 1;
}

const withPath = () => {
    countAttributeLoad();
    return of([VAULT_PATH_ATTRIBUTE]);
};
const withoutAttributes = () => {
    countAttributeLoad();
    return of([]);
};

const FULL_LISTINGS = [Resource.Users, Resource.Groups, Resource.VaultProfiles, Resource.Vaults];
const USERS_LIST_GRANT = [{ resource: Resource.Users, actions: [ResourceAction.List] }];

type Props = Readonly<{
    preset?: Preset;
    throughStore?: boolean;
    vaultProfileHasAttribute?: boolean;
    allowedListings?: Resource[];
    allowedActions?: { resource: Resource; actions: ResourceAction[] }[];
    initialSecret?: SecretDetailDto;
    // The descriptors an earlier form left in the store.
    storedDescriptors?: AttributeDescriptorModel[];
    attributesFail?: boolean;
}>;

const NO_DESCRIPTORS: AttributeDescriptorModel[] = [];

// Without onCreate the form creates through the store, as the secrets inventory does.
export default function SecretFormPresetHarness({
    preset,
    throughStore = false,
    vaultProfileHasAttribute = false,
    allowedListings = FULL_LISTINGS,
    allowedActions = USERS_LIST_GRANT,
    initialSecret,
    storedDescriptors = NO_DESCRIPTORS,
    attributesFail = false,
}: Props) {
    const [updates, setUpdates] = useState<unknown[]>([]);
    const [objectUpdates, setObjectUpdates] = useState<unknown[]>([]);
    // Only the types: a store create carries the secret content.
    const [actionTypes, setActionTypes] = useState<string[]>([]);
    const [vaultProfilePageSizes, setVaultProfilePageSizes] = useState<string[]>([]);
    const store = useMemo(() => {
        const mayListVaultProfiles = [Resource.VaultProfiles, Resource.Vaults].every((resource) => allowedListings.includes(resource));
        const created = createMockStore({
            vaultProfiles: { vaultProfiles: mayListVaultProfiles ? [VAULT_PROFILE] : [] },
            secrets: {
                syncVaultProfileAttributeDescriptors: [],
                isFetchingSyncVaultProfileAttributes: false,
                secretCreationAttributeDescriptors: storedDescriptors,
                isFetchingSecretCreationAttributes: false,
            },
            enums: { platformEnums: { SecretType: TYPE_LABELS } },
            auth: {
                profile: {
                    username: 'Test User',
                    permissions: { allowedListings, allowedActions },
                },
            },
        });
        // The vault profile and secret slices are real, and answering their list requests stands in for the epics.
        created.replaceReducer(((state: Parameters<typeof testReducers>[0], action: Parameters<typeof testReducers>[1]) => ({
            ...testReducers(state, action),
            vaultProfiles: vaultProfilesReducer(state?.vaultProfiles as never, action),
            secrets: secretsReducer(state?.secrets as never, action),
        })) as never);
        const dispatch = created.dispatch;
        created.dispatch = ((action: Parameters<typeof dispatch>[0]) => {
            setActionTypes((current) => [...current, action.type]);
            const result = dispatch(action);
            if (vaultProfileActions.listVaultProfiles.match(action)) {
                setVaultProfilePageSizes((current) => [...current, String(action.payload?.itemsPerPage)]);
                setTimeout(() => created.dispatch(vaultProfileActions.listVaultProfilesSuccess({ items: [VAULT_PROFILE] })), 0);
            }
            if (secretsActions.listSecretAttributes.match(action)) {
                const answer = attributesFail
                    ? secretsActions.listSecretAttributesFailure()
                    : secretsActions.listSecretAttributesSuccess({ descriptors: vaultProfileHasAttribute ? [VAULT_PATH_ATTRIBUTE] : [] });
                setTimeout(() => created.dispatch(answer), 0);
            }
            if (secretsActions.updateSecret.match(action)) setUpdates((current) => [...current, action.payload]);
            if (secretsActions.updateSecretObjects.match(action)) setObjectUpdates((current) => [...current, action.payload]);
            return result;
        }) as typeof dispatch;
        return created;
    }, [allowedListings, allowedActions, storedDescriptors, attributesFail, vaultProfileHasAttribute]);

    return withProviders(
        <div>
            <button
                type="button"
                data-testid="refresh-vault-profiles"
                onClick={() => store.dispatch(vaultProfileActions.listVaultProfiles())}
            >
                Refresh vault profiles
            </button>
            <pre data-testid="store-action-types">{actionTypes.join('\n')}</pre>
            <pre data-testid="vault-profile-page-sizes">{vaultProfilePageSizes.join('\n')}</pre>
            <pre data-testid="updates">{JSON.stringify(updates)}</pre>
            <pre data-testid="object-updates">{JSON.stringify(objectUpdates)}</pre>
            <SecretForm
                initialSecret={initialSecret}
                preset={preset}
                onCreate={throughStore ? undefined : recordRequest}
                loadSecretAttributes={vaultProfileHasAttribute ? withPath : withoutAttributes}
            />
        </div>,
        { store },
    );
}
