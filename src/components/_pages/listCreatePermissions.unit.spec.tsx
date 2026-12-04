import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { reducers } from 'ducks/reducers';
import { Resource, ResourceAction } from 'types/openapi';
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
    useParams: () => ({}),
    useSearchParams: () => [new URLSearchParams(), () => undefined],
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
    controls: { tooltip: string; action: ResourceAction }[];
};

const create = (tooltip = 'Create') => ({ tooltip, action: ResourceAction.Create });

const lists: ListCase[] = [
    { name: 'Authorities', page: () => <AuthorityList />, resource: Resource.Authorities, controls: [create()] },
    { name: 'Compliance Profiles', page: () => <ComplianceProfilesList />, resource: Resource.ComplianceProfiles, controls: [create()] },
    { name: 'ACME Profiles', page: () => <AcmeProfilesList />, resource: Resource.AcmeProfiles, controls: [create()] },
    { name: 'SCEP Profiles', page: () => <ScepProfilesList />, resource: Resource.ScepProfiles, controls: [create()] },
    { name: 'CMP Profiles', page: () => <CmpProfilesList />, resource: Resource.CmpProfiles, controls: [create()] },
    { name: 'EST Profiles', page: () => <EstProfilesList />, resource: Resource.EstProfiles, controls: [create()] },
    { name: 'Approval Profiles', page: () => <ApprovalProfilesList />, resource: Resource.ApprovalProfiles, controls: [create()] },
    { name: 'Credentials', page: () => <CredentialList />, resource: Resource.Credentials, controls: [create()] },
    { name: 'Groups', page: () => <GroupList />, resource: Resource.Groups, controls: [create()] },
    { name: 'Users', page: () => <UsersList />, resource: Resource.Users, controls: [create()] },
    { name: 'Roles', page: () => <RolesList />, resource: Resource.Roles, controls: [create()] },
    { name: 'Custom Attributes', page: () => <CustomAttributesList />, resource: Resource.Attributes, controls: [create()] },
    {
        name: 'Global Metadata',
        page: () => <GlobalMetadataList />,
        resource: Resource.Attributes,
        controls: [create(), { tooltip: 'Promote', action: ResourceAction.Update }],
    },
    { name: 'Rules', page: () => <RulesList />, resource: Resource.Rules, controls: [create()] },
    { name: 'Conditions', page: () => <ConditionsList />, resource: Resource.Rules, controls: [create()] },
    { name: 'Actions', page: () => <ActionsList />, resource: Resource.Actions, controls: [create()] },
    { name: 'Executions', page: () => <ExecutionsList />, resource: Resource.Actions, controls: [create()] },
    { name: 'Triggers', page: () => <TriggerList />, resource: Resource.Triggers, controls: [create()] },
    { name: 'Proxies', page: () => <ProxiesList />, resource: Resource.Proxies, controls: [create()] },
    {
        name: 'Notification Instances',
        page: () => <NotificationInstanceList />,
        resource: Resource.NotificationInstances,
        controls: [create()],
    },
];

describe('list page Create follows the user permissions', () => {
    let container: HTMLDivElement;
    let root: Root;
    const state = reducers(undefined, { type: '@@INIT' });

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

    async function render(list: ListCase, granted: ResourceAction[]) {
        actionAvailabilityFake.reset(granted);
        await act(async () => root.render(list.page()));
    }

    const button = (tooltip: string) => container.querySelector<HTMLButtonElement>(`button[title="${tooltip}"]`);

    for (const list of lists) {
        describe(list.name, () => {
            it('asks about the resource whose permission Core checks', async () => {
                await render(list, []);

                expect(actionAvailabilityFake.requests.map((request) => request.resource)).toContain(list.resource);
            });

            it('disables each control for a read-only user', async () => {
                await render(list, [ResourceAction.List, ResourceAction.Detail]);

                for (const control of list.controls) expect(button(control.tooltip)?.disabled, control.tooltip).toBe(true);
            });

            it('enables each control for a user holding its permission', async () => {
                for (const control of list.controls) {
                    await render(list, [control.action]);

                    expect(button(control.tooltip)?.disabled, control.tooltip).toBe(false);
                }
            });
        });
    }
});
