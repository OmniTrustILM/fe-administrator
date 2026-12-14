import {
    type AttributeDescriptorModel,
    type AttributeRequestModel,
    type BaseAttributeContentModel,
    type DataAttributeModel,
    isDataAttributeModel,
} from 'types/attributes';
import { AttributeVersion } from 'types/openapi';
import { buildAttributeRequestModel } from './attributeRequest';

/** The reserved attribute through which a v2 cryptography provider offers the signature algorithms a key supports. */
export const signatureAlgorithmAttributeUuid = '9180267f-c82f-4b7b-8160-d2363d813869';

const signatureAlgorithmAttributeVersion = AttributeVersion.V3;

/** The signature attributes of one key: those a form shows, and those it sends without showing them. */
export type SignatureAttributeFields = {
    descriptors: AttributeDescriptorModel[] | undefined;
    fixed: AttributeRequestModel[];
};

/** A key that fixes its signature algorithm leaves the operator nothing to choose. The form sends that algorithm without showing it. */
export function toSignatureAttributeFields(offered: AttributeDescriptorModel[]): {
    descriptors: AttributeDescriptorModel[];
    fixed: AttributeRequestModel[];
} {
    const fixed = offered.map(fixedAlgorithm);
    return {
        descriptors: offered.filter((_, index) => fixed[index] === undefined),
        fixed: fixed.filter((selection) => selection !== undefined),
    };
}

function fixedAlgorithm(descriptor: AttributeDescriptorModel): AttributeRequestModel | undefined {
    if (!isDataAttributeModel(descriptor) || descriptor.uuid !== signatureAlgorithmAttributeUuid) return undefined;
    return descriptor.content?.length === 1 ? selecting(descriptor, descriptor.content[0]) : undefined;
}

function selecting(descriptor: DataAttributeModel, { data, reference }: BaseAttributeContentModel): AttributeRequestModel {
    const value = { data, ...(reference ? { reference } : {}) };
    return buildAttributeRequestModel(descriptor.name, [value], descriptor, signatureAlgorithmAttributeVersion);
}
