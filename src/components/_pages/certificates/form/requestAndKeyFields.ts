import type { actions as certificateActions } from 'ducks/certificates';
import { CertificateType } from 'types/openapi';
import { collectFormAttributes } from 'utils/attributes/attributes';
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
    combinedValues: Parameters<typeof collectFormAttributes>[2],
    fileContent: string,
    signatureDescriptors: Parameters<typeof collectFormAttributes>[1],
    altSignatureDescriptors: Parameters<typeof collectFormAttributes>[1],
): Pick<SignRequest, 'request' | 'signatureAttributes' | 'altKeyUuid' | 'altTokenProfileUuid' | 'altSignatureAttributes'> {
    const isCvc = formValues.certificateType === CertificateType.Cvc;
    const usesExistingKey = formValues.uploadCsrSource === 'existing';
    return {
        request: isCvc ? normalizeCvcUploadContent(fileContent) : fileContent,
        signatureAttributes: usesExistingKey ? collectFormAttributes('signatureAttributes', signatureDescriptors, combinedValues) : [],
        ...(usesExistingKey && formValues.includeAltKey
            ? {
                  altKeyUuid: formValues.altKeyUuid,
                  altTokenProfileUuid: formValues.altTokenProfileUuid,
                  altSignatureAttributes: collectFormAttributes('altSignatureAttributes', altSignatureDescriptors, combinedValues),
              }
            : {}),
    };
}
