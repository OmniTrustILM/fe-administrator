import React from 'react';
import { Link } from 'react-router';
import Badge from 'components/Badge';
import { KeyRound } from 'lucide-react';
import {
    AutoRenewalMode,
    type CertificateAutoRenewalDto,
    CertificateProtocol,
    type CertificateProtocolDto,
    CertificateState,
    CertificateType,
    type CertificateValidationResultDto,
    CertificateValidationStatus,
    ComplianceStatus,
    FilterFieldSource,
    FilterFieldType,
    PlatformEnum,
} from 'types/openapi';
import type { CertificateListResponseModel, CertificateDetailResponseModel } from 'types/certificate';
import type { EnumItemModel } from 'types/enums';
import type { TableDataRow } from 'components/CustomTable';
import type { CellRegistry } from 'components/CustomTable/columns';
import BooleanCell from 'components/CustomTable/columns/BooleanCell';
import MultiValueCell from 'components/CustomTable/columns/MultiValueCell';
import type { ColumnDefinition } from 'types/tableColumns';
import type { ListCellValue } from 'utils/attributes/listCellValues';
import { isX509Certificate } from 'utils/certificate';
import { raProfileDetailPath } from 'utils/ra-profile-route';
import { cvcValidityDate, getFormattedDate } from 'utils/dateUtil';
import { EnumValueDescription } from 'components/EnumDescription';
import Tooltip from 'components/Tooltip';
import CertificateStatus from './CertificateStatus';
import { validationPanelMessages } from './validationPanel';
import PendingActionButtons from './PendingActionButtons';
import type { PendingAction } from './PendingActionButtons/types';
import type { ActionAvailability } from 'utils/useActionAvailability';

type PlatformEnumMap = { [key: string]: EnumItemModel } | undefined;

export interface BuildCertificateRowColumnsOpts {
    isLinkDisabled: boolean;
    selectCertsOnly: boolean;
    dateFormatter: (d: Date) => string;
    /** Enum map from platform enum selector (e.g. EnumItemDto / EnumItemModel) */
    certificateTypeEnum: PlatformEnumMap;
    getEnumLabel: (e: PlatformEnumMap, key: string) => string;
    onPendingAction: (action: PendingAction) => void;
}

function buildCommonNameCell(certificate: CertificateListResponseModel, opts: BuildCertificateRowColumnsOpts) {
    const { selectCertsOnly, isLinkDisabled } = opts;
    const label = certificate.displayName || '(empty)';
    if (selectCertsOnly || isLinkDisabled) return label;
    return <Link to={`./detail/${certificate.uuid}`}>{label}</Link>;
}

function buildRaProfileCell(certificate: CertificateListResponseModel, isLinkDisabled: boolean) {
    if (!certificate.raProfile) return 'Unassigned';
    const name = certificate.raProfile.name ?? 'Unassigned';
    if (isLinkDisabled) return name;
    return <Link to={`../${raProfileDetailPath(certificate.raProfile)}`}>{name}</Link>;
}

function buildOwnerCell(certificate: CertificateListResponseModel, isLinkDisabled: boolean) {
    const ownerLabel = certificate.owner ?? 'Unassigned';
    if (!certificate?.ownerUuid) return ownerLabel;
    if (isLinkDisabled) return ownerLabel;
    return <Link to={`../users/detail/${certificate.ownerUuid}`}>{ownerLabel}</Link>;
}

function buildIssuerCell(certificate: CertificateListResponseModel, isLinkDisabled: boolean) {
    const cn = certificate.issuerCommonName || '';
    if (!cn || !certificate?.issuerCertificateUuid) return cn;
    if (isLinkDisabled) return cn;
    return <Link to={`./detail/${certificate.issuerCertificateUuid}`}>{cn}</Link>;
}

