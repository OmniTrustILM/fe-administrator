import AttributeViewer from 'components/Attributes/AttributeViewer';
import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import DetailPageSkeleton from 'components/DetailPageSkeleton';
import Dialog from 'components/Dialog';
import ProgressButton from 'components/ProgressButton';
import StatusBadge from 'components/StatusBadge';

import Widget from 'components/Widget';
import WidgetButtons, { type WidgetButtonProps } from 'components/WidgetButtons';

import { actions as approvalProfileActions } from 'ducks/approval-profiles';
import {
    actions as raProfilesActions,
    raProfileCertificateTypesPending,
    raProfileIssuesOnlyCvc,
    raProfileLacksX509,
    selectors as raProfilesSelectors,
} from 'ducks/ra-profiles';
import { actions as settingsActions, selectors as settingsSelectors } from 'ducks/settings';
import { actions as complianceProfileActions, selectors as complianceProfileSelectors } from 'ducks/compliance-profiles';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRunOnSuccessfulFinish } from 'utils/common-hooks';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useParams } from 'react-router';
import RaProfileForm from '../form';
import RaProfileRequestAttributesWidget from '../RaProfileRequestAttributesWidget';
import { Resource, ResourceAction } from 'types/openapi';
import { useActionAvailability } from 'utils/useActionAvailability';
import { renderProtocolDetail } from './renderProtocolDetail';
import CustomAttributeWidget from '../../../Attributes/CustomAttributeWidget';

import { LockWidgetNameEnum } from 'types/user-interface';
import AssociateApprovalProfileDialogBody from '../AssociateApprovalProfileDialogBody';
import AssociateComplianceProfileDialogBody from '../AssociateComplianceProfileDialogBody';
import { useComplianceProfileAssociation } from 'components/_pages/compliance-profiles/useComplianceProfileAssociation';
import ProtocolActivationDialogBody, { Protocol } from '../ProtocolActivationDialogBody';
import TabLayout from 'components/Layout/TabLayout';
import CertificateValidationDialogBody from 'components/_pages/ra-profiles/CertificateValidationDialogBody';
import EarlyRenewalDialog from 'components/_pages/certificates/EarlyRenewalDialog';
import RenewalSettingsDialogBody from 'components/_pages/ra-profiles/RenewalSettingsDialogBody';
import RequestValidationDialogBody from 'components/_pages/ra-profiles/RequestValidationDialogBody';
import { renderExpiringThresholdLabel, renderValidationFrequencyLabel } from 'utils/certificate-validation';
import {
    externalCsrValidationModeDescription,
    externalCsrValidationModeLabel,
    requestValidationDefaultFormValues,
} from 'utils/raProfileValidation';
import EventsTable from 'components/_pages/notifications/events-settings/EventsTable';
import { createWidgetDetailHeaders } from 'utils/widget';
import Breadcrumb from 'components/Breadcrumb';
import CopyUrlCell from 'components/CopyUrlCell';
import Container from 'components/Container';
import CommentPanel from 'components/CommentPanel';
import Switch from 'components/Switch';

interface DeassociateApprovalProfileDialogState {
    isDialogOpen: boolean;
    associatedApprovalProfileName: string;
    associatedApprovalProfileUuid: string;
}

const PROTOCOL_NOT_SUPPORTED_BY_TYPE = 'The authority of this RA profile does not issue X.509 certificates, which the protocols issue';

