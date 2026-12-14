import { isX509Certificate } from 'utils/certificate';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate, useParams } from 'react-router';

import Breadcrumb from 'components/Breadcrumb';
import ProgressButton from 'components/ProgressButton';
import Container from 'components/Container';
import CommentPanel from 'components/CommentPanel';
import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import Dialog from 'components/Dialog';
import StatusBadge from 'components/StatusBadge';
import { EnumValueDescription } from 'components/EnumDescription';
import Widget from 'components/Widget';
import type { WidgetButtonProps } from 'components/WidgetButtons';
import CustomAttributeWidget from 'components/Attributes/CustomAttributeWidget';
import AttributeViewer from 'components/Attributes/AttributeViewer';
import TabLayout from 'components/Layout/TabLayout';
import ContentSigningWorkflowDetail from './ContentSigningWorkflowDetail';
import { certificatePurposeRows } from './certificatePurposeRows';

import { actions, selectors } from 'ducks/signing-profiles';
import { selectors as enumSelectors, getEnumLabel } from 'ducks/enums';
import { actions as tspProfileActions, selectors as tspProfileSelectors } from 'ducks/tsp-profiles';
import Select from 'components/Select';

import {
    type DigestAlgorithm,
    ManagedSigningType,
    PlatformEnum,
    Resource,
    ResourceAction,
    SigningProtocol,
    SigningRecordPersistenceMode,
    SigningScheme,
    SigningWorkflowType,
    type StaticKeyManagedSigningDto,
    type TimestampingWorkflowDto,
} from 'types/openapi';
import {
    isCertificatePurposeWorkflow,
    isContentSigningWorkflow,
    isStaticKeyManagedSigning,
    isTimestampingWorkflow,
} from 'utils/type-guards';
import { LockWidgetNameEnum } from 'types/user-interface';
import { createWidgetDetailHeaders } from 'utils/widget';
import { useActionAvailability } from 'utils/useActionAvailability';
import { isEnabledWithIlmNative } from 'ducks/native-signing';

// ─── Label Helpers ────────────────────────────────────────────────────────────

const workflowTypeLabels: Record<SigningWorkflowType, string> = {
    [SigningWorkflowType.Timestamping]: 'Timestamping',
    [SigningWorkflowType.ContentSigning]: 'Content Signing',
    [SigningWorkflowType.RawSigning]: 'Raw Signing',
};

// Total rather than Partial: a protocol with no entry here renders as its raw wire code, which is
// how `internal_tsa` reached the page. The `?? p` at the use site stays as the runtime guard for a
// value the backend may send ahead of the generated enum.
const protocolLabels: Record<SigningProtocol, string> = {
    [SigningProtocol.Tsp]: 'TSP (RFC 3161)',
    [SigningProtocol.CscApi]: 'CSC API v2',
    [SigningProtocol.IlmNative]: 'ILM Native',
    [SigningProtocol.InternalTsa]: 'Internal TSA',
};

const signingSchemeLabels: Record<SigningScheme, string> = {
    [SigningScheme.Managed]: 'Managed',
    [SigningScheme.Delegated]: 'Delegated',
};

const managedSigningTypeLabels: Record<ManagedSigningType, string> = {
    [ManagedSigningType.StaticKey]: 'Static Key',
    [ManagedSigningType.OneTimeKey]: 'One-Time Key',
};