function buildCertTypeCell(
    certificate: CertificateListResponseModel,
    certificateTypeEnum: PlatformEnumMap,
    getEnumLabel: (e: PlatformEnumMap, k: string) => string,
) {
    if (!certificate.certificateType) return '';
    return (
        <Badge color={certificate.certificateType === CertificateType.X509 ? 'primary' : 'gray'} size="small">
            {getEnumLabel(certificateTypeEnum, certificate.certificateType)}
        </Badge>
    );
}

/** Prepares a certificate's groups for a single-line cell: the first name, the rest behind a `+N` reveal. */
function buildGroupsValues(certificate: CertificateListResponseModel, isLinkDisabled: boolean): ListCellValue[] {
    return (certificate.groups ?? []).map((group) => ({
        label: group.name,
        ...(isLinkDisabled ? {} : { link: { resource: 'groups', uuid: group.uuid } }),
    }));
}

/**
 * The platform default column set for the certificates inventory — the "Standard" tab. Field
 * identifiers are the catalogue's own (`FilterField` enum names), so a saved view referring to the
 * same field resolves to the same registry entry. The labels are the headings the page ships with,
 * standing in until the set is resolved from the live catalogue.
 */
export const CERTIFICATE_COLUMNS: ColumnDefinition[] = [
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'CERTIFICATE_STATE',
        catalogueLabel: 'State',
        type: FilterFieldType.List,
        align: 'center',
    },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'CERTIFICATE_VALIDATION_STATUS',
        catalogueLabel: 'Validation',
        type: FilterFieldType.List,
        align: 'center',
    },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'COMPLIANCE_STATUS',
        catalogueLabel: 'Compliance',
        type: FilterFieldType.List,
        align: 'center',
    },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'PRIVATE_KEY',
        catalogueLabel: 'Has private key',
        type: FilterFieldType.Boolean,
        align: 'center',
    },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'COMMON_NAME',
        catalogueLabel: 'Common Name',
        type: FilterFieldType.String,
    },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'NOT_BEFORE',
        catalogueLabel: 'Valid From',
        type: FilterFieldType.Datetime,
    },
    { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'NOT_AFTER', catalogueLabel: 'Expires At', type: FilterFieldType.Datetime },
    { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'GROUP_NAME', catalogueLabel: 'Groups', type: FilterFieldType.List },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'RA_PROFILE_NAME',
        catalogueLabel: 'RA Profile',
        type: FilterFieldType.List,
    },
    { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'OWNER', catalogueLabel: 'Owner', type: FilterFieldType.List },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'SERIAL_NUMBER',
        catalogueLabel: 'Serial number',
        type: FilterFieldType.String,
    },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'SIGNATURE_ALGORITHM',
        catalogueLabel: 'Signature Algorithm',
        type: FilterFieldType.List,
    },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'PUBLIC_KEY_ALGORITHM',
        catalogueLabel: 'Public Key Algorithm',
        type: FilterFieldType.List,
    },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'ISSUER_COMMON_NAME',
        catalogueLabel: 'Issuer Common Name',
        type: FilterFieldType.String,
    },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'CERTIFICATE_TYPE',
        catalogueLabel: 'Certificate Type',
        type: FilterFieldType.List,
    },
    { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'ARCHIVED', catalogueLabel: 'Archived', type: FilterFieldType.Boolean },
];

/**
 * Cell renderers for the certificate property columns that are rich today — statuses, links, dates.
 * Anything not registered here falls through to the attribute renderer, which is how a custom or
 * metadata column the user picks renders without this file knowing about it.
 */
