import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { actions } from 'ducks/raProfileRequestAttributes';
import { type OidsTestState, testInitialState } from 'ducks/test-reducers';
import { useMemo } from 'react';
import type { Availability } from 'utils/availability';
import { useRecordingStore } from 'utils/test-helpers';
import RequestAttributesSettings from './RequestAttributesSettings';

// Preload the platform default set as a *defined* value so the component's
// undefined → defined seed transition fires and `loaded` flips true, enabling the editor and
// Save button. Component tests run no epics, so the mount-time getPlatformSettings fetch never
// resolves on its own; a browser-side preloaded store is the supported way to reach the loaded
// state (mirrors SigningRecordsDashboardWithStore). Creating the store inside this component
// keeps it in the browser context — a store built in the Node test body does not transfer.
export default function RequestAttributesSettingsWithStore({
    strict,
    requestAttributes,
    oids,
    requires,
}: Readonly<{ strict?: boolean; requestAttributes?: unknown[]; oids?: Partial<OidsTestState>; requires?: Availability }>) {
    const preloadedState = useMemo(
        () =>
            ({
                raProfileRequestAttributes: {
                    ...testInitialState.raProfileRequestAttributes,
                    defaultSet: { requestAttributes: requestAttributes ?? [], externalCsrValidationStrict: strict },
                },
                oids: { ...testInitialState.oids, ...oids },
            }) as any,
        [strict, requestAttributes, oids],
    );
    const { store, dispatched } = useRecordingStore(preloadedState, actions.updatePlatformDefaultRequestAttributes);
    return (
        <Provider store={store}>
            <MemoryRouter initialEntries={['/platformsettings/request-attributes']}>
                <RequestAttributesSettings requires={requires} />
                {/* Stand-in for the epic's rejection path (CT runs no epics): flips the pending flag
                    back with no success, which is what the editor rolls back on. */}
                <button
                    type="button"
                    data-testid="simulate-rejection"
                    onClick={() =>
                        store.dispatch({
                            type: 'raProfileRequestAttributes/updatePlatformDefaultRequestAttributesFailure',
                            payload: { error: 'Attribute definition is invalid' },
                        })
                    }
                >
                    simulate rejection
                </button>
                <output data-testid="update-platform-default">{JSON.stringify(dispatched.map(({ payload }) => payload))}</output>
            </MemoryRouter>
        </Provider>
    );
}
