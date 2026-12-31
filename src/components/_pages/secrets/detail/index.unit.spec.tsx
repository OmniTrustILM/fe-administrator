import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';

import SecretDetail from './index';
import type { Props as ButtonProps } from 'components/Button';
import { PlatformEnum, Resource, ResourceAction } from 'types/openapi';
import { actions as approvalActions } from 'ducks/approvals';
import { actions as userActions } from 'ducks/users';
import { actions as groupActions } from 'ducks/certificateGroups';
import { actions as vaultProfileActions } from 'ducks/vault-profiles';
import { actionAvailabilityFake } from '../../test-utils/actionAvailabilityFake';
import { COMMON_GROUPS_STATE, COMMON_USERS_STATE, COMMON_VAULT_PROFILES_STATE } from '../../test-utils/mockModules';
import { clickByText, clickByTitle } from '../../test-utils/domActions';
import { setupReactActEnvironment } from '../../test-utils/reactActEnvironment';
import { useDispatchMock, useSelectorMock } from '../../test-utils/reactReduxMockModule';
import {
    expectSecretOwnerGroupVaultDispatchCalls,
    runSecretOwnerGroupVaultUpdateActions,
} from '../../test-utils/secretOwnerGroupVaultActions';

setupReactActEnvironment();

const FULL_LISTINGS = [Resource.Users, Resource.Groups, Resource.VaultProfiles, Resource.Vaults, Resource.Approvals];

const LOOKUP_LISTS = [
    { name: 'users', type: userActions.list.type, listings: [] },
    { name: 'groups', type: groupActions.listGroups.type, listings: [Resource.Groups] },
    { name: 'vault profiles', type: vaultProfileActions.listVaultProfiles.type, listings: [Resource.VaultProfiles, Resource.Vaults] },
];

const LIST_GRANTS = [
    { resource: Resource.Approvals, actions: [ResourceAction.List] },
    { resource: Resource.Users, actions: [ResourceAction.List] },
];

const dispatchedTypes = (dispatch: ReturnType<typeof vi.fn>) => dispatch.mock.calls.map(([action]) => (action as { type: string }).type);

vi.mock('react-redux', async () => {
    return await import('../../test-utils/reactReduxMockModule');
});

vi.mock('react-router', async () => {
    const { secretDetailRouterMockModule } = await import('../../test-utils/reactRouterMockModules');
    return secretDetailRouterMockModule;
});

vi.mock('utils/useActionAvailability', async () =>
    (await import('../../test-utils/actionAvailabilityFake')).actionAvailabilityFakeModule(),
);

vi.mock('components/Breadcrumb', () => ({
    default: ({ items }: any) => <div>{items?.[1]?.label}</div>,
}));

vi.mock('components/Container', async () => {
    const { containerMockModule } = await import('../../test-utils/mockModules');
    return containerMockModule();
});

vi.mock('components/Layout/TabLayout', () => ({
    default: ({ tabs }: any) => (
        <div>
            {tabs
                .filter((tab: any) => !tab.hidden)
                .map((tab: any) => (
                    <div key={tab.title} data-testid={`tab-${tab.title}`}>
                        <h3>{tab.title}</h3>
                        {tab.content}
                    </div>
                ))}
        </div>
    ),
}));

vi.mock('components/Widget', async () => {
    const { widgetMockModule } = await import('../../test-utils/mockModules');
    return widgetMockModule();
});

vi.mock('components/CustomTable', async () => {
    const { customTableMockModule } = await import('../../test-utils/mockModules');
    return customTableMockModule();
});

vi.mock('components/Dialog', async () => {
    const { dialogMockModule } = await import('../../test-utils/mockModules');
    return dialogMockModule();
});

vi.mock('components/Attributes/AttributeViewer', () => ({
    default: ({ attributes }: any) => <div data-testid="attributes">{attributes ? 'has-attributes' : 'no-attributes'}</div>,
    ATTRIBUTE_VIEWER_TYPE: { METADATA: 'metadata' },
}));

vi.mock('components/Attributes/CustomAttributeWidget', () => ({
    default: () => <div data-testid="custom-attributes">custom-attributes</div>,
}));