export function buildCertificateCellRegistry(opts: BuildCertificateRowColumnsOpts): CellRegistry<CertificateListResponseModel> {
    const { isLinkDisabled, dateFormatter, certificateTypeEnum, getEnumLabel, onPendingAction } = opts;

    return {
        'property:CERTIFICATE_STATE': (certificate) => (
            <>
                <CertificateStatus status={certificate.state} asIcon={true} />
                <PendingActionButtons certificate={certificate} compact onAction={onPendingAction} />
            </>
        ),
        'property:CERTIFICATE_VALIDATION_STATUS': (certificate) => (
            <CertificateStatus status={certificate.validationStatus} asIcon={true} />
        ),
        'property:COMPLIANCE_STATUS': (certificate) =>
            certificate.complianceStatus ? <CertificateStatus status={certificate.complianceStatus} asIcon={true} /> : null,
        'property:PRIVATE_KEY': (certificate) =>
            certificate.privateKeyAvailability ? (
                <Tooltip content="Private key is available for this certificate">
                    <span>
                        <KeyRound aria-hidden size={16} strokeWidth={1.5} />
                        <span className="sr-only">Private key available</span>
                    </span>
                </Tooltip>
            ) : null,
        'property:COMMON_NAME': (certificate) => buildCommonNameCell(certificate, opts),
        'property:NOT_BEFORE': (certificate) =>
            certificate.notBefore ? (
                <span className="whitespace-nowrap">
                    {certificate.certificateType === CertificateType.Cvc
                        ? cvcValidityDate(certificate.notBefore)
                        : dateFormatter(new Date(certificate.notBefore))}
                </span>
            ) : null,
        'property:NOT_AFTER': (certificate) =>
            certificate.notAfter ? (
                <span className="whitespace-nowrap">
                    {certificate.certificateType === CertificateType.Cvc
                        ? cvcValidityDate(certificate.notAfter, 1)
                        : dateFormatter(new Date(certificate.notAfter))}
                </span>
            ) : null,
        'property:GROUP_NAME': (certificate) => {
            const groups = buildGroupsValues(certificate, isLinkDisabled);
            return groups.length > 0 ? <MultiValueCell values={groups} dataTestId="cell-groups" /> : null;
        },
        'property:RA_PROFILE_NAME': (certificate) =>
            certificate.raProfile ? <span className="whitespace-nowrap">{buildRaProfileCell(certificate, isLinkDisabled)}</span> : null,
        'property:OWNER': (certificate) => (certificate.owner ? buildOwnerCell(certificate, isLinkDisabled) : null),
        'property:SERIAL_NUMBER': (certificate) => certificate.serialNumber,
        'property:SIGNATURE_ALGORITHM': (certificate) => certificate.signatureAlgorithm,
        'property:PUBLIC_KEY_ALGORITHM': (certificate) => certificate.publicKeyAlgorithm,
        'property:ISSUER_COMMON_NAME': (certificate) => buildIssuerCell(certificate, isLinkDisabled),
        'property:CERTIFICATE_TYPE': (certificate) => buildCertTypeCell(certificate, certificateTypeEnum, getEnumLabel),
        'property:RENEWAL_WINDOW_START': (certificate) =>
            certificate.renewalWindowStart ? (
                <span className="whitespace-nowrap">{dateFormatter(new Date(certificate.renewalWindowStart))}</span>
            ) : null,
        'property:ARCHIVED': (certificate) => (
            <Badge color={certificate.archived ? 'gray' : 'success'} size="small">
                {certificate.archived ? 'Yes' : 'No'}
            </Badge>
        ),
        // Beyond the default set: catalogued fields the listing DTO carries, so each is a column a user
        // may pick. A catalogued field absent from here is one the listing cannot supply, and the
        // registry is what decides whether the add-column menu offers a property column at all.
        'property:SUBJECTDN': (certificate) => certificate.subjectDn,
        'property:ISSUERDN': (certificate) => certificate.issuerDn,
        'property:ISSUER_SERIAL_NUMBER': (certificate) => certificate.issuerSerialNumber,
        'property:FINGERPRINT': (certificate) => certificate.fingerprint,
        'property:KEY_SIZE': (certificate) => certificate.keySize?.toString(),
        'property:ALT_KEY_SIZE': (certificate) => certificate.altKeySize?.toString(),
        'property:ALT_SIGNATURE_ALGORITHM': (certificate) => certificate.altSignatureAlgorithm,
        'property:ALT_PUBLIC_KEY_ALGORITHM': (certificate) => certificate.altPublicKeyAlgorithm,
        'property:HYBRID_CERTIFICATE': (certificate) => <BooleanCell value={certificate.hybridCertificate} />,
        'property:TRUSTED_CA': (certificate) => <BooleanCell value={certificate.trustedCa} />,
    };
}

