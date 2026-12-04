import DetailPageSkeleton from 'components/DetailPageSkeleton';
import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import Dialog from 'components/Dialog';
import EditNameDescriptionDialog from 'components/EditNameDescriptionDialog';
import { EnumValueDescription } from 'components/EnumDescription';
import FlowChart from 'components/FlowChart';
import TabLayout from 'components/Layout/TabLayout';
import Switch from 'components/Switch';
import Tooltip from 'components/Tooltip';
import Widget from 'components/Widget';
import { propertyValueActionsHeaders } from 'utils/automationDetailUtils';
import { getEditAndDeleteWidgetButtons } from 'utils/widget';
import { actions as alertActions } from 'ducks/alerts';
import { selectors as enumSelectors, getEnumLabel } from 'ducks/enums';
import { actions as rulesActions, selectors as rulesSelectors } from 'ducks/rules';
import { useTransformTriggerObjectToNodesAndEdges } from 'ducks/transform/rules';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useParams } from 'react-router';
import Button from 'components/Button';
import { PlatformEnum, Resource, ResourceAction } from 'types/openapi';
import type { Availability } from 'utils/availability';
import { useActionAvailability } from 'utils/useActionAvailability';
import { DeviceType, useDeviceType } from 'utils/common-hooks';
import Breadcrumb from 'components/Breadcrumb';
import { Trash2 } from 'lucide-react';

interface SelectChangeValue {
    value: string;
    label: string;
}
function IgnoreTriggerSwitch({
    checked,
    requires,
    onChange,
}: Readonly<{ checked: boolean; requires: Availability; onChange: (checked: boolean) => void }>) {
    const toggle = <Switch id="ignoreTrigger" checked={checked} disabled={!requires.available} onChange={onChange} />;
    if (requires.available || !requires.reason) return toggle;
    return (
        <Tooltip content={requires.reason}>
            <span className="inline-flex">{toggle}</span>
        </Tooltip>
    );
}

