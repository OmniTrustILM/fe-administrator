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

const requestAttribute = (name: string, label: string, contentType: AttributeContentType, group?: string, defaultData?: unknown) =>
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

export const requestAttributes: BaseAttributeDto[] = [
    requestAttribute('reason', 'Signing Reason', AttributeContentType.String),
    requestAttribute('location', 'Signing Location', AttributeContentType.String, undefined, 'Prague'),
    {
        ...requestAttribute('commitments', 'Commitments', AttributeContentType.String),
        content: [{ data: 'Approval' }, { data: 'Receipt' }],
        properties: { label: 'Commitments', required: false, readOnly: false, visible: true, list: true, multiSelect: true },
    } as BaseAttributeDto,
    requestAttribute('placementFieldId', 'Signature Field', AttributeContentType.String, placementGroup),
    requestAttribute('placementPage', 'Stamp Page', AttributeContentType.Integer, placementGroup),
    requestAttribute('placementOriginX', 'Stamp Left', AttributeContentType.Float, placementGroup),
    requestAttribute('placementOriginY', 'Stamp Top', AttributeContentType.Float, placementGroup, 0),
    requestAttribute('placementWidth', 'Stamp Width', AttributeContentType.Float, placementGroup),
    requestAttribute('placementHeight', 'Stamp Height', AttributeContentType.Float, placementGroup),
    requestAttribute('placementZoom', 'Stamp Zoom', AttributeContentType.Integer, placementGroup),
    requestAttribute('visibleSignatureImage', 'Stamp Image', AttributeContentType.File),
];

/** The profile values of a profile that draws the signature on the page. */
export const visibleSignatureValues = [{ name: 'visibleSignature', content: [{ data: true }] }];

const contentSigningProfile = (uuid: string, name: string, allowedRequestAttributes: string[], level = SignatureLevel.Signed) =>
    ({
        uuid,
        name,
        version: 1,
        enabled: true,
        enabledProtocols: [SigningProtocol.IlmNative],
        workflow: {
            type: SigningWorkflowType.ContentSigning,
            signatureFormattingConnector: { uuid: 'c-pades', name: 'PAdES Connector' },
            family: 'pades',
            level,
            allowedRequestAttributes,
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

/** A PAdES profile at another signature level, so its request attributes need a listing of their own. */
export const timestampedProfile = contentSigningProfile(
    'sp-timestamped',
    'Timestamped PAdES',
    ['reason', placementGroup],
    SignatureLevel.Timestamped,
);

/** A PAdES profile that lets requests set the reason only. */
export const reasonOnlyProfile = contentSigningProfile('sp-reason', 'Reason Only PAdES', ['reason']);

export const listed = (profile: SigningProfileDto) => ({ uuid: profile.uuid, name: profile.name }) as SigningProfileListDto;

export const signCore: SignCore = {
    signableProfiles: [listed(placingProfile), listed(reasonOnlyProfile)],
    profiles: [placingProfile, reasonOnlyProfile],
    requestAttributes,
    signAnswer: { kind: 'unknown' },
};
