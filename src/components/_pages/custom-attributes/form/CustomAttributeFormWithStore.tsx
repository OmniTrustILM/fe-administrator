import { useMemo } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import { testInitialState } from 'ducks/test-reducers';
import type { CustomAttributeDetailResponseModel } from 'types/customAttributes';
import type { Resource } from 'types/openapi';
import { useRecordingStore } from 'utils/test-helpers';
import CustomAttributeForm from './index';

export type CustomAttributeFormWithStoreProps = Readonly<{
    customAttribute: CustomAttributeDetailResponseModel;
    resources: Resource[];
}>;

export function CustomAttributeFormWithStore({ customAttribute, resources }: CustomAttributeFormWithStoreProps) {
    const state = useMemo(
        () => ({
            customAttributes: { ...testInitialState.customAttributes, customAttribute, resources },
        }),
        [customAttribute, resources],
    );
    const { store, dispatched } = useRecordingStore(state as never, 'customAttributes/updateCustomAttribute');

    return (
        <Provider store={store}>
            <MemoryRouter initialEntries={[`/customattributes/edit/${customAttribute.uuid}`]}>
                <Routes>
                    <Route path="/customattributes/edit/:id" element={<CustomAttributeForm />} />
                </Routes>
            </MemoryRouter>
            <output data-testid="custom-attribute-payloads">{JSON.stringify(dispatched)}</output>
        </Provider>
    );
}

export default CustomAttributeFormWithStore;
