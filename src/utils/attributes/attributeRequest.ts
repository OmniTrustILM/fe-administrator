import type {
    AttributeRequestModel,
    AttributeRequestModelV2,
    AttributeRequestModelV3,
    AttributeResponseModel,
    BaseAttributeContentDtoV2,
    BaseAttributeContentDtoV3,
    CustomAttributeModel,
    DataAttributeModel,
} from 'types/attributes';
import { type AttributeContentType, AttributeVersion } from 'types/openapi';

/**
 * Loosely-shaped attribute content produced while collecting values from the form.
 * The form stores raw user input which is normalised into this partial content shape
 * before being cast to the strict request content DTOs.
 */
export type FormAttributeContentItem = { data?: unknown; reference?: string; contentType?: AttributeContentType };

export const buildAttributeRequestModel = (
    attributeName: string,
    contentArray: FormAttributeContentItem[],
    descriptor: DataAttributeModel | CustomAttributeModel,
    version: AttributeVersion,
): AttributeRequestModel => {
    if (version === AttributeVersion.V3) {
        const finalContent = contentArray.map((item) => ({
            ...item,
            contentType: descriptor.contentType,
        })) as BaseAttributeContentDtoV3[];
        const attr: AttributeRequestModelV3 = {
            name: attributeName,
            content: finalContent,
            contentType: descriptor.contentType,
            uuid: descriptor.uuid,
            version,
        };
        return attr;
    }
    const finalContent = contentArray as BaseAttributeContentDtoV2[];
    const attr: AttributeRequestModelV2 = {
        name: attributeName,
        content: finalContent,
        contentType: descriptor.contentType,
        uuid: descriptor.uuid,
        version,
    };
    return attr;
};

export function toRequestAttributes(attributes: AttributeResponseModel[] | undefined): AttributeRequestModel[] {
    return (attributes ?? []).map(
        ({ uuid, name, contentType, content, version }) => ({ uuid, name, contentType, content, version }) as AttributeRequestModel,
    );
}
