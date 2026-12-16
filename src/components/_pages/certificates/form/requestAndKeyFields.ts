import type { actions as certificateActions } from 'ducks/certificates';
import { CertificateType } from 'types/openapi';
import type { FieldValues } from 'react-hook-form';
import { collectSignatureAttributes } from 'utils/attributes/attributes';
import type { SignatureAttributeFields } from 'utils/attributes/signatureAlgorithm';
import { normalizeCvcUploadContent } from 'utils/certificate';

type SignRequest = Parameters<typeof certificateActions.issueCertificate>[0]['signRequest'];

type RequestFormValues = {
    certificateType?: CertificateType;
    uploadCsrSource?: 'external' | 'existing';
    includeAltKey: boolean;
    altKeyUuid?: string;
    altTokenProfileUuid?: string;
};

/**
 * The request as it is sent and the signature fields that go with it. Signature attributes and the alternative key belong to
 * platform keys: an external request is signed outside the platform and carries neither.
 */
export function requestAndKeyFields(
    formValues: RequestFormValues,
    combinedValues: FieldValues,
    fileContent: string,
    signature: SignatureAttributeFields,
    altSignature: SignatureAttributeFields,
): Pick<SignRequest, 'request' | 'signatureAttributes' | 'altKeyUuid' | 'altTokenProfileUuid' | 'altSignatureAttributes'> {
    const isCvc = formValues.certificateType === CertificateType.Cvc;
    const usesExistingKey = formValues.uploadCsrSource === 'existing';
    return {
        request: isCvc ? normalizeCvcUploadContent(fileContent) : fileContent,
        signatureAttributes: usesExistingKey ? collectSignatureAttributes('signatureAttributes', signature, combinedValues) : [],
        ...(usesExistingKey && formValues.includeAltKey
            ? {
                  altKeyUuid: formValues.altKeyUuid,
                  altTokenProfileUuid: formValues.altTokenProfileUuid,
                  altSignatureAttributes: collectSignatureAttributes('altSignatureAttributes', altSignature, combinedValues),
              }
            : {}),
    };
}
