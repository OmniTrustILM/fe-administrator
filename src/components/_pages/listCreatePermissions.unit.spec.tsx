import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { actions as listFilterActions } from 'ducks/list-filters';
import { reducers } from 'ducks/reducers';
import { Resource, ResourceAction } from 'types/openapi';
import { WorkflowListKey } from 'utils/listViewState';
import AcmeProfilesList from './acme-profiles/list';
import ActionsList from './actions/list/actions-list-component';
import ExecutionsList from './actions/list/executions-list-component';
import ApprovalProfilesList from './approval-profiles/list';
import AuthorityList from './authorities/list';
import CmpProfilesList from './cmp-profiles/list';
import ComplianceProfilesList from './compliance-profiles/list';
import CredentialList from './credentials/list';
import CustomAttributesList from './custom-attributes/list';
import EstProfilesList from './est-profiles/list';
import GlobalMetadataList from './global-metadata/list';
import GroupList from './group/list';
import NotificationInstanceList from './notifications/notifications-instances';
import { ProxiesList } from './proxies/list/ProxiesList';
import RolesList from './roles/list';
import ConditionsList from './rules/list/conditions-list-component';
import RulesList from './rules/list/rules-list-component';
import ScepProfilesList from './scep-profiles/list';
import TriggerList from './triggers/list';
import UsersList from './users/list';
import { actionAvailabilityFake } from './test-utils/actionAvailabilityFake';
import { setupReactActEnvironment } from './test-utils/reactActEnvironment';
import { useDispatchMock, useSelectorMock } from './test-utils/reactReduxMockModule';

setupReactActEnvironment();

vi.mock('react-redux', async () => await import('./test-utils/reactReduxMockModule'));
vi.mock('utils/useActionAvailability', async () => (await import('./test-utils/actionAvailabilityFake')).actionAvailabilityFakeModule());
vi.mock('react-router', async () => ({
    ...(await import('./test-utils/reactRouterMockModules')).listRouterMockModule,
    useNavigate: () => () => undefined,
}));
vi.mock('components/Widget', async () => (await import('./test-utils/mockModules')).widgetMockModule());
vi.mock('components/CustomTable', async () => (await import('./test-utils/mockModules')).customTableMockModule());
vi.mock('components/Dialog', async () => (await import('./test-utils/mockModules')).dialogMockModule());
vi.mock('components/Container', async () => (await import('./test-utils/mockModules')).containerMockModule());
vi.mock('components/Select', () => ({ default: () => null }));

type ListCase = {
    name: string;
    page: () => ReactElement;
    resource: Resource;
    controls: { tooltip: string; action: ResourceAction; onObjects?: boolean }[];
    filterKey?: string;
};

const createControl = { tooltip: 'Create', action: ResourceAction.Create };
const otherResource = Resource.Certificates;

