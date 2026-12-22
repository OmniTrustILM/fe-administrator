import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router';
import Select from 'components/Select';
import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import Widget from 'components/Widget';
import Container from 'components/Container';
import Dialog from 'components/Dialog';
import Asn1Dialog from 'components/_pages/certificates/Asn1Dialog/Asn1Dialog';
import CertificateRenewDialog from '../CertificateRenewDialog';
import CertificateRekeyDialog from '../CertificateRekeyDialog';
import CertificateRevokeDialog from '../CertificateRevokeDialog';
import CertificateRAProfileDialog from '../CertificateRAProfileDialog';
import type { WidgetButtonProps } from 'components/WidgetButtons';
import { LockWidgetNameEnum } from 'types/user-interface';
import { createWidgetDetailHeaders } from 'utils/widget';
import { normalizeCvcUploadContent, formatPEM, isX509Certificate, supportsOperation } from 'utils/certificate';
import { useCopyToClipboard } from 'utils/common-hooks';
import { dateFormatter } from 'utils/dateUtil';
import { actions, selectors } from 'ducks/certificates';
import { actions as userInterfaceActions } from 'ducks/user-interface';
import { selectors as enumSelectors, getEnumLabel } from 'ducks/enums';
import { actions as certificateGroupActions, selectors as groupSelectors } from 'ducks/certificateGroups';
import { actions as userActions, selectors as userSelectors } from 'ducks/users';
import { selectors as authSelectors } from 'ducks/auth';
import { actions as filterActions, EntityType } from 'ducks/filters';
import type { AttributeRequestModel } from 'types/attributes';
import type { CertificateDetailResponseModel, CertificateRegistrationRequestModel } from 'types/certificate';
import {
    CertificateRegistrationState,
    CertificateRequestFormat,
    CertificateState as CertStatus,
    CertificateOperation,
    CertificateSubjectType,
    CertificateType,
    type CertificateValidationResultDto,
    PlatformEnum,
    Resource,
    ResourceAction,
} from 'types/openapi';
import { type Availability, missingPermissionReason, requireAll } from 'utils/availability';
import { hasResourceAction, mayListAll } from 'utils/permissions';
import { type ActionAvailability, useActionAvailability } from 'utils/useActionAvailability';
import { onSameTabClick } from 'utils/link-click';
import { fingerprintFilter } from 'utils/trusted-certificate';
import PurposeChips from 'components/_pages/trusted-certificates/PurposeChips';
import CertificateDownloadForm from './CertificateDownloadForm';
import CompleteRegisteredDialog from './CompleteRegisteredDialog';
import Button from 'components/Button';
import { Trash2 } from 'lucide-react';
import EditIcon from 'components/icons/EditIcon';
import { buildCertificateDetailBaseRows, buildCertificateProtocolRows } from '../certificateTableHelpers';
import PendingActionDialogs from '../PendingActionButtons/PendingActionDialogs';
import type { PendingAction } from '../PendingActionButtons/types';

// CA and self-signed certificates can be trusted; an untrusted end-entity certificate gets no trust row.
const TRUSTABLE_SUBJECT_TYPES: ReadonlySet<CertificateSubjectType> = new Set([
    CertificateSubjectType.RootCa,
    CertificateSubjectType.IntermediateCa,
    CertificateSubjectType.SelfSignedEndEntity,
]);

interface SelectChangeValue {
    value: string | number;
    label: string;
}

// There is no platform enum for the pre-registration authorization state — it is not part of the
// backend's enum registry, so it cannot be resolved via useGetStatusText/getEnumLabel. This is a
// plain presentational label map.
const registrationStateLabels: Record<CertificateRegistrationState, string> = {
    [CertificateRegistrationState.Active]: 'Active',
    [CertificateRegistrationState.Expired]: 'Expired',
    [CertificateRegistrationState.Locked]: 'Locked',
    [CertificateRegistrationState.Closed]: 'Closed',
};

type Props = Readonly<{
    certificate: CertificateDetailResponseModel | undefined;
    validationResult: CertificateValidationResultDto | undefined;
    isBusy: boolean;
    getFreshCertificateDetail: () => void;
    /** Answers for this certificate, from the page that requested its allowed actions alongside the detail. */
    can: ActionAvailability;
}>;

