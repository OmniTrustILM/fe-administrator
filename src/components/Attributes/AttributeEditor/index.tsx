import Widget from 'components/Widget';

import { actions as connectorActions, selectors as connectorSelectors } from 'ducks/connectors';
import { selectors as userInterfaceSelectors } from 'ducks/user-interface';
import debounce from 'lodash.debounce';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import {
    type AttributeCallbackMappingModel,
    type AttributeDescriptorModel,
    type AttributeResponseModel,
    type CodeBlockAttributeContentDataModel,
    type CustomAttributeModel,
    type DataAttributeModel,
    type FileAttributeContentModel,
    type GroupAttributeModel,
    type InfoAttributeModel,
    isAttributeDescriptorModel,
    isCustomAttributeModel,
    isDataAttributeModel,
    isGroupAttributeModel,
    isInfoAttributeModel,
    type SecretAttributeContentDataModel,
} from 'types/attributes';
import type { CallbackAttributeModel } from 'types/connectors';
import { AttributeContentType, AttributeValueTarget, type ConnectorVersion, type FunctionGroupCode, type Resource } from 'types/openapi';
import { base64ToUtf8 } from 'utils/common-utils';
import { useFetchExtensionOidRegistry } from 'components/RequestAttributes/useDerExtensionOids';
import { getFieldMapping, getMappedExtensionOids } from 'utils/requestAttributes';
import { Attribute } from './Attribute';
import CustomAttributeAddSelect from 'components/Attributes/AttributeEditor/CustomAttributeAddSelect';
import {
    type AttributeSelectOption,
    collectFormAttributes,
    firstInjectedDescriptorOfEachName,
    isFreeTextContentType,
    mapAttributeContentToOptionValue,
} from 'utils/attributes/attributes';
import { deepEqual } from 'utils/deep-equal';
import { contentItemLabel } from 'utils/displayValue';
import Button from 'components/Button';
import RetryCallout from 'components/RetryCallout';
import AttributeGroupPane from './AttributeGroupPane';
import { Trash } from 'lucide-react';
import {
    getAttributeEditorAttributeKey,
    getAttributeEditorAttributesKey,
    getAttributeEditorDeletedAttributesKey,
} from './attributeEditorKeys';
export {
    getAttributeEditorAttributeKey,
    getAttributeEditorAttributesKey,
    getAttributeEditorDeletedAttributesKey,
} from './attributeEditorKeys';

/* c8 ignore start */
function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (typeof value !== 'object' || value === null) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}

function cloneForCompare<T>(value: T): T {
    if (Array.isArray(value)) return value.map((v) => cloneForCompare(v)) as T;
    if (isPlainObject(value)) {
        const out: Record<string, unknown> = {};
        Object.keys(value).forEach((k) => {
            out[k] = cloneForCompare((value as Record<string, unknown>)[k]);
        });
        return out as T;
    }
    return value;
}
/* c8 ignore stop */

// same empty array is used to prevent re-rendering of the component
// !!! never modify the attributes field inside of the component !!!
const emptyAttributes: AttributeResponseModel[] = [];
const emptyGroupAttributesCallbackAttributes: AttributeDescriptorModel[] = [];
const noDroppedNames: ReadonlySet<string> = new Set();

/** Records the descriptors each changed callback answered with, by callbackId. */
function rememberAnsweredDescriptors(
    remembered: Record<string, AttributeDescriptorModel[]>,
    callbackDataEntries: [string, unknown][],
    previousCallbackData: Record<string, unknown>,
) {
    for (const [callbackId, data] of callbackDataEntries) {
        if (data !== previousCallbackData[callbackId] && Array.isArray(data)) {
            remembered[callbackId] = data.filter(isAttributeDescriptorModel);
        }
    }
}

/** Key of the untitled section holding the ungrouped attributes. */
const untitledSectionKey = '__';
const groupCodeAsTitle = (group: string) => group;

/** Form changes are collected for this long before the change-driven callback pass runs. */
export const CALLBACK_DEBOUNCE_MS = 600;

export type Props = {
    id: string;
    attributeDescriptors: AttributeDescriptorModel[];
    groupAttributesCallbackAttributes?: AttributeDescriptorModel[];
    setGroupAttributesCallbackAttributes?: React.Dispatch<React.SetStateAction<AttributeDescriptorModel[]>>;
    attributes?: AttributeResponseModel[];
    connectorUuid?: string;
    connectorVersion?: ConnectorVersion;
    functionGroupCode?: FunctionGroupCode;
    kind?: string;
    interfaceUuid?: string;
    callbackResource?: Resource;
    callbackParentUuid?: string;
    withRemoveAction?: boolean;
    /** Title of a group's section. Without one, the section shows the group code. */
    groupTitle?: (group: string) => string;
    /** Control shown in the header of a group's section. */
    renderGroupControl?: (group: string) => React.ReactNode;
    /** Control shown beside an attribute. */
    renderAttributeControl?: (descriptor: DataAttributeModel | InfoAttributeModel | CustomAttributeModel) => React.ReactNode;
    /** Shows each section in a bordered pane, and lets a titled group fold to a summary line. */
    collapsibleGroups?: boolean;
    /** Text a folded group's summary line adds after its values. */
    groupSummaryNote?: (group: string) => string | undefined;
    /** Locks every field, an open date picker included. A disabled fieldset around the editor cannot reach the picker's portal. */
    disabled?: boolean;
};