function buildQcStatementRows(
    qc: NonNullable<CertificateDetailResponseModel['qcStatements']>,
    qcTypeEnum: PlatformEnumMap,
    getEnumLabel: (e: PlatformEnumMap, key: string) => string,
): TableDataRow[] {
    const rows: TableDataRow[] = [
        {
            id: 'qcCompliance',
            columns: [
                'Qualified Certificate Compliance',
                <Badge key="qcCompliance" color={qc.qcCompliance ? 'success' : 'secondary'}>
                    {qc.qcCompliance ? 'Qualified' : 'Not Qualified'}
                </Badge>,
            ],
        },
        {
            id: 'qcSscd',
            columns: [
                'Qualified Certificate Key Storage',
                <Badge key="qcSscd" color={qc.qcSscd ? 'success' : 'secondary'}>
                    {qc.qcSscd ? 'QESCD / Hardware' : 'Software'}
                </Badge>,
            ],
        },
    ];

    if (qc.qcType?.length) {
        rows.push({
            id: 'qcType',
            columns: [
                'Qualified Certificate Type',
                qc.qcType.map((t) => (
                    <div key={t} style={{ margin: '1px' }}>
                        <Badge>{getEnumLabel(qcTypeEnum, t)}</Badge>&nbsp;
                    </div>
                )),
            ],
        });
    }

    if (qc.qcCcLegislation?.length) {
        rows.push({
            id: 'qcCcLegislation',
            columns: [
                'QC Legislation',
                qc.qcCcLegislation.map((cc) => (
                    <div key={cc} style={{ margin: '1px' }}>
                        <Badge>{cc}</Badge>&nbsp;
                    </div>
                )),
            ],
        });
    }

    return rows;
}

function isWebUrl(value: string): boolean {
    try {
        const { protocol } = new URL(value);
        return protocol === 'http:' || protocol === 'https:';
    } catch {
        return false;
    }
}

const AUTO_RENEWAL_MODE_LABELS: Record<AutoRenewalMode, string> = {
    [AutoRenewalMode.Location]: 'Per location',
    [AutoRenewalMode.IlmKey]: 'With the key held by ILM',
    [AutoRenewalMode.None]: 'Not possible',
};

function getAutoRenewalText(autoRenewal: CertificateAutoRenewalDto): string {
    if (autoRenewal.mode === AutoRenewalMode.None && autoRenewal.blockedReason) return autoRenewal.blockedReason;
    return AUTO_RENEWAL_MODE_LABELS[autoRenewal.mode] ?? autoRenewal.mode;
}

function buildRenewalRows(
    renewalInfo: NonNullable<CertificateDetailResponseModel['renewalInfo']>,
    sourceEnum: PlatformEnumMap,
    dateFormatter: (d: Date) => string,
    getEnumLabel: (e: PlatformEnumMap, key: string) => string,
): TableDataRow[] {
    const formatDate = (value: string) => <span style={{ whiteSpace: 'nowrap' }}>{dateFormatter(new Date(value))}</span>;

    return [
        {
            id: 'renewalWindow',
            columns: [
                'Renewal Window',
                <span key="renewalWindow" style={{ whiteSpace: 'nowrap' }}>
                    {dateFormatter(new Date(renewalInfo.windowStart))} - {dateFormatter(new Date(renewalInfo.windowEnd))}
                </span>,
            ],
        },
        { id: 'renewalWindowSource', columns: ['Renewal Window Source', getEnumLabel(sourceEnum, renewalInfo.source)] },
        {
            id: 'renewalExplanation',
            columns: [
                'Renewal Explanation',
                renewalInfo.explanationUrl && isWebUrl(renewalInfo.explanationUrl) ? (
                    <a key="renewalExplanation" href={renewalInfo.explanationUrl} target="_blank" rel="noopener noreferrer">
                        {renewalInfo.explanationUrl}
                    </a>
                ) : (
                    (renewalInfo.explanationUrl ?? '')
                ),
            ],
        },
        { id: 'renewalWindowUpdatedAt', columns: ['Renewal Window Changed', formatDate(renewalInfo.updatedAt)] },
        {
            id: 'renewalDue',
            columns: ['Renewal Due', renewalInfo.due ? <Badge key="renewalDue">Renewal due</Badge> : ''],
        },
        ...(renewalInfo.autoRenewal
            ? [
                  {
                      id: 'autoRenewal',
                      columns: [
                          'Automatic Renewal',
                          <span key="autoRenewal" className="whitespace-normal break-words">
                              {getAutoRenewalText(renewalInfo.autoRenewal)}
                          </span>,
                      ],
                  },
              ]
            : []),
    ];
}

