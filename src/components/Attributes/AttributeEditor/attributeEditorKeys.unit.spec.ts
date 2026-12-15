import { describe, expect, test } from 'vitest';
import type { AttributeDescriptorModel } from 'types/attributes';
import { AttributeContentType } from 'types/openapi';
import {
    getAttributeEditorAttributeKey,
    getAttributeEditorAttributesKey,
    getAttributeEditorDeletedAttributesKey,
    getAttributeEditorErrorKey,
} from './attributeEditorKeys';

const descriptor = (contentType: AttributeContentType, visible = true) =>
    ({ name: 'stampImage', contentType, properties: { label: 'Stamp Image', visible } }) as AttributeDescriptorModel;

describe('AttributeEditor form keys', () => {
    test('builds matching attribute and deleted-attribute keys for an editor', () => {
        // given
        const editorId = 'token';
        const attributeName = 'apiKey';

        // when
        const attributesKey = getAttributeEditorAttributesKey(editorId);
        const attributeKey = getAttributeEditorAttributeKey(editorId, attributeName);
        const deletedAttributesKey = getAttributeEditorDeletedAttributesKey(editorId);

        // then
        expect(attributesKey).toBe('__attributes__token__');
        expect(attributeKey).toBe('__attributes__token__.apiKey');
        expect(deletedAttributesKey).toBe('deletedAttributes_token');
    });

    test("puts a file attribute's error on its content and any other attribute's error on its own key", () => {
        // when
        const fileKey = getAttributeEditorErrorKey('token', descriptor(AttributeContentType.File));
        const stringKey = getAttributeEditorErrorKey('token', descriptor(AttributeContentType.String));

        // then
        expect(fileKey).toBe('__attributes__token__.stampImage.content');
        expect(stringKey).toBe('__attributes__token__.stampImage');
    });

    test('gives a hidden attribute no error key', () => {
        // when
        const hiddenKey = getAttributeEditorErrorKey('token', descriptor(AttributeContentType.String, false));

        // then
        expect(hiddenKey).toBeUndefined();
    });

    test('gives a code block no error key, because its editor shows no error', () => {
        // when
        const codeBlockKey = getAttributeEditorErrorKey('token', descriptor(AttributeContentType.Codeblock));

        // then
        expect(codeBlockKey).toBeUndefined();
    });
});