function AttributeEditorInner({
    id,
    attributeDescriptors,
    attributes = emptyAttributes,
    connectorUuid,
    connectorVersion,
    functionGroupCode,
    kind,
    interfaceUuid,
    callbackResource,
    callbackParentUuid,
    groupAttributesCallbackAttributes: injectedDescriptors = emptyGroupAttributesCallbackAttributes,
    setGroupAttributesCallbackAttributes = () => emptyGroupAttributesCallbackAttributes,
    withRemoveAction = true,
    groupTitle = groupCodeAsTitle,
    renderGroupControl,
    renderAttributeControl,
    collapsibleGroups = false,
    groupSummaryNote,
    disabled = false,
}: Readonly<Props>) {
    const dispatch = useDispatch();

    // Group callbacks can inject the same field, or one of the form's own attributes, more than once; it is one form
    // value, handled through its first descriptor as on submission. Every copy stays in the injected list, which
    // records what each callback injected.
    const groupAttributesCallbackAttributes = useMemo(() => {
        const firstOfEachName = firstInjectedDescriptorOfEachName(injectedDescriptors, attributeDescriptors);
        return firstOfEachName.length === injectedDescriptors.length ? injectedDescriptors : firstOfEachName;
    }, [attributeDescriptors, injectedDescriptors]);

    const { setValue, watch, clearErrors } = useFormContext();
    const formValues = watch();

    // Fetched once per editor, not per field: every extension-mapped AttributeFieldInput reads the
    // DER OID set from this registry to decide whether it takes a JER value or base64 DER.
    const mappedExtensionOids = useMemo(
        () => [...new Set(attributeDescriptors.flatMap((d) => getMappedExtensionOids(getFieldMapping(d))))],
        [attributeDescriptors],
    );
    const extensionRegistry = useFetchExtensionOidRegistry(mappedExtensionOids);

    const isRunningCallback = useSelector(connectorSelectors.isRunningCallback);
    const initiateAttributeCallback = useSelector(userInterfaceSelectors.selectInitiateAttributeCallback);
    // data from callbacks
    const callbackData = useSelector(connectorSelectors.callbackData);

    // used to check if descriptors have changed
    const [prevDescriptors, setPrevDescriptors] = useState<AttributeDescriptorModel[]>();

    // used to check if attributes have changed
    const [prevAttributes, setPrevAttributes] = useState<AttributeResponseModel[]>();

    const [prevGroupDescriptors, setPrevGroupDescriptors] = useState<AttributeDescriptorModel[]>();

    // options for selects
    const [options, setOptions] = useState<{ [attributeName: string]: AttributeSelectOption[] }>({});

    const previousAttributesRef = useRef<Record<string, unknown>>({});
    // stores previous callback data in order to be possible to detect what data changed
    // Starts from the callback data at mount: what is there was answered before this editor asked, such as by an editor
    // of the same id on a page left before, and the editor clears it on mount.
    const [previousCallbackData, setPreviousCallbackData] = useState<{ [callbackId: string]: unknown }>(callbackData);

    // used to store custom attributes which user has selected
    const [prevShownCustomAttributes, setPrevShownCustomAttributes] = useState<AttributeDescriptorModel[]>([]);
    const [shownCustomAttributes, setShownCustomAttributes] = useState<AttributeDescriptorModel[]>([]);

    // State to track deleted attributes
    const [deletedAttributes, setDeletedAttributes] = useState<string[]>([]);
    // State to track attributes that were deleted and re-added in this session (to prevent using old backend values)
    const [reAddedAttributes, setReAddedAttributes] = useState<string[]>([]);
    const userInteractedRef = useRef<boolean>(false);

    // workaround to be possible to set options from multiple places;
    // multiple effects can modify opts during single render call
    let opts: { [attributeName: string]: AttributeSelectOption[] } = {};

    // The callback data of every attribute editor on a page shares one store; an editor clears only its own.
    useEffect(() => {
        dispatch(connectorActions.clearCallbackDataWithPrefix({ prefix: getAttributeEditorAttributeKey(id, '') }));
    }, [dispatch, id]);
    /**
     * Handles deletion of an attribute from the grouped attributes
     */
    /* c8 ignore start */
    const handleDeleteAttribute = useCallback(
        (attributeName: string) => {
            // Create a unique key for this AttributeEditor instance
            const deletedAttributesKey = getAttributeEditorDeletedAttributesKey(id);

            // Add to deletedAttributes in form state using the unique key
            const currentDeleted = formValues[deletedAttributesKey] || [];
            setValue(deletedAttributesKey, [...currentDeleted, attributeName], { shouldDirty: true });

            // Remove from form values
            clearErrors(getAttributeEditorAttributeKey(id, attributeName));
            setValue(getAttributeEditorAttributeKey(id, attributeName), undefined, { shouldDirty: true, shouldValidate: true });

            // Remove from options
            const newOptions = { ...options };
            delete newOptions[getAttributeEditorAttributeKey(id, attributeName)];
            setOptions(newOptions);

            // Remove from shown custom attributes if it's a custom attribute
            setShownCustomAttributes((prev) => prev.filter((attr) => attr.name !== attributeName));

            // Remove from group attributes callback attributes if it exists there
            if (groupAttributesCallbackAttributes.some((attr) => attr.name === attributeName)) {
                setGroupAttributesCallbackAttributes((prev) => prev.filter((attr) => attr.name !== attributeName));
            }

            // Add to deletedAttributes to filter them out from rendering
            // Custom attributes will still be available for re-adding through notYetShownCustomAttributeDescriptors
            setDeletedAttributes((prev) => [...prev, attributeName]);
        },
        [setValue, clearErrors, formValues, id, options, groupAttributesCallbackAttributes, setGroupAttributesCallbackAttributes],
    );
    /* c8 ignore stop */

    /**
     * Gets the value from the object property identified by path
     */
    /* c8 ignore start */
    const getObjectPropertyValue = useCallback((object: unknown, path: string): unknown => {
        const pathParts = path.split('.');

        let currentObject: unknown = object;

        for (const pathPart of pathParts) {
            if (currentObject === undefined) {
                return undefined;
            }

            if (Array.isArray(currentObject)) {
                if (currentObject.length > 0) {
                    currentObject = currentObject[0][pathPart];
                } else {
                    return undefined;
                }
            } else {
                currentObject = (currentObject as Record<string, unknown>)[pathPart];
            }
        }

        return currentObject;
    }, []);
    /* c8 ignore stop */

    const isRunningCb: boolean = useMemo((): boolean => {
        let isRunningCb = false;
        for (const k in isRunningCallback) isRunningCb = isRunningCb || isRunningCallback[k];
        return isRunningCb;
    }, [isRunningCallback]);

    /* c8 ignore start */
    /**
     * Gets the value of the attribute identified by the path (attributeName.propertyName.propertyName...)
     */
    /* istanbul ignore next */
    const getAttributeValue = useCallback(
        (attributes: AttributeResponseModel[], path: string | undefined): unknown => {
            if (!path) return undefined;

            if (!path.includes('.')) return getObjectPropertyValue(attributes.find((a) => a.name === path)?.content, 'value');

            const spath = path.split('.');

            return getObjectPropertyValue(attributes.find((a) => a.name === spath[0])?.content, spath.slice(1).join('.'));
        },
        [getObjectPropertyValue],
    );

    /**
     * Gets the value from the current input state or from the attribute or from the default value of the attribute descriptor.
     */
    /* istanbul ignore next */
    const getCurrentFromMappingValue = useCallback(
        (mapping: AttributeCallbackMappingModel): unknown => {
            const attributeFromValue = getAttributeValue(attributes, mapping.from);
            const formAttributes = formValues[getAttributeEditorAttributesKey(id)] ?? undefined;
            const formMappingName = mapping.from?.includes('.') ? mapping.from.split('.')[0] : (mapping.from ?? '');
            const formAttribute = formAttributes
                ? Object.keys(formAttributes).find((key) => key.startsWith(`${formMappingName}`))
                : undefined;

            // only lists are supported now, because of this the 'value' is added to the path as the list selected option is { label: "", value: "" }
            const formMappingPath = mapping.from?.includes('.') ? 'value.' + mapping.from.split('.').slice(1).join('.') : 'value';
            const currentContent = formAttribute
                ? (getObjectPropertyValue(formAttributes[formAttribute], formMappingPath) ?? formAttributes[formAttribute])
                : undefined;

            const depDescriptor = attributeDescriptors.find((d) => d.name === formMappingName);
            const depDescriptorValue = depDescriptor ? getObjectPropertyValue(depDescriptor, `content.${formMappingPath}`) : undefined;

            const groupDescriptor = groupAttributesCallbackAttributes.find((d) => d.name === formMappingName);
            const groupDescriptorValue = groupDescriptor
                ? getObjectPropertyValue(groupDescriptor, `content.${formMappingPath}`)
                : undefined;

            return currentContent || attributeFromValue || depDescriptorValue || groupDescriptorValue;
        },

        [attributeDescriptors, groupAttributesCallbackAttributes, attributes, formValues, getAttributeValue, getObjectPropertyValue, id],
    );

    /**
     * Builds mapping of values taken from the form, attribute or attribute descriptor
     * for the callback as defined by the API
     */
    /* istanbul ignore next */
    const buildCallbackMappings = useCallback(
        (descriptor: AttributeDescriptorModel): CallbackAttributeModel | undefined => {
            let hasUndefinedMapping = false;

            const data: CallbackAttributeModel = {
                uuid: '',
                name: '',
                pathVariable: {},
                requestParameter: {},
                body: {},
                filter: {},
            };

            if (isDataAttributeModel(descriptor) || isGroupAttributeModel(descriptor)) {
                (descriptor.attributeCallback?.mappings ?? []).forEach((mapping) => {
                    let value: unknown = mapping.value || getCurrentFromMappingValue(mapping);
                    if (typeof value === 'object' && value !== null) {
                        // Resolve dot path from mapping.from (e.g. "endEntityProfile.data.id" -> extract value at data.id)
                        if (mapping.from?.includes('.')) {
                            const pathParts = mapping.from.split('.').slice(1);
                            const tryResolve = (obj: unknown, parts: string[]): unknown => {
                                let resolved: unknown = obj;
                                for (const part of parts) {
                                    if (resolved === undefined || resolved === null) return undefined;
                                    resolved = Array.isArray(resolved) ? resolved[0]?.[part] : (resolved as Record<string, unknown>)[part];
                                }
                                return resolved;
                            };
                            const resolved =
                                tryResolve(value, pathParts) ??
                                ((value as { value?: unknown }).value === undefined
                                    ? undefined
                                    : tryResolve(value, ['value', ...pathParts]));
                            if (resolved !== undefined && (typeof resolved !== 'object' || resolved === null)) {
                                value = resolved;
                            }
                        }
                        if (typeof value === 'object' && value !== null && Object.hasOwn(value, 'data')) {
                            value = (value as { data?: unknown }).data;
                        }
                        if (
                            typeof value === 'object' &&
                            value !== null &&
                            Object.hasOwn(value, 'uuid') &&
                            typeof (value as { uuid?: unknown }).uuid === 'string'
                        ) {
                            value = (value as { uuid: string }).uuid;
                        }
                    }
                    if (value === undefined) hasUndefinedMapping = true;

                    mapping.targets.forEach((target) => {
                        if (target === AttributeValueTarget.PathVariable) {
                            data.pathVariable![mapping.to] = value;
                        }
                        if (target === AttributeValueTarget.Body) {
                            data.body![mapping.to] = value;
                        }
                        if (target === AttributeValueTarget.RequestParameter) {
                            data.requestParameter![mapping.to] = value;
                        }
                        if (target === AttributeValueTarget.Filter) {
                            data.filter![mapping.to] = value;
                        }
                    });
                });
            }

            return hasUndefinedMapping ? undefined : data;
        },
        [getCurrentFromMappingValue],
    );

    /* istanbul ignore next */
    const executeCallback = useCallback(
        (mappings: CallbackAttributeModel, descriptor: AttributeDescriptorModel, formAttributeName: string) => {
            mappings.name = descriptor.name;
            mappings.uuid = descriptor.uuid;

            dispatch(
                callbackParentUuid && callbackResource
                    ? connectorActions.callbackResource({
                          callbackId: formAttributeName,
                          callbackResource: {
                              parentObjectUuid: callbackParentUuid,
                              resource: callbackResource,
                              requestAttributeCallback: mappings,
                          },
                      })
                    : connectorActions.callbackConnector({
                          callbackId: formAttributeName,
                          callbackConnector: {
                              uuid: connectorUuid,
                              kind,
                              functionGroup: functionGroupCode,
                              interfaceUuid,
                              version: connectorVersion,
                              requestAttributeCallback: mappings,
                          },
                      }),
            );
        },
        [callbackParentUuid, callbackResource, connectorUuid, connectorVersion, dispatch, functionGroupCode, interfaceUuid, kind],
    );
    /* c8 ignore stop */

    /*
     * Get non-required custom attributes, without a value assigned. They stay behind the
     * "Show custom attribute" selector even when the descriptor carries a default value — the user
     * opts in per attribute, and only then the default is pre-filled (see Issue: #1906).
     */
    const initiallyHiddenCustomAttributeDescriptors = useMemo(
        () =>
            attributeDescriptors.filter((descriptor) => {
                if (isCustomAttributeModel(descriptor)) {
                    const attribute = attributes.find((el) => el.name === descriptor.name);
                    return !descriptor.properties.required && !attribute?.content;
                }
                return false;
            }),
        [attributeDescriptors, attributes],
    );

    /*
     * Get all non-required custom attributes that can be added (including deleted ones)
     */
    const availableCustomAttributeDescriptors = useMemo(
        () =>
            attributeDescriptors
                .filter((descriptor) => {
                    if (isCustomAttributeModel(descriptor)) {
                        return !descriptor.properties.required;
                    }
                    return false;
                })
                .filter((descriptor) => !shownCustomAttributes.some((el) => el.uuid === descriptor.uuid)),
        [attributeDescriptors, shownCustomAttributes],
    );

    /*
     * Get non-required custom attributes which weren't shown by user or were deleted and can be re-added
     */
    const notYetShownCustomAttributeDescriptors = useMemo(
        () =>
            availableCustomAttributeDescriptors
                .filter((descriptor) => !shownCustomAttributes.some((el) => el.uuid === descriptor.uuid))
                .filter((descriptor) => {
                    // For custom attributes, allow them to be re-added even if deleted
                    // For non-custom attributes, filter out deleted ones
                    if (isCustomAttributeModel(descriptor)) {
                        return true; // Always allow custom attributes to be re-added
                    }
                    return !deletedAttributes.includes(descriptor.name);
                }),
        [availableCustomAttributeDescriptors, shownCustomAttributes, deletedAttributes],
    );

    /*
     * Filter and order custom attributes which should be rendered
     */
    const orderedAttributeDescriptors = useMemo(() => {
        const initiallyShownDescriptors = [...attributeDescriptors, ...groupAttributesCallbackAttributes]
            .filter((descriptor) => !initiallyHiddenCustomAttributeDescriptors.some((el) => el.uuid === descriptor.uuid))
            .filter((descriptor) => {
                // For all attributes (including custom ones), filter out deleted ones from rendering
                return !deletedAttributes.includes(descriptor.name);
            });

        const ordered = [
            ...initiallyShownDescriptors,
            ...initiallyHiddenCustomAttributeDescriptors
                .filter((descriptor) => shownCustomAttributes.some((el) => el.uuid === descriptor.uuid))
                .filter((descriptor) => !deletedAttributes.includes(descriptor.name)) // Also filter out deleted ones from shown custom attributes
                .sort(
                    (a, b) =>
                        shownCustomAttributes.findIndex((el) => el.uuid === a.uuid) -
                        shownCustomAttributes.findIndex((el) => el.uuid === b.uuid),
                ),
        ];
        return ordered;
    }, [
        initiallyHiddenCustomAttributeDescriptors,
        shownCustomAttributes,
        groupAttributesCallbackAttributes,
        attributeDescriptors,
        deletedAttributes,
    ]);

    /**
     * Groups attributes for rendering according to the attribute descriptor group property
     */
    /* c8 ignore start */
    const groupedAttributesDescriptors: { [key: string]: (DataAttributeModel | InfoAttributeModel | CustomAttributeModel)[] } =
        useMemo(() => {
            const grouped: { [key: string]: (DataAttributeModel | InfoAttributeModel | CustomAttributeModel)[] } = {};

            orderedAttributeDescriptors.forEach((descriptor) => {
                if (isDataAttributeModel(descriptor) || isInfoAttributeModel(descriptor) || isCustomAttributeModel(descriptor)) {
                    const groupName = descriptor.properties.group || untitledSectionKey;
                    if (grouped[groupName]) {
                        grouped[groupName].push(descriptor);
                    } else {
                        grouped[groupName] = [descriptor];
                    }
                }
            });
            return grouped;
        }, [orderedAttributeDescriptors]);
    /* c8 ignore stop */

    const descriptorsKey = useMemo(() => attributeDescriptors.map((d) => d.uuid).join(','), [attributeDescriptors]);
    const attributesKey = useMemo(() => attributes.map((a) => a.uuid).join(','), [attributes]);

    /**
     * Clean form attributes, callback data and previous form state whenever passed attribute descriptors or attributes changed
     */
    useEffect(() => {
        // Clear all attributes that belong to this editor.
        const currentValues = watch();
        const keysToClear = Object.keys(currentValues).filter((k) => k.startsWith(getAttributeEditorAttributesKey(id)));
        keysToClear.forEach((key) => {
            setValue(key, undefined, { shouldDirty: false, shouldValidate: false });
        });
        dispatch(connectorActions.clearCallbackDataWithPrefix({ prefix: getAttributeEditorAttributeKey(id, '') }));
        injectedChildNamesRef.current = {};
        injectedDescriptorsRef.current = {};
    }, [descriptorsKey, attributesKey, dispatch, setValue, watch, id]);

    /**
     * Synchronize local deletedAttributes state with form state after clearAttributes
     */
    useEffect(() => {
        // After clearAttributes, ensure deletedAttributes are preserved in form state
        if (deletedAttributes.length > 0) {
            setValue(getAttributeEditorDeletedAttributesKey(id), deletedAttributes);
        }
    }, [deletedAttributes, setValue, id]);

    /**
     * Synchronize local deletedAttributes state with form state to maintain consistency
     */
    useEffect(() => {
        const formDeletedAttributes = formValues[getAttributeEditorDeletedAttributesKey(id)] || [];
        if (
            formDeletedAttributes.length !== deletedAttributes.length ||
            !formDeletedAttributes.every((attr: string) => deletedAttributes.includes(attr))
        ) {
            setDeletedAttributes(formDeletedAttributes);
        }
    }, [formValues, deletedAttributes, id]);

    /* c8 ignore start */
    const setAttributeFormValue = useCallback(
        (
            descriptor: DataAttributeModel | CustomAttributeModel,
            attribute: AttributeResponseModel | undefined,
            formAttributeName: string,
            forceDefaultDescriptorValue: boolean,
            wasDeletedLocally: boolean = false,
        ) => {
            let formAttributeValue: unknown;
            // For re-added attributes, we want empty values but still need access to descriptor options for selects
            // So we use a separate flag for value setting vs options access
            const shouldUseAttributeValues = !wasDeletedLocally;
            const contentFromValues = forceDefaultDescriptorValue ? descriptor?.content : attribute?.content;
            const appliedContent = shouldUseAttributeValues ? contentFromValues : undefined;

            function handleFileAttributeContentType() {
                const savedOrDefaultFile = ((appliedContent ?? descriptor.content) as FileAttributeContentModel[] | undefined)?.[0];
                if (savedOrDefaultFile) setValue(formAttributeName, savedOrDefaultFile.data);
            }

            if (descriptor.contentType === AttributeContentType.File) {
                handleFileAttributeContentType();
                return;
            }

            function setMultiSelectListAttributeValue() {
                if (Array.isArray(appliedContent)) {
                    formAttributeValue = appliedContent.map((content) => mapAttributeContentToOptionValue(content, descriptor));
                } else {
                    formAttributeValue = undefined;
                }
            }

            function setSelectListAttributeValue() {
                if (appliedContent?.[0]) {
                    formAttributeValue = mapAttributeContentToOptionValue(appliedContent[0], descriptor);
                } else {
                    formAttributeValue = undefined;
                }
            }

            function setBooleanAttributeValue() {
                if (appliedContent?.[0]?.data !== undefined) {
                    formAttributeValue = appliedContent[0].data;
                } else if (descriptor.properties.required) {
                    // set value to false, if attribute is required, has no value, and no default value are provided
                    // otherwise allow the value to be undefined
                    formAttributeValue = descriptor.content?.[0]?.data ?? false;
                } else {
                    formAttributeValue = descriptor.content?.[0]?.data;
                }
            }

            if (descriptor.properties.list && descriptor.properties.multiSelect) {
                setMultiSelectListAttributeValue();
            } else if (descriptor.properties.list || descriptor.contentType === AttributeContentType.Resource) {
                setSelectListAttributeValue();
            } else if (appliedContent) {
                const firstApplied = appliedContent[0] as { reference?: string; data?: unknown } | undefined;
                formAttributeValue = isFreeTextContentType(descriptor.contentType)
                    ? (firstApplied?.data ?? firstApplied?.reference)
                    : (firstApplied?.reference ?? firstApplied?.data);
            } else if (descriptor.content && descriptor.content.length > 0) {
                // This acts as a fallback for the case when the attribute has no value, but has a default value in the
                // descriptor. The default is seeded regardless of the required/read-only properties, so an optional
                // editable field also opens pre-filled with its configured default (see Issue: #1906).
                const firstDescriptorContent = descriptor.content[0] as { reference?: string; data?: unknown } | undefined;
                formAttributeValue = firstDescriptorContent?.data ?? firstDescriptorContent?.reference;
            }

            if (
                descriptor.contentType === AttributeContentType.Secret &&
                !descriptor.properties.list &&
                typeof formAttributeValue === 'object' &&
                formAttributeValue !== null
            ) {
                formAttributeValue = (formAttributeValue as SecretAttributeContentDataModel).secret;
            }

            if (descriptor.contentType === AttributeContentType.Codeblock && formAttributeValue !== undefined) {
                if ((formAttributeValue as CodeBlockAttributeContentDataModel).code === undefined) {
                    formAttributeValue = {
                        language: (formAttributeValue as CodeBlockAttributeContentDataModel).language,
                    };
                } else {
                    formAttributeValue = {
                        code: base64ToUtf8((formAttributeValue as CodeBlockAttributeContentDataModel).code),
                        language: (formAttributeValue as CodeBlockAttributeContentDataModel).language,
                    };
                }
            }
            if (descriptor.contentType === AttributeContentType.Boolean) {
                setBooleanAttributeValue();
            }

            setValue(formAttributeName, formAttributeValue, { shouldValidate: true });
        },
        [setValue],
    );
    /* c8 ignore stop */

    // Track which descriptors have already had their initial callback executed,
    // to avoid infinite callback loops when callback responses update descriptors/values.
    const initialCallbackRunRef = useRef<Set<string>>(new Set());

    // Names of the descriptors each callback injected, by callbackId. Kept apart from callbackData,
    // which a new request for the same callbackId clears while the injected fields stay on the form.
    const injectedChildNamesRef = useRef<Record<string, string[]>>({});
    // The descriptors each callback last answered with, by callbackId, for the same reason: another callback's answer
    // rebuilds the injected fields while this one's request is in flight, and must not lose what it injected.
    const injectedDescriptorsRef = useRef<Record<string, AttributeDescriptorModel[]>>({});

    // A page resets what group callbacks injected by emptying the injected list; clearing the shared callback store
    // alone does not, as a page with several editors clears it for one of them.
    useEffect(() => {
        if (injectedDescriptors.length > 0) return;
        injectedChildNamesRef.current = {};
        injectedDescriptorsRef.current = {};
    }, [injectedDescriptors]);

    // NG descriptors whose dependsOn names no mounted attribute — warned once per descriptor.
    const warnedMissingDependsOnRef = useRef<Set<string>>(new Set());

    /**
     * `dependsOn` marks an NG (Attributes v2) callback — it is both the trigger set and the payload
     * set. RESOURCE attributes are excluded (Core answers those via its resource path), and a
     * descriptor that also carries a legacy callbackContext stays on the legacy dispatch.
     */
    const getNgDependsOn = useCallback((descriptor: AttributeDescriptorModel): string[] | undefined => {
        if (!isDataAttributeModel(descriptor) && !isGroupAttributeModel(descriptor)) return undefined;
        if (isDataAttributeModel(descriptor) && descriptor.contentType === AttributeContentType.Resource) return undefined;
        const callback = descriptor.attributeCallback;
        if (callback?.dependsOn === undefined || callback.callbackContext) return undefined;
        return callback.dependsOn;
    }, []);

    /**
     * Builds the NG callback payload: the dependsOn-named attributes' current values as raw content.
     * Returns undefined while a dependency has no value (the callback must not fire yet). For
     * dependsOn: [] the payload is a present empty array — Core's envelope rejects an omitted one.
     */
    const buildNgCallbackPayload = useCallback(
        (descriptor: AttributeDescriptorModel, dependsOn: string[]): CallbackAttributeModel | undefined => {
            const mounted = [...attributeDescriptors, ...groupAttributesCallbackAttributes];
            const mountedNames = new Set(mounted.map((d) => d.name));
            const missing = dependsOn.filter((name) => !mountedNames.has(name));
            if (missing.length > 0) {
                // dependsOn is form-scoped; parent-scope inputs arrive via Core's contextAttributes
                // chain. A name matching no mounted attribute is a connector mis-declaration to surface.
                if (!warnedMissingDependsOnRef.current.has(descriptor.name)) {
                    warnedMissingDependsOnRef.current.add(descriptor.name);
                    console.warn(
                        `AttributeEditor: attribute "${descriptor.name}" dependsOn [${missing.join(', ')}] matching no attribute mounted in this form; its callback will not fire and the field stays disabled.`,
                    );
                }
                return undefined;
            }

            const depDescriptors = mounted.filter((d) => dependsOn.includes(d.name));
            const currentValues = collectFormAttributes(id, depDescriptors, formValues);
            const hasValue = (attribute: (typeof currentValues)[number]) =>
                attribute.content.some((item) => item?.reference != null || (item?.data != null && item?.data !== ''));
            const presentValues = currentValues.filter(hasValue);
            if (presentValues.length !== dependsOn.length) return undefined;

            return { uuid: descriptor.uuid, name: descriptor.name, attributes: presentValues };
        },
        [attributeDescriptors, groupAttributesCallbackAttributes, formValues, id],
    );

    /** Lets a removed attribute's initial callback run again once it is injected anew. */
    const forgetInitialCallbackRun = useCallback((formAttributeName: string) => {
        for (const key of initialCallbackRunRef.current) {
            if (key.endsWith(`:${formAttributeName}`)) initialCallbackRunRef.current.delete(key);
        }
    }, []);

    /** Names of the descriptors this editor's callbacks inject, apart from those of the given callbacks. */
    const collectNamesInjectedByThisEditor = useCallback(
        (excludedCallbackIds: readonly string[]): ReadonlySet<string> =>
            new Set(
                Object.entries(injectedChildNamesRef.current)
                    .filter(([callbackId]) => !excludedCallbackIds.includes(callbackId))
                    .flatMap(([, childNames]) => childNames),
            ),
        [],
    );

    const isPendingCallback = useCallback(
        (callbackId: string) => !!injectedChildNamesRef.current[callbackId] || !!isRunningCallback[callbackId],
        [isRunningCallback],
    );

    /** Names a group's callback injected, those of the groups beneath it, and the callbacks they came from. */
    const collectInjectedBelow = useCallback(
        (groupFormAttributeName: string, keptNames: ReadonlySet<string>) => {
            const names = new Set<string>();
            const callbackIds = [groupFormAttributeName];
            for (const callbackId of callbackIds) {
                for (const childName of injectedChildNamesRef.current[callbackId] ?? []) {
                    if (keptNames.has(childName)) continue;
                    names.add(childName);
                    const childFormAttributeName = getAttributeEditorAttributeKey(id, childName);
                    // Each callback once: connector answers can make groups inject each other.
                    if (isPendingCallback(childFormAttributeName) && !callbackIds.includes(childFormAttributeName)) {
                        callbackIds.push(childFormAttributeName);
                    }
                }
            }
            return { names, callbackIds };
        },
        [id, isPendingCallback],
    );

    /**
     * Names that stay when a group is dropped: the form's own attributes, what callbacks outside the group's subtree
     * still inject, such as a field the parent group's new answer now carries itself, and what those kept groups inject.
     * The dropped group passes nothing on, even while its parent still injects it.
     */
    const collectStillInjectedNames = useCallback(
        (groupFormAttributeName: string): ReadonlySet<string> => {
            const { callbackIds: callbackIdsBelow } = collectInjectedBelow(groupFormAttributeName, noDroppedNames);
            const stillInjectedNames = new Set(collectNamesInjectedByThisEditor(callbackIdsBelow));
            for (const descriptor of attributeDescriptors) stillInjectedNames.add(descriptor.name);
            // The set grows while it is iterated, which visits the added names.
            for (const keptName of stillInjectedNames) {
                const keptCallbackId = getAttributeEditorAttributeKey(id, keptName);
                if (keptCallbackId === groupFormAttributeName) continue;
                for (const childName of injectedChildNamesRef.current[keptCallbackId] ?? []) stillInjectedNames.add(childName);
            }
            return stillInjectedNames;
        },
        [attributeDescriptors, collectInjectedBelow, collectNamesInjectedByThisEditor, id],
    );

    /**
     * Removes what a group's callback injected — its child fields, those of injected child groups, and
     * their values — along with the callback data they came from, which would otherwise restore them the
     * next time any callback answers, and any of those callbacks still in flight. Their initial callbacks
     * may run again once they are injected anew.
     * Runs when a dependency of the group is cleared, as no callback fires then to replace them, and when the
     * group's parent answers without it. Returns the names of the removed fields.
     */
    const dropInjectedGroupChildren = useCallback(
        (groupFormAttributeName: string): ReadonlySet<string> => {
            const injected = injectedChildNamesRef.current;
            if (!isPendingCallback(groupFormAttributeName)) return noDroppedNames;

            const stillInjectedNames = collectStillInjectedNames(groupFormAttributeName);
            const { names: droppedNames, callbackIds } = collectInjectedBelow(groupFormAttributeName, stillInjectedNames);
            const droppedDescriptors = new Set(callbackIds.flatMap((callbackId) => injectedDescriptorsRef.current[callbackId] ?? []));
            for (const callbackId of callbackIds) {
                dispatch(connectorActions.clearCallbackDataFor({ callbackId }));
                delete injected[callbackId];
                injectedDescriptorsRef.current[callbackId] = []; // kept in place: the order decides which copy is shown
            }
            setGroupAttributesCallbackAttributes((prev) =>
                prev.filter((descriptor) => !droppedNames.has(descriptor.name) && !droppedDescriptors.has(descriptor)),
            );
            if (droppedNames.size === 0) return droppedNames;

            const droppedFormAttributeNames = [...droppedNames].map((childName) => getAttributeEditorAttributeKey(id, childName));
            setOptions((prev) => {
                const next = { ...prev };
                for (const childFormAttributeName of droppedFormAttributeNames) delete next[childFormAttributeName];
                return next;
            });
            for (const childFormAttributeName of droppedFormAttributeNames) {
                setValue(childFormAttributeName, undefined);
                forgetInitialCallbackRun(childFormAttributeName);
            }
            return droppedNames;
        },
        [
            collectInjectedBelow,
            collectStillInjectedNames,
            dispatch,
            forgetInitialCallbackRun,
            id,
            isPendingCallback,
            setGroupAttributesCallbackAttributes,
            setValue,
        ],
    );

    /* c8 ignore start */
    /**
     * Fires a descriptor's callback once per descriptor instance. An NG dependsOn: [] fires on
     * mount; a non-empty set fires initially only when every dependency already has a value (edit
     * mode with loaded data) — otherwise the change-driven pass fires it once the values arrive.
     */
    const runInitialCallback = useCallback(
        (descriptor: DataAttributeModel | GroupAttributeModel, formAttributeName: string) => {
            if (!descriptor.attributeCallback) return;
            const key = `${connectorUuid ?? 'global'}:${descriptor.uuid}:${formAttributeName}`;
            if (initialCallbackRunRef.current.has(key)) return;

            const dependsOn = getNgDependsOn(descriptor);
            const payload = dependsOn ? buildNgCallbackPayload(descriptor, dependsOn) : buildCallbackMappings(descriptor);
            if (!payload) return;

            executeCallback(payload, descriptor, formAttributeName);
            initialCallbackRunRef.current.add(key);
        },
        [buildCallbackMappings, buildNgCallbackPayload, getNgDependsOn, executeCallback, connectorUuid],
    );

    const getAttributeStaticOptions = useCallback(
        (descriptor: DataAttributeModel | CustomAttributeModel | GroupAttributeModel, formAttributeName: string) => {
            let newOptions: { [attributeName: string]: AttributeSelectOption[] } = {};

            if (isDataAttributeModel(descriptor) || isCustomAttributeModel(descriptor)) {
                const typedDescriptor = descriptor;
                const hasArrayContent = Array.isArray(typedDescriptor.content);
                const shouldHaveStaticOptions =
                    hasArrayContent && (typedDescriptor.properties.list || typedDescriptor.contentType === AttributeContentType.Resource);

                if (shouldHaveStaticOptions && Array.isArray(typedDescriptor.content)) {
                    const safeOptions = typedDescriptor.content
                        .filter((item) => item != null)
                        .map((data) => ({ label: contentItemLabel(data), value: data }));

                    newOptions = {
                        ...newOptions,
                        [formAttributeName]: safeOptions,
                    };
                }
            }

            if (isDataAttributeModel(descriptor) || isGroupAttributeModel(descriptor)) {
                runInitialCallback(descriptor, formAttributeName);
            }
            return newOptions;
        },
        [runInitialCallback],
    );
    /* c8 ignore stop */
    /**
     * Called on first render
     * Setups final form values and initial values (based on descriptors and attributes passed)
     * Setups "static" options for selects from the attribute descriptors
     * Performs initial callbacks
     */
    useEffect(() => {
        // run this effect only when attribute descriptors or attributes changes
        if (attributeDescriptors === prevDescriptors && attributes === prevAttributes && injectedDescriptors === prevGroupDescriptors)
            return;

        let newOptions: { [attributeName: string]: AttributeSelectOption[] } = {};

        const onlyGroupDescriptorsChanged = attributeDescriptors === prevDescriptors && attributes === prevAttributes;
        const descriptorsToLoad = onlyGroupDescriptorsChanged
            ? (groupAttributesCallbackAttributes ?? [])
            : [...attributeDescriptors, ...groupAttributesCallbackAttributes];
        // A group callback answer must not reset the fields other callbacks injected before it. Their descriptors
        // keep their identity; a descriptor its callback answered anew is initialised again.
        const keptInjectedDescriptors = new Set(onlyGroupDescriptorsChanged ? (prevGroupDescriptors ?? []) : []);
        // Where another copy of an injected field takes over, it starts as a field injected anew: its value is set up
        // again, the previous copy's options and what its callback injected go, and its initial callback runs.
        const previouslyFirstByName = new Map(
            firstInjectedDescriptorOfEachName(prevGroupDescriptors ?? [], attributeDescriptors).map((descriptor) => [
                descriptor.name,
                descriptor,
            ]),
        );
        const takenOverFormAttributeNames: string[] = [];
        const droppedNames = new Set<string>();
        for (const descriptor of groupAttributesCallbackAttributes) {
            const previouslyFirst = previouslyFirstByName.get(descriptor.name);
            if (previouslyFirst && previouslyFirst.uuid !== descriptor.uuid) {
                const formAttributeName = getAttributeEditorAttributeKey(id, descriptor.name);
                takenOverFormAttributeNames.push(formAttributeName);
                keptInjectedDescriptors.delete(descriptor);
                // Cleared first: setting up a value leaves a field without a default, such as a file, as it was.
                setValue(formAttributeName, undefined);
                for (const droppedName of dropInjectedGroupChildren(formAttributeName)) droppedNames.add(droppedName);
                forgetInitialCallbackRun(formAttributeName);
            }
        }

        setPrevGroupDescriptors(injectedDescriptors);
        setPrevDescriptors(attributeDescriptors);
        setPrevAttributes(attributes);
        setShownCustomAttributes((prev) => {
            const next = attributeDescriptors.filter(
                (descriptor) =>
                    isCustomAttributeModel(descriptor) &&
                    (attributes.some((attr) => attr.uuid === descriptor.uuid) || prev.some((el) => el.uuid === descriptor.uuid)),
            );
            const unchanged = next.length === prev.length && next.every((descriptor, index) => descriptor.uuid === prev[index].uuid);
            return unchanged ? prev : next;
        });

        descriptorsToLoad.forEach((descriptor) => {
            if (isDataAttributeModel(descriptor) || isGroupAttributeModel(descriptor) || isCustomAttributeModel(descriptor)) {
                const formAttributeName = getAttributeEditorAttributeKey(id, descriptor.name);

                // Skip if this attribute was deleted, or a takeover above just dropped it
                if (deletedAttributes.includes(descriptor.name) || droppedNames.has(descriptor.name)) {
                    return;
                }

                if (initiallyHiddenCustomAttributeDescriptors.some((el) => el.uuid === descriptor.uuid)) {
                    return;
                }

                const attribute = attributes.find((a) => a.name === descriptor.name);

                // Build "static" options from the descriptor
                newOptions = {
                    ...newOptions,
                    ...getAttributeStaticOptions(descriptor, formAttributeName),
                };

                // Set initial values from the attribute
                if ((isDataAttributeModel(descriptor) || isCustomAttributeModel(descriptor)) && !keptInjectedDescriptors.has(descriptor)) {
                    setAttributeFormValue(
                        descriptor,
                        attribute,
                        formAttributeName,
                        // If the attribute has been set more than once, consider it not being initial update call, so set the default value instead (see Issue: #915)
                        userInteractedRef.current,
                        // Check if this attribute was deleted locally
                        reAddedAttributes.includes(descriptor.name),
                    );
                }
            }
        });
        // multiple effects can modify opts during single render call
        // eslint-disable-next-line react-hooks/exhaustive-deps
        opts = { ...opts, ...newOptions };
        const nextOptions = { ...options, ...opts };
        const droppedFormAttributeNames = [...droppedNames].map((droppedName) => getAttributeEditorAttributeKey(id, droppedName));
        for (const formAttributeName of [...takenOverFormAttributeNames, ...droppedFormAttributeNames]) {
            if (newOptions[formAttributeName]) continue;
            delete opts[formAttributeName];
            delete nextOptions[formAttributeName];
        }
        setOptions(nextOptions);
    }, [
        id,
        attributeDescriptors,
        groupAttributesCallbackAttributes,
        injectedDescriptors,
        attributes,
        options,
        dispatch,
        prevDescriptors,
        prevAttributes,
        prevGroupDescriptors,
        buildCallbackMappings,
        dropInjectedGroupChildren,
        forgetInitialCallbackRun,
        setAttributeFormValue,
        setValue,
        getAttributeStaticOptions,
        deletedAttributes,
        reAddedAttributes,
        initiallyHiddenCustomAttributeDescriptors,
    ]);

    /**
     * Setups default values of shown custom attributes attributes
     */
    useEffect(() => {
        // run this effect only when the list of shown attributes changes
        if (prevShownCustomAttributes === shownCustomAttributes) return;

        setPrevShownCustomAttributes(shownCustomAttributes);

        let newOptions: { [attributeName: string]: AttributeSelectOption[] } = {};

        shownCustomAttributes.forEach((descriptor) => {
            if (isCustomAttributeModel(descriptor)) {
                const formAttributeName = getAttributeEditorAttributeKey(id, descriptor.name);
                const attribute = attributes.find((a) => a.name === descriptor.name);

                // Set up options for select fields (always needed for re-added attributes)
                newOptions = {
                    ...newOptions,
                    ...getAttributeStaticOptions(descriptor, formAttributeName),
                };

                // Only set the value for attributes whose value was not yet modified
                if (!getObjectPropertyValue(formValues, formAttributeName)) {
                    setAttributeFormValue(descriptor, attribute, formAttributeName, false, reAddedAttributes.includes(descriptor.name));
                }
            }
        });

        // Update options if we added any new ones
        if (Object.keys(newOptions).length > 0) {
            setOptions((prevOptions) => ({ ...prevOptions, ...newOptions }));
        }
    }, [
        id,
        formValues,
        attributes,
        prevShownCustomAttributes,
        shownCustomAttributes,
        setAttributeFormValue,
        getObjectPropertyValue,
        deletedAttributes,
        reAddedAttributes,
        getAttributeStaticOptions,
    ]);

    /* c8 ignore start */
    /**
     * NG change handler: re-fires when a named dependency changed and all have values; a dependency
     * that lost its value resets the dependent's content and options locally instead (an empty
     * options list disables its select). dependsOn: [] fires only once on mount, never on change.
     * Re-dispatching while the field's own callback is in flight is fine — the epic's per-callbackId
     * stale discard drops the superseded response.
     */
    const applyNgChange = useCallback(
        (
            descriptor: AttributeDescriptorModel,
            formAttributeName: string,
            dependsOn: string[],
            changedNames: Set<string>,
        ): ReadonlySet<string> => {
            if (dependsOn.length === 0) return noDroppedNames;
            if (!dependsOn.some((name) => changedNames.has(name))) return noDroppedNames;

            const payload = buildNgCallbackPayload(descriptor, dependsOn);
            if (payload) {
                executeCallback(payload, descriptor, formAttributeName);
                return noDroppedNames;
            }
            setValue(formAttributeName, undefined, { shouldValidate: true });
            setOptions((prev) => ({ ...prev, [formAttributeName]: [] }));
            return isGroupAttributeModel(descriptor) ? dropInjectedGroupChildren(formAttributeName) : noDroppedNames;
        },
        [buildNgCallbackPayload, dropInjectedGroupChildren, executeCallback, setValue],
    );

    /** Legacy change handler: re-fires the mapping callback when any of its 'from' attributes changed. */
    const applyLegacyChange = useCallback(
        (descriptor: DataAttributeModel | GroupAttributeModel, formAttributeName: string, changedNames: Set<string>) => {
            const fromNames = (descriptor.attributeCallback?.mappings ?? [])
                .map((mapping) => mapping.from)
                .filter((from): from is string => !!from);

            for (const fromName of fromNames) {
                const attributeName = fromName.includes('.') ? fromName.split('.')[0] : fromName;
                if (changedNames.has(attributeName)) {
                    const mappings = buildCallbackMappings(descriptor);
                    if (mappings) executeCallback(mappings, descriptor, formAttributeName);
                }
            }
        },
        [buildCallbackMappings, executeCallback],
    );

    /**
     * Called on every form change
     * Evaluates changed attributes and eventually performs a callback whenever necessary
     */
    /* istanbul ignore next */
    const doCallbacks = useCallback(() => {
        const attributesKey = getAttributeEditorAttributesKey(id);
        const currentAttributes = (formValues?.[attributesKey] ?? {}) as Record<string, unknown>;
        const previousAttributes = previousAttributesRef.current;

        if (deepEqual(previousAttributes, currentAttributes)) return;

        previousAttributesRef.current = cloneForCompare(currentAttributes);

        const changedNames = new Set<string>();
        const keys = new Set([...Object.keys(previousAttributes || {}), ...Object.keys(currentAttributes || {})]);
        keys.forEach((attrKey) => {
            if (!deepEqual(previousAttributes?.[attrKey], currentAttributes?.[attrKey])) changedNames.add(attrKey);
        });

        // For each changed attribute, fire the callbacks of the descriptors depending on it. Gating is
        // per callbackId (the old global in-flight drop consumed edits without dispatching them):
        // NG re-dispatches even while its own callback is in flight; legacy skips while its own
        // callback runs, keeping the edit-mode storm suppression.
        // Fields a cleared dependency removes earlier in this pass must not fire their callbacks after it.
        const droppedInThisPass = new Set<string>();
        [...attributeDescriptors, ...groupAttributesCallbackAttributes].forEach((descriptor) => {
            if (!isDataAttributeModel(descriptor) && !isGroupAttributeModel(descriptor)) return;
            if (droppedInThisPass.has(descriptor.name)) return;
            const formAttributeName = getAttributeEditorAttributeKey(id, descriptor.name);

            const dependsOn = getNgDependsOn(descriptor);
            if (dependsOn) {
                for (const droppedName of applyNgChange(descriptor, formAttributeName, dependsOn, changedNames)) {
                    droppedInThisPass.add(droppedName);
                }
            } else if (!isRunningCallback[formAttributeName]) {
                applyLegacyChange(descriptor, formAttributeName, changedNames);
            }
        });
    }, [
        attributeDescriptors,
        groupAttributesCallbackAttributes,
        applyLegacyChange,
        applyNgChange,
        getNgDependsOn,
        formValues,
        id,
        isRunningCallback,
    ]);

    const doCallbacksLatestRef = useRef(doCallbacks);
    /* istanbul ignore next */
    useEffect(() => {
        doCallbacksLatestRef.current = doCallbacks;
    }, [doCallbacks]);

    /* istanbul ignore next */
    const debouncedDoCallbacksRef = useRef(debounce(() => doCallbacksLatestRef.current(), CALLBACK_DEBOUNCE_MS));

    /* istanbul ignore next */
    useEffect(() => {
        const debouncedDoCallbacks = debouncedDoCallbacksRef.current;
        debouncedDoCallbacks();

        return () => {
            debouncedDoCallbacks.cancel();
        };
    }, [formValues]);

    /* istanbul ignore next */
    useEffect(() => {
        if (!initiateAttributeCallback) return;

        const descriptorsToLoad = [...attributeDescriptors, ...groupAttributesCallbackAttributes];
        setPrevGroupDescriptors(injectedDescriptors);
        setPrevDescriptors(attributeDescriptors);
        setPrevAttributes(attributes);
        descriptorsToLoad.forEach((descriptor) => {
            if (isDataAttributeModel(descriptor) || isGroupAttributeModel(descriptor) || isCustomAttributeModel(descriptor)) {
                const formAttributeName = getAttributeEditorAttributeKey(id, descriptor.name);

                // Clear the callback cache for credential-type attributes so the callback is
                // re-executed and the options list is refreshed after a new credential is created.
                if (isDataAttributeModel(descriptor) && descriptor.contentType === AttributeContentType.Credential) {
                    const key = `${connectorUuid ?? 'global'}:${descriptor.uuid}:${formAttributeName}`;
                    initialCallbackRunRef.current.delete(key);
                }

                getAttributeStaticOptions(descriptor, formAttributeName);
            }
        });
        // This effect should only be called if the initiateAttributeCallback value is updated
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initiateAttributeCallback]);

    /**
     * Drops the child groups a new answer no longer injects, which would keep their own callback data, and with it their
     * fields, unless a group outside them still injects them.
     */
    const dropChildrenNoLongerInjected = useCallback(
        (childNames: string[]) => {
            for (const childName of childNames) {
                const childCallbackId = getAttributeEditorAttributeKey(id, childName);
                if (collectStillInjectedNames(childCallbackId).has(childName)) continue;
                forgetInitialCallbackRun(childCallbackId);
                dropInjectedGroupChildren(childCallbackId);
            }
        },
        [collectStillInjectedNames, dropInjectedGroupChildren, forgetInitialCallbackRun, id],
    );

    /**
     * Obtains values from attribute callbacks and updates the form values / options accordingly
     * Sets groupAttributeCallbackAttributes from callbackData
     */
    /* istanbul ignore next */
    useEffect(() => {
        if (previousCallbackData === callbackData) return;

        const isDescriptorValue = (value: unknown): boolean =>
            typeof value === 'object' && value !== null && isAttributeDescriptorModel(value);

        /* istanbul ignore next */
        function updateValueFromCallbackData(callbackId: string, callbackDescriptor: AttributeDescriptorModel) {
            if (!callbackDescriptor) return;
            if (!isDataAttributeModel(callbackDescriptor) && !isCustomAttributeModel(callbackDescriptor)) return;

            const rawCallbackValues = callbackData[callbackId];
            if (!Array.isArray(rawCallbackValues) || rawCallbackValues.length === 0) return;

            // Filter out group attribute descriptors — they are additional fields added to the form,
            // not content values for the current attribute. Without this filter, a callback that
            // returns only descriptors (e.g. Algorithm returning RSA key size descriptor) would
            // incorrectly clear the parent attribute's own value.
            const callbackValues = rawCallbackValues.filter((v: unknown) => !isDescriptorValue(v));
            if (callbackValues.length === 0) return;

            if (!callbackDescriptor.properties.list && callbackDescriptor.contentType !== AttributeContentType.Resource) {
                const first = callbackValues[0];
                if (!first) return;
                const value = first.reference ?? first.data;
                if (value === undefined) return;
                setValue(callbackId, value, { shouldValidate: true });
            } else if (userInteractedRef.current) {
                setValue(callbackId, undefined, { shouldValidate: true });
            }
        }

        // The callback data of every attribute editor on the page shares one store; this editor reads only its own.
        const ownCallbackIdPrefix = getAttributeEditorAttributeKey(id, '');
        const ownCallbackData = Object.entries(callbackData).filter(([callbackId]) => callbackId.startsWith(ownCallbackIdPrefix));
        rememberAnsweredDescriptors(injectedDescriptorsRef.current, ownCallbackData, previousCallbackData);
        const ownInjectedDescriptors = Object.values(injectedDescriptorsRef.current).flat();
        // Options come from the copy of a field that is shown, never from another copy or one named as the form's own.
        const shownInjectedDescriptors = new Set(firstInjectedDescriptorOfEachName(ownInjectedDescriptors, attributeDescriptors));
        const droppedChildNames: string[] = [];
        for (const [callbackId] of ownCallbackData) {
            if (callbackData[callbackId] === previousCallbackData[callbackId]) continue;
            if (!callbackData[callbackId]) continue;
            if (!Array.isArray(callbackData[callbackId])) continue;
            const groupCallbackAttributes: AttributeDescriptorModel[] = callbackData[callbackId].filter(isAttributeDescriptorModel);
            const previousChildNames = injectedChildNamesRef.current[callbackId] ?? [];
            const childNames = groupCallbackAttributes.map((descriptor) => descriptor.name);
            injectedChildNamesRef.current[callbackId] = childNames;

            const descriptors = [...attributeDescriptors, ...groupAttributesCallbackAttributes];
            const callbackDescriptor = descriptors.find((d) => getAttributeEditorAttributeKey(id, d.name) === callbackId);

            const groupCallbackAttributesContentOpts = groupCallbackAttributes
                .filter((descriptor) => shownInjectedDescriptors.has(descriptor))
                .reduce((acc, attr) => {
                    if (isDataAttributeModel(attr) || isInfoAttributeModel(attr)) {
                        const formAttributeName = getAttributeEditorAttributeKey(id, attr.name);
                        const optionsFromGroupCallback = attr.content?.map((value) => ({
                            label: contentItemLabel(value),
                            value,
                        }));
                        const callbackContentOpts = optionsFromGroupCallback ? { [formAttributeName]: optionsFromGroupCallback } : {};
                        return { ...acc, ...callbackContentOpts };
                    }

                    return { ...acc };
                }, {});

            // Only update options for callbackId when the callback returned actual content values,
            // not just group attribute descriptors. An empty update would overwrite existing options with [].
            const nonDescriptorCallbackValues = callbackData[callbackId].filter((v: unknown) => !isDescriptorValue(v));
            const callbackContentOpts =
                nonDescriptorCallbackValues.length > 0
                    ? {
                          [callbackId]: nonDescriptorCallbackValues.map((value) => ({
                              label: contentItemLabel(value as { reference?: string; data?: unknown }),
                              value,
                          })),
                      }
                    : {};

            // multiple effects can modify opts during single render call
            // eslint-disable-next-line react-hooks/exhaustive-deps
            opts = {
                ...opts,
                ...callbackContentOpts,
                ...groupCallbackAttributesContentOpts,
            };

            setOptions({ ...options, ...opts });

            // Set groupAttributesCallbackDescriptors inside the loop, to only run this if the callbackData fields have actually been changed.
            if (callbackDescriptor) {
                setGroupAttributesCallbackAttributes(ownInjectedDescriptors);
                updateValueFromCallbackData(callbackId, callbackDescriptor);
                droppedChildNames.push(...previousChildNames.filter((childName) => !childNames.includes(childName)));
            }
        }

        // Dropped after the loop, as each answer above sets the fields and options from all callback data.
        dropChildrenNoLongerInjected(droppedChildNames);

        setPreviousCallbackData(callbackData);
    }, [
        callbackData,
        options,
        previousCallbackData,
        setValue,
        id,
        attributeDescriptors,
        groupAttributesCallbackAttributes,
        dropChildrenNoLongerInjected,
    ]);
    /* c8 ignore stop */

    /*
      Attribute Form Rendering
    */

    const deleteButton = useCallback(
        (descriptor: AttributeDescriptorModel) => (
            <Button
                variant="transparent"
                onClick={() => handleDeleteAttribute(descriptor.name)}
                title={`Delete ${descriptor.name}`}
                className="ml-2"
            >
                <Trash size={16} />
            </Button>
        ),
        [handleDeleteAttribute],
    );

    /* c8 ignore start */
    const attrs = useMemo(() => {
        const attrs: React.ReactNode[] = [];

        const attributeSelector = (
            <CustomAttributeAddSelect
                onAdd={(attribute) => {
                    setShownCustomAttributes((state) => [...state, attribute]);

                    // Check if this attribute was previously deleted
                    const wasPreviouslyDeleted = deletedAttributes.includes(attribute.name);

                    // Remove from deletedAttributes when re-adding
                    setDeletedAttributes((prev) => prev.filter((name) => name !== attribute.name));

                    // If it was previously deleted, add it to reAddedAttributes to prevent using old backend values
                    if (wasPreviouslyDeleted) {
                        setReAddedAttributes((prev) => [...prev, attribute.name]);
                    }

                    // Also remove from form state
                    const deletedAttributesKey = getAttributeEditorDeletedAttributesKey(id);
                    const currentDeleted = formValues[deletedAttributesKey] || [];
                    setValue(
                        deletedAttributesKey,
                        currentDeleted.filter((name: string) => name !== attribute.name),
                    );
                }}
                attributeDescriptors={notYetShownCustomAttributeDescriptors}
            />
        );

        const groupedAttributesDescriptorsKeys = Object.keys(groupedAttributesDescriptors);

        // Show the attribute selector even when there no attributes are displayed, but some non required attributes exist
        if (groupedAttributesDescriptorsKeys.length === 0 && notYetShownCustomAttributeDescriptors.length > 0) {
            return (
                <Widget busy={isRunningCb} noBorder>
                    {attributeSelector}
                </Widget>
            );
        }

        groupedAttributesDescriptorsKeys.forEach((group, i, arr) => {
            const fields = (
                <>
                    {groupedAttributesDescriptors[group].map((descriptor) => (
                        // Keyed by uuid too: another copy taking over an injected field starts afresh, local state included.
                        <div key={`${descriptor.name}:${descriptor.uuid}`} className="mb-4 flex items-start gap-4">
                            <div className="flex-1 min-w-0">
                                <Attribute
                                    busy={isRunningCb || disabled}
                                    name={getAttributeEditorAttributeKey(id, descriptor.name)}
                                    descriptor={descriptor}
                                    options={options[getAttributeEditorAttributeKey(id, descriptor.name)]}
                                    userInteractedRef={userInteractedRef}
                                    deleteButton={
                                        withRemoveAction && isCustomAttributeModel(descriptor) && !descriptor.properties.required
                                            ? deleteButton(descriptor)
                                            : undefined
                                    }
                                />
                            </div>
                            {renderAttributeControl?.(descriptor)}
                        </div>
                    ))}
                    {i === arr.length - 1 && notYetShownCustomAttributeDescriptors.length > 0 && attributeSelector}
                </>
            );
            if (collapsibleGroups && group !== untitledSectionKey) {
                attrs.push(
                    <AttributeGroupPane
                        key={group}
                        editorId={id}
                        group={group}
                        title={groupTitle(group)}
                        control={renderGroupControl?.(group)}
                        descriptors={groupedAttributesDescriptors[group]}
                        summaryNote={groupSummaryNote?.(group)}
                        busy={isRunningCb}
                    >
                        {fields}
                    </AttributeGroupPane>,
                );
                return;
            }
            attrs.push(
                <Widget
                    noBorder={!collapsibleGroups}
                    key={group}
                    title={group === untitledSectionKey ? '' : groupTitle(group)}
                    widgetExtraTopNode={group === untitledSectionKey ? undefined : renderGroupControl?.(group)}
                    busy={isRunningCb}
                    innerContainerProps={collapsibleGroups ? { className: 'relative [&>div:last-child]:mb-0' } : undefined}
                >
                    {fields}
                </Widget>,
            );
        });
        return collapsibleGroups ? <div className="space-y-3">{attrs}</div> : attrs;
    }, [
        notYetShownCustomAttributeDescriptors,
        groupedAttributesDescriptors,
        isRunningCb,
        disabled,
        id,
        options,
        withRemoveAction,
        deleteButton,
        groupTitle,
        renderGroupControl,
        renderAttributeControl,
        collapsibleGroups,
        groupSummaryNote,
        setValue,
        formValues,
        deletedAttributes,
    ]);
    /* c8 ignore stop */

    return (
        <>
            {extensionRegistry.failed && (
                <div className="mb-4" data-testid={`${id}-extension-registry-error`}>
                    <RetryCallout
                        message="The certificate extension registry could not be loaded, so the values of extension-mapped attributes are not checked here."
                        onRetry={extensionRegistry.reload}
                    />
                </div>
            )}
            {attrs}
        </>
    );
}

function AttributeEditorFormBridge({ children }: Readonly<{ children: React.ReactNode }>) {
    return <>{children}</>;
}

export default function AttributeEditor(props: Readonly<Props>) {
    useFormContext();

    return (
        <AttributeEditorFormBridge>
            <AttributeEditorInner {...props} />
        </AttributeEditorFormBridge>
    );
}