const CVC_ROLE_LABELS: Record<string, string> = {
    cvca: 'CVCA',
    'dv-domestic': 'DV (domestic)',
    'dv-foreign': 'DV (foreign)',
    terminal: 'Terminal',
};

function cvcAccessRightsCell(cvc: CertificateDetailResponseModel): React.ReactNode {
    if (!cvc.accessRightNames?.length) return cvc.accessRights ?? '';
    return <span className="whitespace-normal break-words">{cvc.accessRightNames.join(', ')}</span>;
}

function cvcAuthorityReferenceCell(cvc: CertificateDetailResponseModel): React.ReactNode {
    if (!cvc.authorityReference) return '';
    if (!cvc.issuerCertificateUuid) return cvc.authorityReference;
    return <Link to={`../certificates/detail/${cvc.issuerCertificateUuid}`}>{cvc.authorityReference}</Link>;
}

const SIGNATURE_ALGORITHM_NEEDS_ISSUER = 'Unknown: the issuer of this certificate has not been found in the inventory';

/**
 * A CVC names no algorithm of its own, so Core takes it from the key of the issuer; without the issuer there is none.
 * A CVC that has not been issued has no content yet, so it has nothing to be missing an issuer for.
 */
function signatureAlgorithmCell(certificate: CertificateDetailResponseModel): React.ReactNode {
    const isIssuedCvcWithoutIssuer =
        certificate.certificateType === CertificateType.Cvc && !!certificate.certificateContent && !certificate.issuerCertificateUuid;
    if (certificate.signatureAlgorithm || !isIssuedCvcWithoutIssuer) return certificate.signatureAlgorithm;
    return <span className="text-content-muted">{SIGNATURE_ALGORITHM_NEEDS_ISSUER}</span>;
}

function buildValidityRows(certificate: CertificateDetailResponseModel, dateFormatter: (d: Date) => string): TableDataRow[] {
    const date = (value: string | undefined) =>
        value ? <span style={{ whiteSpace: 'nowrap' }}>{dateFormatter(new Date(value))}</span> : '';
    return [
        { id: 'validFrom', columns: ['Valid From', date(certificate.notBefore)] },
        { id: 'expiresAt', columns: ['Expires At', date(certificate.notAfter)] },
    ];
}

function buildIssuerCommonNameRows(certificate: CertificateDetailResponseModel): TableDataRow[] {
    if (certificate.certificateType === CertificateType.Cvc) return [];
    const issuer =
        certificate.issuerCommonName && certificate.issuerCertificateUuid ? (
            <Link to={`../certificates/detail/${certificate.issuerCertificateUuid}`}>{certificate.issuerCommonName}</Link>
        ) : (
            (certificate.issuerCommonName ?? '')
        );
    return [{ id: 'issuerCommonName', columns: ['Issuer Common Name', issuer] }];
}

/**
 * The rows of a CVC that replace the X.509 ones. The authority reference follows the issuer link when the issuer is in
 * the inventory, and the dates are the calendar dates the certificate names.
 */