vi.mock('components/Badge', async () => {
    const { badgeMockModule } = await import('../../test-utils/mockModules');
    return badgeMockModule();
});

vi.mock('components/Button', () => ({
    default: ({ children, requires, ...props }: ButtonProps) => (
        <button {...props} disabled={props.disabled || requires?.available === false} data-reason={requires?.reason}>
            {children}
        </button>
    ),
}));

vi.mock('components/icons/EditIcon', () => ({
    default: () => <span>Edit</span>,
}));

vi.mock('components/Select', async () => {
    const { createSelectMockModule } = await import('../../test-utils/mockModules');
    return createSelectMockModule({ 'secret-vault-profile-detail': 'vp-2' });
});

vi.mock('../SecretStateBadge', () => ({
    default: ({ children }: any) => <span>{children}</span>,
}));

vi.mock('../form', () => ({
    default: () => <div data-testid="secret-form">secret-form</div>,
}));

vi.mock('../SyncVaultProfileDialog/SyncVaultProfileDialog', () => ({
    SyncVaultProfileDialog: () => <div data-testid="sync-vault-profile-dialog">sync-vault-profile-dialog</div>,
}));

vi.mock('components/_pages/certificates/CertificateStatus', () => ({
    default: ({ status }: any) => <span data-testid="certificate-status">{status}</span>,
}));

vi.mock('components/_pages/certificates/ComplianceCheckResultWidget/ComplianceCheckResultWidget', () => ({
    default: ({ resource }: any) => <div data-testid="compliance-widget">resource:{resource}</div>,
}));

