import {
    AttributeContentType,
    AttributeType,
    type BaseAttributeDto,
    SignatureLevel,
    type SigningProfileDto,
    type SigningProfileListDto,
    SigningProtocol,
    SigningWorkflowType,
} from 'types/openapi';
import type { SignCore } from './SignDocumentPageTestWrapper';

const signingRequestAttribute = (name: string, label: string, contentType: AttributeContentType, group?: string, defaultData?: unknown) =>
    ({
        uuid: `attr-${name}`,
        name,
        type: AttributeType.Data,
        contentType,
        version: 2,
        content: defaultData === undefined ? undefined : [{ data: defaultData }],
        properties: { label, group, required: false, readOnly: false, visible: true, list: false, multiSelect: false },
    }) as BaseAttributeDto;

export const placementGroup = 'visible_signature_placement';

export const signingRequestAttributes: BaseAttributeDto[] = [
    signingRequestAttribute('reason', 'Signing Reason', AttributeContentType.String),
    signingRequestAttribute('location', 'Signing Location', AttributeContentType.String, undefined, 'Prague'),
    {
        ...signingRequestAttribute('commitments', 'Commitments', AttributeContentType.String),
        content: [{ data: 'Approval' }, { data: 'Receipt' }],
        properties: { label: 'Commitments', required: false, readOnly: false, visible: true, list: true, multiSelect: true },
    } as BaseAttributeDto,
    signingRequestAttribute('placementFieldId', 'Signature Field', AttributeContentType.String, placementGroup),
    signingRequestAttribute('placementPage', 'Stamp Page', AttributeContentType.Integer, placementGroup),
    signingRequestAttribute('placementOriginX', 'Stamp Left', AttributeContentType.Float, placementGroup),
    signingRequestAttribute('placementOriginY', 'Stamp Top', AttributeContentType.Float, placementGroup, 0),
    signingRequestAttribute('placementWidth', 'Stamp Width', AttributeContentType.Float, placementGroup),
    signingRequestAttribute('placementHeight', 'Stamp Height', AttributeContentType.Float, placementGroup),
    signingRequestAttribute('placementZoom', 'Stamp Zoom', AttributeContentType.Integer, placementGroup),
    signingRequestAttribute('visibleSignatureImage', 'Stamp Image', AttributeContentType.File),
];

/** A signing profile attribute, which a request cannot set. */
export const visibleSignatureAttribute = signingRequestAttribute('visibleSignature', 'Visible Signature', AttributeContentType.Boolean);

/** The profile values of a profile that draws the signature on the page. */
export const visibleSignatureValues = [{ name: 'visibleSignature', content: [{ data: true }] }];

const contentSigningProfile = (uuid: string, name: string, allowedSigningRequestAttributes: string[], level = SignatureLevel.Signed) =>
    ({
        uuid,
        name,
        version: 1,
        enabled: true,
        enabledProtocols: [SigningProtocol.IlmNative],
        workflow: {
            type: SigningWorkflowType.DocumentSigning,
            signatureFormattingConnector: { uuid: 'c-pades', name: 'PAdES Connector' },
            family: 'pades',
            level,
            allowedSigningRequestAttributes,
            signatureFormattingConnectorAttributes: visibleSignatureValues,
        },
    }) as unknown as SigningProfileDto;

/** A PAdES profile that lets requests set the reason, the location, the commitments, the stamp image and the whole stamp placement. */
export const placingProfile = contentSigningProfile('sp-placing', 'Placing PAdES', [
    'reason',
    'location',
    'commitments',
    'visibleSignatureImage',
    placementGroup,
]);

/** A PAdES profile at another signature level, so its signing request attributes need a listing of their own. */
export const timestampedProfile = contentSigningProfile(
    'sp-timestamped',
    'Timestamped PAdES',
    ['reason', placementGroup],
    SignatureLevel.Timestamped,
);

/** A PAdES profile that lets requests set the stamp page and nothing else of the placement group. */
export const pageOnlyProfile = contentSigningProfile('sp-page', 'Page Only PAdES', ['placementPage']);

/** A PAdES profile that lets requests set the reason only. */
export const reasonOnlyProfile = contentSigningProfile('sp-reason', 'Reason Only PAdES', ['reason']);

export const listed = (profile: SigningProfileDto) => ({ uuid: profile.uuid, name: profile.name }) as SigningProfileListDto;

export const signCore: SignCore = {
    signableProfiles: [listed(placingProfile), listed(reasonOnlyProfile)],
    profiles: [placingProfile, reasonOnlyProfile],
    signingRequestAttributes,
    signAnswer: { kind: 'unknown' },
};