function buildCvcRows(certificate: CertificateDetailResponseModel): TableDataRow[] {
    const cvc = certificate;
    const authority = cvcAuthorityReferenceCell(cvc);
    const row = (id: string, label: string, value: React.ReactNode, show = true): TableDataRow[] =>
        show ? [{ id, columns: [label, value] }] : [];
    return [
        ...row('holderReference', 'Holder Reference', cvc.holderReference ?? '', cvc.holderReference !== undefined),
        ...row('authorityReference', 'Authority Reference', authority, cvc.authorityReference !== undefined),
        ...row('cvcRole', 'Role', cvc.role ? (CVC_ROLE_LABELS[cvc.role] ?? cvc.role) : '', cvc.role !== undefined),
        ...row(
            'terminalType',
            'Terminal Type',
            cvc.terminalType ? (cvc.terminalTypeName ?? cvc.terminalType) : '',
            cvc.terminalType !== undefined,
        ),
        ...row('accessRights', 'Access Rights', cvcAccessRightsCell(cvc), cvc.accessRights !== undefined),
        ...row(
            'effectiveDate',
            'Effective Date',
            cvc.effectiveDate ? <span style={{ whiteSpace: 'nowrap' }}>{getFormattedDate(cvc.effectiveDate)}</span> : '',
            cvc.effectiveDate !== undefined,
        ),
        ...row(
            'expirationDate',
            'Expiration Date',
            cvc.expirationDate ? <span style={{ whiteSpace: 'nowrap' }}>{getFormattedDate(cvc.expirationDate)}</span> : '',
            cvc.expirationDate !== undefined,
        ),
    ];
}

