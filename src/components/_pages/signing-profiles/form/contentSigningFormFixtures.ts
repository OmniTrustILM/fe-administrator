// Runtime values for ContentSigningProfileForm.spec.tsx. Playwright CT rewrites imports from a mounted component's module, so they
// live apart from ContentSigningProfileFormTestWrapper.
import {
    AttributeContentType,
    AttributeType,
    AttributeVersion,
    type BaseAttributeDto,
    CertificateRelationType,
    CertificateState,
    CertificateType,
    ManagedSigningType,
    SignatureLevel,
    SigningRecordPersistenceMode,
    SigningScheme,
    type SigningProfileDto,
    SigningWorkflowType,
    TimestampSourceType,
} from 'types/openapi';
import { signatureAlgorithmAttributeUuid } from 'utils/attributes/signatureAlgorithm';
import type { CoreAnswers } from './ContentSigningProfileFormTestWrapper';

export const DOCUMENT_SIGNING_EKU = '1.3.6.1.4.1.311.10.3.12';

const signingReason = {
    uuid: 'attr-reason',
    name: 'reason',
    type: AttributeType.Data,
    contentType: AttributeContentType.String,
    version: 2,
    properties: { label: 'Signing Reason', required: false, readOnly: false, visible: true, list: false, multiSelect: false },
} as BaseAttributeDto;

export const formattingAttribute = (uuid: string, name: string, group?: string, required = false, label = name) =>
    ({
        uuid,
        name,
        type: AttributeType.Data,
        contentType: AttributeContentType.String,
        version: 2,
        properties: { label, group, required, readOnly: false, visible: true, list: false, multiSelect: false },
    }) as BaseAttributeDto;

const stampPage = formattingAttribute('attr-stamp-page', 'stamp-page', 'signature_appearance');
const timestampPolicy = formattingAttribute('attr-timestamp-policy', 'timestamp-policy');

export const core: CoreAnswers = {
    connectorsByWorkflow: {
        [SigningWorkflowType.Timestamping]: [{ uuid: 'c-tsp', name: 'Timestamp Connector' }],
        [SigningWorkflowType.DocumentSigning]: [
            { uuid: 'c-pades', name: 'PAdES Connector' },
            { uuid: 'c-cades', name: 'CAdES Connector' },
        ],
    },
    declarationsByConnector: {
        'c-pades': [
            {
                code: 'pades',
                label: 'PAdES',
                workflowType: SigningWorkflowType.DocumentSigning,
                levels: [
                    { level: SignatureLevel.Signed, name: 'PAdES-B-B' },
                    { level: SignatureLevel.Timestamped, name: 'PAdES-B-T' },
                ],
                transferModes: [],
            },
        ],
        'c-cades': [
            {
                code: 'pades',
                label: 'PAdES',
                workflowType: SigningWorkflowType.DocumentSigning,
                levels: [
                    { level: SignatureLevel.Signed, name: 'PAdES-B-B' },
                    { level: SignatureLevel.Timestamped, name: 'PAdES-B-T' },
                ],
                transferModes: [],
            },
        ],
    },
    certificates: [
        { uuid: 'cert-plain', displayName: 'Plain Cert', commonName: 'Plain Cert', serialNumber: '1' },
        {
            uuid: 'cert-nr',
            displayName: 'Qualified Cert',
            commonName: 'Qualified Cert',
            serialNumber: '2',
            nonRepudiation: true,
            extendedKeyUsageOids: [DOCUMENT_SIGNING_EKU],
        },
    ],
    signingProfileAttributesByLevel: { [SignatureLevel.Signed]: [signingReason], [SignatureLevel.Timestamped]: [signingReason] },
    signingRequestAttributesByLevel: {
        [SignatureLevel.Signed]: [stampPage],
        [SignatureLevel.Timestamped]: [stampPage, timestampPolicy],
    },
    timestampSources: {
        candidates: [
            { uuid: 'tsa-1', name: 'Durable TSA', enabled: true },
            { uuid: 'sp-pades', name: 'DocumentSigning', enabled: true },
        ],
        ineligible: [
            { uuid: 'tsa-retired', name: 'Retired TSA' },
            { uuid: 'tsa-paused', name: 'Paused TSA' },
        ],
        unreadable: [{ uuid: 'tsa-hidden', name: 'Hidden TSA' }],
    },
};