export default function CertificateDetailsContent({ certificate, validationResult, isBusy, getFreshCertificateDetail, can }: Props) {
    const dispatch = useDispatch();
    const copyToClipboard = useCopyToClipboard();

    const groupsList = useSelector(groupSelectors.certificateGroups);
    const users = useSelector(userSelectors.users);
    const certificateKeyUsageEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.CertificateKeyUsage));
    const qcTypeEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.QcType));
    const renewalWindowSourceEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.RenewalWindowSource));
    const certificateProtocol = useSelector(enumSelectors.platformEnum(PlatformEnum.CertificateProtocol));
    const isArchiving = useSelector(selectors.isArchiving);
    const platformStateEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.TrustedCertificatePlatformState));
    const isUpdatingGroup = useSelector(selectors.isUpdatingGroup);
    const isUpdatingOwner = useSelector(selectors.isUpdatingOwner);
    const renewErrorMessage = useSelector(selectors.renewErrorMessage);
    const rekeyErrorMessage = useSelector(selectors.rekeyErrorMessage);
    const registerErrorMessage = useSelector(selectors.registerErrorMessage);
    const isRenewing = useSelector(selectors.isRenewing);
    const isRegistering = useSelector(selectors.isRegistering);
    const isRekeying = useSelector(selectors.isRekeying);

    const [confirmDelete, setConfirmDelete] = useState(false);
    const [renew, setRenew] = useState(false);
    const [rekey, setRekey] = useState(false);
    const [revoke, setRevoke] = useState(false);
    const [complete, setComplete] = useState(false);
    const [updateGroup, setUpdateGroup] = useState(false);
    const [updateOwner, setUpdateOwner] = useState(false);
    const [updateRaProfile, setUpdateRaProfile] = useState(false);
    const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

    const [groups, setGroups] = useState<SelectChangeValue[]>([]);
    const [ownerUuid, setOwnerUuid] = useState<string>();

    const [userOptions, setUserOptions] = useState<{ label: string; value: string }[]>([]);

    const isCertificateArchived = !!certificate?.archived;
    const canUpdate = useMemo(() => can(ResourceAction.Update), [can]);
    // Trust has no object-level access, so the profile's grants on trusted certificates decide.
    const canTrust = useActionAvailability(Resource.TrustedCertificates);
    // Manage and Trust… open the section, whose list and platform reads need the listing permission, as its sidebar entry does.
    const profile = useSelector(authSelectors.profile);
    const mayListTrust = mayListAll(profile, Resource.TrustedCertificates);

    const resourceEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.Resource));
    const actionEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.ResourceAction));
    // Each update dialog offers a list the certificate's owner may not be allowed to read.
    const [canUpdateOwner, canUpdateGroup, canUpdateRaProfile] = useMemo(() => {
        const listing = (resource: Resource, allowed: boolean): Availability => ({
            available: allowed,
            hidden: false,
            loading: false,
            reason: allowed
                ? undefined
                : missingPermissionReason({
                      resource: getEnumLabel(resourceEnum, resource),
                      action: getEnumLabel(actionEnum, ResourceAction.List),
                  }),
        });
        return [
            requireAll(canUpdate, listing(Resource.Users, hasResourceAction(profile, Resource.Users, ResourceAction.List))),
            requireAll(canUpdate, listing(Resource.Groups, mayListAll(profile, Resource.Groups))),
            requireAll(
                canUpdate,
                listing(Resource.RaProfiles, mayListAll(profile, Resource.RaProfiles)),
                listing(Resource.Authorities, mayListAll(profile, Resource.Authorities)),
            ),
        ];
    }, [canUpdate, profile, resourceEnum, actionEnum]);

    useEffect(() => {
        setUserOptions(
            users.map((user) => ({
                value: user.uuid,
                label: `${user.firstName ? user.firstName + ' ' : ''}${user.lastName ? user.lastName + ' ' : ''}(${user.username})`,
            })),
        );
    }, [users]);

    useEffect(() => {
        const certificatePreselectedGroups = certificate?.groups?.length
            ? certificate.groups.map((group) => ({
                  value: group.uuid,
                  label: group.name,
              }))
            : [];
        setGroups(certificatePreselectedGroups);
    }, [certificate?.groups]);

    const groupOptions = useMemo(
        () =>
            groupsList.map((group) => ({
                value: group.uuid,
                label: group.name,
            })),
        [groupsList],
    );

    const certificateTitle = useMemo(() => {
        if (certificate?.state !== CertStatus.Requested) return 'Certificate Properties';
        return certificate?.certificateType === CertificateType.Cvc ? 'CV Request Properties' : 'CSR Properties';
    }, [certificate?.state, certificate?.certificateType]);

    const detailHeaders: TableHeader[] = useMemo(() => createWidgetDetailHeaders(), []);

    const onComplianceCheck = useCallback(() => {
        if (!certificate?.uuid) return;
        dispatch(actions.checkCompliance({ certificateUuids: [certificate.uuid] }));
    }, [dispatch, certificate]);

    const onDownloadClick = useCallback(() => {
        dispatch(
            userInterfaceActions.showGlobalModal({
                content: <CertificateDownloadForm />,
                isOpen: true,
                size: 'md',
                title: 'Download',
                icon: 'download',
            }),
        );
    }, [dispatch]);

    const onDeleteConfirmed = useCallback(() => {
        if (!certificate) return;
        dispatch(actions.deleteCertificate({ uuid: certificate.uuid }));
        setConfirmDelete(false);
    }, [certificate, dispatch]);

    const isCvc = certificate?.certificateType === CertificateType.Cvc;
    // The renew and rekey dialogs close themselves once the operation or registration is confirmed; a failure keeps them open.
    const onRenew = useCallback(
        (data: { fileContent?: string; authorizationSecret?: string; attributes: AttributeRequestModel[] }) => {
            dispatch(
                actions.renewCertificate({
                    uuid: certificate?.uuid || '',
                    renewRequest: {
                        format: isCvc ? CertificateRequestFormat.Cvc : CertificateRequestFormat.Pkcs10,
                        request: isCvc && data.fileContent ? normalizeCvcUploadContent(data.fileContent) : data.fileContent,
                        authorizationSecret: data.authorizationSecret,
                        attributes: data.attributes,
                    },
                    raProfileUuid: certificate?.raProfile?.uuid || '',
                    authorityUuid: certificate?.raProfile?.authorityInstanceUuid || '',
                }),
            );
        },
        [dispatch, certificate, isCvc],
    );

    const onRegisterSuccessor = useCallback(
        (registerRequest: CertificateRegistrationRequestModel) => {
            dispatch(
                actions.registerCertificate({
                    authorityUuid: certificate?.raProfile?.authorityInstanceUuid || '',
                    raProfileUuid: certificate?.raProfile?.uuid || '',
                    registerRequest,
                    inlineErrors: true,
                }),
            );
        },
        [dispatch, certificate],
    );

    // A failed renew or rekey leaves the dialog open without refetching (a refetch would unmount it), yet a wrong
    // challenge still spends an attempt and can lock the registration. Remember the failure for the dismiss rather than
    // reading the error then: switching the Register mode or retrying clears the error, not what Core recorded.
    const attemptFailed = useRef(false);
    useEffect(() => {
        if (renewErrorMessage || registerErrorMessage || rekeyErrorMessage) attemptFailed.current = true;
    }, [renewErrorMessage, registerErrorMessage, rekeyErrorMessage]);

    const closeOperationDialog = useCallback(
        (close: () => void) => {
            close();
            if (attemptFailed.current) {
                attemptFailed.current = false;
                getFreshCertificateDetail();
            }
        },
        [getFreshCertificateDetail],
    );

    // Neither dialog can be dismissed mid-request: its outcome is shown only in the dialog.
    const onCloseRenew = useCallback(() => {
        if (!isRenewing && !isRegistering) closeOperationDialog(() => setRenew(false));
    }, [isRenewing, isRegistering, closeOperationDialog]);

    const onCloseRekey = useCallback(() => {
        if (!isRekeying && !isRegistering) closeOperationDialog(() => setRekey(false));
    }, [isRekeying, isRegistering, closeOperationDialog]);

    // A confirmed operation redirects to the new certificate, so the one it left needs no refetch.
    const onRenewDone = useCallback(() => setRenew(false), []);
    const onRekeyDone = useCallback(() => setRekey(false), []);

    const onCancelGroupUpdate = useCallback(() => {
        setUpdateGroup(false);
        const certificatePreselectedGroups = certificate?.groups?.map((group) => ({
            value: group.uuid,
            label: group.name,
        }));
        setGroups(certificatePreselectedGroups || []);
    }, [certificate?.groups]);

    const onCloseCompleteRegistration = useCallback(() => {
        setComplete(false);
        // On failure the dialog stays open without refetching (a refetch would unmount it), so the
        // registration state shown here (failedAttempts / lock) can be stale by the time it closes.
        // Refresh it on dismiss so the detail reflects whatever the backend recorded on the last attempt.
        getFreshCertificateDetail();
    }, [getFreshCertificateDetail]);

    const onCancelOwnerUpdate = useCallback(() => {
        setUpdateOwner(false);
        setOwnerUuid(undefined);
    }, []);

    const onCancelRaProfileUpdate = useCallback(() => setUpdateRaProfile(false), []);

    const onUpdateGroup = useCallback(() => {
        if (!certificate || !groups) return;
        dispatch(
            actions.updateGroup({
                uuid: certificate.uuid,
                updateGroupRequest: { groupUuids: groups.map((group) => String(group.value)) },
            }),
        );
        setUpdateGroup(false);
    }, [certificate, dispatch, groups]);

    const onUpdateOwner = useCallback(() => {
        if (!certificate || !ownerUuid || !users) return;
        const user = users.find((u) => u.uuid === ownerUuid);
        if (!user) return;
        dispatch(actions.updateOwner({ uuid: certificate.uuid, user, updateOwnerRequest: { ownerUuid: ownerUuid } }));
        setUpdateOwner(false);
    }, [certificate, dispatch, ownerUuid, users]);

    const buttons: WidgetButtonProps[] = useMemo(() => {
        // Core rejects completion once the registration authorization is no longer Active (Expired/Locked/
        // Closed) or its issuance window has elapsed, so gate the Complete action on the same conditions.
        const registration = certificate?.registration;
        const registrationInactive = !!registration?.state && registration.state !== CertificateRegistrationState.Active;
        const registrationWindowElapsed = !!registration?.expiresAt && new Date(registration.expiresAt).getTime() < Date.now();
        const completeDisabled =
            !certificate?.raProfile ||
            certificate?.state !== CertStatus.Registered ||
            isCertificateArchived ||
            registrationInactive ||
            registrationWindowElapsed;
        let completeDisabledReason: string | undefined;
        if (registrationInactive) {
            completeDisabledReason = `Complete unavailable — registration is ${registrationStateLabels[registration.state!] ?? registration.state}`;
        } else if (registrationWindowElapsed) {
            completeDisabledReason = 'Complete unavailable — the issuance window has elapsed';
        }

        // x509Only: the download formats and the PEM copy are those of X.509, so another type has neither until it brings
        // its own.
        const typeButtons: Array<WidgetButtonProps & { operation?: CertificateOperation; x509Only?: boolean; alsoForCvc?: boolean }> = [
            {
                icon: 'trash',
                disabled: false,
                requires: can(ResourceAction.Delete),
                tooltip: 'Delete',
                onClick: () => setConfirmDelete(true),
            },
            {
                icon: 'cubes',
                disabled: !certificate?.raProfile || certificate?.state !== CertStatus.Requested || isCertificateArchived,
                requires: can(ResourceAction.Issue),
                tooltip: 'Issue',
                onClick: () => {
                    dispatch(
                        actions.issueCertificateNew({
                            certificateUuid: certificate?.uuid ?? '',
                            raProfileUuid: certificate?.raProfile?.uuid ?? '',
                            authorityUuid: certificate?.raProfile?.authorityInstanceUuid ?? '',
                        }),
                    );
                },
            },
            {
                icon: 'retweet',
                disabled: !certificate?.raProfile || certificate?.state !== CertStatus.Issued || isCertificateArchived,
                requires: can(ResourceAction.Renew),
                operation: CertificateOperation.Renew,
                tooltip: 'Renew',
                onClick: () => {
                    attemptFailed.current = false;
                    setRenew(true);
                },
            },
            {
                icon: 'rekey',
                disabled: !certificate?.raProfile || certificate?.state !== CertStatus.Issued || isCertificateArchived,
                // Core checks rekey as renew.
                requires: can(ResourceAction.Renew),
                operation: CertificateOperation.Rekey,
                tooltip: 'Rekey',
                onClick: () => {
                    attemptFailed.current = false;
                    setRekey(true);
                },
            },
            {
                icon: 'minus-square',
                disabled: !certificate?.raProfile || certificate?.state !== CertStatus.Issued || isCertificateArchived,
                requires: can(ResourceAction.Revoke),
                operation: CertificateOperation.Revoke,
                tooltip: 'Revoke',
                onClick: () => setRevoke(true),
            },
            {
                icon: 'check',
                disabled: completeDisabled,
                // Completing a registration issues the certificate.
                requires: can(ResourceAction.Issue),
                tooltip: 'Complete',
                disabledTooltip: completeDisabledReason,
                onClick: () => setComplete(true),
            },
            {
                icon: 'gavel',
                disabled: !certificate?.raProfile || !certificate?.certificateContent || isCertificateArchived,
                requires: can(ResourceAction.CheckCompliance),
                operation: CertificateOperation.CheckCompliance,
                tooltip: 'Check Compliance',
                onClick: onComplianceCheck,
            },
            {
                icon: 'download',
                tooltip: 'Download',
                x509Only: true,
                alsoForCvc: true,
                disabled: !certificate?.certificateContent,
                onClick: onDownloadClick,
            },
            {
                icon: 'copy',
                x509Only: true,
                disabled: !certificate?.certificateContent,
                tooltip: 'Copy certificate content',
                onClick: (event) => {
                    copyToClipboard(
                        formatPEM(certificate?.certificateContent ?? ''),
                        event.currentTarget,
                        'Failed to copy certificate content to clipboard',
                    );
                },
            },
            {
                icon: 'archive',
                disabled: isCertificateArchived || isArchiving,
                requires: can(ResourceAction.Archive),
                tooltip: 'Archive',
                onClick: () => {
                    dispatch(actions.archiveCertificate({ uuid: certificate?.uuid ?? '' }));
                },
            },
            {
                icon: 'unarchive',
                disabled: !isCertificateArchived || isArchiving,
                requires: can(ResourceAction.Archive),
                tooltip: 'Unarchive',
                onClick: () => {
                    dispatch(actions.unarchiveCertificate({ uuid: certificate?.uuid ?? '' }));
                },
            },
        ];
        return typeButtons
            .filter(({ operation, x509Only, alsoForCvc }) => {
                if (operation && !supportsOperation(certificate, operation)) return false;
                return (
                    !x509Only || isX509Certificate(certificate) || (!!alsoForCvc && certificate?.certificateType === CertificateType.Cvc)
                );
            })
            .map(({ operation: _operation, x509Only: _x509Only, alsoForCvc: _alsoForCvc, ...button }) => button as WidgetButtonProps);
    }, [certificate, onComplianceCheck, dispatch, onDownloadClick, copyToClipboard, isCertificateArchived, isArchiving, can]);

    const detailData: TableDataRow[] = useMemo(() => {
        const certDetail = certificate
            ? buildCertificateDetailBaseRows(
                  certificate,
                  validationResult,
                  isCertificateArchived,
                  { certificateKeyUsage: certificateKeyUsageEnum, qcType: qcTypeEnum, renewalWindowSource: renewalWindowSourceEnum },
                  dateFormatter,
                  getEnumLabel,
                  { onAction: setPendingAction, can },
              )
            : [];

        if (isX509Certificate(certificate) && certificate?.state !== CertStatus.Requested) {
            certDetail.push({
                id: 'asn1structure',
                columns: [
                    'ASN.1 Structure',
                    certificate?.certificateContent ? (
                        <Asn1Dialog key="asn1" certificateUuid={certificate.uuid} />
                    ) : (
                        <span key="asn1-na">n/a</span>
                    ),
                ],
            });
        }

        const trust = certificate?.trust;
        // Imported platform trust may sit on an end-entity certificate, so a trust object shows whatever the subject type.
        if (certificate && (trust || (certificate.subjectType && TRUSTABLE_SUBJECT_TYPES.has(certificate.subjectType)))) {
            const trustedCertificatesPath = `/${Resource.TrustedCertificates.toLowerCase()}`;
            certDetail.unshift({
                id: 'trust',
                columns: [
                    'Trusted for',
                    <span key="trust" className="inline-flex items-center gap-2 flex-wrap" data-testid="trusted-certificates-trust-row">
                        {trust ? (
                            <>
                                <PurposeChips purposes={trust.purposes} />
                                {trust.platformState && (
                                    <span className="text-content-subtle">· {getEnumLabel(platformStateEnum, trust.platformState)}</span>
                                )}
                                {mayListTrust && (
                                    <Link
                                        to={trustedCertificatesPath}
                                        // Opens the list on this certificate alone; the filter shows, so it can be cleared.
                                        onClick={onSameTabClick(() => {
                                            if (!certificate.fingerprint) return;
                                            dispatch(
                                                filterActions.setDrillDownFilters({
                                                    entity: EntityType.TRUSTED_CERTIFICATE,
                                                    filters: fingerprintFilter(certificate.fingerprint),
                                                    path: trustedCertificatesPath,
                                                }),
                                            );
                                        })}
                                    >
                                        Manage
                                    </Link>
                                )}
                            </>
                        ) : (
                            <>
                                <span>Not trusted</span>
                                {mayListTrust && canTrust(ResourceAction.Create).available && !isCertificateArchived && (
                                    <Link to={`${trustedCertificatesPath}?add=${certificate.uuid}`}>Trust…</Link>
                                )}
                            </>
                        )}
                    </span>,
                ],
            });
        }

        return certDetail;
    }, [
        certificate,
        validationResult,
        isCertificateArchived,
        certificateKeyUsageEnum,
        renewalWindowSourceEnum,
        platformStateEnum,
        canTrust,
        mayListTrust,
        can,
        dispatch,
    ]);

    const sanData: TableDataRow[] = useMemo(() => {
        const sanList: TableDataRow[] = [];
        for (const [key, value] of Object.entries(certificate?.subjectAlternativeNames || {})) {
            if (value && Array.isArray(value) && value.length > 0) {
                sanList.push({
                    id: key,
                    columns: [key, value.join(', ')],
                });
            }
        }
        return sanList;
    }, [certificate]);

    const protocolHeader: TableHeader[] = useMemo(
        () => [
            {
                id: 'property',
                content: 'Property',
            },
            {
                id: 'value',
                content: 'Value',
            },
        ],
        [],
    );

    const protocolData: TableDataRow[] = useMemo(
        () => buildCertificateProtocolRows(certificate?.protocolInfo, certificateProtocol, getEnumLabel),
        [certificate?.protocolInfo, certificateProtocol],
    );

    const registrationData: TableDataRow[] = useMemo(() => {
        const registration = certificate?.registration;
        if (!registration) return [];

        return [
            {
                id: 'registrationState',
                columns: ['State', registration.state ? (registrationStateLabels[registration.state] ?? registration.state) : 'n/a'],
            },
            {
                id: 'registrationExpiresAt',
                columns: ['Expires', registration.expiresAt ? dateFormatter(registration.expiresAt) : 'n/a'],
            },
            {
                id: 'registrationFailedAttempts',
                columns: ['Failed attempts', registration.failedAttempts ?? 0],
            },
        ];
    }, [certificate?.registration]);

    const propertiesHeaders: TableHeader[] = useMemo(
        () => [
            {
                id: 'attribute',
                content: 'Attribute',
            },
            {
                id: 'value',
                content: 'Value',
            },
            {
                id: 'action',
                content: 'Action',
            },
        ],
        [],
    );

    const propertiesData: TableDataRow[] = useMemo(() => {
        return certificate
            ? [
                  {
                      id: 'uuid',
                      columns: ['UUID', certificate.uuid, ''],
                  },
                  {
                      id: 'owner',
                      columns: [
                          'Owner',
                          certificate?.ownerUuid ? (
                              <Link key="owner-link" to={`../../users/detail/${certificate.ownerUuid}`}>
                                  {certificate.owner ?? 'Unassigned'}
                              </Link>
                          ) : (
                              (certificate.owner ?? 'Unassigned')
                          ),
                          <div key="owner-actions" className="flex">
                              <Button
                                  disabled={isCertificateArchived}
                                  requires={canUpdateOwner}
                                  variant="transparent"
                                  color="secondary"
                                  onClick={() => {
                                      setOwnerUuid(undefined);
                                      setUpdateOwner(true);
                                      dispatch(userActions.list());
                                  }}
                                  title="Update Owner"
                                  aria-label="Update Owner"
                              >
                                  <EditIcon size={16} />
                              </Button>

                              <Button
                                  variant="transparent"
                                  title="Remove owner"
                                  disabled={!certificate?.ownerUuid || isCertificateArchived}
                                  requires={canUpdate}
                                  onClick={() => {
                                      if (!certificate?.ownerUuid || !certificate?.uuid) return;
                                      dispatch(
                                          actions.deleteOwner({
                                              uuid: certificate.uuid,
                                          }),
                                      );
                                  }}
                              >
                                  <Trash2 size={16} />
                              </Button>
                          </div>,
                      ],
                  },
                  {
                      id: 'groups',
                      columns: [
                          'Groups',
                          certificate?.groups?.length
                              ? certificate?.groups.map((group, i) => (
                                    <React.Fragment key={group.uuid}>
                                        <Link to={`../../groups/detail/${group.uuid}`}>{group.name}</Link>
                                        {certificate?.groups?.length && i !== certificate.groups.length - 1 ? `, ` : ``}
                                    </React.Fragment>
                                ))
                              : 'Unassigned',
                          <div key="groups-actions" className="flex">
                              <Button
                                  disabled={isCertificateArchived}
                                  requires={canUpdateGroup}
                                  variant="transparent"
                                  color="secondary"
                                  onClick={() => {
                                      setUpdateGroup(true);
                                      dispatch(certificateGroupActions.listGroups());
                                  }}
                                  title="Update Group"
                                  aria-label="Update Group"
                              >
                                  <EditIcon size={16} />
                              </Button>
                              <Button
                                  variant="transparent"
                                  title="Remove groups"
                                  disabled={!certificate?.groups?.length || isCertificateArchived}
                                  requires={canUpdate}
                                  onClick={() => {
                                      if (!certificate?.uuid) return;
                                      dispatch(
                                          actions.deleteGroups({
                                              uuid: certificate.uuid,
                                          }),
                                      );
                                  }}
                              >
                                  <Trash2 size={16} />
                              </Button>
                          </div>,
                      ],
                  },
                  {
                      id: 'raProfile',
                      columns: [
                          'RA Profile',
                          certificate?.raProfile?.name ? (
                              <Link
                                  key="raProfile-link"
                                  to={`../../raProfiles/detail/${certificate?.raProfile.authorityInstanceUuid}/${certificate?.raProfile.uuid}`}
                              >
                                  {certificate?.raProfile.name}
                              </Link>
                          ) : (
                              'Unassigned'
                          ),
                          <div key="raProfile-actions" className="flex">
                              <Button
                                  disabled={isCertificateArchived}
                                  requires={canUpdateRaProfile}
                                  variant="transparent"
                                  color="secondary"
                                  onClick={() => setUpdateRaProfile(true)}
                                  title="Update RA Profile"
                                  aria-label="Update RA Profile"
                              >
                                  <EditIcon size={16} />
                              </Button>
                              <Button
                                  variant="transparent"
                                  title="Remove RA profile"
                                  disabled={!certificate?.raProfile?.uuid || isCertificateArchived}
                                  requires={canUpdate}
                                  onClick={() => {
                                      if (!certificate?.raProfile?.authorityInstanceUuid || !certificate?.uuid) return;
                                      dispatch(
                                          actions.deleteRaProfile({
                                              uuid: certificate.uuid,
                                          }),
                                      );
                                  }}
                              >
                                  <Trash2 size={16} />
                              </Button>
                          </div>,
                      ],
                  },
                  {
                      id: 'type',
                      columns: ['Type', certificate.certificateType || '', ''],
                  },
              ]
            : [];
    }, [certificate, dispatch, isCertificateArchived, canUpdate, canUpdateOwner, canUpdateGroup, canUpdateRaProfile]);

    return (
        <>
            <Container className="md:grid grid-cols-2 items-start">
                <Widget
                    title={certificateTitle}
                    busy={isBusy}
                    widgetButtons={buttons}
                    titleSize="large"
                    lockSize="large"
                    widgetLockName={LockWidgetNameEnum.CertificateDetailsWidget}
                    refreshAction={getFreshCertificateDetail}
                >
                    <CustomTable hasPagination={false} headers={detailHeaders} data={detailData} />
                </Widget>
                <Container>
                    {isX509Certificate(certificate) && (
                        <Widget title="Subject Alternative Names" busy={isBusy} titleSize="large">
                            <CustomTable headers={detailHeaders} data={sanData} />
                        </Widget>
                    )}
                    {certificate?.protocolInfo && (
                        <Widget title="Protocol" busy={isBusy} titleSize="large">
                            <CustomTable headers={protocolHeader} data={protocolData} />
                        </Widget>
                    )}
                    {certificate?.registration && (
                        <Widget title="Registration" busy={isBusy} titleSize="large">
                            <CustomTable headers={detailHeaders} data={registrationData} />
                        </Widget>
                    )}
                    <Widget title="Other Properties" busy={isBusy} titleSize="large">
                        <CustomTable headers={propertiesHeaders} data={propertiesData} />
                    </Widget>
                </Container>
            </Container>

            <Dialog
                isOpen={confirmDelete}
                caption="Delete Certificate"
                body="You are about to delete a Certificate. Is this what you want to do?"
                toggle={() => setConfirmDelete(false)}
                icon="delete"
                buttons={[
                    { key: 'cancel', color: 'secondary', variant: 'outline', onClick: () => setConfirmDelete(false), body: 'Cancel' },
                    { key: 'delete', color: 'danger', onClick: onDeleteConfirmed, body: 'Delete' },
                ]}
            />

            <Dialog
                isOpen={renew}
                caption={`Renew Certificate`}
                body={
                    certificate ? (
                        <CertificateRenewDialog
                            certificate={certificate}
                            onCancel={onCloseRenew}
                            onDone={onRenewDone}
                            onRenew={onRenew}
                            onRegister={onRegisterSuccessor}
                            allowWithoutFile={certificate.privateKeyAvailability || false}
                        />
                    ) : null
                }
                toggle={onCloseRenew}
                buttons={[]}
                icon="refresh"
                size="xl"
            />

            <Dialog
                isOpen={rekey}
                caption={`Rekey Certificate`}
                body={
                    certificate ? (
                        <CertificateRekeyDialog
                            certificate={certificate}
                            onCancel={onCloseRekey}
                            onDone={onRekeyDone}
                            onRegister={onRegisterSuccessor}
                        />
                    ) : null
                }
                toggle={onCloseRekey}
                buttons={[]}
                icon="shuffle"
                size="xl"
            />

            <Dialog
                isOpen={revoke}
                caption={`Revoke Certificate`}
                body={certificate ? <CertificateRevokeDialog certificate={certificate} onClose={() => setRevoke(false)} /> : null}
                toggle={() => setRevoke(false)}
                icon="minus"
                buttons={[]}
                size="lg"
            />

            <Dialog
                isOpen={complete}
                caption="Complete Certificate Registration"
                body={certificate && <CompleteRegisteredDialog certificate={certificate} onCancel={onCloseCompleteRegistration} />}
                toggle={onCloseCompleteRegistration}
                buttons={[]}
                icon="check"
                size="lg"
            />

            <Dialog
                isOpen={updateGroup}
                caption="Update Groups"
                icon="users"
                size="md"
                body={
                    <Select
                        id="updateGroups"
                        options={groupOptions}
                        placeholder={`Select Groups`}
                        value={groups}
                        onChange={(values) => {
                            setGroups(values || []);
                        }}
                        isMulti
                    />
                }
                toggle={onCancelGroupUpdate}
                buttons={[
                    { key: 'cancel', color: 'primary', variant: 'outline', onClick: onCancelGroupUpdate, body: 'Cancel' },
                    {
                        key: 'update',
                        color: 'primary',
                        onClick: onUpdateGroup,
                        body: 'Update',
                        disabled: isUpdatingGroup || groups.length === 0,
                    },
                ]}
            />

            <Dialog
                isOpen={updateOwner}
                caption="Update Owner"
                body={
                    <Select
                        id="updateOwner"
                        options={userOptions}
                        placeholder={`Select Owner`}
                        value={ownerUuid || ''}
                        onChange={(value) => setOwnerUuid(value as string)}
                    />
                }
                icon="user-check"
                size="md"
                toggle={onCancelOwnerUpdate}
                buttons={[
                    { key: 'cancel', color: 'primary', variant: 'outline', onClick: onCancelOwnerUpdate, body: 'Cancel' },
                    {
                        key: 'update',
                        color: 'primary',
                        onClick: onUpdateOwner,
                        body: 'Update',
                        disabled: ownerUuid === undefined || isUpdatingOwner,
                    },
                ]}
            />

            <Dialog
                isOpen={updateRaProfile}
                caption={`Update RA Profile`}
                body={
                    certificate ? (
                        <CertificateRAProfileDialog
                            target={{ kind: 'certificate', certificate }}
                            onCancel={onCancelRaProfileUpdate}
                            onUpdate={onCancelRaProfileUpdate}
                        />
                    ) : null
                }
                icon="shield-check"
                size="md"
                toggle={onCancelRaProfileUpdate}
                buttons={[]}
            />

            <PendingActionDialogs action={pendingAction} onClose={() => setPendingAction(null)} />
        </>
    );
}
