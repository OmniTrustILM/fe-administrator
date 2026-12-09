import { describe, expect, test } from 'vitest';
import type { AttributeDescriptorModel } from 'types/attributes';
import { AttributeContentType, AttributeType } from 'types/openapi';
import { collectFormAttributes, mapAttributeContentToOptionValue } from './attributes';
import { toSignatureAttributeFields } from './signatureAlgorithm';

const mlDsa65 = { contentType: AttributeContentType.String, data: 'ML-DSA-65', reference: 'ML-DSA-65 (Dilithium)' };
const sha256WithRsa = { contentType: AttributeContentType.String, data: 'SHA256withRSA', reference: 'RSASSA-PKCS_v1.5 using SHA256' };

const listAttribute = (uuid: string, name: string, content: (typeof mlDsa65)[]) =>
    ({
        type: AttributeType.Data,
        uuid,
        name,
        version: 3,
        schemaVersion: 'v3',
        contentType: AttributeContentType.String,
        content,
        properties: { label: 'Signature Algorithm', required: true, readOnly: false, visible: true, list: true, multiSelect: false },
    }) as unknown as AttributeDescriptorModel;

const providerSignatureAlgorithmUuid = '9180267f-c82f-4b7b-8160-d2363d813869';
const signatureAlgorithm = (...content: (typeof mlDsa65)[]) => listAttribute(providerSignatureAlgorithmUuid, 'signatureAlgorithm', content);
const otherAttribute = listAttribute('7ad0ad8a-49a7-4b8a-9c1e-3b2e2c1d0f11', 'otherChoice', [mlDsa65]);

describe('toSignatureAttributeFields descriptors', () => {
    test('leaves out a signature algorithm that offers one value', () => {
        expect(toSignatureAttributeFields([signatureAlgorithm(mlDsa65), otherAttribute]).descriptors).toEqual([otherAttribute]);
    });

    test('keeps a signature algorithm that offers a choice', () => {
        const choice = signatureAlgorithm(mlDsa65, sha256WithRsa);
        expect(toSignatureAttributeFields([choice]).descriptors).toEqual([choice]);
    });

    test('keeps another attribute that offers one value', () => {
        expect(toSignatureAttributeFields([otherAttribute]).descriptors).toEqual([otherAttribute]);
    });
});

describe('toSignatureAttributeFields fixed', () => {
    test('selects the only value as the editor would when the operator picks it', () => {
        const descriptor = signatureAlgorithm(mlDsa65);
        const picked = collectFormAttributes('signature', [descriptor], {
            __attributes__signature__: { signatureAlgorithm: mapAttributeContentToOptionValue(mlDsa65, descriptor as never) },
        });

        expect(toSignatureAttributeFields([descriptor, otherAttribute]).fixed).toEqual(picked);
    });

    test('selects nothing when the signature algorithm offers a choice', () => {
        expect(toSignatureAttributeFields([signatureAlgorithm(mlDsa65, sha256WithRsa)]).fixed).toEqual([]);
    });

    test('selects nothing for another attribute that offers one value', () => {
        expect(toSignatureAttributeFields([otherAttribute]).fixed).toEqual([]);
    });
});