const stampImage = {
    ...formattingAttribute('attr-stamp-image', 'stamp-image', 'signature_appearance'),
    contentType: AttributeContentType.File,
    version: 3,
} as BaseAttributeDto;

export const coreWithStampImage: CoreAnswers = {
    ...core,
    signingRequestAttributesByLevel: { [SignatureLevel.Timestamped]: [stampPage, timestampPolicy, stampImage] },
};

const stampPageWithDefault = { ...stampPage, content: [{ data: 'first' }] } as BaseAttributeDto;

/** Core declares a default stamp page at both levels that list signing request attributes. */
export const coreWithDefaultStampPage: CoreAnswers = {
    ...core,
    signingRequestAttributesByLevel: {
        [SignatureLevel.Signed]: [stampPageWithDefault],
        [SignatureLevel.Timestamped]: [stampPageWithDefault, timestampPolicy],
    },
};

const requiredStampPage = formattingAttribute('attr-stamp-page', 'stamp-page', 'signature_appearance', true);

export const coreWithRequiredStampPage: CoreAnswers = {
    ...core,
    signingRequestAttributesByLevel: { [SignatureLevel.Timestamped]: [requiredStampPage, timestampPolicy] },
};

const stampFont = formattingAttribute('attr-stamp-font', 'stamp-font', 'signature_appearance');

/** Core lists a signing profile attribute in the same group as the stamp page, a signing request attribute. */
export const coreWithMixedAppearanceGroup: CoreAnswers = {
    ...core,
    signingProfileAttributesByLevel: { [SignatureLevel.Timestamped]: [signingReason, stampFont] },
};

const stampHeight = {
    ...formattingAttribute('attr-stamp-height', 'stamp-height'),
    contentType: AttributeContentType.Integer,
} as BaseAttributeDto;

/** Core lists an integer signing profile attribute at both levels. */
export const coreWithStampHeight: CoreAnswers = {
    ...core,
    signingProfileAttributesByLevel: { [SignatureLevel.Signed]: [stampHeight], [SignatureLevel.Timestamped]: [stampHeight] },
};

const visibleSignature = {
    ...formattingAttribute('attr-visible-signature', 'visibleSignature', undefined, false, 'Visible Signature'),
    contentType: AttributeContentType.Boolean,
} as BaseAttributeDto;

/** Core lists a boolean signing profile attribute beside the signing reason. */
export const coreWithVisibleSignature: CoreAnswers = {
    ...core,
    signingProfileAttributesByLevel: { [SignatureLevel.Timestamped]: [signingReason, visibleSignature] },
};

const signingPin = {
    ...formattingAttribute('attr-signing-pin', 'signing-pin'),
    contentType: AttributeContentType.Secret,
} as BaseAttributeDto;

/** Core lists a secret signing profile attribute at both levels. */
export const coreWithSigningPin: CoreAnswers = {
    ...core,
    signingProfileAttributesByLevel: { [SignatureLevel.Signed]: [signingPin], [SignatureLevel.Timestamped]: [signingPin] },
};

const mlDsa65SignatureAlgorithm = {
    type: AttributeType.Data,
    uuid: signatureAlgorithmAttributeUuid,
    name: 'signatureAlgorithm',
    version: 3,
    schemaVersion: 'v3',
    contentType: AttributeContentType.String,
    content: [{ contentType: AttributeContentType.String, data: 'ML-DSA-65', reference: 'ML-DSA-65 (Dilithium)' }],
    properties: { label: 'Signature Algorithm', required: true, readOnly: false, visible: true, list: true, multiSelect: false },
} as unknown as BaseAttributeDto;