describe('SecretDetail compliance integration', () => {
    let container: HTMLDivElement;
    let root: Root;
    let dispatch: ReturnType<typeof vi.fn>;
    let state: any;

    beforeEach(() => {
        actionAvailabilityFake.reset(Object.values(ResourceAction));
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        dispatch = vi.fn();
        useDispatchMock.mockReturnValue(dispatch);

        state = {
            secrets: {
                secret: {
                    uuid: 'sec-1',
                    name: 'Secret One',
                    type: 'password',
                    description: 'desc',
                    state: 'active',
                    version: 1,
                    enabled: true,
                    complianceStatus: 'ok',
                    updatedAt: '2026-01-01T00:00:00Z',
                    sourceVaultProfile: { uuid: 'vp-1', name: 'Vault Profile One' },
                    syncVaultProfiles: [
                        {
                            uuid: 'svp-1',
                            name: 'Sync Vault Profile',
                            secretAttributes: [{ uuid: 'attr-1', name: 'Common Name' }],
                        },
                    ],
                    owner: { uuid: 'owner-1', name: 'Owner One' },
                    groups: [{ uuid: 'group-1', name: 'Group 1' }],
                    attributes: [],
                    customAttributes: [],
                    metadata: [],
                },
                versions: [],
                isFetchingDetail: false,
                isDeleting: false,
                isUpdating: false,
            },
            enums: {
                platformEnums: {
                    [PlatformEnum.Resource]: {
                        [Resource.Secrets]: { label: 'Secrets' },
                    },
                    [PlatformEnum.SecretType]: {
                        password: { label: 'Password' },
                    },
                    [PlatformEnum.SecretState]: {
                        active: { label: 'Active' },
                    },
                },
            },
            users: COMMON_USERS_STATE,
            certificateGroups: COMMON_GROUPS_STATE,
            vaultProfiles: COMMON_VAULT_PROFILES_STATE,
            auth: { profile: { permissions: { allowedListings: FULL_LISTINGS, allowedActions: LIST_GRANTS } } },
            approvals: {
                approvals: [
                    {
                        approvalUuid: 'apr-1',
                        approvalProfileUuid: 'ap-1',
                        approvalProfileName: 'Approval One',
                        status: 'PENDING',
                        creatorUuid: 'user-1',
                        creatorUsername: 'owner1',
                        resource: Resource.Secrets,
                        resourceAction: 'UPDATE',
                        objectUuid: 'sec-1',
                        createdAt: '2026-01-02T00:00:00Z',
                        closedAt: null,
                    },
                ],
                approvalsTotalItems: 1,
                userApprovals: [],
                userApprovalsTotalItems: 0,
                isApproving: false,
                isRejecting: false,
                isFetchingDetail: false,
                isFetchingList: false,
                isFetchingUserList: false,
            },
        } as any;

        useSelectorMock.mockImplementation((selector: any) => selector(state));
    });

    const withhold = (missing: Resource) => {
        // Core reports users as listable to any group member, so that entry stays without the grant.
        state.auth.profile.permissions = {
            allowedListings: FULL_LISTINGS.filter((resource) => resource === Resource.Users || resource !== missing),
            allowedActions: LIST_GRANTS.filter(({ resource }) => resource !== missing),
        };
    };

    for (const lookup of LOOKUP_LISTS) {
        for (const missing of lookup.listings) {
            it(`does not request the ${lookup.name} without ${missing} listing`, async () => {
                state.auth.profile.permissions.allowedListings = FULL_LISTINGS.filter((resource) => resource !== missing);
                await act(async () => {
                    root.render(<SecretDetail />);
                });

                expect(dispatchedTypes(dispatch)).not.toContain(lookup.type);
            });
        }

        it(`requests the ${lookup.name} for a user who may list them`, async () => {
            await act(async () => {
                root.render(<SecretDetail />);
            });

            expect(dispatchedTypes(dispatch)).toContain(lookup.type);
        });
    }

    it('does not request the users when they are listed only through a group membership, without the Users List action', async () => {
        state.auth.profile.permissions.allowedActions = LIST_GRANTS.filter((grant) => grant.resource !== Resource.Users);
        await act(async () => {
            root.render(<SecretDetail />);
        });

        expect(dispatchedTypes(dispatch)).not.toContain(userActions.list.type);
    });

    it('requests the approvals and shows their tab for a user granted the approvals list', async () => {
        await act(async () => {
            root.render(<SecretDetail />);
        });

        expect(dispatchedTypes(dispatch)).toContain(approvalActions.listApprovals.type);
        expect(container.querySelector('[data-testid="tab-Approvals"]')).not.toBeNull();
    });

    it('skips the approvals and hides their tab without the approvals list permission, which Core lists by default', async () => {
        state.auth.profile.permissions.allowedActions = [];
        await act(async () => {
            root.render(<SecretDetail />);
        });

        expect(dispatchedTypes(dispatch)).not.toContain(approvalActions.listApprovals.type);
        expect(container.querySelector('[data-testid="tab-Approvals"]')).toBeNull();
        expect(container.querySelector('[data-testid="tab-Details"]')).not.toBeNull();
    });

    it('shows compliance status, approvals tab, and renders validation tab compliance widget', async () => {
        await act(async () => {
            root.render(<SecretDetail />);
        });

        expect(container.querySelector('[data-testid="row-complianceStatus"]')?.textContent).toContain('Compliance Status');
        expect(container.querySelector('[data-testid="tab-Approvals"]')?.textContent).toContain('apr-1');
        expect(container.querySelector('[data-testid="tab-Approvals"]')?.textContent).toContain('Approval One');
        expect(container.querySelector('[data-testid="tab-Validation"]')?.textContent).toContain('resource:secrets');
    });

    it('dispatches single secret compliance check when confirmed', async () => {
        await act(async () => {
            root.render(<SecretDetail />);
        });

        await clickByTitle(container, 'Check Compliance');
        await clickByText(container, 'Yes');

        expect(dispatch).toHaveBeenCalledWith(
            expect.objectContaining({
                type: 'complianceProfiles/checkResourceObjectCompliance',
                payload: {
                    resource: Resource.Secrets,
                    objectUuid: 'sec-1',
                },
            }),
        );
    });

    it('dispatches disable and delete actions and manages sync vault profile actions', async () => {
        await act(async () => {
            root.render(<SecretDetail />);
        });

        await clickByTitle(container, 'Disable');
        await clickByText(container, 'Disable');
        await clickByTitle(container, 'Delete');
        await clickByText(container, 'Delete');
        await clickByTitle(container, 'Remove Sync Vault Profile');
        await clickByTitle(container, 'Show Sync Vault Profile attributes');

        expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'secrets/disableSecret' }));
        expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'secrets/deleteSecret' }));
        expect(dispatch).toHaveBeenCalledWith(
            expect.objectContaining({
                type: 'secrets/removeSyncVaultProfile',
                payload: { uuid: 'sec-1', vaultProfileUuid: 'svp-1' },
            }),
        );
    });

    it('dispatches owner, groups and source vault profile updates', async () => {
        await act(async () => {
            root.render(<SecretDetail />);
        });

        await runSecretOwnerGroupVaultUpdateActions(container, {
            ownerTitle: 'Update Owner',
            ownerSelectTestId: 'select-secret-owner-detail',
            groupsTitle: 'Update Groups',
            groupsSelectTestId: 'select-secret-groups-detail',
            sourceVaultTitle: 'Update Source Vault Profile',
            sourceVaultSelectTestId: 'select-secret-vault-profile-detail',
        });

        expectSecretOwnerGroupVaultDispatchCalls(dispatch, {
            uuid: 'sec-1',
            sourceVaultProfileUuid: 'vp-2',
        });
    });

    for (const { dialog, missing, removeLabel, removed } of [
        { dialog: 'Update Owner', missing: Resource.Users, removeLabel: 'Remove', removed: { ownerUuid: '' } },
        { dialog: 'Update Groups', missing: Resource.Groups, removeLabel: 'Clear', removed: { groupUuids: [] } },
    ]) {
        it(`offers only removal in ${dialog} to a user who may not list ${missing}`, async () => {
            withhold(missing);
            await act(async () => {
                root.render(<SecretDetail />);
            });
            await clickByTitle(container, dialog);

            const dialogButton = (label: string) =>
                Array.from(container.querySelectorAll('[data-testid="dialog"] button')).find((b) => b.textContent === label);
            expect(dialogButton('Update')?.getAttribute('data-reason')).toBe(`You need the list permission on ${missing}.`);
            expect(dialogButton('Update')?.hasAttribute('disabled')).toBe(true);
            expect(dialogButton(removeLabel)?.hasAttribute('disabled')).toBe(false);
            expect(container.querySelector('[data-testid="dialog"] [data-testid^="select-"]')?.hasAttribute('disabled')).toBe(true);

            await clickByText(container, removeLabel);
            expect(dispatch).toHaveBeenCalledWith(
                expect.objectContaining({ type: 'secrets/updateSecretObjects', payload: { uuid: 'sec-1', update: removed } }),
            );
        });
    }

    it.each([Resource.VaultProfiles, Resource.Vaults])(
        'withholds only the vault profile actions from a user who may not list %s',
        async (missing) => {
            withhold(missing);
            await act(async () => {
                root.render(<SecretDetail />);
            });

            const reason = (title: string) => container.querySelector(`button[title="${title}"]`)?.getAttribute('data-reason');
            expect(reason('Update Source Vault Profile')).toBe(`You need the list permission on ${missing}.`);
            expect(reason('Add Sync Vault Profile')).toBe(`You need the list permission on ${missing}.`);
            expect(reason('Update Owner')).toBeNull();
            expect(reason('Update Groups')).toBeNull();
        },
    );

    it('withholds the vault profile actions from a user who may list vault profiles but not update the secret', async () => {
        actionAvailabilityFake.reset([ResourceAction.List, ResourceAction.Detail]);
        await act(async () => {
            root.render(<SecretDetail />);
        });

        for (const title of ['Update Source Vault Profile', 'Add Sync Vault Profile']) {
            expect(container.querySelector(`button[title="${title}"]`)?.getAttribute('data-reason')).toBe(
                `You need the ${ResourceAction.Update} permission.`,
            );
        }
    });

    it('dispatches enable action when secret is disabled and opens add sync vault profile dialog', async () => {
        state.secrets.secret.enabled = false;

        await act(async () => {
            root.render(<SecretDetail />);
        });

        await clickByTitle(container, 'Enable');
        await clickByText(container, 'Enable');
        await clickByTitle(container, 'Add Sync Vault Profile');

        expect(container.textContent).toContain('Add Sync Vault Profile');
        expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'secrets/enableSecret' }));
    });
});
