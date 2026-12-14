import { describe, expect, test } from 'vitest';
import { AttributeContentType, AttributeType, CertificateType } from 'types/openapi';
import { requestAndKeyFields } from './requestAndKeyFields';

const descriptor = (name: string) =>
    ({
        type: AttributeType.Data,
        name,
        uuid: `${name}-uuid`,
        contentType: AttributeContentType.String,
        content: [],
        properties: { required: false, label: name, readOnly: false, visible: true, list: false },
    }) as never;

const values = { __attributes__signatureAttributes__: { sig: 'signed' }, __attributes__altSignatureAttributes__: { altSig: 'alt' } };
const signature = { descriptors: [descriptor('sig')], fixed: [] };
const altSignature = { descriptors: [descriptor('altSig')], fixed: [] };
const noSignature = { descriptors: [], fixed: [] };
const pastedCvcRequest = btoa(btoa(String.fromCharCode(0x7f, 0x21, 0x01, 0x01)));

const selectingMlDsa65 = { uuid: 'signature-algorithm-uuid', name: 'signatureAlgorithm' } as never;

describe('requestAndKeyFields', () => {
    test('sends the signature attributes and the alternative key of an existing key', () => {
        const fields = requestAndKeyFields(
            {
                certificateType: CertificateType.X509,
                uploadCsrSource: 'existing',
                includeAltKey: true,
                altKeyUuid: 'alt',
                altTokenProfileUuid: 'tp',
            },
            values,
            '',
            signature,
            altSignature,
        );

        expect(fields.signatureAttributes?.map((a) => a.name)).toEqual(['sig']);
        expect(fields).toMatchObject({ altKeyUuid: 'alt', altTokenProfileUuid: 'tp' });
        expect(fields.altSignatureAttributes?.map((a) => a.name)).toEqual(['altSig']);
    });

    test('sends no signature attributes entered for an existing key with an external request', () => {
        const fields = requestAndKeyFields(
            {
                certificateType: CertificateType.Cvc,
                uploadCsrSource: 'external',
                includeAltKey: true,
                altKeyUuid: 'alt',
                altTokenProfileUuid: 'tp',
            },
            values,
            pastedCvcRequest,
            signature,
            altSignature,
        );

        expect(fields.signatureAttributes).toEqual([]);
        expect(fields.altKeyUuid).toBeUndefined();
        expect(fields.altTokenProfileUuid).toBeUndefined();
        expect(fields.altSignatureAttributes).toBeUndefined();
    });

    test('sends the signature algorithms the keys fix after the attributes the operator entered', () => {
        const fields = requestAndKeyFields(
            { certificateType: CertificateType.X509, uploadCsrSource: 'existing', includeAltKey: true },
            values,
            '',
            { ...signature, fixed: [selectingMlDsa65] },
            { ...altSignature, fixed: [selectingMlDsa65] },
        );

        expect(fields.signatureAttributes?.map((a) => a.name)).toEqual(['sig', 'signatureAlgorithm']);
        expect(fields.altSignatureAttributes?.map((a) => a.name)).toEqual(['altSig', 'signatureAlgorithm']);
    });

    test('sends no fixed signature algorithm with an external request', () => {
        const fields = requestAndKeyFields(
            { certificateType: CertificateType.X509, uploadCsrSource: 'external', includeAltKey: true },
            values,
            'CSR',
            { ...signature, fixed: [selectingMlDsa65] },
            { ...altSignature, fixed: [selectingMlDsa65] },
        );

        expect(fields.signatureAttributes).toEqual([]);
        expect(fields.altSignatureAttributes).toBeUndefined();
    });

    test('sends a CV request as the single base64 of its bytes and another request as it is', () => {
        const form = { uploadCsrSource: 'external', includeAltKey: false } as const;

        expect(
            requestAndKeyFields({ ...form, certificateType: CertificateType.Cvc }, {}, pastedCvcRequest, noSignature, noSignature).request,
        ).toBe(btoa(String.fromCharCode(0x7f, 0x21, 0x01, 0x01)));
        expect(requestAndKeyFields({ ...form, certificateType: CertificateType.X509 }, {}, 'CSR', noSignature, noSignature).request).toBe(
            'CSR',
        );
    });
});
