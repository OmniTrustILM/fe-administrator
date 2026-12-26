// Runtime values for ContentSigningProfileDetail.spec.tsx. Playwright CT rewrites imports from a mounted component's module, so they
// live apart from ContentSigningProfileDetailTestWrapper.
import { core as formCore, formattingAttribute, savedProfile } from 'components/_pages/signing-profiles/form/contentSigningFormFixtures';
import {
    type CertificateSimpleDto,
    CertificateType,
    SignatureLevel,
    type SigningProfileDto,
    SigningProtocol,
    SigningScheme,
    SigningWorkflowType,
    type StaticKeyManagedSigningDto,
} from 'types/openapi';
import type { ContentSigningWorkflowDto } from 'utils/type-guards';
import type { DetailCoreAnswers } from './ContentSigningProfileDetailTestWrapper';

export { DOCUMENT_SIGNING_EKU } from 'components/_pages/signing-profiles/form/contentSigningFormFixtures';

const savedWorkflow = savedProfile.workflow as ContentSigningWorkflowDto;

const labelledTimestampPolicy = formattingAttribute('attr-timestamp-policy', 'timestamp-policy', undefined, false, 'Timestamp policy');

export const detailCore: DetailCoreAnswers = {
    profile: savedProfile,
    declarations: formCore.declarationsByConnector['c-pades'],
    supportedProtocols: [SigningProtocol.IlmNative],
    signingRequestAttributes: [formattingAttribute('attr-stamp-page', 'stamp-page', 'signature_appearance'), labelledTimestampPolicy],
};

export const signedProfile: SigningProfileDto = {
    ...savedProfile,
    workflow: {
        ...savedWorkflow,
        level: SignatureLevel.Signed,
        timestampSource: undefined,
        requiredExtendedKeyUsageOids: [],
        allowedSigningRequestAttributes: [],
    } as ContentSigningWorkflowDto,
};

/** A profile that lets requests set one attribute of the signature appearance group, by its own name. */
export const memberAllowingProfile: SigningProfileDto = {
    ...savedProfile,
    workflow: { ...savedWorkflow, allowedSigningRequestAttributes: ['stamp-page'] } as ContentSigningWorkflowDto,
};

/** A SIGNED profile on a connector whose family declares only the SIGNED level. */
export const signedOnlyCore: DetailCoreAnswers = {
    ...detailCore,
    profile: signedProfile,
    declarations: [
        {
            code: 'pades',
            label: 'PAdES',
            workflowType: SigningWorkflowType.DocumentSigning,
            levels: [{ level: SignatureLevel.Signed, name: 'PAdES-B-B' }],
            transferModes: [],
        },
    ],
};

export const customSigningProfile: SigningProfileDto = {
    ...signedProfile,
    workflow: { ...signedProfile.workflow, type: SigningWorkflowType.CustomSigning } as ContentSigningWorkflowDto,
};

export const timestampingProfile: SigningProfileDto = {
    ...savedProfile,
    workflow: { type: SigningWorkflowType.Timestamping, signatureFormattingConnector: { uuid: 'c-tsp', name: 'Timestamp Connector' } },
} as SigningProfileDto;

export const ilmNativeProfile: SigningProfileDto = { ...savedProfile, enabledProtocols: [SigningProtocol.IlmNative] };

export const delegatedProfile: SigningProfileDto = {
    ...savedProfile,
    signingScheme: { signingScheme: SigningScheme.Delegated },
} as SigningProfileDto;

const signingCertificate = (savedProfile.signingScheme as StaticKeyManagedSigningDto).certificate;

const signedWith = (certificate: Partial<CertificateSimpleDto>): SigningProfileDto =>
    ({
        ...savedProfile,
        signingScheme: { ...savedProfile.signingScheme, certificate: { ...signingCertificate, ...certificate } },
    }) as SigningProfileDto;

/** Signs with a certificate whose display name is not its common name. */
export const namedCertificateProfile = signedWith({ displayName: 'Qualified Cert', commonName: 'qualified.example' });

/** Signs with an X.509 certificate without a common name, for which Core sends a placeholder as the display name. */
export const noCommonNameProfile = signedWith({ displayName: '<empty>', commonName: undefined });

/** Signs with a certificate of a type without a common name. */
export const otherTypeCertificateProfile = signedWith({
    certificateType: CertificateType.Ssh,
    displayName: 'web-01 host key',
    commonName: undefined,
});
