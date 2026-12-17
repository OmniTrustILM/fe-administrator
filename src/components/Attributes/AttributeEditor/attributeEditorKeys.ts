import { type AttributeDescriptorModel, isCustomAttributeModel, isDataAttributeModel } from 'types/attributes';
import { AttributeContentType } from 'types/openapi';

export const getAttributeEditorAttributesKey = <TId extends string>(id: TId): `__attributes__${TId}__` => `__attributes__${id}__`;

export const getAttributeEditorAttributeKey = <TId extends string, TAttributeName extends string>(
    id: TId,
    attributeName: TAttributeName,
): `__attributes__${TId}__.${TAttributeName}` => `${getAttributeEditorAttributesKey(id)}.${attributeName}`;

export const getAttributeEditorDeletedAttributesKey = <TId extends string>(id: TId): `deletedAttributes_${TId}` =>
    `deletedAttributes_${id}`;

/**
 * The form key whose error the editor shows beside an attribute: a file input's content, else the attribute's own key, as a select
 * shows the error of a list or resource attribute. It is undefined for a hidden attribute, which the editor keeps off the page, and
 * for a code block outside a select, whose editor shows no error.
 */
export function getAttributeEditorErrorKey(id: string, descriptor: AttributeDescriptorModel): string | undefined {
    if (!isShownByEditor(descriptor)) return undefined;
    const key = getAttributeEditorAttributeKey(id, descriptor.name);
    if (!('contentType' in descriptor) || rendersSelect(descriptor)) return key;
    if (descriptor.contentType === AttributeContentType.Codeblock) return undefined;
    return descriptor.contentType === AttributeContentType.File ? `${key}.content` : key;
}

/** Whether the editor puts the attribute on the page; it keeps a hidden one off. */
export function isShownByEditor(descriptor: AttributeDescriptorModel): boolean {
    return !('properties' in descriptor && descriptor.properties?.visible === false);
}

function rendersSelect(descriptor: AttributeDescriptorModel): boolean {
    return (
        (isDataAttributeModel(descriptor) || isCustomAttributeModel(descriptor)) &&
        (descriptor.properties.list || descriptor.contentType === AttributeContentType.Resource)
    );
}
