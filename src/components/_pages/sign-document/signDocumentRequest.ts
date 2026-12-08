import { getAttributeEditorAttributesKey } from 'components/Attributes/AttributeEditor/attributeEditorKeys';
import type { FieldValues } from 'react-hook-form';
import type { AttributeDescriptorModel } from 'types/attributes';
import type { SingleDocumentRequest } from 'ducks/native-signing';
import { DocumentTransferMode } from 'types/openapi';
import { collectFormAttributes } from 'utils/attributes/attributes';
import { bytesToBase64 } from 'utils/base64Bytes';

export const signDocumentAttributesEditorId = 'signDocumentSigningRequestAttributes';

/** A file chosen for signing, kept as read. The request and the preview see the same bytes. */
export interface ChosenDocument {
    name: string;
    bytes: Uint8Array<ArrayBuffer>;
}

/** The form's values and the names of the attributes the tester edited. */
export interface SigningRequestAttributesForm {
    values: FieldValues;
    editedNames: ReadonlySet<string>;
}

const attributeFieldPrefix = `${getAttributeEditorAttributesKey(signDocumentAttributesEditorId)}.`;

/** The name of the attribute a form field belongs to, or nothing for a field outside the signing request attributes. */
export function attributeNameOf(fieldName: string): string | undefined {
    if (!fieldName.startsWith(attributeFieldPrefix)) return undefined;
    return fieldName.slice(attributeFieldPrefix.length).split('.')[0] || undefined;
}

/**
 * A request that signs the document inline, identified by its file name, under the signing request attributes the tester set. An unedited or
 * emptied field is left out, so the profile value applies even where the editor filled in a connector default.
 */
export function signDocumentRequestOf(
    document: ChosenDocument,
    allowedDescriptors: AttributeDescriptorModel[],
    { values, editedNames }: SigningRequestAttributesForm,
): SingleDocumentRequest {
    const editedDescriptors = allowedDescriptors.filter((descriptor) => editedNames.has(descriptor.name));
    const signingRequestAttributes = collectFormAttributes(signDocumentAttributesEditorId, editedDescriptors, values, undefined, {
        omitEmptyContent: true,
    });
    return {
        transferMode: DocumentTransferMode.Inline,
        items: [{ identifier: document.name, document: bytesToBase64(document.bytes) }],
        ...(signingRequestAttributes.length > 0 && { signingRequestAttributes }),
    };
}

/** The descriptors as optional fields. A request may leave out any attribute the profile holds a value for. */
export function asOptionalOverrides(descriptors: AttributeDescriptorModel[]): AttributeDescriptorModel[] {
    return descriptors.map((descriptor) =>
        'properties' in descriptor && 'required' in descriptor.properties
            ? ({ ...descriptor, properties: { ...descriptor.properties, required: false } } as AttributeDescriptorModel)
            : descriptor,
    );
}

/** The extensions of the media types signing returns. Any other type downloads as plain bytes. */
const extensionsByMediaType: Record<string, string> = {
    'application/pdf': '.pdf',
    'application/xml': '.xml',
    'text/xml': '.xml',
    'application/json': '.json',
    'application/jose+json': '.json',
    'application/cms': '.p7m',
    'application/pkcs7-mime': '.p7m',
    'application/pkcs7-signature': '.p7s',
};
const bytesExtension = '.bin';

/** The file name the signed output downloads under: the input's name marked as signed, with the extension of the output's media type. */
export function signedFileNameOf(inputName: string, mediaType: string): string {
    const extensionStart = inputName.lastIndexOf('.');
    const baseName = extensionStart <= 0 ? inputName : inputName.slice(0, extensionStart);
    return `${baseName}-signed${extensionsByMediaType[mediaType.toLowerCase()] ?? bytesExtension}`;
}
