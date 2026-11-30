import { useState } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createObjectPermissionStore } from 'components/_pages/test-utils/objectPermissionStore';
import { testInitialState } from 'ducks/test-reducers';
import { Resource, ResourceAction } from 'types/openapi';
import TriggerDetail from './index';

type Props = Readonly<{
    actionCount: number;
    isUpdatingTrigger?: boolean;
}>;

const triggerUuid = 'trigger-1';

const triggerAction = (index: number) => ({ uuid: `trigger-action-${index}`, name: `Trigger action ${index}`, executions: [] });

export default function TriggerDetailWithStore({ actionCount, isUpdatingTrigger = false }: Props) {
    const [store] = useState(() =>
        createObjectPermissionStore({
            resource: Resource.Triggers,
            uuid: triggerUuid,
            allowedActions: [],
            resourceGrants: [{ resource: Resource.Triggers, actions: [ResourceAction.Detail, ResourceAction.Update] }],
            preloadedState: {
                rules: {
                    ...testInitialState.rules,
                    triggerDetails: {
                        uuid: triggerUuid,
                        name: 'Trigger',
                        resource: Resource.Certificates,
                        ignoreTrigger: false,
                        rules: [],
                        actions: Array.from({ length: actionCount }, (_, i) => triggerAction(i + 1)),
                    },
                    isUpdatingTrigger,
                },
            },
        }),
    );

    return (
        <Provider store={store}>
            <MemoryRouter initialEntries={[`/triggers/detail/${triggerUuid}`]}>
                <Routes>
                    <Route path="/triggers/detail/:id" element={<TriggerDetail />} />
                </Routes>
            </MemoryRouter>
        </Provider>
    );
}
