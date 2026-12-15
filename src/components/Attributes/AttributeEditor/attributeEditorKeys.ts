import type { AttributeDescriptorModel } from 'types/attributes';
import { AttributeContentType } from 'types/openapi';

export const getAttributeEditorAttributesKey = <TId extends string>(id: TId): `__attributes__${TId}__` => `__attributes__${id}__`;

export const getAttributeEditorAttributeKey = <TId extends string, TAttributeName extends string>(
    id: TId,
    attributeName: TAttributeName,
): `__attributes__${TId}__.${TAttributeName}` => `${getAttributeEditorAttributesKey(id)}.${attributeName}`;

export const getAttributeEditorDeletedAttributesKey = <TId extends string>(id: TId): `deletedAttributes_${TId}` =>
    `deletedAttributes_${id}`;

/**
 * The form key whose error the editor shows beside an attribute: a file attribute's content, else the attribute's own key. It is
 * undefined for a hidden attribute, which the editor keeps off the page, and for a code block, whose editor shows no error.
 */
export function getAttributeEditorErrorKey(id: string, descriptor: AttributeDescriptorModel): string | undefined {
    if ('properties' in descriptor && descriptor.properties?.visible === false) return undefined;
    if ('contentType' in descriptor && descriptor.contentType === AttributeContentType.Codeblock) return undefined;
    const key = getAttributeEditorAttributeKey(id, descriptor.name);
    return 'contentType' in descriptor && descriptor.contentType === AttributeContentType.File ? `${key}.content` : key;
}
