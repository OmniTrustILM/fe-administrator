import type { ApiClients } from '../../api';
import FilterWidget from 'components/FilterWidget';
import FilterWidgetRuleAction from 'components/FilterWidgetRuleAction';
import { EntityType, actions as filterActions } from 'ducks/filters';
import { actions as rulesActions, selectors as rulesSelectors } from 'ducks/rules';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useParams } from 'react-router';
import type { Resource } from 'types/openapi';
import type { Availability } from 'utils/availability';
import { conditionGroupToFilter, filterToConditionItems } from 'utils/rules';
type FormType = 'conditionItems' | 'executionItems';

interface ConditionGroupFormFilterProps {
    resource: Resource;
    formType: FormType;
    requires?: Availability;
}

const ConditionAndSetFieldExecutionItemsViewer = ({ resource, formType, requires }: ConditionGroupFormFilterProps) => {
    const denied = !!requires && !requires.available;
    const { id } = useParams();
    const editMode = useMemo(() => !!id, [id]);

    const conditionDetails = useSelector(rulesSelectors.conditionDetails);
    const isFetchingConditionDetails = useSelector(rulesSelectors.isFetchingConditionDetails);
    const isUpdatingCondition = useSelector(rulesSelectors.isUpdatingCondition);

    const executionDetails = useSelector(rulesSelectors.executionDetails);
    const isFetchingExecutionDetails = useSelector(rulesSelectors.isFetchingExecutionDetails);
    const isUpdatingExecution = useSelector(rulesSelectors.isUpdatingExecution);

    // Each server copy rehydrates the editor, so a rejected save's refetch puts back what the save removed.
    const hydratedFrom = useRef<typeof conditionDetails>(undefined);

    const dispatch = useDispatch();

    // A new identity refetches the available filters, which unmounts the badges and drops focus from them.
    const getConditionFiltersApi = useCallback(
        (apiClients: ApiClients) => apiClients.resources.listResourceRuleFilterFields({ resource }),
        [resource],
    );
    const getSettableFiltersApi = useCallback(
        (apiClients: ApiClients) => apiClients.resources.listResourceRuleFilterFields({ resource, settable: true }),
        [resource],
    );

    useEffect(() => {
        dispatch(filterActions.setCurrentFilters({ currentFilters: [], entity: EntityType.CONDITIONS }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!id) return;

        if (formType === 'conditionItems' && id !== conditionDetails?.uuid) {
            dispatch(rulesActions.getCondition({ conditionUuid: id }));
        }

        if (formType === 'executionItems' && id !== executionDetails?.uuid) {
            dispatch(rulesActions.getExecution({ executionUuid: id }));
        }
    }, [id, dispatch, formType, conditionDetails?.uuid, executionDetails?.uuid]);

    useEffect(() => {
        if (!editMode || !id || formType !== 'conditionItems') return;
        if (conditionDetails?.uuid !== id || hydratedFrom.current === conditionDetails) return;
        hydratedFrom.current = conditionDetails;
        const currentFilters = conditionGroupToFilter(conditionDetails.items ?? []);
        dispatch(filterActions.setCurrentFilters({ currentFilters, entity: EntityType.CONDITIONS }));
    }, [editMode, conditionDetails, dispatch, formType, id]);

    useEffect(() => {
        return () => {
            // The filters are cleared here, so a remount, StrictMode's replay included, must hydrate them again.
            hydratedFrom.current = undefined;
            dispatch(filterActions.setCurrentFilters({ currentFilters: [], entity: EntityType.CONDITIONS }));
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const renderFilterWidgetForConditionItems = useMemo(() => {
        if (formType !== 'conditionItems' || !id || !conditionDetails) return null;
        const disableBadgeRemove = denied || conditionDetails.items.length === 1 || isFetchingConditionDetails || isUpdatingCondition;
        const isBusy = isFetchingConditionDetails || isUpdatingCondition;
        return (
            <div>
                <FilterWidget
                    busyBadges={isBusy}
                    entity={EntityType.CONDITIONS}
                    title={'Condition Items'}
                    getAvailableFiltersApi={getConditionFiltersApi}
                    disableBadgeRemove={disableBadgeRemove}
                    requires={requires}
                    onFilterUpdate={(currentFilters) => {
                        const currentCondition = filterToConditionItems(currentFilters);
                        dispatch(
                            rulesActions.updateCondition({
                                conditionUuid: id,
                                condition: {
                                    items: currentCondition,
                                    description: conditionDetails.description ?? '',
                                },
                            }),
                        );
                    }}
                />
            </div>
        );
    }, [
        getConditionFiltersApi,
        dispatch,
        formType,
        id,
        conditionDetails,
        isFetchingConditionDetails,
        isUpdatingCondition,
        requires,
        denied,
    ]);

    const renderFilterWidgetForExecutionItems = useMemo(() => {
        if (formType !== 'executionItems' || !id || !executionDetails) return null;
        const disableBadgeRemove = denied || executionDetails.items.length === 1 || isFetchingExecutionDetails || isUpdatingExecution;

        const isBusy = isFetchingExecutionDetails || isUpdatingExecution;
        return (
            <div>
                {
                    <FilterWidgetRuleAction
                        entity={EntityType.ACTIONS}
                        sourceEntity={EntityType.ACTIONS_SOURCE}
                        title="Execution Items"
                        busyBadges={isBusy}
                        disableBadgeRemove={disableBadgeRemove}
                        requires={requires}
                        getAvailableFiltersApi={getSettableFiltersApi}
                        getSourceAvailableFiltersApi={getConditionFiltersApi}
                        ExecutionsList={executionDetails.items}
                        onActionsUpdate={(currentExecutionItems) => {
                            dispatch(
                                rulesActions.updateExecution({
                                    executionUuid: id,
                                    execution: {
                                        items: currentExecutionItems,
                                        description: executionDetails.description,
                                    },
                                }),
                            );
                        }}
                    />
                }
            </div>
        );
    }, [
        getSettableFiltersApi,
        getConditionFiltersApi,
        dispatch,
        formType,
        id,
        executionDetails,
        isFetchingExecutionDetails,
        isUpdatingExecution,
        requires,
        denied,
    ]);

    const renderWidgetConditionViewer = useMemo(() => {
        switch (formType) {
            case 'conditionItems':
                return renderFilterWidgetForConditionItems;

            case 'executionItems':
                return renderFilterWidgetForExecutionItems;

            default:
                return null;
        }
    }, [formType, renderFilterWidgetForConditionItems, renderFilterWidgetForExecutionItems]);

    return <div>{renderWidgetConditionViewer}</div>;
};

export default ConditionAndSetFieldExecutionItemsViewer;