export function buildCertificateDetailBaseRows(
    certificate: CertificateDetailResponseModel,
    validationResult: CertificateValidationResultDto | undefined,
    isCertificateArchived: boolean,
    enums: { certificateKeyUsage: PlatformEnumMap; qcType: PlatformEnumMap; renewalWindowSource: PlatformEnumMap },
    dateFormatter: (d: Date) => string,
    getEnumLabel: (e: PlatformEnumMap, key: string) => string,
    pendingActions: { onAction: (action: PendingAction) => void; can?: ActionAvailability },
): TableDataRow[] {
    const isX509 = isX509Certificate(certificate);
    const isCvc = certificate.certificateType === CertificateType.Cvc;
    const isHybridX509 = isX509 && certificate.hybridCertificate;
    // X.509 keeps every row it has always had; another type shows a shared property only when it has a value. A CVC has no
    // issuer common name: its issuer is the authority reference, which follows the issuer link.
    const shown = (value: unknown) => isX509 || (value !== undefined && value !== null);
    const rows: TableDataRow[] = [];
    if (shown(certificate.commonName)) {
        rows.push({
            id: 'commonName',
            columns: [
                <span key="cn-label" style={{ whiteSpace: 'nowrap' }}>
                    Common Name
                </span>,
                certificate.commonName,
            ],
        });
    }
    rows.push(
        ...(!isCvc || certificate.serialNumber ? [{ id: 'serialNumber', columns: ['Serial Number', certificate.serialNumber || ''] }] : []),
        {
            id: 'key',
            columns: ['Key', certificate.key ? <Link to={`../keys/detail/${certificate.key.uuid}`}>{certificate.key.name}</Link> : ''],
        },
    );
    if (isHybridX509) {
        rows.push({
            id: 'altKey',
            columns: [
                'Alternative Key',
                certificate.altKey ? <Link to={`../keys/detail/${certificate.altKey.uuid}`}>{certificate.altKey.name}</Link> : '',
            ],
        });
    }
    rows.push(
        ...buildIssuerCommonNameRows(certificate),
        ...(isX509 ? [{ id: 'issuerDN', columns: ['Issuer DN', certificate.issuerDn || ''] }] : []),
        ...(shown(certificate.subjectDn) ? [{ id: 'subjectDN', columns: ['Subject DN', certificate.subjectDn] }] : []),
        ...(isCvc ? buildCvcRows(certificate) : buildValidityRows(certificate, dateFormatter)),
        ...(certificate.renewalInfo
            ? buildRenewalRows(certificate.renewalInfo, enums.renewalWindowSource, dateFormatter, getEnumLabel)
            : []),
        ...(shown(certificate.publicKeyAlgorithm)
            ? [{ id: 'publicKeyAlgorithm', columns: ['Public Key Algorithm', certificate.publicKeyAlgorithm] }]
            : []),
    );
    if (isHybridX509) {
        rows.push({
            id: 'altPublicKeyAlgorithm',
            columns: ['Alternative Public Key Algorithm', certificate.altPublicKeyAlgorithm],
        });
    }
    rows.push({ id: 'signatureAlgorithm', columns: ['Signature Algorithm', signatureAlgorithmCell(certificate)] });
    if (isHybridX509) {
        rows.push({
            id: 'altSignatureAlgorithm',
            columns: ['Alternative Signature Algorithm', certificate.altSignatureAlgorithm],
        });
    }
    rows.push(
        {
            id: 'certState',
            columns: [
                'State',
                <React.Fragment key="state">
                    <span className="inline-flex items-center gap-1">
                        <CertificateStatus status={certificate.state} />
                        <EnumValueDescription platformEnum={PlatformEnum.CertificateState} value={certificate.state} />
                    </span>
                    <PendingActionButtons certificate={certificate} onAction={pendingActions.onAction} can={pendingActions.can} />
                </React.Fragment>,
            ],
        },
        {
            id: 'validationStatus',
            columns: [
                'Validation Status',
                <span key="validation" className="inline-flex flex-wrap items-center gap-2">
                    <CertificateStatus status={validationResult?.resultStatus ?? CertificateValidationStatus.NotChecked} />
                    {certificate.state === CertificateState.Requested && (
                        <span className="text-content-muted">{validationPanelMessages['pending-issuance']}</span>
                    )}
                </span>,
            ],
        },
        {
            id: 'complianceStatus',
            columns: [
                'Compliance Status',
                <CertificateStatus key="compliance" status={certificate.complianceStatus || ComplianceStatus.Na} />,
            ],
        },
        { id: 'fingerprint', columns: ['Fingerprint', certificate.fingerprint || ''] },
        { id: 'fingerprintAlgorithm', columns: ['Fingerprint Algorithm', 'SHA256'] },
        ...(shown(certificate.keySize) ? [{ id: 'keySize', columns: ['Key Size', certificate.keySize?.toString() ?? ''] }] : []),
    );
    if (isHybridX509) {
        rows.push({
            id: 'altKeySize',
            columns: ['Alternative Key Size', certificate.altKeySize?.toString()],
        });
    }
    if (isX509) {
        rows.push(...buildX509UsageRows(certificate, enums.certificateKeyUsage, getEnumLabel));
    }
    rows.push({
        id: 'archivationStatus',
        columns: [
            'Archived',
            <Badge key="archivationStatus" color={isCertificateArchived ? 'secondary' : 'success'}>
                {isCertificateArchived ? 'Yes' : 'No'}
            </Badge>,
        ],
    });

    if (isX509 && certificate.qcStatements) {
        rows.push(...buildQcStatementRows(certificate.qcStatements, enums.qcType, getEnumLabel));
    }

    return rows;
}

