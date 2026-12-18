import { configureStore } from '@reduxjs/toolkit';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { actions as acmeActions } from 'ducks/acme-profiles';
import { actions as raActions, selectors as raSelectors } from 'ducks/ra-profiles';
import { reducers } from 'ducks/reducers';

import AcmeProfileForm from './index';

// @ts-expect-error test env flag
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const raProfileWithoutAuthority = { uuid: 'ra-1', name: 'ra-one', enabled: true };

const profile = {
    uuid: 'acme-1',
    name: 'acme1',
    description: '',
    enabled: true,
    raProfile: raProfileWithoutAuthority,
    customAttributes: [],
};

function createStore() {
    return configureStore({
        reducer: reducers,
        middleware: (getDefaultMiddleware) => getDefaultMiddleware({ serializableCheck: false, immutableCheck: false }),
    });
}

describe('AcmeProfileForm (edit mode)', () => {
    let root: Root;
    let container: HTMLDivElement;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    async function renderForm(store: ReturnType<typeof createStore>, beforeDetail: () => void = () => {}) {
        await act(async () => {
            root.render(
                <Provider store={store}>
                    <MemoryRouter initialEntries={['/']}>
                        <AcmeProfileForm acmeProfileId="acme-1" />
                    </MemoryRouter>
                </Provider>,
            );
        });
        await act(async () => beforeDetail());
        await act(async () => {
            store.dispatch(acmeActions.getAcmeProfileSuccess({ acmeProfile: profile as any }));
        });
        await act(async () => {});
    }

    it('drops attribute descriptors left from another RA profile when its own has no authority', async () => {
        const store = createStore();
        const leftover = [{ uuid: 'attr-1', name: 'leftover' }] as any;

        // Seeded once the form is up, so clearing on mount alone would not remove them.
        await renderForm(store, () => {
            store.dispatch(raActions.listIssuanceAttributesDescriptorsSuccess({ uuid: 'ra-other', attributesDescriptors: leftover }));
            store.dispatch(raActions.listRevocationAttributeDescriptorsSuccess({ uuid: 'ra-other', attributesDescriptors: leftover }));
        });

        expect(raSelectors.issuanceAttributes(store.getState())).toBeUndefined();
        expect(raSelectors.revocationAttributes(store.getState())).toBeUndefined();
    });
});