export default function RaProfileDetail() {
    const dispatch = useDispatch();

    const { id, authorityId } = useParams();
    const can = useActionAvailability(Resource.RaProfiles, id);
    const canOnComplianceProfiles = useActionAvailability(Resource.ComplianceProfiles);
    const canOnApprovalProfiles = useActionAvailability(Resource.ApprovalProfiles);

    const raProfile = useSelector(raProfilesSelectors.raProfile);

    const routeAuthorityUuid = authorityId && authorityId !== 'unknown' && authorityId !== 'undefined' ? authorityId : undefined;
    // Actions whose endpoint or loaded state uses the route's authority stay disabled on a route without one.
    const routeWithoutAuthority = !routeAuthorityUuid;
    // The validation dialogs submit the loaded profile's own authority, so they follow that profile instead of the route.
    const profileWithoutAuthority = !raProfile?.authorityInstanceUuid;
    const requestAttributesAuthorityUuid = raProfile?.authorityInstanceUuid ?? routeAuthorityUuid;
    const acmeDetails = useSelector(raProfilesSelectors.acmeDetails);
    const scepDetails = useSelector(raProfilesSelectors.scepDetails);
    const cmpDetails = useSelector(raProfilesSelectors.cmpDetails);
    const estDetails = useSelector(raProfilesSelectors.estDetails);
    const certificateTypesByRaProfile = useSelector(raProfilesSelectors.certificateTypes);
    const certificateTypesFailed = useSelector(raProfilesSelectors.certificateTypesFailed);
    const associatedComplianceProfiles = useSelector(complianceProfileSelectors.associatedComplianceProfiles);
    const associatedApprovalProfiles = useSelector(raProfilesSelectors.associatedApprovalProfiles);
    const isDissociatingApprovalProfile = useSelector(raProfilesSelectors.isDissociatingApprovalProfile);
    const isFetchingApprovalProfiles = useSelector(raProfilesSelectors.isFetchingApprovalProfiles);
    const isFetchingProfile = useSelector(raProfilesSelectors.isFetchingDetail);
    const isFetchingAcmeDetails = useSelector(raProfilesSelectors.isFetchingAcmeDetails);
    const isFetchingScepDetails = useSelector(raProfilesSelectors.isFetchingScepDetails);
    const isFetchingCmpDetails = useSelector(raProfilesSelectors.isFetchingCmpDetails);
    const isFetchingEstDetails = useSelector(raProfilesSelectors.isFetchingEstDetails);

    const isDeleting = useSelector(raProfilesSelectors.isDeleting);
    const isEnabling = useSelector(raProfilesSelectors.isEnabling);
    const isDisabling = useSelector(raProfilesSelectors.isDisabling);
    const isUpdating = useSelector(raProfilesSelectors.isUpdating);
    const updateRaProfileSucceeded = useSelector(raProfilesSelectors.updateRaProfileSucceeded);
    const isActivatingAcme = useSelector(raProfilesSelectors.isActivatingAcme);
    const isDeactivatingAcme = useSelector(raProfilesSelectors.isDeactivatingAcme);
    const isActivatingCmp = useSelector(raProfilesSelectors.isActivatingCmp);
    const isDeactivatingCmp = useSelector(raProfilesSelectors.isDeactivatingCmp);
    const isActivatingScep = useSelector(raProfilesSelectors.isActivatingScep);
    const isDeactivatingScep = useSelector(raProfilesSelectors.isDeactivatingScep);
    const isActivatingEst = useSelector(raProfilesSelectors.isActivatingEst);
    const isDeactivatingEst = useSelector(raProfilesSelectors.isDeactivatingEst);
    const isFetchingAssociatedComplianceProfiles = useSelector(complianceProfileSelectors.isFetchingAssociatedComplianceProfiles);
    const associatedComplianceProfileUuids = useMemo(
        () => associatedComplianceProfiles.map((complianceProfile) => complianceProfile.uuid),
        [associatedComplianceProfiles],
    );
    const { canAssociate, canDissociate, associableComplianceProfileUuids } =
        useComplianceProfileAssociation(associatedComplianceProfileUuids);

    const platformSettings = useSelector(settingsSelectors.platformSettings);
    const isFetchingPlatform = useSelector(settingsSelectors.isFetchingPlatform);
    const [confirmDelete, setConfirmDelete] = useState<boolean>(false);

    const [activateAcmeDialog, setActivateAcmeDialog] = useState(false);
    const [activateScepDialog, setActivateScepDialog] = useState(false);
    const [activateCmpDialog, setActivateCmpDialog] = useState(false);
    const [activateEstDialog, setActivateEstDialog] = useState(false);

    const [confirmDeactivateAcme, setConfirmDeactivateAcme] = useState<boolean>(false);
    const [confirmDeactivateScep, setConfirmDeactivateScep] = useState<boolean>(false);
    const [confirmDeactivateCmp, setConfirmDeactivateCmp] = useState<boolean>(false);
    const [confirmDeactivateEst, setConfirmDeactivateEst] = useState<boolean>(false);

    const [complianceCheck, setComplianceCheck] = useState<boolean>(false);

    const [associateComplianceProfile, setAssociateComplianceProfile] = useState<boolean>(false);

    const [associateApprovalProfileDialog, setAssociateApprovalProfileDialog] = useState<boolean>(false);
    const [confirmDeassociateApprovalProfileDialog, setConfirmDeassociateApprovalProfileDialog] =
        useState<DeassociateApprovalProfileDialogState>();

    const [certificateValidationDialog, setCertificateValidationDialog] = useState<boolean>(false);
    const [requestValidationDialog, setRequestValidationDialog] = useState<boolean>(false);
    const [renewalSettingsDialog, setRenewalSettingsDialog] = useState<boolean>(false);
    const [earlyRenewalDialog, setEarlyRenewalDialog] = useState<boolean>(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);

    const isBusy = useMemo(
        () =>
            isFetchingProfile ||
            isDeleting ||
            isEnabling ||
            isDisabling ||
            isFetchingApprovalProfiles ||
            isDissociatingApprovalProfile ||
            isFetchingPlatform,
        [
            isFetchingProfile,
            isDeleting,
            isEnabling,
            isDisabling,
            isFetchingApprovalProfiles,
            isDissociatingApprovalProfile,
            isFetchingPlatform,
        ],
    );

    const isWorkingWithProtocol = useMemo(
        () =>
            isActivatingAcme ||
            isDeactivatingAcme ||
            isFetchingAcmeDetails ||
            isActivatingScep ||
            isDeactivatingScep ||
            isFetchingScepDetails ||
            isFetchingCmpDetails ||
            isActivatingEst ||
            isDeactivatingEst ||
            isFetchingEstDetails,
        [
            isActivatingAcme,
            isDeactivatingAcme,
            isFetchingAcmeDetails,
            isActivatingScep,
            isDeactivatingScep,
            isFetchingScepDetails,
            isFetchingCmpDetails,
            isActivatingEst,
            isDeactivatingEst,
            isFetchingEstDetails,
        ],
    );

    const getFreshRaProfileDetail = useCallback(() => {
        if (!id || !authorityId || authorityId === 'undefined') {
            return;
        }
        if (authorityId === 'unknown') {
            dispatch(raProfilesActions.getRaProfileWithoutAuthority({ uuid: id }));
        } else {
            dispatch(raProfilesActions.getRaProfileDetail({ authorityUuid: authorityId, uuid: id }));
        }
    }, [id, dispatch, authorityId]);

    const getFreshComplianceRaProfileDetail = useCallback(() => {
        if (!id) return;
        dispatch(complianceProfileActions.getAssociatedComplianceProfiles({ resource: Resource.RaProfiles, associationObjectUuid: id }));
    }, [id, dispatch]);

    const getFreshAvailableProtocols = useCallback(() => {
        if (!id || !authorityId) return;
        if (authorityId === 'unknown' || authorityId === 'undefined') return;

        dispatch(raProfilesActions.getAcmeDetails({ authorityUuid: authorityId, uuid: id }));
        dispatch(raProfilesActions.getScepDetails({ authorityUuid: authorityId, uuid: id }));
        dispatch(raProfilesActions.getCmpDetails({ authorityUuid: authorityId, uuid: id }));
        dispatch(raProfilesActions.getEstDetails({ authorityUuid: authorityId, uuid: id }));
    }, [id, dispatch, authorityId]);

    const getFreshAssociatedApprovalProfiles = useCallback(() => {
        if (!id || !authorityId) return;
        if (authorityId === 'unknown' || authorityId === 'undefined') return;

        dispatch(raProfilesActions.getAssociatedApprovalProfiles({ authorityUuid: authorityId, raProfileUuid: id }));
    }, [id, dispatch, authorityId]);

    const getFreshAllApprovalProfiles = useCallback(() => {
        if (authorityId === 'unknown' || authorityId === 'undefined') return;

        dispatch(approvalProfileActions.listApprovalProfiles());
    }, [dispatch, authorityId]);

    useEffect(() => {
        getFreshRaProfileDetail();
        getFreshComplianceRaProfileDetail();
        getFreshAssociatedApprovalProfiles();
    }, [getFreshRaProfileDetail, getFreshComplianceRaProfileDetail, getFreshAssociatedApprovalProfiles]);

    // Keyed on identity, not the object: an in-place patch (request-attributes save) must not refetch the protocols.
    const loadedRaProfileUuid = raProfile?.uuid;
    const isLegacyAuthority = raProfile?.legacyAuthority;
    useEffect(() => {
        if (!loadedRaProfileUuid || isLegacyAuthority) return;
        getFreshAvailableProtocols();
    }, [loadedRaProfileUuid, isLegacyAuthority, getFreshAvailableProtocols]);

    // The protocols issue X.509 certificates only. The answer is read again after an edit and on Refresh, since the authority
    // derives it from the attributes of the RA profile.
    const loadedAuthorityUuid = raProfile?.authorityInstanceUuid;
    const reloadCertificateTypes = useCallback(() => {
        if (!loadedRaProfileUuid || !loadedAuthorityUuid || isLegacyAuthority) return;
        dispatch(raProfilesActions.listCertificateTypes({ authorityUuid: loadedAuthorityUuid, uuid: loadedRaProfileUuid }));
    }, [dispatch, loadedRaProfileUuid, loadedAuthorityUuid, isLegacyAuthority]);

    useEffect(() => {
        reloadCertificateTypes();
        return () => {
            dispatch(raProfilesActions.cancelListCertificateTypes());
        };
    }, [dispatch, reloadCertificateTypes]);

    const protocolsNeedX509 = raProfileLacksX509(certificateTypesByRaProfile, loadedRaProfileUuid, loadedAuthorityUuid);
    const requestAttributesFixed = raProfileIssuesOnlyCvc(certificateTypesByRaProfile, loadedRaProfileUuid, loadedAuthorityUuid);
    const certificateTypesPending =
        !isLegacyAuthority &&
        raProfileCertificateTypesPending(certificateTypesByRaProfile, certificateTypesFailed, loadedRaProfileUuid, loadedAuthorityUuid);

    const refreshProtocols = useCallback(() => {
        getFreshAvailableProtocols();
        reloadCertificateTypes();
    }, [getFreshAvailableProtocols, reloadCertificateTypes]);

    const refreshRequestAttributes = useCallback(() => {
        getFreshRaProfileDetail();
        reloadCertificateTypes();
    }, [getFreshRaProfileDetail, reloadCertificateTypes]);

    useEffect(() => {
        if (platformSettings) return;

        dispatch(settingsActions.getPlatformSettings());
    }, [dispatch, platformSettings]);

    // use effect to clear the ra profile detail when the component is unmounted
    useEffect(() => {
        return () => {
            dispatch(raProfilesActions.clearRaProfileDetail());
        };
    }, [dispatch]);

    useRunOnSuccessfulFinish(isUpdating, updateRaProfileSucceeded, () => {
        setIsEditModalOpen(false);
        getFreshRaProfileDetail();
        reloadCertificateTypes();
    });

    // Closing mid-save would unmount the form between its request-attributes PATCH and the profile PUT.
    const editInFlightRef = useRef(false);

    const handleCloseEditModal = useCallback(() => {
        if (editInFlightRef.current) return;
        setIsEditModalOpen(false);
    }, []);

    const onEditClick = useCallback(() => {
        if (!raProfile) return;
        setIsEditModalOpen(true);
    }, [raProfile]);

    const onEnableClick = useCallback(() => {
        if (!raProfile) return;
        if (authorityId === 'unknown') {
            dispatch(raProfilesActions.bulkEnableRaProfiles({ uuids: [raProfile.uuid] }));
        } else {
            dispatch(
                raProfilesActions.enableRaProfile({ authorityUuid: raProfile.authorityInstanceUuid ?? 'unknown', uuid: raProfile.uuid }),
            );
        }
    }, [dispatch, raProfile, authorityId]);

    const onDisableClick = useCallback(() => {
        if (!raProfile) return;
        if (authorityId === 'unknown') {
            dispatch(raProfilesActions.bulkDisableRaProfiles({ uuids: [raProfile.uuid] }));
        } else {
            dispatch(
                raProfilesActions.disableRaProfile({ authorityUuid: raProfile.authorityInstanceUuid ?? 'unknown', uuid: raProfile.uuid }),
            );
        }
    }, [dispatch, raProfile, authorityId]);

    const onDeleteConfirmed = useCallback(() => {
        if (!raProfile) return;
        if (authorityId === 'unknown') {
            dispatch(raProfilesActions.deleteRaProfileWithoutAuthority({ uuid: raProfile.uuid, redirect: '../../../raprofiles' }));
        } else {
            dispatch(
                raProfilesActions.deleteRaProfile({
                    authorityUuid: raProfile.authorityInstanceUuid ?? 'unknown',
                    uuid: raProfile.uuid,
                    redirect: '../../../raprofiles',
                }),
            );
        }

        setConfirmDelete(false);
    }, [dispatch, raProfile, authorityId]);

    const onDeactivateAcmeConfirmed = useCallback(() => {
        if (!raProfile) return;
        dispatch(raProfilesActions.deactivateAcme({ authorityUuid: raProfile.authorityInstanceUuid ?? 'unknown', uuid: raProfile.uuid }));
        setConfirmDeactivateAcme(false);
    }, [dispatch, raProfile]);

    const openAcmeActivationDialog = useCallback(() => {
        setActivateAcmeDialog(true);
    }, []);

    const onDeactivateCmpConfirmed = useCallback(() => {
        if (!raProfile) return;
        dispatch(raProfilesActions.deactivateCmp({ authorityUuid: raProfile.authorityInstanceUuid ?? 'unknown', uuid: raProfile.uuid }));
        setConfirmDeactivateCmp(false);
    }, [dispatch, raProfile]);

    const openCmpActivationDialog = useCallback(() => {
        setActivateCmpDialog(true);
    }, []);

    const onDeactivateScepConfirmed = useCallback(() => {
        if (!raProfile) return;
        dispatch(raProfilesActions.deactivateScep({ authorityUuid: raProfile.authorityInstanceUuid ?? 'unknown', uuid: raProfile.uuid }));
        setConfirmDeactivateScep(false);
    }, [dispatch, raProfile]);

    const onDeactivateEstConfirmed = useCallback(() => {
        if (!raProfile) return;
        dispatch(raProfilesActions.deactivateEst({ authorityUuid: raProfile.authorityInstanceUuid ?? 'unknown', uuid: raProfile.uuid }));
        setConfirmDeactivateEst(false);
    }, [dispatch, raProfile]);

    const openEstActivationDialog = useCallback(() => {
        setActivateEstDialog(true);
    }, []);

    const onDissociateApprovalProfile = useCallback(
        (approvalProfileUuid: string) => {
            if (!raProfile || !authorityId) return;
            dispatch(
                raProfilesActions.disassociateRAProfileFromApprovalProfile({
                    approvalProfileUuid: approvalProfileUuid,
                    authorityUuid: authorityId,
                    raProfileUuid: raProfile.uuid,
                }),
            );
            setConfirmDeassociateApprovalProfileDialog(undefined);
        },
        [raProfile, authorityId, dispatch],
    );

    const openScepActivationDialog = useCallback(() => {
        setActivateScepDialog(true);
    }, []);

    const onComplianceCheck = useCallback(() => {
        setComplianceCheck(false);

        if (!raProfile?.uuid) return;

        dispatch(raProfilesActions.checkCompliance({ resource: Resource.RaProfiles, uuids: [raProfile.uuid] }));
    }, [dispatch, raProfile]);

    const onDissociateComplianceProfile = useCallback(
        (uuid: string) => {
            if (!raProfile) return;

            dispatch(
                complianceProfileActions.dissociateComplianceProfile({
                    uuid: uuid,
                    resource: Resource.RaProfiles,
                    associationObjectUuid: raProfile.uuid,
                }),
            );
        },
        [raProfile, dispatch],
    );

    const buttons: WidgetButtonProps[] = useMemo(
        () => [
            {
                id: 'edit',
                icon: 'pencil',
                disabled: routeWithoutAuthority,
                requires: can(ResourceAction.Update),
                tooltip: 'Edit',
                onClick: () => {
                    onEditClick();
                },
            },
            {
                id: 'delete',
                icon: 'trash',
                disabled: false,
                requires: can(ResourceAction.Delete),
                tooltip: 'Delete',
                onClick: () => {
                    setConfirmDelete(true);
                },
            },
            {
                id: 'enable',
                icon: 'check',
                disabled: Boolean(raProfile?.enabled),
                requires: can(ResourceAction.Enable),
                tooltip: 'Enable',
                onClick: () => {
                    onEnableClick();
                },
            },
            {
                id: 'disable',
                icon: 'times',
                disabled: !raProfile?.enabled,
                requires: can(ResourceAction.Enable),
                tooltip: 'Disable',
                onClick: () => {
                    onDisableClick();
                },
            },
            {
                id: 'check-compliance',
                icon: 'gavel',
                disabled: !raProfile?.authorityInstanceUuid || false,
                requires: canOnComplianceProfiles(ResourceAction.CheckCompliance),
                tooltip: 'Check Compliance',
                onClick: () => {
                    setComplianceCheck(true);
                },
            },
        ],
        [raProfile, onEditClick, onDisableClick, onEnableClick, routeWithoutAuthority, can, canOnComplianceProfiles],
    );

    const complianceProfileButtons: WidgetButtonProps[] = useMemo(
        () => [
            {
                icon: 'plus',
                disabled: false,
                requires: canAssociate,
                tooltip: 'Associate Compliance Profile',
                onClick: () => {
                    setAssociateComplianceProfile(true);
                },
                id: 'associate-compliance-profile',
            },
        ],
        [canAssociate],
    );

    const approvalProfilesButtons: WidgetButtonProps[] = useMemo(
        () => [
            {
                id: 'add',
                icon: 'plus',
                disabled: routeWithoutAuthority,
                requires: canOnApprovalProfiles(ResourceAction.Update, { onObjects: true }),
                tooltip: 'Associate Approval Profile',
                onClick: () => {
                    setAssociateApprovalProfileDialog(true);
                    getFreshAllApprovalProfiles();
                },
            },
        ],
        [getFreshAllApprovalProfiles, canOnApprovalProfiles, routeWithoutAuthority],
    );

    const certificateValidationButtons: WidgetButtonProps[] = useMemo(
        () => [
            {
                id: 'edit',
                icon: 'pencil',
                disabled: profileWithoutAuthority,
                requires: can(ResourceAction.Update),
                tooltip: 'Edit Validation Settings',
                onClick: () => {
                    setCertificateValidationDialog(true);
                },
            },
        ],
        [can, profileWithoutAuthority],
    );

    const requestValidationButtons: WidgetButtonProps[] = useMemo(
        () => [
            {
                id: 'edit',
                icon: 'pencil',
                disabled: profileWithoutAuthority,
                requires: can(ResourceAction.Update),
                tooltip: 'Edit Request Validation Settings',
                onClick: () => {
                    setRequestValidationDialog(true);
                },
            },
        ],
        [can, profileWithoutAuthority],
    );

    const renewalSettingsButtons: WidgetButtonProps[] = useMemo(
        () => [
            {
                id: 'edit',
                icon: 'pencil',
                disabled: !raProfile?.authorityInstanceUuid,
                requires: can(ResourceAction.Update),
                tooltip: 'Edit Renewal Settings',
                onClick: () => {
                    setRenewalSettingsDialog(true);
                },
            },
            {
                id: 'early-renewal',
                icon: 'retweet',
                disabled: !raProfile?.authorityInstanceUuid,
                requires: can(ResourceAction.Update),
                tooltip: 'Request early renewal',
                'aria-label': 'Request early renewal',
                onClick: () => {
                    setEarlyRenewalDialog(true);
                },
            },
        ],
        [can, raProfile?.authorityInstanceUuid],
    );

    const approvalProfilesHeaders: TableHeader[] = useMemo(
        () => [
            {
                id: 'approvalProfileName',
                content: 'Name',
            },
            {
                id: 'description',
                content: 'Description',
            },
            {
                id: 'expiry',
                content: 'Expiry (in hours)',
            },
            {
                id: 'action',
                content: 'Action',
            },
        ],
        [],
    );

    const approvalProfilesData: TableDataRow[] = useMemo(
        () =>
            associatedApprovalProfiles
                ? (associatedApprovalProfiles || []).map((profile) => ({
                      id: profile.uuid,
                      columns: [
                          <Link key="name" to={`../../../approvalprofiles/detail/${profile.uuid}`}>
                              {profile.name}
                          </Link>,

                          profile.description || '',

                          profile?.expiry?.toString() || '',

                          <WidgetButtons
                              key="actions"
                              buttons={[
                                  {
                                      id: 'remove',
                                      icon: 'minus-square',
                                      disabled: routeWithoutAuthority,
                                      requires: canOnApprovalProfiles(ResourceAction.Update, { onObjects: true }),
                                      tooltip: 'Remove',
                                      onClick: () => {
                                          setConfirmDeassociateApprovalProfileDialog({
                                              associatedApprovalProfileName: profile.name,
                                              associatedApprovalProfileUuid: profile.uuid,
                                              isDialogOpen: true,
                                          });
                                      },
                                  },
                              ]}
                          />,
                      ],
                  }))
                : [],
        [associatedApprovalProfiles, canOnApprovalProfiles, routeWithoutAuthority],
    );

    const complianceProfileHeaders: TableHeader[] = useMemo(
        () => [
            {
                id: 'complianceProfileName',
                content: 'Name',
            },
            {
                id: 'description',
                content: 'Description',
            },
            {
                id: 'action',
                content: 'Action',
            },
        ],
        [],
    );

    const complianceProfileData: TableDataRow[] = useMemo(
        () =>
            associatedComplianceProfiles
                ? (associatedComplianceProfiles || []).map((profile) => ({
                      id: profile.uuid,
                      columns: [
                          <Link key="name" to={`../../../complianceprofiles/detail/${profile.uuid}`}>
                              {profile.name}
                          </Link>,

                          profile.description || '',

                          <WidgetButtons
                              key="actions"
                              buttons={[
                                  {
                                      id: 'ra' + profile.uuid,
                                      icon: 'minus-square',
                                      disabled: false,
                                      requires: canDissociate(profile.uuid),
                                      tooltip: 'Remove',
                                      onClick: () => {
                                          onDissociateComplianceProfile(profile.uuid);
                                      },
                                  },
                              ]}
                          />,
                      ],
                  }))
                : [],
        [associatedComplianceProfiles, onDissociateComplianceProfile, canDissociate],
    );

    const detailHeaders: TableHeader[] = useMemo(() => createWidgetDetailHeaders(), []);

    const detailData: TableDataRow[] = useMemo(() => {
        if (!raProfile) return [];

        return [
            {
                id: 'uuid',
                columns: ['UUID', raProfile.uuid],
            },
            {
                id: 'name',
                columns: ['Name', raProfile.name],
            },
            {
                id: 'description',
                columns: ['Description', raProfile.description || ''],
            },
            {
                id: 'enabled',
                columns: ['Enabled', <StatusBadge key="enabled" enabled={raProfile.enabled} />],
            },
            {
                id: 'authorityUuid',
                columns: ['Authority Instance UUID', raProfile.authorityInstanceUuid ?? ''],
            },
            {
                id: 'authorityName',
                columns: [
                    'Authority Instance Name',
                    raProfile.authorityInstanceUuid ? (
                        <Link to={`../../authorities/detail/${raProfile.authorityInstanceUuid}`}>{raProfile.authorityInstanceName}</Link>
                    ) : (
                        ''
                    ),
                ],
            },
        ];
    }, [raProfile]);

    const protocolProfileHeaders: TableHeader[] = useMemo(
        () => [
            {
                id: 'property',
                content: '',
            },
            {
                id: 'value',
                content: '',
            },
        ],
        [],
    );

    const acmeProfileData: TableDataRow[] = useMemo(
        () =>
            acmeDetails
                ? [
                      {
                          id: 'uuid',
                          columns: ['UUID', acmeDetails.uuid || ''],
                      },
                      {
                          id: 'name',
                          columns: ['Name', acmeDetails.name || ''],
                      },
                      {
                          id: 'Directory URL',
                          columns: ['Directory URL', acmeDetails.directoryUrl || ''],
                      },
                  ]
                : [],
        [acmeDetails],
    );

    const cmpProfileData: TableDataRow[] = useMemo(
        () =>
            cmpDetails
                ? [
                      {
                          id: 'uuid',
                          columns: ['UUID', cmpDetails.uuid || ''],
                      },
                      {
                          id: 'name',
                          columns: ['Name', cmpDetails.name || ''],
                      },
                      {
                          id: 'URL',
                          columns: ['CMP URL', cmpDetails.cmpUrl || ''],
                      },
                  ]
                : [],
        [cmpDetails],
    );

    const scepProfileData: TableDataRow[] = useMemo(
        () =>
            scepDetails
                ? [
                      {
                          id: 'uuid',
                          columns: ['UUID', scepDetails.uuid || ''],
                      },
                      {
                          id: 'name',
                          columns: ['Name', scepDetails.name || ''],
                      },
                      {
                          id: 'URL',
                          columns: ['URL', scepDetails.url || ''],
                      },
                  ]
                : [],
        [scepDetails],
    );

    const estProfileData: TableDataRow[] = useMemo(
        () =>
            estDetails
                ? [
                      {
                          id: 'uuid',
                          columns: ['UUID', estDetails.uuid || ''],
                      },
                      {
                          id: 'name',
                          columns: ['Name', estDetails.name || ''],
                      },
                      {
                          id: 'label',
                          columns: ['Label', estDetails.label || ''],
                      },
                      {
                          id: 'URL',
                          columns: [
                              'EST URL',
                              <CopyUrlCell key="estUrl" label="EST URL">
                                  {estDetails.estUrl}
                              </CopyUrlCell>,
                          ],
                      },
                  ]
                : [],
        [estDetails],
    );

    const availableProtocolsHeaders: TableHeader[] = useMemo(
        () => [
            {
                id: 'name',
                content: 'Protocol name',
                sortable: true,
                width: '10%',
                sort: 'asc',
            },
            {
                id: 'status',
                content: 'Status',
                sortable: true,
                align: 'center',
                width: '10%',
            },
            {
                id: 'actions',
                content: 'Actions',
                align: 'center',
                width: '10%',
            },
        ],
        [],
    );

    const availableProtocolsData: TableDataRow[] = useMemo(
        () => [
            {
                id: 'acme',
                columns: [
                    'ACME',
                    <StatusBadge key="status" enabled={acmeDetails ? acmeDetails.acmeAvailable : false} />,
                    <ProgressButton
                        key="action"
                        type="button"
                        disabled={routeWithoutAuthority || (protocolsNeedX509 && !acmeDetails?.acmeAvailable)}
                        disabledTooltip={protocolsNeedX509 && !acmeDetails?.acmeAvailable ? PROTOCOL_NOT_SUPPORTED_BY_TYPE : undefined}
                        requires={can(ResourceAction.Update)}
                        title={acmeDetails?.acmeAvailable ? 'Deactivate' : 'Activate'}
                        inProgressTitle={acmeDetails?.acmeAvailable ? 'Deactivating...' : 'Activating...'}
                        inProgress={isActivatingAcme || isDeactivatingAcme}
                        onClick={() => (acmeDetails?.acmeAvailable ? setConfirmDeactivateAcme(true) : openAcmeActivationDialog())}
                    />,
                ],
                detailColumns: [
                    <></>,
                    <></>,
                    <></>,
                    renderProtocolDetail(
                        acmeDetails?.acmeAvailable,
                        'ACME is not active',
                        protocolProfileHeaders,
                        acmeProfileData,
                        acmeDetails?.issueCertificateAttributes,
                        acmeDetails?.revokeCertificateAttributes,
                    ),
                ],
            },
            {
                id: 'scep',
                columns: [
                    'SCEP',
                    <StatusBadge key="status" enabled={scepDetails ? scepDetails.scepAvailable : false} />,
                    <ProgressButton
                        key="action"
                        type="button"
                        disabled={routeWithoutAuthority || (protocolsNeedX509 && !scepDetails?.scepAvailable)}
                        disabledTooltip={protocolsNeedX509 && !scepDetails?.scepAvailable ? PROTOCOL_NOT_SUPPORTED_BY_TYPE : undefined}
                        requires={can(ResourceAction.Update)}
                        title={scepDetails?.scepAvailable ? 'Deactivate' : 'Activate'}
                        inProgressTitle={scepDetails?.scepAvailable ? 'Deactivating...' : 'Activating...'}
                        inProgress={isActivatingScep || isDeactivatingScep}
                        onClick={() => (scepDetails?.scepAvailable ? setConfirmDeactivateScep(true) : openScepActivationDialog())}
                    />,
                ],
                detailColumns: [
                    <></>,
                    <></>,
                    <></>,
                    renderProtocolDetail(
                        scepDetails?.scepAvailable,
                        'SCEP is not active',
                        protocolProfileHeaders,
                        scepProfileData,
                        scepDetails?.issueCertificateAttributes,
                    ),
                ],
            },
            {
                id: 'cmp',
                columns: [
                    'CMP',
                    <StatusBadge key="status" enabled={cmpDetails ? cmpDetails.cmpAvailable : false} />,
                    <ProgressButton
                        key="action"
                        type="button"
                        disabled={routeWithoutAuthority || (protocolsNeedX509 && !cmpDetails?.cmpAvailable)}
                        disabledTooltip={protocolsNeedX509 && !cmpDetails?.cmpAvailable ? PROTOCOL_NOT_SUPPORTED_BY_TYPE : undefined}
                        requires={can(ResourceAction.Update)}
                        title={cmpDetails?.cmpAvailable ? 'Deactivate' : 'Activate'}
                        inProgressTitle={cmpDetails?.cmpAvailable ? 'Deactivating...' : 'Activating...'}
                        inProgress={isActivatingCmp || isDeactivatingCmp}
                        onClick={() => (cmpDetails?.cmpAvailable ? setConfirmDeactivateCmp(true) : openCmpActivationDialog())}
                    />,
                ],
                detailColumns: [
                    <></>,
                    <></>,
                    <></>,
                    renderProtocolDetail(
                        cmpDetails?.cmpAvailable,
                        'CMP is not active',
                        protocolProfileHeaders,
                        cmpProfileData,
                        cmpDetails?.issueCertificateAttributes,
                        cmpDetails?.revokeCertificateAttributes,
                    ),
                ],
            },
            {
                id: 'est',
                columns: [
                    'EST',
                    <StatusBadge key="status" enabled={estDetails ? estDetails.estAvailable : false} />,
                    <ProgressButton
                        key="action"
                        type="button"
                        disabled={routeWithoutAuthority || (protocolsNeedX509 && !estDetails?.estAvailable)}
                        disabledTooltip={protocolsNeedX509 && !estDetails?.estAvailable ? PROTOCOL_NOT_SUPPORTED_BY_TYPE : undefined}
                        requires={can(ResourceAction.Update)}
                        title={estDetails?.estAvailable ? 'Deactivate' : 'Activate'}
                        inProgressTitle={estDetails?.estAvailable ? 'Deactivating...' : 'Activating...'}
                        inProgress={isActivatingEst || isDeactivatingEst}
                        onClick={() => (estDetails?.estAvailable ? setConfirmDeactivateEst(true) : openEstActivationDialog())}
                    />,
                ],
                detailColumns: [
                    <></>,
                    <></>,
                    <></>,
                    renderProtocolDetail(
                        estDetails?.estAvailable,
                        'EST is not active',
                        protocolProfileHeaders,
                        estProfileData,
                        estDetails?.issueCertificateAttributes,
                    ),
                ],
            },
        ],
        [
            acmeDetails,
            scepDetails,
            cmpDetails,
            estDetails,
            isActivatingAcme,
            isDeactivatingAcme,
            isActivatingCmp,
            isDeactivatingCmp,
            isActivatingScep,
            isDeactivatingScep,
            isActivatingEst,
            isDeactivatingEst,
            protocolProfileHeaders,
            acmeProfileData,
            scepProfileData,
            cmpProfileData,
            estProfileData,
            openAcmeActivationDialog,
            openScepActivationDialog,
            openCmpActivationDialog,
            openEstActivationDialog,
            can,
            routeWithoutAuthority,
            protocolsNeedX509,
        ],
    );

    const certificateValidationHeaders: TableHeader[] = useMemo(
        () => [
            {
                id: 'setting',
                content: 'Setting',
                width: '70%',
            },
            {
                id: 'value',
                content: 'Value',
                width: '30%',
            },
        ],
        [],
    );

    const certificateValidationData: TableDataRow[] = useMemo(() => {
        if (!raProfile) return [];
        const raProfileValidationSettings = raProfile.certificateValidationSettings;
        const platformValidationSettings = platformSettings?.certificates?.validation;

        const data = [
            {
                id: 'usePlatformSettings',
                columns: [
                    'Platform Validation Settings Used',
                    <Switch
                        onChange={() => {}}
                        key="usePlatformSettings"
                        checked={raProfileValidationSettings.usePlatformSettings}
                        disabled
                        id="usePlatformSettings"
                    />,
                ],
            },
        ];

        let mappedValidation: {
            enabled?: boolean;
            frequency?: number;
            expiringThreshold?: number;
        } = {
            enabled: false,
        };

        if (raProfileValidationSettings.enabled) {
            mappedValidation = {
                enabled: raProfileValidationSettings.enabled,
                frequency: raProfileValidationSettings.frequency,
                expiringThreshold: raProfileValidationSettings.expiringThreshold,
            };
        }
        if (raProfileValidationSettings.usePlatformSettings) {
            mappedValidation = {
                enabled: platformValidationSettings?.enabled,
                frequency: platformValidationSettings?.frequency,
                expiringThreshold: platformValidationSettings?.expiringThreshold,
            };
        }

        data.push({
            id: 'enabled',
            columns: [
                'Validation Enabled',
                <Switch
                    onChange={() => {}}
                    id="validationEnabled"
                    key="validationEnabled"
                    checked={mappedValidation.enabled || false}
                    disabled
                />,
            ],
        });

        if (mappedValidation.enabled) {
            data.push(
                {
                    id: 'frequency',
                    columns: ['Validation Frequency', renderValidationFrequencyLabel(mappedValidation.frequency)],
                },
                {
                    id: 'expiringThreshold',
                    columns: ['Expiring Threshold', renderExpiringThresholdLabel(mappedValidation.expiringThreshold)],
                },
            );
        }

        return data;
    }, [raProfile, platformSettings]);

    const requestValidationData: TableDataRow[] = useMemo(() => {
        if (!raProfile) return [];

        const { usePlatformSettings, strict } = requestValidationDefaultFormValues(
            raProfile.certificateRequestAttributes?.externalCsrValidationStrict,
            platformSettings?.certificates?.requestAttributes?.externalCsrValidationStrict,
        );

        return [
            {
                id: 'usePlatformSettings',
                columns: [
                    'Platform Validation Settings Used',
                    <Switch
                        onChange={() => {}}
                        key="requestValidationUsePlatformSettings"
                        checked={usePlatformSettings}
                        disabled
                        id="requestValidationUsePlatformSettings"
                    />,
                ],
            },
            {
                id: 'requestValidationMode',
                columns: [
                    'Request Validation',
                    <span key="requestValidationMode">
                        {externalCsrValidationModeLabel(strict)}{' '}
                        <span className="text-content-subtle">({externalCsrValidationModeDescription(strict)})</span>
                    </span>,
                ],
            },
        ];
    }, [raProfile, platformSettings]);

    const renewalSettingsData: TableDataRow[] = useMemo(() => {
        const renewalSettings = raProfile?.renewalSettings;
        if (!renewalSettings) return [];

        const data: TableDataRow[] = [
            {
                id: 'windowEnabled',
                columns: [
                    'Renewal Window Enabled',
                    <Switch
                        onChange={() => {}}
                        id="renewalWindowEnabled"
                        key="renewalWindowEnabled"
                        checked={renewalSettings.windowEnabled}
                        disabled
                    />,
                ],
            },
        ];

        if (renewalSettings.windowEnabled) {
            data.push(
                { id: 'windowStartPercent', columns: ['Window Start', `${renewalSettings.windowStartPercent} %`] },
                { id: 'windowEndPercent', columns: ['Window End', `${renewalSettings.windowEndPercent} %`] },
            );
        }

        data.push(
            {
                id: 'useAuthorityRenewalInfo',
                columns: [
                    'Use Authority Renewal Window',
                    <span key="useAuthorityRenewalInfo" className="flex items-center gap-x-3">
                        <Switch
                            onChange={() => {}}
                            id="useAuthorityRenewalInfo"
                            checked={renewalSettings.useAuthorityRenewalInfo}
                            disabled
                        />
                        {!renewalSettings.authorityRenewalInfoSupported && (
                            <span className="text-content-subtle">Not supported by the authority</span>
                        )}
                    </span>,
                ],
            },
            {
                id: 'autoRenewalEnabled',
                columns: [
                    'Automatic Renewal Enabled',
                    <Switch
                        onChange={() => {}}
                        id="autoRenewalEnabled"
                        key="autoRenewalEnabled"
                        checked={renewalSettings.autoRenewalEnabled}
                        disabled
                    />,
                ],
            },
        );
        if (renewalSettings.autoRenewalEnabled) {
            data.push({ id: 'autoRenewalMaxAttempts', columns: ['Maximum Renewal Attempts', `${renewalSettings.autoRenewalMaxAttempts}`] });
        }

        return data;
    }, [raProfile]);

    return (
        <div>
            {isFetchingProfile ? (
                <DetailPageSkeleton layout="tabs" tabCount={5} />
            ) : (
                <>
                    <Breadcrumb
                        items={[
                            { label: 'RA Profiles', href: '/raprofiles' },
                            { label: raProfile?.name || 'RA Profile Details', href: '' },
                        ]}
                    />
                    <Widget widgetLockName={LockWidgetNameEnum.RaProfileDetails} busy={isBusy} noBorder>
                        <TabLayout
                            tabUrlParam="tab"
                            tabs={[
                                {
                                    title: 'Details',
                                    content: (
                                        <Container className="md:flex-row">
                                            <Widget
                                                title="RA Profile Details"
                                                busy={isFetchingProfile}
                                                widgetButtons={buttons}
                                                titleSize="large"
                                                refreshAction={getFreshRaProfileDetail}
                                                lockSize="large"
                                                className="w-full md:w-1/2"
                                            >
                                                <CustomTable headers={detailHeaders} data={detailData} />
                                            </Widget>
                                            <Container className="w-full md:w-1/2 flex flex-col">
                                                <Widget
                                                    title="Compliance Profiles"
                                                    busy={isFetchingAssociatedComplianceProfiles}
                                                    widgetButtons={complianceProfileButtons}
                                                    titleSize="large"
                                                    refreshAction={getFreshComplianceRaProfileDetail}
                                                    widgetLockName={LockWidgetNameEnum.RaProfileComplianceDetails}
                                                    lockSize="large"
                                                    dataTestId="compliance-profile-widget"
                                                >
                                                    <CustomTable headers={complianceProfileHeaders} data={complianceProfileData} />
                                                </Widget>

                                                <Widget
                                                    title="Approval Profiles"
                                                    widgetButtons={approvalProfilesButtons}
                                                    titleSize="large"
                                                    refreshAction={getFreshAssociatedApprovalProfiles}
                                                    lockSize="large"
                                                    widgetLockName={LockWidgetNameEnum.ListOfApprovalProfiles}
                                                >
                                                    <CustomTable headers={approvalProfilesHeaders} data={approvalProfilesData} />
                                                </Widget>
                                            </Container>
                                        </Container>
                                    ),
                                },
                                {
                                    title: 'Protocols',
                                    content: !raProfile?.legacyAuthority && (
                                        <Widget
                                            title="Available Protocols"
                                            busy={isBusy || isWorkingWithProtocol}
                                            titleSize="large"
                                            refreshAction={refreshProtocols}
                                        >
                                            <CustomTable
                                                hasDetails={true}
                                                headers={availableProtocolsHeaders}
                                                data={availableProtocolsData}
                                            />
                                        </Widget>
                                    ),
                                    disabled: Boolean(raProfile?.legacyAuthority),
                                },
                                {
                                    title: 'Attributes',
                                    content: (
                                        <Container>
                                            <Container className="md:flex-row">
                                                <Widget
                                                    title="RA Profile Attributes"
                                                    titleSize="large"
                                                    lockSize="large"
                                                    className="w-full md:w-1/2"
                                                >
                                                    {raProfile?.attributes && raProfile.attributes.length > 0 ? (
                                                        <AttributeViewer attributes={raProfile?.attributes} />
                                                    ) : (
                                                        <></>
                                                    )}
                                                </Widget>
                                                {raProfile && (
                                                    <CustomAttributeWidget
                                                        resource={Resource.RaProfiles}
                                                        resourceUuid={raProfile.uuid}
                                                        attributes={raProfile.customAttributes}
                                                        requires={can(ResourceAction.Update)}
                                                        className="w-full md:w-1/2"
                                                    />
                                                )}
                                            </Container>
                                            {raProfile && requestAttributesAuthorityUuid && (
                                                <Widget
                                                    title="Request Attributes"
                                                    titleSize="large"
                                                    refreshAction={refreshRequestAttributes}
                                                    lockSize="large"
                                                    className="w-full"
                                                    dataTestId="ra-profile-request-attributes-widget-card"
                                                >
                                                    <RaProfileRequestAttributesWidget
                                                        authorityUuid={requestAttributesAuthorityUuid}
                                                        raProfileUuid={raProfile.uuid}
                                                        certificateRequestAttributes={raProfile.certificateRequestAttributes}
                                                        disabled={!can(ResourceAction.Update).available}
                                                        issuesOnlyCvc={requestAttributesFixed}
                                                        certificateTypesPending={certificateTypesPending}
                                                        raProfileEnabled={raProfile.enabled}
                                                    />
                                                    {can(ResourceAction.Update).reason && (
                                                        <p className="mt-4 text-sm text-content-muted">
                                                            {can(ResourceAction.Update).reason}
                                                        </p>
                                                    )}
                                                </Widget>
                                            )}
                                        </Container>
                                    ),
                                },
                                {
                                    title: 'Validation',
                                    content: (
                                        <Container className="lg:flex-row">
                                            <Widget
                                                title="Certificate Validation Details"
                                                widgetButtons={certificateValidationButtons}
                                                titleSize="large"
                                                refreshAction={getFreshRaProfileDetail}
                                                widgetLockName={LockWidgetNameEnum.PlatformSettings}
                                                lockSize="large"
                                                className="w-full lg:flex-1 lg:min-w-0"
                                            >
                                                <CustomTable headers={certificateValidationHeaders} data={certificateValidationData} />
                                            </Widget>
                                            <Widget
                                                title="Request Validation"
                                                widgetButtons={requestValidationButtons}
                                                titleSize="large"
                                                refreshAction={getFreshRaProfileDetail}
                                                widgetLockName={LockWidgetNameEnum.PlatformSettings}
                                                lockSize="large"
                                                className="w-full lg:flex-1 lg:min-w-0"
                                                dataTestId="request-validation-widget"
                                            >
                                                <CustomTable headers={certificateValidationHeaders} data={requestValidationData} />
                                            </Widget>
                                            <Widget
                                                title="Renewal"
                                                widgetButtons={renewalSettingsButtons}
                                                titleSize="large"
                                                refreshAction={getFreshRaProfileDetail}
                                                widgetLockName={LockWidgetNameEnum.PlatformSettings}
                                                lockSize="large"
                                                className="w-full lg:flex-1 lg:min-w-0"
                                                dataTestId="renewal-settings-widget"
                                            >
                                                <CustomTable headers={certificateValidationHeaders} data={renewalSettingsData} />
                                            </Widget>
                                        </Container>
                                    ),
                                },
                                {
                                    title: 'Events',
                                    content: raProfile && (
                                        <EventsTable
                                            mode="association"
                                            resource={Resource.RaProfiles}
                                            resourceUuid={raProfile.uuid}
                                            widgetLocks={[LockWidgetNameEnum.EventSettings]}
                                        />
                                    ),
                                },
                                {
                                    title: 'Comments',
                                    content: raProfile && <CommentPanel resource={Resource.RaProfiles} objectUuid={raProfile.uuid} />,
                                },
                            ]}
                        />
                    </Widget>
                </>
            )}

            <Dialog
                isOpen={confirmDelete}
                caption="Delete RA Profile"
                body="You are about to delete this RA Profile which may have existing
                  authorizations from clients. If you continue, these authorizations
                  will be deleted as well. Is this what you want to do?"
                toggle={() => setConfirmDelete(false)}
                size="lg"
                icon="delete"
                buttons={[
                    { color: 'secondary', variant: 'outline', onClick: () => setConfirmDelete(false), body: 'Cancel' },
                    { color: 'danger', onClick: onDeleteConfirmed, body: 'Delete' },
                ]}
            />

            <Dialog
                isOpen={associateComplianceProfile}
                caption="Associate Compliance Profile"
                body={AssociateComplianceProfileDialogBody({
                    visible: associateComplianceProfile,
                    onClose: () => setAssociateComplianceProfile(false),
                    raProfile: raProfile,
                    offeredComplianceProfileUuids: associableComplianceProfileUuids,
                })}
                toggle={() => setAssociateComplianceProfile(false)}
                buttons={[]}
                dataTestId="associate-compliance-profile-dialog"
            />

            <Dialog
                isOpen={confirmDeactivateAcme}
                caption="Deactivate ACME"
                body="You are about to deactivate ACME protocol for the RA profile. Is this what you want to do?"
                toggle={() => setConfirmDeactivateAcme(false)}
                buttons={[
                    { color: 'secondary', variant: 'outline', onClick: () => setConfirmDeactivateAcme(false), body: 'Cancel' },
                    { color: 'danger', onClick: onDeactivateAcmeConfirmed, body: 'Yes, deactivate' },
                ]}
            />

            <Dialog
                isOpen={confirmDeactivateCmp}
                caption="Deactivate CMP"
                body="You are about to deactivate CMP protocol for the RA profile. Is this what you want to do?"
                toggle={() => setConfirmDeactivateCmp(false)}
                buttons={[
                    { color: 'secondary', variant: 'outline', onClick: () => setConfirmDeactivateCmp(false), body: 'Cancel' },
                    { color: 'danger', onClick: onDeactivateCmpConfirmed, body: 'Yes, deactivate' },
                ]}
            />

            <Dialog
                isOpen={confirmDeactivateScep}
                caption="Deactivate SCEP"
                body="You are about to deactivate SCEP protocol for the RA profile. Is this what you want to do?"
                toggle={() => setConfirmDeactivateScep(false)}
                buttons={[
                    { color: 'secondary', variant: 'outline', onClick: () => setConfirmDeactivateScep(false), body: 'Cancel' },
                    { color: 'danger', onClick: onDeactivateScepConfirmed, body: 'Yes, deactivate' },
                ]}
            />

            <Dialog
                isOpen={confirmDeactivateEst}
                caption="Deactivate EST"
                body="You are about to deactivate EST protocol for the RA profile. Is this what you want to do?"
                toggle={() => setConfirmDeactivateEst(false)}
                buttons={[
                    { color: 'secondary', variant: 'outline', onClick: () => setConfirmDeactivateEst(false), body: 'Cancel' },
                    { color: 'danger', onClick: onDeactivateEstConfirmed, body: 'Yes, deactivate' },
                ]}
            />

            <Dialog
                isOpen={activateAcmeDialog}
                caption="Activate ACME protocol"
                body={ProtocolActivationDialogBody({
                    protocol: Protocol.ACME,
                    visible: activateAcmeDialog,
                    onClose: () => setActivateAcmeDialog(false),
                    raProfileUuid: raProfile?.uuid,
                    authorityInstanceUuid: raProfile?.authorityInstanceUuid,
                    activationBlockedReason: protocolsNeedX509 ? PROTOCOL_NOT_SUPPORTED_BY_TYPE : undefined,
                })}
                toggle={() => setActivateAcmeDialog(false)}
                buttons={[]}
                size="xl"
            />

            <Dialog
                isOpen={activateCmpDialog}
                caption={`Activate CMP protocol`}
                body={ProtocolActivationDialogBody({
                    protocol: Protocol.CMP,
                    visible: activateCmpDialog,
                    onClose: () => setActivateCmpDialog(false),
                    raProfileUuid: raProfile?.uuid,
                    authorityInstanceUuid: raProfile?.authorityInstanceUuid,
                    activationBlockedReason: protocolsNeedX509 ? PROTOCOL_NOT_SUPPORTED_BY_TYPE : undefined,
                })}
                toggle={() => setActivateCmpDialog(false)}
                buttons={[]}
                size="xl"
            />

            <Dialog
                isOpen={activateScepDialog}
                caption="Activate SCEP protocol"
                body={ProtocolActivationDialogBody({
                    protocol: Protocol.SCEP,
                    visible: activateScepDialog,
                    onClose: () => setActivateScepDialog(false),
                    raProfileUuid: raProfile?.uuid,
                    authorityInstanceUuid: raProfile?.authorityInstanceUuid,
                    activationBlockedReason: protocolsNeedX509 ? PROTOCOL_NOT_SUPPORTED_BY_TYPE : undefined,
                })}
                toggle={() => setActivateScepDialog(false)}
                buttons={[]}
                size="xl"
            />

            <Dialog
                isOpen={activateEstDialog}
                caption="Activate EST protocol"
                body={ProtocolActivationDialogBody({
                    protocol: Protocol.EST,
                    visible: activateEstDialog,
                    onClose: () => setActivateEstDialog(false),
                    raProfileUuid: raProfile?.uuid,
                    authorityInstanceUuid: raProfile?.authorityInstanceUuid,
                    activationBlockedReason: protocolsNeedX509 ? PROTOCOL_NOT_SUPPORTED_BY_TYPE : undefined,
                })}
                toggle={() => setActivateEstDialog(false)}
                buttons={[]}
                size="xl"
            />

            <Dialog
                isOpen={complianceCheck}
                caption={`Initiate Compliance Check`}
                body={'Initiate the compliance check for the certificates with RA Profile?'}
                toggle={() => setComplianceCheck(false)}
                noBorder
                buttons={[
                    { color: 'primary', variant: 'outline', onClick: () => setComplianceCheck(false), body: 'Cancel' },
                    { color: 'primary', onClick: onComplianceCheck, body: 'Yes' },
                ]}
            />

            <Dialog
                isOpen={associateApprovalProfileDialog}
                caption={`Associate Approval Profile`}
                body={AssociateApprovalProfileDialogBody({
                    visible: associateApprovalProfileDialog,
                    onClose: () => setAssociateApprovalProfileDialog(false),
                    availableApprovalProfileUuids: associatedApprovalProfiles.map((e) => e.uuid),
                    authorityUuid: authorityId,
                    raProfile: raProfile,
                })}
                toggle={() => setAssociateApprovalProfileDialog(false)}
                buttons={[]}
            />

            <Dialog
                isOpen={certificateValidationDialog}
                caption={`Edit Certificate Validation Settings`}
                body={CertificateValidationDialogBody({
                    platformSettings,
                    onClose: () => setCertificateValidationDialog(false),
                    raProfile: raProfile,
                })}
                toggle={() => setCertificateValidationDialog(false)}
                buttons={[]}
                size="md"
            />

            <Dialog
                isOpen={requestValidationDialog}
                caption="Edit Request Validation Settings"
                body={
                    <RequestValidationDialogBody
                        platformSettings={platformSettings}
                        onClose={() => setRequestValidationDialog(false)}
                        raProfile={raProfile}
                    />
                }
                toggle={() => setRequestValidationDialog(false)}
                buttons={[]}
                size="md"
            />

            <Dialog
                isOpen={renewalSettingsDialog}
                caption="Edit Renewal Settings"
                body={<RenewalSettingsDialogBody onClose={() => setRenewalSettingsDialog(false)} raProfile={raProfile} />}
                toggle={() => setRenewalSettingsDialog(false)}
                buttons={[]}
                size="md"
            />

            <Dialog
                isOpen={earlyRenewalDialog}
                caption="Request early renewal"
                body={
                    raProfile?.authorityInstanceUuid && (
                        <EarlyRenewalDialog
                            target={{
                                kind: 'raProfile',
                                authorityUuid: raProfile.authorityInstanceUuid,
                                raProfileUuid: raProfile.uuid,
                                name: raProfile.name,
                            }}
                            onClose={() => setEarlyRenewalDialog(false)}
                        />
                    )
                }
                toggle={() => setEarlyRenewalDialog(false)}
                buttons={[]}
                size="md"
            />

            <Dialog
                isOpen={confirmDeassociateApprovalProfileDialog?.isDialogOpen || false}
                caption={`Disassociate Approval Profile`}
                body={
                    <div>
                        <p>
                            You are about to disassociate approval profile{' '}
                            <b>{confirmDeassociateApprovalProfileDialog?.associatedApprovalProfileName}</b> from RA profile{' '}
                            {raProfile?.name}. Is this what you want to do?
                        </p>
                        <p>
                            <b className="text-danger">Warning:</b> This will remove approval process for all certificate actions on this RA
                            profile.
                        </p>
                    </div>
                }
                toggle={() => setConfirmDeassociateApprovalProfileDialog(undefined)}
                buttons={[
                    {
                        color: 'danger',
                        onClick: () =>
                            confirmDeassociateApprovalProfileDialog
                                ? onDissociateApprovalProfile(confirmDeassociateApprovalProfileDialog?.associatedApprovalProfileUuid)
                                : {},
                        body: 'Yes',
                    },
                    {
                        color: 'secondary',
                        variant: 'outline',
                        onClick: () => setConfirmDeassociateApprovalProfileDialog(undefined),
                        body: 'Cancel',
                    },
                ]}
            />

            <Dialog
                isOpen={isEditModalOpen}
                toggle={handleCloseEditModal}
                caption="Edit RA Profile"
                size="xl"
                body={
                    <RaProfileForm
                        raProfileId={raProfile?.uuid}
                        authorityId={raProfile?.authorityInstanceUuid || authorityId}
                        onCancel={handleCloseEditModal}
                        onInFlightChange={(inFlight) => {
                            editInFlightRef.current = inFlight;
                        }}
                    />
                }
            />
        </div>
    );
}