/** Core offers a certificate whose ML-DSA-65 key fixes its signature algorithm. */
export const coreWithMlDsa65Certificate: CoreAnswers = {
    ...core,
    certificates: [
        ...core.certificates,
        { uuid: 'cert-mldsa65', displayName: 'ML-DSA-65 Cert', commonName: 'ML-DSA-65 Cert', serialNumber: '3' },
    ],
    signingOperationAttributes: [mlDsa65SignatureAlgorithm],
};

/** Core offers a certificate whose key lets the operator pick the digest. */
export const coreWithDigestChoice: CoreAnswers = {
    ...core,
    signingOperationAttributes: [
        {
            ...mlDsa65SignatureAlgorithm,
            uuid: '5c7a3f8e-2d41-4b6a-9e0c-7f1d2a3b4c5d',
            name: 'data_sigDigest',
            content: [
                { contentType: AttributeContentType.String, data: 'SHA-256', reference: 'SHA-256' },
                { contentType: AttributeContentType.String, data: 'SHA-384', reference: 'SHA-384' },
            ],
            properties: { label: 'Digest', required: true, readOnly: false, visible: true, list: true, multiSelect: false },
        } as unknown as BaseAttributeDto,
    ],
};

export const SAVED_SIGNING_REQUEST_ATTRIBUTES = ['signature_appearance', 'timestamp-policy'];

const savedValue = (uuid: string, name: string, data: string) => ({
    uuid,
    name,
    label: name,
    type: AttributeType.Data,
    contentType: AttributeContentType.String,
    version: AttributeVersion.V2,
    content: [{ data }],
});

/** A saved PAdES-B-T profile that requires the document-signing purpose and signs with the qualified certificate. */
export const savedProfile: SigningProfileDto = {
    uuid: 'sp-pades',
    name: 'DocumentSigning',
    version: 1,
    enabled: true,
    workflow: {
        type: SigningWorkflowType.DocumentSigning,
        signatureFormattingConnector: { uuid: 'c-pades', name: 'PAdES Connector' },
        signatureFormattingConnectorAttributes: [
            {
                uuid: 'attr-reason',
                name: 'reason',
                label: 'Signing Reason',
                type: AttributeType.Data,
                contentType: AttributeContentType.String,
                version: AttributeVersion.V2,
                content: [{ data: 'Contract' }],
            },
            savedValue('attr-stamp-page', 'stamp-page', 'last'),
            savedValue('attr-timestamp-policy', 'timestamp-policy', '1.2.3.4'),
        ],
        family: 'pades',
        level: SignatureLevel.Timestamped,
        timestampSource: { signingProfile: { uuid: 'tsa-1', name: 'Durable TSA' }, type: TimestampSourceType.Internal },
        requireNonRepudiation: true,
        requiredExtendedKeyUsageOids: [DOCUMENT_SIGNING_EKU],
        allowedSigningRequestAttributes: SAVED_SIGNING_REQUEST_ATTRIBUTES,
    },
    signingScheme: {
        signingScheme: SigningScheme.Managed,
        managedSigningType: ManagedSigningType.StaticKey,
        certificate: {
            uuid: 'cert-nr',
            displayName: 'Qualified Cert',
            commonName: 'Qualified Cert',
            serialNumber: '2',
            certificateType: CertificateType.X509,
            state: CertificateState.Issued,
            relationType: CertificateRelationType.Renewal,
            subjectDn: 'CN=Qualified Cert',
            publicKeyAlgorithm: 'RSA',
        },
        signingOperationAttributes: [],
    },
    recordPolicy: {
        recordingEnabled: false,
        recordRequestMetadata: false,
        recordSignature: false,
        recordSignedDocument: false,
        recordDtbs: false,
        persistenceMode: SigningRecordPersistenceMode.DeferredDurable,
    },
    customAttributes: [],
} as SigningProfileDto;

/** The saved profile with a timestamp source that no longer meets the requirements. */
export const profileWithRetiredSource: SigningProfileDto = {
    ...savedProfile,
    workflow: {
        ...savedProfile.workflow,
        timestampSource: { signingProfile: { uuid: 'tsa-retired', name: 'Retired TSA' }, type: TimestampSourceType.Internal },
    },
} as SigningProfileDto;

