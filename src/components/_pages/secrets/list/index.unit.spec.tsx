import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';

import SecretsList from './index';
import { Resource, ResourceAction } from 'types/openapi';
import { actions as userActions } from 'ducks/users';
import { actions as groupActions } from 'ducks/certificateGroups';
import { actions as vaultProfileActions } from 'ducks/vault-profiles';
import { EntityType } from 'ducks/filters';
import { COMMON_GROUPS_STATE, COMMON_USERS_STATE, COMMON_VAULT_PROFILES_STATE } from '../../test-utils/mockModules';
import { clickByTestId, clickByText, clickByTitle } from '../../test-utils/domActions';
import { setupReactActEnvironment } from '../../test-utils/reactActEnvironment';
import { useDispatchMock, useSelectorMock } from '../../test-utils/reactReduxMockModule';
import {
    expectSecretOwnerGroupVaultDispatchCalls,
    runSecretOwnerGroupVaultUpdateActions,
} from '../../test-utils/secretOwnerGroupVaultActions';

setupReactActEnvironment();

const FULL_LISTINGS = [Resource.Users, Resource.Groups, Resource.VaultProfiles, Resource.Vaults, Resource.Approvals];

const USERS_LIST_GRANT = { resource: Resource.Users, actions: [ResourceAction.List] };

const LOOKUP_LISTS = [
    { name: 'users', type: userActions.list.type, listings: [] },
    { name: 'groups', type: groupActions.listGroups.type, listings: [Resource.Groups] },
    { name: 'vault profiles', type: vaultProfileActions.listVaultProfiles.type, listings: [Resource.VaultProfiles, Resource.Vaults] },
];

const dispatchedTypes = (dispatch: ReturnType<typeof vi.fn>) => dispatch.mock.calls.map(([action]) => (action as { type: string }).type);

vi.mock('utils/useActionAvailability', async () => {
    const { actionAvailabilityMockModule } = await import('../../test-utils/mockModules');
    return actionAvailabilityMockModule();
});

vi.mock('react-redux', async () => {
    return await import('../../test-utils/reactReduxMockModule');
});

vi.mock('react-router', async () => {
    const { listRouterMockModule } = await import('../../test-utils/reactRouterMockModules');
    return listRouterMockModule;
});

vi.mock('components/Badge', async () => {
    const { badgeMockModule } = await import('../../test-utils/mockModules');
    return badgeMockModule();
});

vi.mock('components/_pages/certificates/CertificateStatus', () => ({
    default: ({ status }: any) => <span data-testid="compliance-status">{status}</span>,
}));

vi.mock('components/PagedList/PagedList', () => ({
    default: ({ configurableColumns, additionalButtons, onDeleteCallback }: any) => (
        <div>
            <div data-testid="headers">
                {(configurableColumns?.standardColumns || []).map((column: any) => column.catalogueLabel).join('|')}
            </div>
            <div data-testid="rows">
                {(configurableColumns?.rows || []).map((row: any) => (
                    <div key={configurableColumns.getRowId(row)} data-testid={`row-${configurableColumns.getRowId(row)}`}>
                        {(configurableColumns.standardColumns || []).map((column: any) => (
                            <span key={`${configurableColumns.getRowId(row)}-${column.fieldIdentifier}`}>
                                {configurableColumns.registry?.[`${column.fieldSource}:${column.fieldIdentifier}`]?.(row)}
                            </span>
                        ))}
                    </div>
                ))}
            </div>
            {(additionalButtons || []).map((button: any) => (
                <button key={button.tooltip} title={button.tooltip} onClick={button.onClick} disabled={button.disabled}>
                    {button.icon}
                </button>
            ))}
            <button title="Delete Selected" onClick={() => onDeleteCallback(['sec-1'])}>
                delete-selected
            </button>
        </div>
    ),
}));

vi.mock('components/Dialog', async () => {
    const { dialogMockModule } = await import('../../test-utils/mockModules');
    return dialogMockModule();
});

vi.mock('components/Select', async () => {
    const { createSelectMockModule } = await import('../../test-utils/mockModules');
    return createSelectMockModule({ 'secret-vault-profile': 'vp-2' });
});

vi.mock('components/Container', async () => {
    const { containerMockModule } = await import('../../test-utils/mockModules');
    return containerMockModule();
});

vi.mock('../form', () => ({
    default: () => <div data-testid="secret-form">form</div>,
}));

vi.mock('../SecretStateBadge', () => ({
    default: ({ children }: any) => <span>{children}</span>,
}));

