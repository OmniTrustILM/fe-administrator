import { describe, expect, test } from 'vitest';
import type { AttributeDescriptorModel } from 'types/attributes';
import { AttributeContentType, AttributeType } from 'types/openapi';
import {
    getAttributeEditorAttributeKey,
    getAttributeEditorAttributesKey,
    getAttributeEditorDeletedAttributesKey,
    getAttributeEditorErrorKey,
    isShownByEditor,
} from './attributeEditorKeys';

const descriptor = (contentType: AttributeContentType, visible = true, list = false) =>
    ({
        type: AttributeType.Data,
        name: 'stampImage',
        contentType,
        properties: { label: 'Stamp Image', visible, list },
    }) as AttributeDescriptorModel;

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

    test("puts a list attribute's error on its own key, because the editor shows it as a select", () => {
        // when
        const listFileKey = getAttributeEditorErrorKey('token', descriptor(AttributeContentType.File, true, true));
        const listCodeBlockKey = getAttributeEditorErrorKey('token', descriptor(AttributeContentType.Codeblock, true, true));

        // then
        expect(listFileKey).toBe('__attributes__token__.stampImage');
        expect(listCodeBlockKey).toBe('__attributes__token__.stampImage');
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

    test('counts a visible attribute as shown, even a code block whose error the editor leaves off', () => {
        // when
        const codeBlockShown = isShownByEditor(descriptor(AttributeContentType.Codeblock));
        const hiddenShown = isShownByEditor(descriptor(AttributeContentType.String, false));

        // then
        expect(codeBlockShown).toBe(true);
        expect(hiddenShown).toBe(false);
    });
});
