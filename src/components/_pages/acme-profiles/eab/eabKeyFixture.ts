import { map, NEVER, type Observable, of, take, throwError } from 'rxjs';
import type { AttributeDescriptorModel, CustomAttributeModel } from 'types/attributes';
import {
    type ApprovalProfileDto,
    AttributeContentType,
    AttributeType,
    ComplianceStatus,
    type CreateSecretRequest,
    Resource,
    type SecretDetailDto,
    SecretState,
    SecretType,
} from 'types/openapi';
import { createMockStore } from 'utils/test-helpers';
import type { EabKeyApi } from './GenerateEabKeyDialog';

export const VAULT_PROFILE = { uuid: 'vp-1', name: 'Vault One', enabled: true, vaultInstance: { uuid: 'vault-1', name: 'Vault' } };

export const CREATED_SECRET_UUID = '5f0c3d2e-created';

export const VAULT_PATH_ATTRIBUTE: AttributeDescriptorModel = {
    type: AttributeType.Data,
    name: 'path',
    uuid: 'vault-path-attribute',
    contentType: AttributeContentType.String,
    properties: { label: 'Path', required: true, readOnly: false, visible: true, list: false, multiSelect: false },
};

export const SECRET_CUSTOM_ATTRIBUTE = {
    uuid: 'secret-owner-attribute',
    name: 'secretOwner',
    type: AttributeType.Custom,
    contentType: AttributeContentType.String,
    properties: { label: 'Secret owner', required: false, readOnly: false, visible: true, list: false, multiSelect: false },
} as CustomAttributeModel;

export type EabSecretStoreOptions = Readonly<{
    onAction?: (action: unknown) => void;
}>;

export function createEabSecretStore({ onAction }: EabSecretStoreOptions = {}) {
    const store = createMockStore({
        vaultProfiles: { vaultProfiles: [VAULT_PROFILE] },
        secrets: {
            syncVaultProfileAttributeDescriptors: [],
            isFetchingSyncVaultProfileAttributes: false,
            secretCreationAttributeDescriptors: [],
            isFetchingSecretCreationAttributes: false,
        },
        enums: { platformEnums: { SecretType: { [SecretType.Generic]: { label: 'Generic' } } } },
        auth: { profile: { username: 'Test User', permissions: { allowedListings: [Resource.VaultProfiles, Resource.Vaults] } } },
    });
    if (onAction) {
        const dispatch = store.dispatch;
        store.dispatch = ((action: Parameters<typeof dispatch>[0]) => {
            onAction(action);
            return dispatch(action);
        }) as typeof dispatch;
    }
    return store;
}

export type EabKeyApiBehaviour = Readonly<{
    generatedKey?: string;
    generateFails?: boolean;
    createFails?: boolean;
    // Holds the create reply until this emits, so a test decides when the create finishes.
    createGate?: Observable<unknown>;
    enableFails?: boolean;
    approvalRequired?: boolean;
    approvalLookupFails?: boolean;
    getSecretFails?: boolean;
    // What the secret has become by the time it is read again; Core settles it after replying to the create.
    stateAfterCreate?: SecretState;
    // What the vault profile asks for when a secret is created in it.
    vaultAttributes?: AttributeDescriptorModel[];
    // The vault profile's attributes never finish loading.
    attributesLoading?: boolean;
    attributesFail?: boolean;
    // Holds the secret's custom attributes until this emits.
    customAttributesGate?: Observable<unknown>;
    customAttributesFail?: boolean;
}>;

// Core replies to a create before the secret is enabled or has reached its vault.
function createdSecret(request: CreateSecretRequest): SecretDetailDto {
    return {
        uuid: CREATED_SECRET_UUID,
        name: request.secretRequestDto.name,
        type: request.secretRequestDto.secret.type,
        sourceVaultProfile: { uuid: VAULT_PROFILE.uuid, name: VAULT_PROFILE.name },
        state: SecretState.Inactive,
        enabled: false,
        version: 1,
        complianceStatus: ComplianceStatus.NotChecked,
        syncVaultProfiles: [],
        createdAt: '2026-09-29T10:00:00Z',
        updatedAt: '2026-09-29T10:00:00Z',
        attributes: [],
    };
}

export function stubEabKeyApi(behaviour: EabKeyApiBehaviour, onCreate: (request: CreateSecretRequest) => void): EabKeyApi {
    let generations = 0;
    let lastCreate: CreateSecretRequest | undefined;
    return {
        generateKey: () => {
            generations += 1;
            return behaviour.generateFails
                ? throwError(() => new Error('boom'))
                : of({ key: `${behaviour.generatedKey ?? 'generated-key'}-${generations}` });
        },
        createSecret: (request) => {
            lastCreate = request;
            onCreate(request);
            if (behaviour.createFails) return throwError(() => new Error('Secret with name already exists'));
            const reply = behaviour.createGate ?? of(undefined);
            return reply.pipe(
                take(1),
                map(() => createdSecret(request)),
            );
        },
        enableSecret: () => (behaviour.enableFails ? throwError(() => new Error('Access Denied')) : of(undefined)),
        getSecret: (uuid) => {
            if (behaviour.getSecretFails || !lastCreate) return throwError(() => new Error('Service Unavailable'));
            return of({
                ...createdSecret(lastCreate),
                uuid,
                enabled: !behaviour.enableFails,
                state: behaviour.stateAfterCreate ?? SecretState.Inactive,
            });
        },
        vaultProfileApprovalProfiles: () => {
            if (behaviour.approvalLookupFails) return throwError(() => new Error('Access Denied'));
            return of(behaviour.approvalRequired ? [{ uuid: 'ap-1', name: 'Four eyes' } as ApprovalProfileDto] : []);
        },
        loadCustomAttributes: () => {
            if (behaviour.customAttributesFail) return throwError(() => new Error('Service Unavailable'));
            const reply = behaviour.customAttributesGate ?? of(undefined);
            return reply.pipe(
                take(1),
                map(() => [SECRET_CUSTOM_ATTRIBUTE]),
            );
        },
        loadSecretAttributes: () => {
            if (behaviour.attributesFail) return throwError(() => new Error('Service Unavailable'));
            return behaviour.attributesLoading ? NEVER : of(behaviour.vaultAttributes ?? []);
        },
    };
}