describe('SecretsList compliance integration', () => {
    let container: HTMLDivElement;
    let root: Root;
    let dispatch: ReturnType<typeof vi.fn>;
    let state: any;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        dispatch = vi.fn();
        useDispatchMock.mockReturnValue(dispatch);

        state = {
            secrets: {
                secrets: [
                    {
                        uuid: 'sec-1',
                        name: 'Secret One',
                        type: 'password',
                        state: 'active',
                        enabled: true,
                        complianceStatus: 'ok',
                        sourceVaultProfile: { uuid: 'vp-1', name: 'Vault Profile One' },
                        version: 1,
                        owner: { uuid: 'owner-1', name: 'Owner 1' },
                        groups: [],
                    },
                ],
                isFetchingList: false,
                isDeleting: false,
                isUpdating: false,
            },
            pagings: {
                pagings: [
                    {
                        entity: EntityType.SECRET,
                        paging: {
                            checkedRows: ['sec-1'],
                            pageNumber: 1,
                            pageSize: 10,
                            totalItems: 1,
                            isFetchingList: false,
                        },
                    },
                ],
            },
            enums: {
                platformEnums: {
                    SecretType: { password: { label: 'Password' } },
                    SecretState: { active: { label: 'Active' } },
                },
            },
            users: COMMON_USERS_STATE,
            certificateGroups: COMMON_GROUPS_STATE,
            vaultProfiles: COMMON_VAULT_PROFILES_STATE,
            auth: { profile: { permissions: { allowedListings: FULL_LISTINGS, allowedActions: [USERS_LIST_GRANT] } } },
        } as any;

        useSelectorMock.mockImplementation((selector: any) => selector(state));
    });

    for (const lookup of LOOKUP_LISTS) {
        for (const missing of lookup.listings) {
            it(`does not request the ${lookup.name} without ${missing} listing`, async () => {
                state.auth.profile.permissions.allowedListings = FULL_LISTINGS.filter((resource) => resource !== missing);
                await act(async () => {
                    root.render(<SecretsList />);
                });

                expect(dispatchedTypes(dispatch)).not.toContain(lookup.type);
            });
        }

        it(`requests the ${lookup.name} for a user who may list them`, async () => {
            await act(async () => {
                root.render(<SecretsList />);
            });

            expect(dispatchedTypes(dispatch)).toContain(lookup.type);
        });
    }

    it('does not request the users when they are listed only through a group membership, without the Users List action', async () => {
        state.auth.profile.permissions.allowedActions = [];
        await act(async () => {
            root.render(<SecretsList />);
        });

        expect(dispatchedTypes(dispatch)).not.toContain(userActions.list.type);
    });

    it('shows Compliance column and renders compliance status cell', async () => {
        await act(async () => {
            root.render(<SecretsList />);
        });

        expect(container.querySelector('[data-testid="headers"]')?.textContent).toContain('Compliance');
        expect(container.querySelector('[data-testid="row-sec-1"]')?.textContent).toContain('ok');
        expect(container.querySelector('[data-testid="row-sec-1"]')?.textContent).toContain('Vault Profile One');
    });

    it('dispatches enable, disable and delete actions for selected secrets', async () => {
        await act(async () => {
            root.render(<SecretsList />);
        });

        await clickByTitle(container, 'Enable selected Secrets');
        await clickByText(container, 'Enable');
        await clickByTitle(container, 'Disable selected Secrets');
        await clickByText(container, 'Disable');
        await clickByTitle(container, 'Delete Selected');

        expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'secrets/enableSecret' }));
        expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'secrets/disableSecret' }));
        expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'secrets/deleteSecret' }));
    });

    it('withholds the owner update with its reason, but not the removal, from a user who may not list users', async () => {
        state.auth.profile.permissions.allowedActions = [];
        await act(async () => {
            root.render(<SecretsList />);
        });

        await clickByTitle(container, 'Override Owner');
        await clickByTestId(container, 'select-secret-owner');

        const footerButton = (label: string) =>
            Array.from(container.querySelectorAll<HTMLButtonElement>('[data-testid="dialog"] button')).find(
                (button) => button.textContent === label,
            );
        expect(footerButton('Update')?.disabled).toBe(true);
        expect(footerButton('Update')?.dataset.reason).toBe('You need the list permission on users.');
        expect(footerButton('Remove')?.disabled).toBe(false);
    });

    it('dispatches owner, groups and vault profile override actions', async () => {
        await act(async () => {
            root.render(<SecretsList />);
        });

        await runSecretOwnerGroupVaultUpdateActions(container, {
            ownerTitle: 'Override Owner',
            ownerSelectTestId: 'select-secret-owner',
            groupsTitle: 'Override Groups',
            groupsSelectTestId: 'select-secret-groups-update',
            sourceVaultTitle: 'Override Source Vault Profile',
            sourceVaultSelectTestId: 'select-secret-vault-profile',
        });

        expectSecretOwnerGroupVaultDispatchCalls(dispatch, {
            uuid: 'sec-1',
            sourceVaultProfileUuid: 'vp-2',
        });
    });
});