function buildX509UsageRows(
    certificate: CertificateDetailResponseModel,
    certificateKeyUsageEnum: PlatformEnumMap,
    getEnumLabel: (e: PlatformEnumMap, key: string) => string,
): TableDataRow[] {
    return [
        {
            id: 'keyUsage',
            columns: [
                'Key Usage',
                certificate?.keyUsage?.map((name) => (
                    <div key={name} style={{ margin: '1px' }}>
                        <Badge>{getEnumLabel(certificateKeyUsageEnum, name)}</Badge>
                        &nbsp;
                    </div>
                )) || '',
            ],
        },
        {
            id: 'extendedKeyUsage',
            columns: [
                'Extended Key Usage',
                certificate.extendedKeyUsage?.map((name) => (
                    <div key={name} style={{ margin: '1px' }}>
                        <Badge>{name}</Badge>
                        &nbsp;
                    </div>
                )) || '',
            ],
        },
        {
            id: 'subjectType',
            columns: [
                'Subject Type',
                certificate.subjectType ? (
                    <span key="subjectType" className="inline-flex items-center gap-1">
                        <CertificateStatus status={certificate.subjectType} />
                        <EnumValueDescription platformEnum={PlatformEnum.CertificateSubjectType} value={certificate.subjectType} />
                    </span>
                ) : (
                    <>n/a</>
                ),
            ],
        },
    ];
}

function getProtocolProfileLink(protocolInfo: CertificateProtocolDto): string | undefined {
    switch (protocolInfo.protocol) {
        case CertificateProtocol.Acme:
            return `../acmeprofiles/detail/${protocolInfo.protocolProfileUuid}`;
        case CertificateProtocol.Cmp:
            return `../cmpprofiles/detail/${protocolInfo.protocolProfileUuid}`;
        case CertificateProtocol.Scep:
            return `../scepprofiles/detail/${protocolInfo.protocolProfileUuid}`;
        case CertificateProtocol.Est:
            return `../estprofiles/detail/${protocolInfo.protocolProfileUuid}`;
        default:
            // A protocol the backend added before these types were regenerated has no known profile route here.
            return undefined;
    }
}

export function buildCertificateProtocolRows(
    protocolInfo: CertificateProtocolDto | undefined,
    certificateProtocolEnum: PlatformEnumMap,
    getEnumLabel: (e: PlatformEnumMap, key: string) => string,
): TableDataRow[] {
    if (!protocolInfo) return [];

    // The profile association is not always known — e.g. legacy CMP-issued certificates whose recorded UUID was
    // cleared by a core migration, or profiles deleted after issuance. Linking anyway would navigate to
    // /detail/undefined, which 404s, and the link label would be empty and therefore invisible. An unrecognised
    // protocol has no route either, so the UUID is still shown, just not as a link.
    const profileLink = protocolInfo.protocolProfileUuid ? getProtocolProfileLink(protocolInfo) : undefined;

    const rows: TableDataRow[] = [
        {
            id: 'protocol',
            columns: [
                'Protocol Name',
                <span key="protocol" className="inline-flex items-center gap-1">
                    <Badge color="secondary">{getEnumLabel(certificateProtocolEnum, protocolInfo.protocol)}</Badge>
                    <EnumValueDescription platformEnum={PlatformEnum.CertificateProtocol} value={protocolInfo.protocol} />
                </span>,
            ],
        },
        {
            id: 'protocolProfileUuid',
            columns: [
                'Protocol Profile UUID',
                profileLink ? (
                    <Link key="protocolProfileUuid" to={profileLink}>
                        {protocolInfo.protocolProfileUuid}
                    </Link>
                ) : (
                    (protocolInfo.protocolProfileUuid ?? 'n/a')
                ),
            ],
        },
    ];

    if (protocolInfo.protocol === CertificateProtocol.Acme && protocolInfo.additionalProtocolUuid) {
        rows.push({
            id: 'additionalProfileUuid',
            columns: [
                'Protocol Account UUID',
                // The ACME account route is nested under the profile, so without the profile UUID there is no
                // resolvable path — show the account UUID as plain text instead.
                protocolInfo.protocolProfileUuid ? (
                    <Link
                        key="additionalProfileUuid"
                        to={`../acmeaccounts/detail/${protocolInfo.protocolProfileUuid}/${protocolInfo.additionalProtocolUuid}`}
                    >
                        {protocolInfo.additionalProtocolUuid}
                    </Link>
                ) : (
                    protocolInfo.additionalProtocolUuid
                ),
            ],
        });
    }

    return rows;
}
