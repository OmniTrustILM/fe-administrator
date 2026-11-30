import { useState } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createObjectPermissionStore } from 'components/_pages/test-utils/objectPermissionStore';
import { testInitialState } from 'ducks/test-reducers';
import { Resource, ResourceAction } from 'types/openapi';
import ActionDetail from './index';

type Props = Readonly<{
    executionCount: number;
    isUpdatingAction?: boolean;
}>;

const actionUuid = 'action-1';

const execution = (index: number) => ({
    uuid: `execution-${index}`,
    name: `Execution ${index}`,
    resource: Resource.Certificates,
    items: [],
});

export default function ActionDetailWithStore({ executionCount, isUpdatingAction = false }: Props) {
    const [store] = useState(() =>
        createObjectPermissionStore({
            resource: Resource.Actions,
            uuid: actionUuid,
            allowedActions: [],
            resourceGrants: [{ resource: Resource.Actions, actions: [ResourceAction.Detail, ResourceAction.Update] }],
            preloadedState: {
                rules: {
                    ...testInitialState.rules,
                    actionDetails: {
                        uuid: actionUuid,
                        name: 'Action',
                        resource: Resource.Certificates,
                        executions: Array.from({ length: executionCount }, (_, i) => execution(i + 1)),
                    },
                    isUpdatingAction,
                },
            },
        }),
    );

    return (
        <Provider store={store}>
            <MemoryRouter initialEntries={[`/actions/detail/${actionUuid}`]}>
                <Routes>
                    <Route path="/actions/detail/:id" element={<ActionDetail />} />
                </Routes>
            </MemoryRouter>
        </Provider>
    );
}