/** The saved profile with a timestamp source this account cannot list. */
export const profileWithUnlistedSource: SigningProfileDto = {
    ...savedProfile,
    workflow: {
        ...savedProfile.workflow,
        timestampSource: { signingProfile: { uuid: 'tsa-unlisted', name: 'Unlisted TSA' }, type: TimestampSourceType.Internal },
    },
} as SigningProfileDto;

/** A saved raw-signing profile that requires the document-signing purpose. */
export const rawSigningProfile: SigningProfileDto = {
    ...savedProfile,
    name: 'RawSigning',
    workflow: {
        type: SigningWorkflowType.RawSigning,
        requireNonRepudiation: true,
        requiredExtendedKeyUsageOids: [DOCUMENT_SIGNING_EKU],
    },
} as SigningProfileDto;

/** Saved value of a signing request attribute, as the update request carries it. */
export const requestValue = (uuid: string, name: string, data: string) => ({
    uuid,
    name,
    contentType: AttributeContentType.String,
    version: AttributeVersion.V2,
    content: [{ data }],
});

/** The saved profile with a timestamp source Core could not read. */
export const profileWithUnreadableSource: SigningProfileDto = {
    ...savedProfile,
    workflow: {
        ...savedProfile.workflow,
        timestampSource: { signingProfile: { uuid: 'tsa-hidden', name: 'Hidden TSA' }, type: TimestampSourceType.Internal },
    },
} as SigningProfileDto;

/** A PAdES-style choice attribute declaring two packagings. */
export const packagingAttribute = {
    uuid: 'attr-packaging',
    name: 'packaging',
    type: AttributeType.Data,
    contentType: AttributeContentType.String,
    version: 2,
    properties: { label: 'Packaging', required: false, readOnly: false, visible: true, list: true, multiSelect: false },
    content: [{ data: 'Enveloped' }, { data: 'Enveloping' }],
} as BaseAttributeDto;

/** The saved profile with one of the two packagings selected. */
export const profileWithSavedPackaging: SigningProfileDto = {
    ...savedProfile,
    workflow: {
        ...savedProfile.workflow,
        signatureFormattingConnectorAttributes: [savedValue('attr-packaging', 'packaging', 'Enveloped')],
    },
} as SigningProfileDto;

/** Another saved profile on the same connector and level, with a reason of its own. */
export const invoiceSigningProfile: SigningProfileDto = {
    ...savedProfile,
    uuid: 'sp-invoice',
    name: 'InvoiceSigning',
    workflow: {
        ...savedProfile.workflow,
        signatureFormattingConnectorAttributes: [savedValue('attr-reason', 'reason', 'Invoice')],
    },
} as SigningProfileDto;

const securityObjectConnector = { uuid: 'c-mrtd', name: 'MRTD Connector' };

/** Core also holds a connector that declares one custom-signing family. */
export const coreWithCustomSigning: CoreAnswers = {
    ...core,
    connectorsByWorkflow: { ...core.connectorsByWorkflow, [SigningWorkflowType.CustomSigning]: [securityObjectConnector] },
    declarationsByConnector: {
        ...core.declarationsByConnector,
        [securityObjectConnector.uuid]: [
            {
                code: 'mrtd-sod',
                label: 'MRTD Security Object',
                workflowType: SigningWorkflowType.CustomSigning,
                levels: [{ level: SignatureLevel.Signed }],
                transferModes: [],
            },
        ],
    },
};

/** Core also holds a connector that declares a code-signing family. */
export const coreWithCodeSigning: CoreAnswers = {
    ...core,
    declarationsByConnector: {
        ...core.declarationsByConnector,
        'c-code': [
            {
                code: 'authenticode',
                label: 'Authenticode',
                workflowType: SigningWorkflowType.CodeSigning,
                levels: [{ level: SignatureLevel.Signed }],
                transferModes: [],
            },
        ],
    },
};
