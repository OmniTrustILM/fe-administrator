import { MemoryRouter } from 'react-router';
import { Provider } from 'react-redux';
import { useEffect, useMemo } from 'react';
import { overlaySliceReducer, useRecordingStore } from 'utils/test-helpers';
import customAttributesReducer, { actions as customAttributesActions } from 'ducks/customAttributes';
import CustomAttributeWidget from './index';
import type { AttributeResponseModel, CustomAttributeModel } from 'types/attributes';
import { Resource, AttributeType, AttributeContentType, ResourceAction, PlatformEnum } from 'types/openapi';
import type { Availability } from 'utils/availability';

function minimalDescriptor(overrides: Partial<CustomAttributeModel> = {}): CustomAttributeModel {
    return {
        uuid: 'attr-1',
        name: 'testAttr',
        type: AttributeType.Custom,
        contentType: AttributeContentType.String,
        properties: {
            label: 'Test Attribute',
            readOnly: false,
            required: false,
            list: false,
            multiSelect: false,
            visible: true,
        },
        description: 'Test description',
        ...overrides,
    } as CustomAttributeModel;
}

const DEFAULT_DESCRIPTORS = [minimalDescriptor()];

const listed = (definitions: CustomAttributeModel[]) => customAttributesActions.listResourceCustomAttributesSuccess(definitions);
const refused = (status: number) => customAttributesActions.listResourceCustomAttributesFailure({ error: 'Failed', status });

const REDUCER = overlaySliceReducer('customAttributes', customAttributesReducer as never, [
    customAttributesActions.listResourceCustomAttributes,
    customAttributesActions.listResourceCustomAttributesSuccess,
    customAttributesActions.listResourceCustomAttributesFailure,
]);

type HarnessProps = {
    resource?: Resource;
    resourceUuid?: string;
    attributes?: AttributeResponseModel[];
    className?: string;
    availableAttributes?: CustomAttributeModel[];
    requires?: Availability;
    /** The status Core refuses the definitions with; they are listed when omitted. */
    definitionsErrorStatus?: number;
    /** Leaves every definitions request unanswered, for the spec to answer through the harness buttons. */
    holdDefinitions?: boolean;
};

/**
 * Creates store and renders CustomAttributeWidget in browser (for CT).
 * Store is created on render so it has customAttributes slice.
 */
export default function CustomAttributeWidgetMountHarness({
    resource = Resource.Certificates,
    resourceUuid = 'test-resource-uuid',
    attributes,
    className,
    availableAttributes = DEFAULT_DESCRIPTORS,
    requires,
    definitionsErrorStatus,
    holdDefinitions = false,
}: Readonly<HarnessProps>) {
    const preloaded = useMemo(
        () => ({
            enums: {
                platformEnums: {
                    [PlatformEnum.Resource]: { [Resource.Attributes]: { code: Resource.Attributes, label: 'Attribute' } },
                    [PlatformEnum.ResourceAction]: { [ResourceAction.Members]: { code: ResourceAction.Members, label: 'Members' } },
                },
            },
            customAttributes: {
                resourceCustomAttributes: availableAttributes,
                resourceCustomAttributesContents: [],
                secondaryResourceCustomAttributes: [],
                isFetchingResourceCustomAttributes: false,
                isUpdatingContent: false,
            },
        }),
        [availableAttributes],
    );
    const { store, dispatched } = useRecordingStore(preloaded as never, customAttributesActions.listResourceCustomAttributes, REDUCER);

    const requests = dispatched.length;
    const listDefinitions = () => store.dispatch(listed(availableAttributes));
    const refuseDefinitions = () => store.dispatch(refused(403));

    useEffect(() => {
        if (holdDefinitions || requests === 0) return;
        store.dispatch(definitionsErrorStatus === undefined ? listed(availableAttributes) : refused(definitionsErrorStatus));
    }, [requests, holdDefinitions, definitionsErrorStatus, availableAttributes, store]);
    return (
        <Provider store={store}>
            <MemoryRouter>
                <CustomAttributeWidget
                    resource={resource}
                    resourceUuid={resourceUuid}
                    attributes={attributes}
                    className={className}
                    requires={requires}
                />
                <pre data-testid="listed-definitions">{JSON.stringify(dispatched)}</pre>
                <button
                    type="button"
                    data-testid="request-definitions"
                    onClick={() => store.dispatch(customAttributesActions.listResourceCustomAttributes(resource))}
                >
                    request definitions
                </button>
                <button type="button" data-testid="list-definitions" onClick={listDefinitions}>
                    list definitions
                </button>
                <button type="button" data-testid="refuse-definitions" onClick={refuseDefinitions}>
                    refuse definitions
                </button>
            </MemoryRouter>
        </Provider>
    );
}
