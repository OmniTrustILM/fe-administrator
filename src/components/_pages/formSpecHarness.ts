import { configureStore } from '@reduxjs/toolkit';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach } from 'vitest';

import { reducers } from 'ducks/reducers';

// A store over the real reducers and no epics: a spec dispatches the responses itself, in the order it tests.
export function createReducerStore() {
    return configureStore({
        reducer: reducers,
        middleware: (getDefaultMiddleware) => getDefaultMiddleware({ serializableCheck: false, immutableCheck: false }),
    });
}

// Gives each test of the enclosing describe a React root on a container of its own.
export function mountRootForEachTest() {
    const mounted = {} as { root: Root; container: HTMLDivElement };

    beforeEach(() => {
        mounted.container = document.createElement('div');
        document.body.appendChild(mounted.container);
        mounted.root = createRoot(mounted.container);
    });

    afterEach(() => {
        act(() => mounted.root.unmount());
        mounted.container.remove();
    });

    return mounted;
}
