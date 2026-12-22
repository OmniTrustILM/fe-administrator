import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, Controller, FormProvider } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import Select from 'components/Select';
import { LockWidgetNameEnum } from 'types/user-interface';
import { actions as customAttributesActions, selectors as customAttributesSelectors } from '../../../ducks/customAttributes';
import type { AttributeResponseModel, BaseAttributeContentModel } from '../../../types/attributes';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { PlatformEnum, Resource, ResourceAction } from '../../../types/openapi';
import { type Availability, missingPermissionReason } from 'utils/availability';
import ContentValueField from '../../Input/DynamicContent/ContentValueField';
import Widget from '../../Widget';
import AttributeViewer, { ATTRIBUTE_VIEWER_TYPE } from '../AttributeViewer';

export type Props = {
    resource: Resource;
    resourceUuid: string;
    attributes: AttributeResponseModel[] | undefined;
    className?: string;
    noBorder?: boolean;
    /** Whether the user may change the object's custom attributes; without it they stay editable unless Core refuses the definitions. */
    requires?: Availability;
};

export default function CustomAttributeWidget({ resource, resourceUuid, attributes, className, noBorder, requires }: Readonly<Props>) {
    const dispatch = useDispatch();
    // A Members grant on some attributes only is invisible in the profile, so Core's answer decides, and editing needs the definitions.
    const definitionsRefused = useSelector(customAttributesSelectors.resourceCustomAttributesErrorStatus) === 403;
    const isFetchingResourceCustomAttributes = useSelector(customAttributesSelectors.isFetchingResourceCustomAttributes);
    // Another view may request the same definitions while this one stays mounted; keep the last answer until that one settles.
    const [definitionsDenied, setDefinitionsDenied] = useState(definitionsRefused);
    if (!isFetchingResourceCustomAttributes && definitionsDenied !== definitionsRefused) setDefinitionsDenied(definitionsRefused);
    const resourceEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.Resource));
    const actionEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.ResourceAction));
    const mayChange = !requires || requires.available;
    const editable = mayChange && !definitionsDenied;
    // Core hides the values too without Members, so the change permission alone would not help the user.
    const readOnlyReason = definitionsDenied
        ? missingPermissionReason({
              resource: getEnumLabel(resourceEnum, Resource.Attributes),
              action: getEnumLabel(actionEnum, ResourceAction.Members),
          })
        : requires?.reason;
    const [isAttributeContentLoaded, setIsAttributeContentLoaded] = useState<boolean>(false);

    const resourceCustomAttributesContents = useSelector(
        customAttributesSelectors.resourceCustomAttributesContents(resource, resourceUuid),
    );

    const resourceCustomAttributes = useSelector(customAttributesSelectors.resourceCustomAttributes);
    const isUpdatingContent = useSelector(customAttributesSelectors.isUpdatingContent);

    const prevAttributesRef = useRef<AttributeResponseModel[] | undefined>(undefined);

    useEffect(() => {
        if (prevAttributesRef.current !== attributes) {
            setIsAttributeContentLoaded(false);
        }
        prevAttributesRef.current = attributes;
    }, [attributes]);

    useEffect(() => {
        if (attributes && !isAttributeContentLoaded) {
            dispatch(
                customAttributesActions.loadCustomAttributeContent({
                    resource: resource,
                    resourceUuid: resourceUuid,
                    customAttributes: attributes,
                }),
            );

            setIsAttributeContentLoaded(true);
        }
    }, [attributes, resource, resourceUuid, isAttributeContentLoaded, dispatch]);

    const addCustomAttribute = (attributeUuid: string, content: BaseAttributeContentModel[] | undefined) => {
        if (content) {
            dispatch(
                customAttributesActions.updateCustomAttributeContent({
                    resource: resource,
                    resourceUuid: resourceUuid,
                    attributeUuid: attributeUuid,
                    content: content,
                }),
            );
        }
    };

    const removeCustomAttribute = (attributeUuid: string) => {
        dispatch(
            customAttributesActions.removeCustomAttributeContent({
                resource: resource,
                resourceUuid: resourceUuid,
                attributeUuid: attributeUuid,
            }),
        );
    };

    useEffect(() => {
        dispatch(customAttributesActions.listResourceCustomAttributes(resource));
    }, [dispatch, resource]);

    const [selectedAttributeUuid, setSelectedAttributeUuid] = useState<string>('');

    const methods = useForm<{ selectCustomAttribute: string }>({
        defaultValues: {
            selectCustomAttribute: '',
        },
    });

    const { control, reset } = methods;

    const loadedAttributes = useMemo(() => resourceCustomAttributesContents ?? attributes, [resourceCustomAttributesContents, attributes]);

    const availableAttributes = useMemo(
        () => resourceCustomAttributes.filter((r) => !loadedAttributes?.find((a) => a.uuid === r.uuid)),
        [resourceCustomAttributes, loadedAttributes],
    );

    const selectedAttribute = useMemo(
        () => availableAttributes.find((attr) => attr.uuid === selectedAttributeUuid),
        [availableAttributes, selectedAttributeUuid],
    );

    const options = useMemo(
        () =>
            availableAttributes.map((r) => ({
                label: r.properties.label,
                value: r.uuid,
            })),
        [availableAttributes],
    );

    return (
        <Widget
            id={`${resourceUuid}-customAttributeWidget`}
            title={'Custom Attributes'}
            busy={isFetchingResourceCustomAttributes || isUpdatingContent}
            titleSize="large"
            widgetLockName={LockWidgetNameEnum.CustomAttributeWidget}
            className={className}
            noBorder={noBorder}
        >
            <AttributeViewer
                attributes={loadedAttributes}
                descriptors={resourceCustomAttributes}
                viewerType={editable ? ATTRIBUTE_VIEWER_TYPE.ATTRIBUTE_EDIT : ATTRIBUTE_VIEWER_TYPE.ATTRIBUTE}
                onSubmit={addCustomAttribute}
                onRemove={removeCustomAttribute}
            />
            <p
                role="status"
                data-testid="custom-attribute-read-only-reason"
                className={readOnlyReason ? 'mt-4 text-sm text-content-muted' : undefined}
            >
                {readOnlyReason}
            </p>
            {editable && options && options.length > 0 && (
                <div className="mt-4">
                    <div className="mb-2">Add custom attribute</div>
                    <FormProvider {...methods}>
                        <form onSubmit={(e) => e.preventDefault()}>
                            <div className="space-y-4">
                                <Controller
                                    name="selectCustomAttribute"
                                    control={control}
                                    render={({ field }) => (
                                        <Select
                                            id="selectCustomAttribute"
                                            options={options}
                                            placeholder="Add..."
                                            value={field.value}
                                            onChange={(value) => {
                                                field.onChange(value);
                                                setSelectedAttributeUuid(typeof value === 'string' ? value : '');
                                            }}
                                        />
                                    )}
                                />
                                {selectedAttribute && (
                                    <div>
                                        <ContentValueField
                                            descriptor={selectedAttribute}
                                            onSubmit={(uuid, content) => {
                                                reset({ selectCustomAttribute: '' });
                                                setSelectedAttributeUuid('');
                                                addCustomAttribute(uuid, content);
                                            }}
                                            onCancel={() => {
                                                reset({ selectCustomAttribute: '' });
                                                setSelectedAttributeUuid('');
                                            }}
                                        />
                                        <p className="text-xs text-content-muted mt-2">{selectedAttribute.description}</p>
                                    </div>
                                )}
                            </div>
                        </form>
                    </FormProvider>
                </div>
            )}
        </Widget>
    );
}
