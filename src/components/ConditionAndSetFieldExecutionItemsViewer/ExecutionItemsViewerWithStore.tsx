import type { UnknownAction } from '@reduxjs/toolkit';
import { actions as filterActions, EntityType } from 'ducks/filters';
import { testReducers } from 'ducks/test-reducers';
import { useState } from 'react';
import { Provider, useDispatch } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import { FilterFieldSource, Resource } from 'types/openapi';
import { createRecordingStore } from 'utils/test-helpers';
import ConditionAndSetFieldExecutionItemsViewer from '.';

const execution = {
    uuid: 'execution-1',
    name: 'Execution',
    description: '',
    resource: Resource.Certificates,
    items: [{ fieldSource: FilterFieldSource.Custom, fieldIdentifier: 'stage', data: ['s1', 's2'] }],
};

const refetched = { ...execution, items: [{ ...execution.items[0], data: ['s1', 's2', 's3'] }] };

const isExecutionRead = (action: UnknownAction): action is UnknownAction & { payload: { execution: unknown } } =>
    action.type === 'rules/getExecutionSuccess';

const answeringExecutionReads: typeof testReducers = (state, action) => {
    const next = testReducers(state, action);
    if (!isExecutionRead(action)) return next;
    return { ...next, rules: { ...next.rules, executionDetails: action.payload.execution } };
};

function RefetchButton() {
    const dispatch = useDispatch();
    return (
        <button
            type="button"
            data-testid="refetch-execution"
            onClick={() => dispatch({ type: 'rules/getExecutionSuccess', payload: { execution: refetched } })}
        >
            Refetch
        </button>
    );
}

const loadedFilters = (entity: EntityType) => ({
    entity,
    filter: { availableFilters: [], currentFilters: [], isFetchingFilters: false, hasLoadedFilters: true },
});

/** Mounts the execution-items viewer on an execution detail route, and counts the available-filter fetches per entity. */
export default function ExecutionItemsViewerWithStore() {
    const [fetches, setFetches] = useState<Record<string, number>>({});
    const [store] = useState(() =>
        createRecordingStore(
            {
                rules: { ...testReducers(undefined, { type: '@@init' }).rules, executionDetails: execution },
                filters: { filters: [loadedFilters(EntityType.ACTIONS), loadedFilters(EntityType.ACTIONS_SOURCE)] },
            },
            (action) => {
                if (!filterActions.getAvailableFilters.match(action)) return;
                const { entity } = action.payload;
                setFetches((counts) => ({ ...counts, [entity]: (counts[entity] ?? 0) + 1 }));
            },
            answeringExecutionReads,
        ),
    );

    return (
        <Provider store={store}>
            <MemoryRouter initialEntries={[`/executions/detail/${execution.uuid}`]}>
                <Routes>
                    <Route
                        path="/executions/detail/:id"
                        element={
                            <>
                                <ConditionAndSetFieldExecutionItemsViewer resource={Resource.Certificates} formType="executionItems" />
                                <RefetchButton />
                                <output data-testid="action-fetches">{fetches[EntityType.ACTIONS] ?? 0}</output>
                                <output data-testid="source-fetches">{fetches[EntityType.ACTIONS_SOURCE] ?? 0}</output>
                            </>
                        }
                    />
                </Routes>
            </MemoryRouter>
        </Provider>
    );
}
