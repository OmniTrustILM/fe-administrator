import type { AttributeDescriptorModel } from 'types/attributes';
import { AttributeConstraintType, AttributeContentType, AttributeType, AttributeVersion } from 'types/openapi';

const HOLDER_REFERENCE_PATTERN = String.raw`^[A-Z]{2}[\u0020-\u007E]{1,9}[0-9A-Z]{5}$`;

// The request attributes of a CVC are fixed, whatever the RA profile configures. Core answers with the same descriptor for
// an RA profile that issues only CVC, and validates the request against it for every RA profile.
export const CVC_REQUEST_ATTRIBUTE_DESCRIPTORS: AttributeDescriptorModel[] = [
    {
        type: AttributeType.Data,
        uuid: '82d05c39-97c1-4860-a110-cf3d17aadcc5',
        name: 'holderReference',
        schemaVersion: AttributeVersion.V3,
        description: 'Identifier of the public key of the request, for example SEILMTERM00001',
        contentType: AttributeContentType.String,
        constraints: [
            {
                type: AttributeConstraintType.RegExp,
                description:
                    'Holder Reference is a 2 letter country code, a mnemonic of up to 9 printable ASCII characters and a 5 character sequence number of digits and upper case letters',
                errorMessage: 'Holder Reference Validation',
                data: HOLDER_REFERENCE_PATTERN,
            },
        ],
        properties: { label: 'Holder Reference', required: true, readOnly: false, visible: true, list: false, multiSelect: false },
    } as AttributeDescriptorModel,
];