const lists: ListCase[] = [
    { name: 'Authorities', page: () => <AuthorityList />, resource: Resource.Authorities, controls: [createControl] },
    {
        name: 'Compliance Profiles',
        page: () => <ComplianceProfilesList />,
        resource: Resource.ComplianceProfiles,
        controls: [createControl],
    },
    { name: 'ACME Profiles', page: () => <AcmeProfilesList />, resource: Resource.AcmeProfiles, controls: [createControl] },
    { name: 'SCEP Profiles', page: () => <ScepProfilesList />, resource: Resource.ScepProfiles, controls: [createControl] },
    { name: 'CMP Profiles', page: () => <CmpProfilesList />, resource: Resource.CmpProfiles, controls: [createControl] },
    { name: 'EST Profiles', page: () => <EstProfilesList />, resource: Resource.EstProfiles, controls: [createControl] },
    { name: 'Approval Profiles', page: () => <ApprovalProfilesList />, resource: Resource.ApprovalProfiles, controls: [createControl] },
    { name: 'Credentials', page: () => <CredentialList />, resource: Resource.Credentials, controls: [createControl] },
    { name: 'Groups', page: () => <GroupList />, resource: Resource.Groups, controls: [createControl] },
    { name: 'Users', page: () => <UsersList />, resource: Resource.Users, controls: [createControl] },
    { name: 'Roles', page: () => <RolesList />, resource: Resource.Roles, controls: [createControl] },
    { name: 'Custom Attributes', page: () => <CustomAttributesList />, resource: Resource.Attributes, controls: [createControl] },
    {
        name: 'Global Metadata',
        page: () => <GlobalMetadataList />,
        resource: Resource.Attributes,
        controls: [createControl, { tooltip: 'Promote', action: ResourceAction.Update, onObjects: true }],
    },
    { name: 'Rules', page: () => <RulesList />, resource: Resource.Rules, controls: [createControl], filterKey: WorkflowListKey.rules },
    {
        name: 'Conditions',
        page: () => <ConditionsList />,
        resource: Resource.Rules,
        controls: [createControl],
        filterKey: WorkflowListKey.conditions,
    },
    {
        name: 'Actions',
        page: () => <ActionsList />,
        resource: Resource.Actions,
        controls: [createControl],
        filterKey: WorkflowListKey.actions,
    },
    {
        name: 'Executions',
        page: () => <ExecutionsList />,
        resource: Resource.Actions,
        controls: [createControl],
        filterKey: WorkflowListKey.executions,
    },
    {
        name: 'Triggers',
        page: () => <TriggerList />,
        resource: Resource.Triggers,
        controls: [createControl],
        filterKey: WorkflowListKey.triggers,
    },
    { name: 'Proxies', page: () => <ProxiesList />, resource: Resource.Proxies, controls: [createControl] },
    {
        name: 'Notification Instances',
        page: () => <NotificationInstanceList />,
        resource: Resource.NotificationInstances,
        controls: [createControl],
    },
];

describe('list page Create follows the user permissions', () => {
    let container: HTMLDivElement;
    let root: Root;
    let state = reducers(undefined, { type: '@@INIT' });

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        useDispatchMock.mockReturnValue(vi.fn());
        useSelectorMock.mockImplementation((selector: (value: unknown) => unknown) => selector(state));
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        container.remove();
        vi.clearAllMocks();
    });

    async function render(list: ListCase, granted: ResourceAction[], grantedOn?: Resource) {
        state = reducers(undefined, { type: '@@INIT' });
        if (list.filterKey) state = reducers(state, listFilterActions.setListResource({ key: list.filterKey, resource: otherResource }));
        actionAvailabilityFake.reset(granted, grantedOn);
        await act(async () => root.render(list.page()));
    }

    const button = (tooltip: string) => container.querySelector<HTMLButtonElement>(`button[title="${tooltip}"]`);

    for (const list of lists) {
        describe(list.name, () => {
            it('asks about the resource whose permission Core checks', async () => {
                await render(list, []);

                expect(actionAvailabilityFake.requests.map((request) => request.resource)).toContain(list.resource);
            });

            it('disables each control for a read-only user and names the missing permission', async () => {
                await render(list, [ResourceAction.List, ResourceAction.Detail]);

                for (const control of list.controls) {
                    expect(button(control.tooltip)?.disabled, control.tooltip).toBe(true);
                    expect(button(control.tooltip)?.dataset.reason, control.tooltip).toBe(`You need the ${control.action} permission.`);
                }
            });

            it('enables only the controls whose permission the user holds on the resource', async () => {
                for (const control of list.controls) {
                    await render(list, [control.action], list.resource);

                    for (const other of list.controls) {
                        expect(button(other.tooltip)?.disabled, `${other.tooltip} with ${control.action}`).toBe(
                            other.action !== control.action,
                        );
                    }
                }
            });

            it('disables each control when the permission is held on another resource only', async () => {
                await render(
                    list,
                    list.controls.map((control) => control.action),
                    otherResource,
                );

                for (const control of list.controls) expect(button(control.tooltip)?.disabled, control.tooltip).toBe(true);
            });

            it('accepts object-scoped grants only on the controls that take them', async () => {
                await render(list, []);

                for (const control of list.controls) {
                    const check = actionAvailabilityFake.checks.find((entry) => entry.action === control.action);
                    expect(!!check?.options?.onObjects, control.tooltip).toBe(!!control.onObjects);
                }
            });
        });
    }
});