const TriggerDetails = () => {
    const { id } = useParams();
    const can = useActionAvailability(Resource.Triggers);
    const dispatch = useDispatch();
    const triggerDetails = useSelector(rulesSelectors.triggerDetails);
    const isUpdatingTrigger = useSelector(rulesSelectors.isUpdatingTrigger);
    const eventNameEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.ResourceEvent));
    const isFetchingTriggerDetail = useSelector(rulesSelectors.isFetchingTriggerDetail);
    const resourceTypeEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.Resource));
    const actions = useSelector(rulesSelectors.actionsList);
    const rules = useSelector(rulesSelectors.rules);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [confirmIgnoreTrigger, setConfirmIgnoreTrigger] = useState(false);
    const [isEditOpen, setIsEditOpen] = useState(false);
    const triggerTypeEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.TriggerType));
    const deviceType = useDeviceType();
    const resourceEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.Resource));

    const defaultViewport = useMemo(() => {
        const xOffset = deviceType === DeviceType.Mobile ? -150 : 300;
        return {
            zoom: 0.5,
            x: deviceType === DeviceType.Tablet ? -50 : xOffset,
            y: 0,
        };
    }, [deviceType]);
    const { nodes, edges } = useTransformTriggerObjectToNodesAndEdges(triggerDetails, rules, actions);

    const getFreshDetails = useCallback(() => {
        if (!id) return;
        dispatch(rulesActions.getTrigger({ triggerUuid: id }));
    }, [dispatch, id]);

    useEffect(() => {
        getFreshDetails();
    }, [getFreshDetails]);

    useEffect(() => {
        dispatch(rulesActions.listActions({ resource: triggerDetails?.resource }));
        dispatch(rulesActions.listRules({ resource: triggerDetails?.resource }));
    }, [triggerDetails, dispatch]);

    const isBusy = useMemo(() => isUpdatingTrigger || isFetchingTriggerDetail, [isUpdatingTrigger, isFetchingTriggerDetail]);

    const actionsOptions = useMemo(() => {
        if (actions === undefined) return [];
        return actions
            .map((execution) => {
                return { value: execution.uuid, label: execution.name };
            })
            .filter((execution) => !triggerDetails?.actions?.map((action) => action.uuid).includes(execution.value));
    }, [actions, triggerDetails]);

    const rulesOptions = useMemo(() => {
        if (triggerDetails === undefined) return [];
        return rules
            .map((rule) => {
                return { value: rule.uuid, label: rule.name };
            })
            .filter((rule) => !triggerDetails?.rules.map((rule) => rule.uuid).includes(rule.value));
    }, [triggerDetails, rules]);

    const onDeleteConfirmed = useCallback(() => {
        if (!id) return;
        dispatch(rulesActions.deleteTrigger({ triggerUuid: id }));
        setConfirmDelete(false);
    }, [dispatch, id]);

    const onIgnoreTriggerConfirmed = useCallback(() => {
        if (!triggerDetails) return;
        dispatch(
            rulesActions.updateTrigger({
                triggerUuid: triggerDetails.uuid,
                trigger: {
                    ignoreTrigger: true,
                    description: triggerDetails.description || '',
                    rulesUuids: triggerDetails?.rules.map((rule) => rule.uuid) || [],
                    resource: triggerDetails.resource,
                    type: triggerDetails.type,
                    actionsUuids: [],
                    event: triggerDetails.event,
                },
            }),
        );
        setConfirmIgnoreTrigger(false);
    }, [dispatch, triggerDetails]);

    const onEditSubmit = useCallback(
        ({ name, description }: { name: string; description: string }) => {
            if (!id || !triggerDetails) return;
            dispatch(
                rulesActions.updateTrigger({
                    triggerUuid: id,
                    trigger: {
                        name,
                        description,
                        ignoreTrigger: triggerDetails.ignoreTrigger,
                        resource: triggerDetails.resource,
                        type: triggerDetails.type,
                        actionsUuids: triggerDetails?.actions.map((action) => action.uuid) || [],
                        rulesUuids: triggerDetails?.rules.map((rule) => rule.uuid) || [],
                        event: triggerDetails.event,
                    },
                }),
            );
            setIsEditOpen(false);
        },
        [dispatch, id, triggerDetails],
    );

    const onUpdateActionsConfirmed = useCallback(
        (newValues: SelectChangeValue[]) => {
            if (!id || !triggerDetails) return;

            const newActionsUuids = newValues.map((newAction) => newAction.value);

            const previousAndNewActionsUuid = triggerDetails?.actions.map((action) => action.uuid);
            const allActionsUuids = [...(previousAndNewActionsUuid || []), ...newActionsUuids];
            dispatch(
                rulesActions.updateTrigger({
                    triggerUuid: id,
                    trigger: {
                        actionsUuids: allActionsUuids,
                        ignoreTrigger: false,
                        resource: triggerDetails.resource,
                        type: triggerDetails.type,
                        rulesUuids: triggerDetails?.rules.map((rule) => rule.uuid) || [],
                        description: triggerDetails.description || '',
                        event: triggerDetails.event,
                    },
                }),
            );
        },
        [dispatch, id, triggerDetails],
    );

    const onUpdateRulesConfirmed = useCallback(
        (newValues: SelectChangeValue[]) => {
            if (!id || !triggerDetails) return;

            const newRulesUuids = newValues.map((newRule) => newRule.value);

            const previousAndNewRulesUuid = triggerDetails?.rules.map((rule) => rule.uuid);
            const allRules = [...(previousAndNewRulesUuid || []), ...newRulesUuids];

            dispatch(
                rulesActions.updateTrigger({
                    triggerUuid: id,
                    trigger: {
                        rulesUuids: allRules,
                        ignoreTrigger: triggerDetails.ignoreTrigger,
                        resource: triggerDetails.resource,
                        type: triggerDetails.type,
                        actionsUuids: triggerDetails?.actions.map((action) => action.uuid) || [],
                        description: triggerDetails.description || '',
                        event: triggerDetails.event,
                    },
                }),
            );
        },
        [dispatch, id, triggerDetails],
    );

    const onDeleteAction = useCallback(
        (actionUuid: string) => {
            if (!id || !triggerDetails) return;

            const updatedActionsUuid = triggerDetails?.actions.filter((action) => action.uuid !== actionUuid).map((action) => action.uuid);
            dispatch(
                rulesActions.updateTrigger({
                    triggerUuid: id,
                    trigger: {
                        description: triggerDetails?.description || '',
                        rulesUuids: triggerDetails?.rules.map((rule) => rule.uuid) || [],
                        ignoreTrigger: triggerDetails.ignoreTrigger,
                        resource: triggerDetails.resource,
                        type: triggerDetails.type,
                        actionsUuids: updatedActionsUuid,
                        event: triggerDetails.event,
                    },
                }),
            );
        },
        [dispatch, id, triggerDetails],
    );

    const onDeleteRule = useCallback(
        (ruleUuid: string) => {
            if (!id || !triggerDetails) return;

            const updatedRules = triggerDetails?.rules.filter((rule) => rule.uuid !== ruleUuid).map((rule) => rule.uuid);

            dispatch(
                rulesActions.updateTrigger({
                    triggerUuid: id,
                    trigger: {
                        rulesUuids: updatedRules,
                        description: triggerDetails.description || '',
                        ignoreTrigger: triggerDetails.ignoreTrigger,
                        resource: triggerDetails.resource,
                        type: triggerDetails.type,
                        actionsUuids: triggerDetails?.actions.map((action) => action.uuid) || [],
                        event: triggerDetails.event,
                    },
                }),
            );
        },
        [dispatch, id, triggerDetails],
    );

    const buttons = useMemo(() => getEditAndDeleteWidgetButtons(() => setIsEditOpen(true), setConfirmDelete, can), [can]);
    const triggerDetailHeader = propertyValueActionsHeaders;

    const triggerDetailsData: TableDataRow[] = useMemo(
        () =>
            triggerDetails && !isFetchingTriggerDetail
                ? [
                      {
                          id: 'uuid',
                          columns: ['UUID', triggerDetails.uuid, ''],
                      },
                      {
                          id: 'name',
                          columns: ['Name', triggerDetails.name, ''],
                      },
                      {
                          id: 'ignoreTrigger',
                          columns: [
                              'Ignore Trigger',
                              <IgnoreTriggerSwitch
                                  key="ignoreTrigger"
                                  checked={triggerDetails.ignoreTrigger}
                                  requires={can(ResourceAction.Update)}
                                  onChange={(checked) => {
                                      if (checked) {
                                          setConfirmIgnoreTrigger(true);
                                      } else {
                                          dispatch(alertActions.info('Please add actions from the actions table'));
                                      }
                                  }}
                              />,
                              '',
                          ],
                      },
                      {
                          id: 'triggerType',
                          columns: ['Trigger Type', getEnumLabel(triggerTypeEnum, triggerDetails.type ?? ''), ''],
                      },
                      {
                          id: 'eventName',
                          columns: [
                              'Event Name',
                              <span key="eventName" className="inline-flex items-center gap-1">
                                  {getEnumLabel(eventNameEnum, triggerDetails.event ?? '')}
                                  <EnumValueDescription platformEnum={PlatformEnum.ResourceEvent} value={triggerDetails.event} />
                              </span>,
                              '',
                          ],
                      },
                      {
                          id: 'resource',
                          columns: ['Resource', getEnumLabel(resourceTypeEnum, triggerDetails.resource), ''],
                      },
                      {
                          id: 'description',
                          columns: ['Description', triggerDetails.description ?? '', ''],
                      },
                  ]
                : [],
        [triggerTypeEnum, triggerDetails, resourceTypeEnum, eventNameEnum, dispatch, isFetchingTriggerDetail, can],
    );

    const actionsDataHeader = useMemo(
        () => [
            {
                id: 'name',
                content: 'Name',
            },
            {
                id: 'description',
                content: 'Description',
            },
            {
                id: 'actions',
                content: 'Actions',
            },
        ],
        [],
    );

    const actionsData: TableDataRow[] = useMemo(() => {
        const isLastAction = triggerDetails?.actions?.length === 1;
        const isDeleteDisabled = isLastAction || isUpdatingTrigger || isFetchingTriggerDetail;

        const actionsData = triggerDetails?.actions.length
            ? triggerDetails?.actions.map((action) => {
                  return {
                      id: action.uuid,
                      columns: [
                          <Link key="name" to={`../../actions/detail/${action.uuid}`}>
                              {action.name}
                          </Link>,
                          action.description || '',
                          <Button
                              key="delete"
                              variant="transparent"
                              color="danger"
                              title="Delete Action"
                              disabledTooltip={
                                  isLastAction ? 'Cannot delete this action as there are no other actions in the trigger' : undefined
                              }
                              requires={can(ResourceAction.Update)}
                              onClick={() => {
                                  onDeleteAction(action.uuid);
                              }}
                              disabled={isDeleteDisabled}
                          >
                              <Trash2 size={16} />
                          </Button>,
                      ],
                  };
              })
            : [];

        return actionsData;
    }, [triggerDetails, onDeleteAction, isUpdatingTrigger, isFetchingTriggerDetail, can]);

    const rulesHeader: TableHeader[] = useMemo(
        () => [
            {
                id: 'name',
                content: 'Name',
            },
            {
                id: 'description',
                content: 'Description',
            },
            {
                id: 'actions',
                content: 'Actions',
            },
        ],
        [],
    );

    const rulesData: TableDataRow[] = useMemo(
        () =>
            triggerDetails?.rules.length
                ? triggerDetails?.rules.map((rule) => {
                      return {
                          id: rule.uuid,
                          columns: [
                              <Link key="name" to={`../../rules/detail/${rule.uuid}`}>
                                  {rule.name}
                              </Link>,
                              rule.description || '',
                              <Button
                                  key="delete"
                                  variant="transparent"
                                  color="danger"
                                  title="Delete Rule"
                                  requires={can(ResourceAction.Update)}
                                  onClick={() => {
                                      onDeleteRule(rule.uuid);
                                  }}
                                  disabled={isUpdatingTrigger}
                              >
                                  <Trash2 size={16} />
                              </Button>,
                          ],
                      };
                  })
                : [],
        [triggerDetails, isUpdatingTrigger, onDeleteRule, can],
    );

    if (isFetchingTriggerDetail) {
        return <DetailPageSkeleton layout="tabs" tabCount={2} />;
    }

    return (
        <div>
            <Breadcrumb
                items={[
                    { label: `${getEnumLabel(resourceEnum, Resource.Triggers)} Inventory`, href: '/triggers' },
                    { label: triggerDetails?.name || 'Trigger Details', href: '' },
                ]}
            />
            <TabLayout
                tabUrlParam="tab"
                tabs={[
                    {
                        title: 'Trigger Details',
                        content: (
                            <Widget noBorder>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <Widget
                                            refreshAction={getFreshDetails}
                                            busy={isBusy}
                                            title="Trigger Details"
                                            titleSize="large"
                                            widgetButtons={buttons}
                                        >
                                            <CustomTable data={triggerDetailsData} headers={triggerDetailHeader} />
                                        </Widget>
                                    </div>
                                    <div>
                                        <Widget
                                            busy={isBusy}
                                            title="Actions"
                                            titleSize="large"
                                            widgetInfoCard={{
                                                title: 'Information',
                                                description: 'Actions is named set of actions for selected trigger',
                                            }}
                                        >
                                            <CustomTable
                                                data={actionsData}
                                                headers={actionsDataHeader}
                                                newRowWidgetProps={{
                                                    isBusy: isUpdatingTrigger,
                                                    newItemsList: actionsOptions,
                                                    onAddClick: onUpdateActionsConfirmed,
                                                    requires: can(ResourceAction.Update),
                                                }}
                                            />
                                        </Widget>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                                    <div>
                                        <Widget busy={isBusy} title="Rules" titleSize="large">
                                            <CustomTable
                                                data={rulesData}
                                                headers={rulesHeader}
                                                newRowWidgetProps={{
                                                    isBusy: isUpdatingTrigger,
                                                    newItemsList: rulesOptions,
                                                    onAddClick: onUpdateRulesConfirmed,
                                                    requires: can(ResourceAction.Update),
                                                }}
                                            />
                                        </Widget>
                                    </div>
                                </div>
                            </Widget>
                        ),
                    },
                    {
                        title: 'Flow',
                        content: (
                            <FlowChart
                                busy={isBusy}
                                flowChartTitle="Trigger Flow"
                                flowChartEdges={edges}
                                flowChartNodes={nodes}
                                defaultViewport={defaultViewport}
                                flowDirection="STAR"
                                legends={[
                                    {
                                        color: '#afbbdb',
                                        icon: 'fa fa-rocket',
                                        label: 'Trigger',
                                    },
                                    {
                                        color: '#1ab394e1',
                                        icon: 'fa fa-bolt',
                                        label: 'Action',
                                    },

                                    {
                                        color: '#2798E7',
                                        icon: 'fa fa-book',
                                        label: 'Rule',
                                    },
                                    {
                                        color: '#a5b4fc',
                                        icon: 'fa fa-filter',
                                        label: 'Condition',
                                    },
                                    {
                                        color: '#a5b4fc',
                                        icon: 'fa fa-cogs',
                                        label: 'Execution',
                                    },
                                ]}
                            />
                        ),
                    },
                ]}
            />

            <EditNameDescriptionDialog
                isOpen={isEditOpen}
                caption="Edit Trigger"
                name={triggerDetails?.name || ''}
                description={triggerDetails?.description || ''}
                isUpdating={isUpdatingTrigger}
                onClose={() => setIsEditOpen(false)}
                onSubmit={onEditSubmit}
            />

            <Dialog
                isOpen={confirmDelete}
                caption={`Delete a Trigger`}
                body={`You are about to delete a Trigger. Is this what you want to do?`}
                toggle={() => setConfirmDelete(false)}
                icon="delete"
                buttons={[
                    { color: 'danger', onClick: onDeleteConfirmed, body: 'Delete' },
                    { color: 'secondary', variant: 'outline', onClick: () => setConfirmDelete(false), body: 'Cancel' },
                ]}
            />

            <Dialog
                isOpen={confirmIgnoreTrigger}
                caption={`Ignore Trigger`}
                body={`You are about to mark this trigger as ignore trigger. This will remove all actions from the trigger. Is this what you want to do?`}
                toggle={() => setConfirmIgnoreTrigger(false)}
                buttons={[
                    { color: 'warning', onClick: onIgnoreTriggerConfirmed, body: 'Ignore & remove actions' },
                    { color: 'secondary', variant: 'outline', onClick: () => setConfirmIgnoreTrigger(false), body: 'Cancel' },
                ]}
            />
        </div>
    );
};

export default TriggerDetails;
