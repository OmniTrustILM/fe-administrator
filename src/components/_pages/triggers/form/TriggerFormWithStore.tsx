import { useMemo } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { testInitialState } from 'ducks/test-reducers';
import { Resource, ResourceEvent } from 'types/openapi';
import { useRecordingStore } from 'utils/test-helpers';
import TriggerForm from './index';

const EVENTS = [{ event: ResourceEvent.CertificateDiscovered, producedResource: Resource.Certificates }];
const RULES = [{ uuid: 'rule-1', name: 'Expiring soon', resource: Resource.Certificates }];
const ACTIONS = [{ uuid: 'action-1', name: 'Notify owner', resource: Resource.Certificates }];

/** Mounts the trigger form with one event, rule and action for certificates, and records the createTrigger actions it dispatches. */
export default function TriggerFormWithStore() {
    const state = useMemo(
        () => ({
            resource: { ...testInitialState.resource, allResourceEvents: EVENTS },
            rules: { ...testInitialState.rules, rules: RULES, actionsList: ACTIONS },
        }),
        [],
    );
    const { store, dispatched } = useRecordingStore(state, 'rules/createTrigger');

    return (
        <Provider store={store}>
            <MemoryRouter>
                <TriggerForm />
            </MemoryRouter>
            <output data-testid="trigger-actions">{JSON.stringify(dispatched)}</output>
        </Provider>
    );
}
