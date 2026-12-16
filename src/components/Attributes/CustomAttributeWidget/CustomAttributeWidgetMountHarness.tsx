import { MemoryRouter } from 'react-router';
import { Provider } from 'react-redux';
import { useMemo } from 'react';
import { useRecordingStore } from 'utils/test-helpers';
import { actions as customAttributesActions } from 'ducks/customAttributes';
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

type HarnessProps = {
    resource?: Resource;
    resourceUuid?: string;
    attributes?: AttributeResponseModel[];
    className?: string;
    availableAttributes?: CustomAttributeModel[];
    requires?: Availability;
    definitionsErrorStatus?: number;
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
                resourceCustomAttributesErrorStatus: definitionsErrorStatus,
            },
        }),
        [definitionsErrorStatus, availableAttributes],
    );
    const { store, dispatched } = useRecordingStore(preloaded as never, customAttributesActions.listResourceCustomAttributes);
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
            </MemoryRouter>
        </Provider>
    );
}