const persistenceModeLabels: Record<SigningRecordPersistenceMode, string> = {
    [SigningRecordPersistenceMode.Immediate]: 'Immediate',
    [SigningRecordPersistenceMode.DeferredDurable]: 'Deferred Durable',
    [SigningRecordPersistenceMode.BestEffort]: 'Best Effort',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function SigningProfileDetail() {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const { id } = useParams();
    const can = useActionAvailability(Resource.SigningProfiles, id);

    // ── Selectors ──────────────────────────────────────────────────────────────

    const signingProfile = useSelector(selectors.signingProfile);
    const isFetchingDetail = useSelector(selectors.isFetchingDetail);
    const isDeleting = useSelector(selectors.isDeleting);
    const isEnabling = useSelector(selectors.isEnabling);
    const isDisabling = useSelector(selectors.isDisabling);
    const deleteErrorMessage = useSelector(selectors.deleteErrorMessage);

    const tspActivationDetails = useSelector(selectors.tspActivationDetails);
    const isFetchingTspActivationDetails = useSelector(selectors.isFetchingTspActivationDetails);
    const isActivatingTsp = useSelector(selectors.isActivatingTsp);
    const isDeactivatingTsp = useSelector(selectors.isDeactivatingTsp);
    const isActivatingIlmNative = useSelector(selectors.isActivatingIlmNative);
    const isDeactivatingIlmNative = useSelector(selectors.isDeactivatingIlmNative);

    const tspProfiles = useSelector(tspProfileSelectors.tspProfiles);

    const resourceEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.Resource));

    // ── Local state ────────────────────────────────────────────────────────────

    const [confirmDelete, setConfirmDelete] = useState(false);
    const [confirmDeactivateTsp, setConfirmDeactivateTsp] = useState(false);
    const [ilmNativeDeactivationTarget, setIlmNativeDeactivationTarget] = useState<string>();
    if (ilmNativeDeactivationTarget !== undefined && ilmNativeDeactivationTarget !== id) setIlmNativeDeactivationTarget(undefined);
    const [activateTspDialog, setActivateTspDialog] = useState(false);
    const [selectedTspProfileUuid, setSelectedTspProfileUuid] = useState<string | undefined>(undefined);

    // ── Derived ────────────────────────────────────────────────────────────────

    const isBusy = useMemo(
        () => isFetchingDetail || isDeleting || isEnabling || isDisabling,
        [isFetchingDetail, isDeleting, isEnabling, isDisabling],
    );

    const loadedProfile = signingProfile?.uuid === id ? signingProfile : undefined;

    const timestampingWorkflow = useMemo((): TimestampingWorkflowDto | undefined => {
        if (!loadedProfile || !isTimestampingWorkflow(loadedProfile.workflow)) return undefined;
        return loadedProfile.workflow;
    }, [loadedProfile]);

    const workflowType = loadedProfile?.workflow?.type;
    const ilmNativeEnabled = loadedProfile?.enabledProtocols?.includes(SigningProtocol.IlmNative) ?? false;
    const canSignDocument =
        workflowType === SigningWorkflowType.ContentSigning && loadedProfile !== undefined && isEnabledWithIlmNative(loadedProfile);
    const ilmNativeRefused = !ilmNativeEnabled && loadedProfile?.signingScheme?.signingScheme === SigningScheme.Delegated;
    const supportedProtocolList = useMemo(() => selectors.supportedProtocolListFor(workflowType), [workflowType]);
    const { protocols: supportedProtocols, failure: failedSupportedProtocolsFetch } = useSelector(supportedProtocolList);
    const isFetchingSupportedProtocols = useSelector(selectors.isFetchingSupportedProtocols);

    const workflowTabTitle = workflowType
        ? `${workflowTypeLabels[workflowType] ?? 'Signing Workflow'} Properties`
        : 'Signing Workflow Properties';

    const staticKeyScheme = useMemo((): StaticKeyManagedSigningDto | undefined => {
        if (!loadedProfile || !isStaticKeyManagedSigning(loadedProfile.signingScheme)) return undefined;
        return loadedProfile.signingScheme;
    }, [loadedProfile]);

    // ── Data fetching ──────────────────────────────────────────────────────────

    const getProtocols = useCallback(() => {
        if (!id || !workflowType) return;
        if (workflowType === SigningWorkflowType.Timestamping) dispatch(actions.getTspActivationDetails({ uuid: id }));
        dispatch(actions.listSupportedProtocols({ workflowType }));
    }, [dispatch, id, workflowType]);

    const getProfile = useCallback(() => {
        if (id) dispatch(actions.getSigningProfile({ uuid: id }));
    }, [dispatch, id]);

    const getFreshData = useCallback(() => {
        getProfile();
        getProtocols();
    }, [getProfile, getProtocols]);

    useEffect(() => {
        getProfile();
    }, [getProfile]);

    useEffect(() => {
        getProtocols();
    }, [getProtocols]);

    // ── Actions ────────────────────────────────────────────────────────────────

    const onEditClick = useCallback(() => {
        if (!signingProfile) return;
        void navigate(`../../${Resource.SigningProfiles.toLowerCase()}/edit/${signingProfile.uuid}`);
    }, [signingProfile, navigate]);

    const onEnableClick = useCallback(() => {
        if (!signingProfile) return;
        dispatch(actions.enableSigningProfile({ uuid: signingProfile.uuid }));
    }, [signingProfile, dispatch]);

    const onDisableClick = useCallback(() => {
        if (!signingProfile) return;
        dispatch(actions.disableSigningProfile({ uuid: signingProfile.uuid }));
    }, [signingProfile, dispatch]);

    const onSignDocumentClick = useCallback(() => {
        if (!signingProfile) return;
        void navigate(`/signdocument/${signingProfile.uuid}`);
    }, [signingProfile, navigate]);

    const onDeleteConfirmed = useCallback(() => {
        if (!signingProfile) return;
        dispatch(actions.deleteSigningProfile({ uuid: signingProfile.uuid }));
        setConfirmDelete(false);
    }, [signingProfile, dispatch]);

    // ── Header buttons ─────────────────────────────────────────────────────────

    const headerButtons: WidgetButtonProps[] = useMemo(
        () => [
            {
                id: 'edit',
                icon: 'pencil',
                disabled: false,
                requires: can(ResourceAction.Update),
                tooltip: 'Edit',
                onClick: onEditClick,
            },
            {
                id: 'delete',
                icon: 'trash',
                disabled: false,
                requires: can(ResourceAction.Delete),
                tooltip: 'Delete',
                onClick: () => setConfirmDelete(true),
            },
            {
                id: 'enable',
                icon: 'check',
                disabled: signingProfile?.enabled ?? true,
                requires: can(ResourceAction.Enable),
                tooltip: 'Enable',
                onClick: onEnableClick,
            },
            {
                id: 'disable',
                icon: 'times',
                disabled: !(signingProfile?.enabled ?? false),
                requires: can(ResourceAction.Enable),
                tooltip: 'Disable',
                onClick: onDisableClick,
            },
            {
                id: 'signDocument',
                icon: 'sign',
                disabled: !canSignDocument,
                requires: can(ResourceAction.Sign),
                tooltip: 'Sign document',
                'aria-label': 'Sign document',
                onClick: onSignDocumentClick,
            },
        ],
        [signingProfile, onEditClick, onEnableClick, onDisableClick, canSignDocument, onSignDocumentClick, can],
    );

    // ── Table headers ──────────────────────────────────────────────────────────

    const detailHeaders: TableHeader[] = useMemo(() => createWidgetDetailHeaders(), []);

    // ── General details ────────────────────────────────────────────────────────

    const generalData: TableDataRow[] = useMemo(
        () =>
            signingProfile
                ? [
                      { id: 'uuid', columns: ['UUID', signingProfile.uuid] },
                      { id: 'name', columns: ['Name', signingProfile.name] },
                      { id: 'description', columns: ['Description', signingProfile.description || ''] },
                      { id: 'version', columns: ['Version', String(signingProfile.version)] },
                      { id: 'status', columns: ['Status', <StatusBadge key="value" enabled={signingProfile.enabled} />] },
                      {
                          id: 'workflowType',
                          columns: [
                              'Signing Workflow Type',
                              <span key="value" className="inline-flex items-center gap-1">
                                  <span className="inline-flex items-center rounded-full bg-info-surface px-2.5 py-0.5 text-xs font-medium text-info">
                                      {workflowTypeLabels[(signingProfile.workflow as TimestampingWorkflowDto)?.type] ??
                                          (signingProfile.workflow as TimestampingWorkflowDto)?.type ??
                                          '—'}
                                  </span>
                                  <EnumValueDescription
                                      platformEnum={PlatformEnum.SigningWorkflowType}
                                      value={(signingProfile.workflow as TimestampingWorkflowDto)?.type}
                                  />
                              </span>,
                          ],
                      },
                      {
                          id: 'enabledProtocols',
                          columns: [
                              'Enabled Protocols',
                              signingProfile.enabledProtocols && signingProfile.enabledProtocols.length > 0 ? (
                                  <div key="value" className="flex flex-wrap gap-1">
                                      {signingProfile.enabledProtocols.map((p) => (
                                          <span key={p} className="inline-flex items-center gap-1">
                                              <span className="inline-flex items-center rounded-full bg-success-surface px-2.5 py-0.5 text-xs font-medium text-success">
                                                  {protocolLabels[p] ?? p}
                                              </span>
                                              <EnumValueDescription platformEnum={PlatformEnum.SigningProtocol} value={p} />
                                          </span>
                                      ))}
                                  </div>
                              ) : (
                                  <span key="value" className="text-content-subtle text-sm">
                                      None
                                  </span>
                              ),
                          ],
                      },
                  ]
                : [],
        [signingProfile],
    );

    // ── Timestamping Workflow ──────────────────────────────────────────────────

    const workflowData: TableDataRow[] = useMemo(() => {
        if (!timestampingWorkflow) return [];
        return [
            {
                id: 'connectorName',
                columns: [
                    'Timestamp Formatting Connector',
                    timestampingWorkflow.signatureFormattingConnector ? (
                        <Link
                            key="value"
                            to={`/${Resource.Connectors.toLowerCase()}/detail/${timestampingWorkflow.signatureFormattingConnector.uuid}`}
                        >
                            {timestampingWorkflow.signatureFormattingConnector.name}
                        </Link>
                    ) : (
                        <span key="value" className="text-content-subtle text-sm">
                            Not configured
                        </span>
                    ),
                ],
            },
            {
                id: 'connectorUuid',
                columns: [
                    'Timestamp Formatting Connector UUID',
                    timestampingWorkflow.signatureFormattingConnector?.uuid ?? (
                        <span key="value" className="text-content-subtle text-sm">
                            —
                        </span>
                    ),
                ],
            },
            {
                id: 'qualifiedTimestamp',
                columns: ['Qualified Timestamp', <StatusBadge key="value" enabled={timestampingWorkflow.qualifiedTimestamp ?? false} />],
            },
            {
                id: 'validateTokenSignature',
                columns: [
                    'Validate Timestamp after Creation',
                    <StatusBadge key="value" enabled={timestampingWorkflow.validateTokenSignature ?? false} />,
                ],
            },
            {
                id: 'timeQualityConfig',
                columns: [
                    'Time Quality Configuration',
                    timestampingWorkflow.timeQualityConfiguration?.uuid ? (
                        <Link
                            key="value"
                            to={`/${Resource.TimeQualityConfigurations.toLowerCase()}/detail/${timestampingWorkflow.timeQualityConfiguration.uuid}`}
                        >
                            {timestampingWorkflow.timeQualityConfiguration.name ?? timestampingWorkflow.timeQualityConfiguration.uuid}
                        </Link>
                    ) : (
                        <span key="value" className="text-content-subtle text-sm">
                            Not configured
                        </span>
                    ),
                ],
            },
            {
                id: 'defaultPolicyId',
                columns: [
                    'Default TSA Policy ID',
                    timestampingWorkflow.defaultPolicyId || (
                        <span key="value" className="text-content-subtle text-sm">
                            —
                        </span>
                    ),
                ],
            },
            {
                id: 'allowedPolicyIds',
                columns: [
                    'Allowed TSA Policy IDs',
                    timestampingWorkflow.allowedPolicyIds && timestampingWorkflow.allowedPolicyIds.length > 0 ? (
                        <div key="value" className="flex flex-wrap gap-1">
                            {timestampingWorkflow.allowedPolicyIds.map((p) => (
                                <span
                                    key={p}
                                    className="inline-flex items-center rounded-full bg-info-surface px-2.5 py-0.5 text-xs font-medium text-info"
                                >
                                    {p}
                                </span>
                            ))}
                        </div>
                    ) : (
                        <span key="value" className="text-content-subtle text-sm">
                            All policy IDs accepted
                        </span>
                    ),
                ],
            },
            {
                id: 'allowedDigestAlgorithms',
                columns: [
                    'Allowed Digest Algorithms',
                    timestampingWorkflow.allowedDigestAlgorithms && timestampingWorkflow.allowedDigestAlgorithms.length > 0 ? (
                        <div key="value" className="flex flex-wrap gap-1">
                            {timestampingWorkflow.allowedDigestAlgorithms.map((alg: DigestAlgorithm) => (
                                <span
                                    key={alg}
                                    className="inline-flex items-center rounded-full bg-surface-sunken px-2.5 py-0.5 text-xs font-medium text-content-muted"
                                >
                                    {alg}
                                </span>
                            ))}
                        </div>
                    ) : (
                        <span key="value" className="text-content-subtle text-sm">
                            All digest algorithms accepted
                        </span>
                    ),
                ],
            },
        ];
    }, [timestampingWorkflow]);

    // ── Signing Scheme ─────────────────────────────────────────────────────────

    const signingSchemeData: TableDataRow[] = useMemo(() => {
        if (!loadedProfile) return [];
        const sc = loadedProfile.signingScheme as StaticKeyManagedSigningDto;
        const rows: TableDataRow[] = [
            {
                id: 'signingScheme',
                columns: [
                    'Signing Scheme',
                    <span key="value" className="inline-flex items-center gap-1">
                        <span className="inline-flex items-center rounded-full bg-info-surface px-2.5 py-0.5 text-xs font-medium text-info">
                            {signingSchemeLabels[sc?.signingScheme] ?? sc?.signingScheme ?? '—'}
                        </span>
                        <EnumValueDescription platformEnum={PlatformEnum.SigningScheme} value={sc?.signingScheme} />
                    </span>,
                ],
            },
        ];

        if (sc?.signingScheme === SigningScheme.Managed) {
            rows.push({
                id: 'managedSigningType',
                columns: [
                    'Managed Signing Type',
                    <span key="value" className="inline-flex items-center gap-1">
                        {managedSigningTypeLabels[sc.managedSigningType] ?? sc.managedSigningType}
                        <EnumValueDescription platformEnum={PlatformEnum.ManagedSigningType} value={sc.managedSigningType} />
                    </span>,
                ],
            });
        }

        if (staticKeyScheme) {
            if (isCertificatePurposeWorkflow(loadedProfile.workflow)) {
                rows.push(...certificatePurposeRows(loadedProfile.workflow));
            }
            const cert = staticKeyScheme.certificate;
            rows.push({
                id: 'certificate',
                columns: [
                    'Certificate',
                    cert ? (
                        <Link key="value" to={`/${Resource.Certificates.toLowerCase()}/detail/${cert.uuid}`}>
                            {isX509Certificate(cert) && !cert.commonName ? cert.uuid : cert.displayName}
                            {cert.serialNumber ? <span className="ml-2 text-content-subtle text-xs">SN: {cert.serialNumber}</span> : null}
                        </Link>
                    ) : (
                        <span key="value" className="text-content-subtle text-sm">
                            —
                        </span>
                    ),
                ],
            });

            if (cert) {
                rows.push(
                    { id: 'certSubjectDn', columns: ['Subject DN', cert.subjectDn || '—'] },
                    { id: 'certPublicKeyAlg', columns: ['Public Key Algorithm', cert.publicKeyAlgorithm || '—'] },
                    {
                        id: 'certValidity',
                        columns: [
                            'Validity',
                            cert.notBefore && cert.notAfter
                                ? `${new Date(cert.notBefore).toLocaleDateString()} – ${new Date(cert.notAfter).toLocaleDateString()}`
                                : '—',
                        ],
                    },
                );
            }
        }

        return rows;
    }, [loadedProfile, staticKeyScheme]);

    // ── Record Policy ──────────────────────────────────────────────────────────

    const recordPolicyData: TableDataRow[] = useMemo(() => {
        const rp = signingProfile?.recordPolicy;
        if (!rp) return [];

        const recordingEnabled = rp.recordingEnabled ?? false;
        const rows: TableDataRow[] = [
            {
                id: 'recordingEnabled',
                columns: ['Recording Enabled', <StatusBadge key="value" enabled={recordingEnabled} />],
            },
        ];

        if (!recordingEnabled) return rows;

        // The signature value and DTBS are not stored for the timestamping workflow (the RFC 3161 token
        // already embeds both), so those rows are omitted to mirror the form. (issue #1692)
        const isTimestamping = signingProfile?.workflow ? isTimestampingWorkflow(signingProfile.workflow) : false;

        rows.push({
            id: 'recordRequestMetadata',
            columns: ['Request Metadata', <StatusBadge key="value" enabled={rp.recordRequestMetadata ?? false} />],
        });
        if (!isTimestamping) {
            rows.push({
                id: 'recordSignature',
                columns: ['Signature', <StatusBadge key="value" enabled={rp.recordSignature ?? false} />],
            });
        }
        rows.push({
            id: 'recordSignedDocument',
            columns: ['Signed Document', <StatusBadge key="value" enabled={rp.recordSignedDocument ?? false} />],
        });
        if (!isTimestamping) {
            rows.push({
                id: 'recordDtbs',
                columns: ['Data-to-be-signed', <StatusBadge key="value" enabled={rp.recordDtbs ?? false} />],
            });
        }
        const retentionDaySuffix = rp.retentionDays === 1 ? '' : 's';
        const retentionLabel = rp.retentionDays == null ? 'Indefinite' : `${rp.retentionDays} day${retentionDaySuffix}`;

        rows.push(
            {
                id: 'retentionDays',
                columns: ['Retention', retentionLabel],
            },
            {
                id: 'persistenceMode',
                columns: ['Persistence Mode', rp.persistenceMode ? (persistenceModeLabels[rp.persistenceMode] ?? rp.persistenceMode) : '—'],
            },
        );

        return rows;
    }, [signingProfile]);

    // ── Protocol activation ────────────────────────────────────────────────────

    const tspActivationData: TableDataRow[] = useMemo(() => {
        if (!tspActivationDetails) return [];
        return [
            { id: 'tspUuid', columns: ['UUID', tspActivationDetails.uuid] },
            { id: 'tspName', columns: ['Name', tspActivationDetails.name] },
            {
                id: 'tspAvailable',
                columns: ['Available', <StatusBadge key="value" enabled={tspActivationDetails.available} />],
            },
            {
                id: 'tspUrl',
                columns: ['TSP URL', tspActivationDetails.signingUrl ? tspActivationDetails.signingUrl : '—'],
            },
        ];
    }, [tspActivationDetails]);

    // ── Protocols table ────────────────────────────────────────────────────────

    const availableProtocolsHeaders: TableHeader[] = useMemo(
        () => [
            { id: 'name', content: 'Protocol Name', sortable: true, width: '40%', sort: 'asc' },
            { id: 'status', content: 'Status', sortable: true, align: 'center', width: '20%' },
            { id: 'actions', content: 'Actions', align: 'center', width: '40%' },
        ],
        [],
    );

    const tspRow: TableDataRow = useMemo(
        () => ({
            id: 'tsp',
            columns: [
                'Timestamping Protocol (TSA)',
                <StatusBadge key="status" enabled={tspActivationDetails?.available ?? false} />,
                <ProgressButton
                    key="actions"
                    type="button"
                    requires={can(ResourceAction.Update)}
                    title={tspActivationDetails?.available ? 'Deactivate' : 'Activate'}
                    inProgressTitle={tspActivationDetails?.available ? 'Deactivating...' : 'Activating...'}
                    inProgress={isActivatingTsp || isDeactivatingTsp}
                    onClick={() => {
                        if (tspActivationDetails?.available) {
                            setConfirmDeactivateTsp(true);
                        } else {
                            setSelectedTspProfileUuid(undefined);
                            dispatch(tspProfileActions.listTspProfiles());
                            setActivateTspDialog(true);
                        }
                    }}
                />,
            ],
            detailColumns: [
                <></>,
                <></>,
                <></>,
                tspActivationDetails?.available ? (
                    <>
                        <b>Protocol settings</b>
                        <br />
                        <br />
                        <CustomTable hasHeader={false} headers={detailHeaders} data={tspActivationData} />
                    </>
                ) : (
                    <>Timestamping Protocol is not activated on this profile.</>
                ),
            ],
        }),
        [tspActivationDetails?.available, isActivatingTsp, isDeactivatingTsp, detailHeaders, tspActivationData, dispatch, can],
    );

    const ilmNativeRow: TableDataRow = useMemo(
        () => ({
            id: 'ilmNative',
            columns: [
                protocolLabels[SigningProtocol.IlmNative],
                <StatusBadge key="status" enabled={ilmNativeEnabled} />,
                <ProgressButton
                    key="actions"
                    type="button"
                    requires={can(ResourceAction.Update)}
                    title={ilmNativeEnabled ? 'Deactivate' : 'Activate'}
                    inProgressTitle={ilmNativeEnabled ? 'Deactivating...' : 'Activating...'}
                    inProgress={isActivatingIlmNative || isDeactivatingIlmNative}
                    disabled={isFetchingDetail || ilmNativeRefused}
                    disabledTooltip={ilmNativeRefused ? 'ILM Native needs a key ILM manages. This profile delegates signing.' : undefined}
                    onClick={() => {
                        if (ilmNativeEnabled) setIlmNativeDeactivationTarget(id);
                        else if (id) dispatch(actions.activateIlmNative({ uuid: id }));
                    }}
                />,
            ],
        }),
        [ilmNativeEnabled, ilmNativeRefused, isFetchingDetail, isActivatingIlmNative, isDeactivatingIlmNative, id, dispatch, can],
    );

    const availableProtocolsData: TableDataRow[] = useMemo(() => {
        const rows: TableDataRow[] = [];
        if (supportedProtocols.includes(SigningProtocol.Tsp)) rows.push(tspRow);
        if (supportedProtocols.includes(SigningProtocol.IlmNative)) rows.push(ilmNativeRow);
        return rows;
    }, [supportedProtocols, tspRow, ilmNativeRow]);

    // ─────────────────────────────────────────────────────────────────────────
    // Render
    // ─────────────────────────────────────────────────────────────────────────

    const pageTitle = signingProfile?.name || 'Signing Profile Details';

    const workflowTabContent = (): ReactNode => {
        if (timestampingWorkflow) {
            return (
                <>
                    <Widget title="Timestamping Workflow Configuration" titleSize="large">
                        <CustomTable headers={detailHeaders} data={workflowData} />
                    </Widget>
                    {timestampingWorkflow.signatureFormattingConnector &&
                        timestampingWorkflow.signatureFormattingConnectorAttributes &&
                        timestampingWorkflow.signatureFormattingConnectorAttributes.length > 0 && (
                            <Widget title="Timestamp Formatting Connector Attributes" titleSize="large">
                                <AttributeViewer attributes={timestampingWorkflow.signatureFormattingConnectorAttributes} />
                            </Widget>
                        )}
                </>
            );
        }
        if (loadedProfile && isContentSigningWorkflow(loadedProfile.workflow)) {
            return <ContentSigningWorkflowDetail workflow={loadedProfile.workflow} signingProfileUuid={loadedProfile.uuid} />;
        }
        return (
            <Widget title="Signing Workflow Configuration" titleSize="large">
                <p className="text-content-subtle text-sm">No workflow configuration available.</p>
            </Widget>
        );
    };

    return (
        <div>
            <Breadcrumb
                items={[
                    {
                        label: `${getEnumLabel(resourceEnum, Resource.SigningProfiles)} Inventory`,
                        href: `/${Resource.SigningProfiles.toLowerCase()}`,
                    },
                    { label: pageTitle, href: '' },
                ]}
            />

            <Widget widgetLockName={LockWidgetNameEnum.SigningProfileDetails} busy={isBusy} noBorder>
                <TabLayout
                    tabUrlParam="tab"
                    tabs={[
                        {
                            tabKey: 'details',
                            title: 'Details',
                            content: (
                                <Container className="md:flex-row">
                                    <Widget
                                        title="Signing Profile Details"
                                        widgetButtons={headerButtons}
                                        titleSize="large"
                                        refreshAction={getFreshData}
                                        lockSize="large"
                                        className="w-full md:w-1/2"
                                    >
                                        <CustomTable headers={detailHeaders} data={generalData} />
                                    </Widget>

                                    <Container className="w-full md:w-1/2 flex flex-col">
                                        {signingProfile && (
                                            <CustomAttributeWidget
                                                resource={Resource.SigningProfiles}
                                                resourceUuid={signingProfile.uuid}
                                                attributes={signingProfile.customAttributes}
                                                requires={can(ResourceAction.Update)}
                                            />
                                        )}
                                    </Container>
                                </Container>
                            ),
                        },
                        {
                            // Stable key: the display title changes once the profile loads, which would
                            // otherwise change the URL slug and break links captured before load.
                            tabKey: 'workflow',
                            hidden: workflowType === SigningWorkflowType.RawSigning,
                            title: workflowTabTitle,
                            content: workflowTabContent(),
                        },
                        {
                            tabKey: 'signing-scheme',
                            title: 'Signing Scheme',
                            content: (
                                <Widget title="Signing Scheme Configuration" titleSize="large">
                                    <CustomTable headers={detailHeaders} data={signingSchemeData} />
                                </Widget>
                            ),
                        },
                        {
                            tabKey: 'record-policy',
                            title: 'Record Policy',
                            content: (
                                <Widget title="Signing Record Policy" titleSize="large">
                                    {recordPolicyData.length > 0 ? (
                                        <>
                                            <CustomTable headers={detailHeaders} data={recordPolicyData} />
                                            {!(signingProfile?.recordPolicy?.recordingEnabled ?? false) && (
                                                <p className="mt-2 text-sm text-content-subtle">
                                                    No Signing Records are created for this profile.
                                                </p>
                                            )}
                                        </>
                                    ) : (
                                        <p className="text-content-subtle text-sm">No record policy configured.</p>
                                    )}
                                </Widget>
                            ),
                        },
                        {
                            tabKey: 'protocols',
                            title: 'Protocols',
                            content: (
                                <Widget
                                    title="Available Protocols"
                                    busy={
                                        isFetchingSupportedProtocols ||
                                        isFetchingTspActivationDetails ||
                                        isActivatingTsp ||
                                        isDeactivatingTsp ||
                                        isActivatingIlmNative ||
                                        isDeactivatingIlmNative
                                    }
                                    titleSize="large"
                                    refreshAction={getFreshData}
                                >
                                    {failedSupportedProtocolsFetch && (
                                        <p className="mb-3 text-sm text-danger">
                                            Failed to list the supported protocols
                                            {failedSupportedProtocolsFetch.reason ? `: ${failedSupportedProtocolsFetch.reason}` : ''}
                                        </p>
                                    )}
                                    <CustomTable hasDetails={true} headers={availableProtocolsHeaders} data={availableProtocolsData} />
                                </Widget>
                            ),
                        },
                        {
                            tabKey: 'comments',
                            title: 'Comments',
                            content: signingProfile ? (
                                <CommentPanel resource={Resource.SigningProfiles} objectUuid={signingProfile.uuid} />
                            ) : null,
                        },
                    ]}
                />
            </Widget>

            {/* ── Dialogs ── */}
            <Dialog
                isOpen={confirmDelete}
                caption="Delete Signing Profile"
                body="You are about to delete this Signing Profile. Is this what you want to do?"
                toggle={() => setConfirmDelete(false)}
                icon="delete"
                buttons={[
                    { color: 'danger', onClick: onDeleteConfirmed, body: 'Delete' },
                    { color: 'secondary', variant: 'outline', onClick: () => setConfirmDelete(false), body: 'Cancel' },
                ]}
            />

            <Dialog
                isOpen={deleteErrorMessage.length > 0}
                caption="Delete Signing Profile"
                body={
                    <>
                        Failed to delete the Signing Profile:
                        <br />
                        <br />
                        {deleteErrorMessage}
                    </>
                }
                toggle={() => dispatch(actions.clearDeleteErrorMessages())}
                buttons={[
                    {
                        color: 'secondary',
                        variant: 'outline',
                        onClick: () => dispatch(actions.clearDeleteErrorMessages()),
                        body: 'Close',
                    },
                ]}
            />

            <Dialog
                isOpen={confirmDeactivateTsp}
                caption="Deactivate TSP Protocol"
                body="Are you sure you want to deactivate the TSP Protocol on this Signing Profile?"
                toggle={() => setConfirmDeactivateTsp(false)}
                icon="warning"
                buttons={[
                    {
                        color: 'danger',
                        onClick: () => {
                            if (id) dispatch(actions.deactivateTsp({ uuid: id }));
                            setConfirmDeactivateTsp(false);
                        },
                        body: 'Deactivate',
                    },
                    { color: 'secondary', variant: 'outline', onClick: () => setConfirmDeactivateTsp(false), body: 'Cancel' },
                ]}
            />

            <Dialog
                isOpen={ilmNativeDeactivationTarget !== undefined}
                caption="Deactivate ILM Native Protocol"
                body="Are you sure you want to deactivate the ILM Native Protocol on this Signing Profile?"
                toggle={() => setIlmNativeDeactivationTarget(undefined)}
                icon="warning"
                buttons={[
                    {
                        color: 'danger',
                        onClick: () => {
                            if (ilmNativeDeactivationTarget) dispatch(actions.deactivateIlmNative({ uuid: ilmNativeDeactivationTarget }));
                            setIlmNativeDeactivationTarget(undefined);
                        },
                        body: 'Deactivate',
                    },
                    { color: 'secondary', variant: 'outline', onClick: () => setIlmNativeDeactivationTarget(undefined), body: 'Cancel' },
                ]}
            />

            <Dialog
                isOpen={activateTspDialog}
                caption="Activate TSP Protocol"
                body={
                    <div>
                        <p className="mb-3">Select a TSP Profile to activate on this Signing Profile.</p>
                        <Select
                            id="tspConfigSelect"
                            options={tspProfiles.map((c) => ({ value: c.uuid, label: c.name }))}
                            value={selectedTspProfileUuid ?? ''}
                            onChange={(value) => setSelectedTspProfileUuid(value as string | undefined)}
                            placeholder="Select TSP configuration"
                        />
                    </div>
                }
                toggle={() => setActivateTspDialog(false)}
                buttons={[
                    {
                        color: 'primary',
                        disabled: !selectedTspProfileUuid,
                        onClick: () => {
                            if (id && selectedTspProfileUuid) {
                                dispatch(actions.activateTsp({ signingProfileUuid: id, tspProfileUuid: selectedTspProfileUuid }));
                            }
                            setActivateTspDialog(false);
                        },
                        body: 'Activate',
                    },
                    { color: 'secondary', variant: 'outline', onClick: () => setActivateTspDialog(false), body: 'Cancel' },
                ]}
            />
        </div>
    );
}
