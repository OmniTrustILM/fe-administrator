import { AttributeContentType, AttributeType, DocumentTransferMode } from 'types/openapi';
import type { AttributeDescriptorModel } from 'types/attributes';
import { describe, expect, test } from 'vitest';
import {
    asOptionalOverrides,
    attributeNameOf,
    signDocumentAttributesEditorId,
    signDocumentRequestOf,
    signedFileNameOf,
} from './signDocumentRequest';

const descriptor = (name: string, contentType: AttributeContentType) =>
    ({
        type: AttributeType.Data,
        name,
        uuid: `u-${name}`,
        contentType,
        content: [],
        properties: { required: false, label: name, readOnly: false, visible: true, list: false },
    }) as unknown as AttributeDescriptorModel;

const document = { name: 'contract.pdf', bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]) };
const attributesKey = `__attributes__${signDocumentAttributesEditorId}__`;
const formWithEveryFieldEdited = (fields: Record<string, unknown>) => ({
    values: { [attributesKey]: fields },
    editedNames: new Set(Object.keys(fields)),
});

describe('signDocumentRequestOf', () => {
    test('signs the document inline under its file name', () => {
        expect(signDocumentRequestOf(document, [], formWithEveryFieldEdited({}))).toEqual({
            transferMode: DocumentTransferMode.Inline,
            items: [{ identifier: 'contract.pdf', document: 'JVBERg==' }],
        });
    });

    test('carries the signing request attributes the form sets', () => {
        const request = signDocumentRequestOf(
            document,
            [descriptor('reason', AttributeContentType.String)],
            formWithEveryFieldEdited({ reason: 'Approved' }),
        );
        expect(request.signingRequestAttributes).toEqual([
            expect.objectContaining({ name: 'reason', contentType: AttributeContentType.String, content: [{ data: 'Approved' }] }),
        ]);
    });

    test('leaves out a field the tester did not edit, so the profile value wins over a default the editor filled in', () => {
        const request = signDocumentRequestOf(document, [descriptor('reason', AttributeContentType.String)], {
            values: { [attributesKey]: { reason: 'Connector default' } },
            editedNames: new Set(),
        });
        expect(request.signingRequestAttributes).toBeUndefined();
    });

    test('leaves out an emptied field, so the profile value applies', () => {
        const request = signDocumentRequestOf(
            document,
            [descriptor('reason', AttributeContentType.String)],
            formWithEveryFieldEdited({ reason: '' }),
        );
        expect(request.signingRequestAttributes).toBeUndefined();
    });

    test('leaves out a field whose attribute the profile does not allow', () => {
        const request = signDocumentRequestOf(
            document,
            [descriptor('reason', AttributeContentType.String)],
            formWithEveryFieldEdited({ location: 'Prague' }),
        );
        expect(request.signingRequestAttributes).toBeUndefined();
    });
});

describe('attributeNameOf', () => {
    test('names the attribute a field, or a part of a field such as a file name, belongs to', () => {
        expect(attributeNameOf(`${attributesKey}.reason`)).toBe('reason');
        expect(attributeNameOf(`${attributesKey}.stampImage.fileName`)).toBe('stampImage');
    });

    test('names nothing for a field outside the signing request attributes', () => {
        expect(attributeNameOf('profile')).toBeUndefined();
        expect(attributeNameOf(attributesKey)).toBeUndefined();
    });
});

describe('signedFileNameOf', () => {
    test('marks the name and keeps the extension of a PDF', () => {
        expect(signedFileNameOf('contract.pdf', 'application/pdf')).toBe('contract-signed.pdf');
    });

    test('takes the extension from the signed media type, which can differ from the input', () => {
        expect(signedFileNameOf('passport.json', 'application/cms')).toBe('passport-signed.p7m');
        expect(signedFileNameOf('passport-sod', 'application/pkcs7-signature')).toBe('passport-sod-signed.p7s');
    });

    test('falls back to a bytes extension for a media type it does not know', () => {
        expect(signedFileNameOf('passport.json', 'application/octet-stream')).toBe('passport-signed.bin');
    });
});

describe('asOptionalOverrides', () => {
    test('makes an attribute the connector requires optional, since the profile holds its value', () => {
        const required = { ...descriptor('reason', AttributeContentType.String), properties: { required: true, label: 'reason' } };
        expect(asOptionalOverrides([required as unknown as AttributeDescriptorModel])).toEqual([
            expect.objectContaining({ name: 'reason', properties: expect.objectContaining({ required: false }) }),
        ]);
    });
});
