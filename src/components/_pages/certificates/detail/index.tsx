import { Buffer } from 'buffer';
import DetailPageSkeleton from 'components/DetailPageSkeleton';
import AttributeEditor from 'components/Attributes/AttributeEditor';
import AttributeViewer, { ATTRIBUTE_VIEWER_TYPE } from 'components/Attributes/AttributeViewer';
import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import Dialog from 'components/Dialog';
import ProgressButton from 'components/ProgressButton';
import Spinner from 'components/Spinner';
import StatusBadge from 'components/StatusBadge';
import { actions as utilsActuatorActions } from 'ducks/utilsActuator';

import Widget from 'components/Widget';
import type { WidgetButtonProps } from 'components/WidgetButtons';
import { selectors as userSelectors } from 'ducks/users';

import { actions, selectors } from 'ducks/certificates';
import { actions as connectorActions } from 'ducks/connectors';
import { actions as locationActions, selectors as locationSelectors } from 'ducks/locations';
import { selectors as pagingSelectors } from 'ducks/paging';
import { selectors as userInterfaceSelectors } from 'ducks/user-interface';
import type { AppState } from 'ducks';
import { selectors as settingSelectors } from 'ducks/settings';
import { EntityType, actions as filterActions, selectors as filterSelectors } from 'ducks/filters';

import {
    CertificateOperation,
    CertificateState as CertStatus,
    CertificateFormatEncoding,
    type CertificateSimpleDto,
    CertificateSubjectType,
    FilterConditionOperator,
    FilterFieldSource,
    type SearchFilterRequestDto,
} from '../../../../types/openapi';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type FieldValues, FormProvider, useForm, useWatch } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useParams } from 'react-router';

import { actions as raProfilesActions, selectors as raProfilesSelectors } from 'ducks/ra-profiles';
import Button from 'components/Button';
import type { AttributeDescriptorModel, AttributeResponseModel } from 'types/attributes';
import type { CertificateListResponseModel } from 'types/certificate';
import { CertificateType, PlatformEnum, Resource, ResourceAction } from 'types/openapi';
import { selectors as authSelectors } from 'ducks/auth';
import { actions as resourceActions } from 'ducks/resource';
import type { Availability } from 'utils/availability';
import { useActionAvailability } from 'utils/useActionAvailability';
import { selectors as enumSelectors, getEnumLabel } from 'ducks/enums';
import { collectFormAttributes } from 'utils/attributes/attributes';
import { downloadFile, getCertificateStatusColor, supportsOperation } from 'utils/certificate';
import { certificateFileBaseName } from 'utils/download';
import { resolveRelatedCertificateRelation } from 'utils/certificate-relation';

import { cvcValidityDate, dateFormatter } from 'utils/dateUtil';
import CustomAttributeWidget from '../../../Attributes/CustomAttributeWidget';
import TabLayout from '../../../Layout/TabLayout';

import FlowChart, { type CustomNode } from 'components/FlowChart';
import { transformCertificateObjectToNodesAndEdges } from 'ducks/transform/certificates';
import { Info } from 'lucide-react';
import type { Edge } from 'reactflow';
import { LockWidgetNameEnum } from 'types/user-interface';
import { DeviceType, useDeviceType } from 'utils/common-hooks';
import CertificateStatus from '../CertificateStatus';
import RelatedCertificatePicker from './RelatedCertificatePicker';
import { capitalize } from 'utils/common-utils';
import ComplianceCheckResultWidget from 'components/_pages/certificates/ComplianceCheckResultWidget/ComplianceCheckResultWidget';
import Badge from 'components/Badge';
import { EnumColumnDescription } from 'components/EnumDescription';
import Container from 'components/Container';
import CertificateDetailHeader from './CertificateDetailHeader';
import CertificateDetailsContent from './CertificateDetailsContent';
import CertificateRequestContent from './CertificateRequestContent';
import { getValidationPanelState, isValidationTabVisible, validationPanelMessages } from '../validationPanel';
import Label from 'components/Label';
import ObjectEventHistoryWidget from 'components/_pages/notifications/events-settings/ObjectEventHistoryWidget';
import CommentPanel from 'components/CommentPanel';
import { hasResourceAction } from 'utils/permissions';

type LocationPushFormProps = Readonly<{
    onSubmit: (values: FieldValues) => void;
    selectLocationsHeaders: TableHeader[];
    selectLocationsData: TableDataRow[];
    selectLocationsCheckedRows: string[];
    setSelectLocationsCheckedRows: (rows: string[]) => void;
    locationAttributeDescriptors?: AttributeDescriptorModel[];
    groupAttributesCallbackAttributes: AttributeDescriptorModel[];
    setGroupAttributesCallbackAttributes: React.Dispatch<React.SetStateAction<AttributeDescriptorModel[]>>;
    onCancel: () => void;
    isPushing: boolean;
    requires: Availability;
}>;

function LocationPushForm({
    onSubmit,
    selectLocationsHeaders,
    selectLocationsData,
    selectLocationsCheckedRows,
    setSelectLocationsCheckedRows,
    locationAttributeDescriptors,
    groupAttributesCallbackAttributes,
    setGroupAttributesCallbackAttributes,
    onCancel,
    isPushing,
    requires,
}: LocationPushFormProps) {
    const methods = useForm({
        mode: 'onTouched',
        defaultValues: {},
    });

    const { control, handleSubmit, formState, trigger } = methods;
    const allFormValues = useWatch({ control });
    const previousIsPushingRef = useRef(isPushing);

    useEffect(() => {
        if (previousIsPushingRef.current !== isPushing) {
            previousIsPushingRef.current = isPushing;
            if (locationAttributeDescriptors) {
                void trigger();
            }
        }
    }, [isPushing, locationAttributeDescriptors, trigger]);

    const handleFormSubmit = () => {
        onSubmit(allFormValues);
    };

    return (
        <FormProvider {...methods}>
            <form onSubmit={handleSubmit(handleFormSubmit)}>
                <Label htmlFor="locations">Locations</Label>

                <div className="mb-4">
                    <CustomTable
                        hasPagination={true}
                        canSearch={true}
                        headers={selectLocationsHeaders}
                        data={selectLocationsData}
                        hasCheckboxes={true}
                        multiSelect={false}
                        onCheckedRowsChanged={(rows) => setSelectLocationsCheckedRows(rows as string[])}
                    />
                </div>

                <TabLayout
                    noBorder
                    tabs={[
                        {
                            title: 'Location Attributes',
                            content: locationAttributeDescriptors ? (
                                <AttributeEditor
                                    id="locationAttributes"
                                    attributeDescriptors={locationAttributeDescriptors}
                                    groupAttributesCallbackAttributes={groupAttributesCallbackAttributes}
                                    setGroupAttributesCallbackAttributes={setGroupAttributesCallbackAttributes}
                                />
                            ) : (
                                <></>
                            ),
                        },
                    ]}
                />

                <Container className="flex-row justify-end modal-footer mt-4" gap={4}>
                    <Button variant="outline" onClick={onCancel} disabled={isPushing} type="button">
                        Cancel
                    </Button>
                    <ProgressButton
                        title="Push"
                        inProgressTitle="Pushing..."
                        inProgress={isPushing}
                        disabled={selectLocationsCheckedRows.length === 0 || !formState.isValid}
                        requires={requires}
                    />
                </Container>
            </form>
        </FormProvider>
    );
}

interface ChainDownloadSwitchState {
    isDownloadTriggered: boolean;
    certificateEncoding?: CertificateFormatEncoding;
    isCopyTriggered?: boolean;
}

export default function CertificateDetail() {
    const dispatch = useDispatch();
    const { id } = useParams();

    const certificate = useSelector(selectors.certificateDetail);
    const certificateRelations = useSelector(selectors.certificateRelations);
    const storedCertificateChain = useSelector(selectors.certificateChain);
    // Core refuses the chain of a certificate whose type has none, so it is asked for once the certificate shown is known.
    const hasChain = certificate?.uuid === id && supportsOperation(certificate, CertificateOperation.ValidateChain);
    const certificateChain = hasChain ? storedCertificateChain : undefined;
    const certificateChainDownloadContent = useSelector(selectors.certificateChainDownloadContent);
    const certificateDownloadContent = useSelector(selectors.certificateDownloadContent);

    const users = useSelector(userSelectors.users);
    const can = useActionAvailability(Resource.Certificates, id);
    const profile = useSelector(authSelectors.profile);
    const mayListLocations = profile?.permissions.allowedListings.includes(Resource.Locations) ?? false;
    // Core lists approvals for every profile by default, so only the granted action tells whether this request is allowed.
    const mayListApprovals = hasResourceAction(profile, Resource.Approvals, ResourceAction.List);
    const resourceEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.Resource));
    const eventHistory = useSelector(selectors.certificateHistory);
    const certLocations = useSelector(selectors.certificateLocations);
    const certLocationUuids = useMemo(() => certLocations?.map((location) => location.uuid) ?? [], [certLocations]);
    const canOnLocations = useActionAvailability(Resource.Locations, certLocationUuids);
    const approvals = useSelector(selectors.approvals);
    const currentFilters = useSelector(filterSelectors.currentFilters(EntityType.CERTIFICATE));

    const storedValidationResult = useSelector(selectors.validationResult);

    const locations = useSelector(locationSelectors.locations);
    const isFetchingLocationList = useSelector(pagingSelectors.isFetchingList(EntityType.LOCATION));
    const isFetchingLocations = useSelector(selectors.isFetchingLocations);
    const isFetchingAllLocations = useSelector(locationSelectors.isFetchingAllLocations);
    const locationListFailed = useSelector((state: AppState) =>
        userInterfaceSelectors.selectWidgetLocks(state).some((lock) => lock.widgetName === LockWidgetNameEnum.LocationsStore),
    );
    // The locations slice is shared and keeps its last rows through a reload or a failure, and the certificate's own
    // locations read as none while they reload, so neither decides until both lists are in.
    const locationListsSettled = !isFetchingLocationList && !locationListFailed && !isFetchingLocations;
    const pushCandidateUuids = useMemo(
        () => (locationListsSettled ? locations.map((location) => location.uuid).filter((uuid) => !certLocationUuids.includes(uuid)) : []),
        [locationListsSettled, locations, certLocationUuids],
    );
    const canOnPushableLocations = useActionAvailability(Resource.Locations, pushCandidateUuids);
    const pushableLocationUuids = useMemo(
        () =>
            new Set(
                pushCandidateUuids.filter(
                    (uuid) => canOnPushableLocations(ResourceAction.Update, { onObjects: true, objects: [uuid] }).available,
                ),
            ),
        [pushCandidateUuids, canOnPushableLocations],
    );
    // Core checks Update on the location itself, so pushing is offered when at least one location allows it. Without a
    // list, the server decides.
    const canPushToLocation: Availability = useMemo(() => {
        const perLocation = pushCandidateUuids.map((uuid) =>
            canOnPushableLocations(ResourceAction.Update, { onObjects: true, objects: [uuid] }),
        );
        if (perLocation.length > 0) {
            return (
                perLocation.find((availability) => availability.available) ??
                perLocation.find((availability) => availability.loading) ??
                perLocation[0]
            );
        }
        if (isFetchingLocationList || isFetchingLocations) return { available: false, hidden: false, loading: true };
        if (locationListFailed) return canOnLocations(ResourceAction.Update, { onObjects: true, objects: [] });
        if (!mayListLocations) return canOnLocations(ResourceAction.Update, { objects: [] });
        return { available: false, hidden: false, loading: false, reason: 'There is no location to push the certificate to.' };
    }, [
        pushCandidateUuids,
        canOnPushableLocations,
        isFetchingLocationList,
        isFetchingLocations,
        locationListFailed,
        mayListLocations,
        canOnLocations,
    ]);

    const [groupAttributesCallbackAttributes, setGroupAttributesCallbackAttributes] = useState<AttributeDescriptorModel[]>([]);

    const [certificateNodes, setCertificateNodes] = useState<CustomNode[]>([]);
    const [certificateEdges, setCertificateEdges] = useState<Edge[]>([]);
    const [chainDownloadSwitch, setChainDownloadSwitch] = useState<ChainDownloadSwitchState>({ isDownloadTriggered: false });
    const [certificateDownloadSwitch, setCertificateDownloadSwitch] = useState<ChainDownloadSwitchState>({ isDownloadTriggered: false });

    const raProfileSelected = useSelector(raProfilesSelectors.raProfile);
    const certificateValidationCheck = useSelector(enumSelectors.platformEnum(PlatformEnum.CertificateValidationCheck));
    const isFetchingApprovals = useSelector(selectors.isFetchingApprovals);
    const isFetching = useSelector(selectors.isFetchingDetail);
    const isDeleting = useSelector(selectors.isDeleting);
    const isUpdatingRaProfile = useSelector(selectors.isUpdatingRaProfile);
    const isUpdatingGroup = useSelector(selectors.isUpdatingGroup);
    const isUpdatingOwner = useSelector(selectors.isUpdatingOwner);
    const isFetchingHistory = useSelector(selectors.isFetchingHistory);
    const isRevoking = useSelector(selectors.isRevoking);
    const isRenewing = useSelector(selectors.isRenewing);
    const isRekeying = useSelector(selectors.isRekeying);
    const isFetchingValidationResult = useSelector(selectors.isFetchingValidationResult);
    const isFetchingCertificateChain = useSelector(selectors.isFetchingCertificateChain);
    const isArchiving = useSelector(selectors.isArchiving);

    const isDeassociating = useSelector(selectors.isDeassociating);
    const isAssociating = useSelector(selectors.isAssociating);
    const isFetchingRelations = useSelector(selectors.isFetchingRelations);

    const deviceType = useDeviceType();
    const [currentInfoId, setCurrentInfoId] = useState('');

    const [checkedLocationRows, setCheckedLocationRows] = useState<string[]>([]);
    // The table drops a removed location from its own selection without reporting it, so a location pushed back later
    // would otherwise return to the page's selection while its checkbox stays clear.
    useEffect(() => {
        setCheckedLocationRows((rows) =>
            rows.every((uuid) => certLocationUuids.includes(uuid)) ? rows : rows.filter((uuid) => certLocationUuids.includes(uuid)),
        );
    }, [certLocationUuids]);
    // Derived in render so the commit that drops a location never hands a stale UUID to the availability check.
    const locationsCheckedRows = useMemo(
        () => checkedLocationRows.filter((uuid) => certLocationUuids.includes(uuid)),
        [checkedLocationRows, certLocationUuids],
    );
    const [selectLocationsCheckedRows, setSelectLocationsCheckedRows] = useState<string[]>([]);

    const [locationToEntityMap, setLocationToEntityMap] = useState<{ [key: string]: string }>({});

    const locationAttributeDescriptors = useSelector(locationSelectors.pushAttributeDescriptors);

    const [addCertToLocation, setAddCertToLocation] = useState<boolean>(false);
    const [confirmRemove, setConfirmRemove] = useState<boolean>(false);

    const [isAddingRelatedCertificate, setIsAddingRelatedCertificate] = useState<boolean>(false);
    const [selectedCertificate, setSelectedCertificate] = useState<CertificateListResponseModel | undefined>();
    const [confirmDeleteRelatedCertificate, setConfirmDeleteRelatedCertificate] = useState<boolean>(false);
    const [relatedCertificateCheckedRows, setRelatedCertificateCheckedRows] = useState<string[]>([]);
    const [isAlreadyRelatedError, setIsAlreadyRelatedError] = useState<boolean>(false);
    const [selectedAttributesInfo, setSelectedAttributesInfo] = useState<AttributeResponseModel[] | null>(null);
    const relatedCertificatesFiltersSnapshotRef = useRef<typeof currentFilters | null>(null);

    const isRemovingCertificate = useSelector(locationSelectors.isRemovingCertificate);
    const isPushingCertificate = useSelector(locationSelectors.isPushingCertificate);

    const isFetchingLocationPushAttributeDescriptors = useSelector(locationSelectors.isFetchingPushAttributeDescriptors);

    const isBusy = useMemo(
        () =>
            isFetching ||
            isDeleting ||
            isUpdatingGroup ||
            isUpdatingRaProfile ||
            isUpdatingOwner ||
            isRevoking ||
            isRenewing ||
            isRekeying ||
            // a chain still being fetched for the certificate shown before is not this certificate's
            (hasChain && isFetchingCertificateChain) ||
            isFetchingApprovals ||
            isArchiving,
        [
            isFetching,
            isDeleting,
            isUpdatingGroup,
            isUpdatingRaProfile,
            isUpdatingOwner,
            isRevoking,
            isRenewing,
            isRekeying,
            hasChain,
            isFetchingCertificateChain,
            isFetchingApprovals,
            isArchiving,
        ],
    );

    const isCertificateArchived = Boolean(certificate?.archived);

    const transformCertificate = useCallback(() => {
        const { nodes, edges } = transformCertificateObjectToNodesAndEdges(
            certificate,
            users,
            certLocations,
            raProfileSelected,
            certificateChain,
        );
        setCertificateNodes(nodes);
        setCertificateEdges(edges);
    }, [certificate, users, certLocations, raProfileSelected, certificateChain]);

    const fileNameToDownload = certificateFileBaseName(certificate);

    useEffect(() => {
        if (!certificateChainDownloadContent || !chainDownloadSwitch.isDownloadTriggered) return;

        const extensionFormat = chainDownloadSwitch.certificateEncoding === CertificateFormatEncoding.Pem ? '.pem' : '.p7b';
        downloadFile(Buffer.from(certificateChainDownloadContent.content ?? '', 'base64'), fileNameToDownload + '_chain' + extensionFormat);

        setChainDownloadSwitch({ isDownloadTriggered: false });
    }, [certificateChainDownloadContent, chainDownloadSwitch, fileNameToDownload]);

    useEffect(() => {
        if (!certificateDownloadContent || !certificateDownloadSwitch.isDownloadTriggered) return;
        if (certificateDownloadSwitch.isCopyTriggered) {
            setCertificateDownloadSwitch({ isDownloadTriggered: false });
            return;
        }

        const extensionFormat = certificateDownloadSwitch.certificateEncoding === CertificateFormatEncoding.Pem ? '.pem' : '.cer';
        downloadFile(Buffer.from(certificateDownloadContent.content ?? '', 'base64'), fileNameToDownload + extensionFormat);

        setCertificateDownloadSwitch({ isDownloadTriggered: false });
    }, [certificateDownloadContent, certificateDownloadSwitch, fileNameToDownload]);

    useEffect(() => {
        transformCertificate();
    }, [transformCertificate]);
    const settings = useSelector(settingSelectors.platformSettings);

    const getFreshRaProfileDetail = useCallback(() => {
        if (!id || !certificate?.raProfile?.authorityInstanceUuid) return;
        dispatch(
            raProfilesActions.getRaProfileDetail({
                authorityUuid: certificate.raProfile.authorityInstanceUuid,
                uuid: certificate.raProfile.uuid,
            }),
        );
    }, [id, dispatch, certificate]);

    useEffect(() => {
        if (!id) return;
        getFreshRaProfileDetail();
    }, [dispatch, id, certificate, getFreshRaProfileDetail]);

    useEffect(() => {
        if (!settings?.utils?.utilsServiceUrl) return;
        dispatch(utilsActuatorActions.health());
    }, [dispatch, settings]);

    const getFreshCertificateHistory = useCallback(() => {
        if (!id) return;
        dispatch(actions.getCertificateHistory({ uuid: id }));
    }, [dispatch, id]);

    const getFreshRelatedCertificates = useCallback(() => {
        if (!id || isDeassociating || isAssociating) return;
        setRelatedCertificateCheckedRows([]);
        dispatch(actions.getCertificateRelations({ uuid: id }));
    }, [dispatch, id, isDeassociating, isAssociating]);

    const getFreshCertificateLocations = useCallback(() => {
        if (!id || !mayListLocations || isPushingCertificate || isRemovingCertificate) return;

        dispatch(actions.listCertificateLocations({ uuid: id }));
    }, [dispatch, isPushingCertificate, isRemovingCertificate, id, mayListLocations]);

    const getFreshApprovalList = useCallback(() => {
        if (!id || !mayListApprovals) return;
        dispatch(actions.listCertificateApprovals({ uuid: id }));
    }, [dispatch, id, mayListApprovals]);

    const getCertificateChainDetails = useCallback(() => {
        if (!id || !hasChain) return;
        dispatch(actions.getCertificateChain({ uuid: id, withEndCertificate: false }));
    }, [dispatch, id, hasChain]);

    useEffect(() => {
        getCertificateChainDetails();
    }, [getCertificateChainDetails]);

    const getFreshCertificateDetail = useCallback(() => {
        if (!id) return;
        dispatch(actions.clearCertificateDetail());
        dispatch(actions.getCertificateDetail({ uuid: id }));
        dispatch(actions.getCertificateHistory({ uuid: id }));
        getFreshRelatedCertificates();
        getFreshApprovalList();
        getFreshCertificateLocations();
    }, [dispatch, id, getFreshApprovalList, getFreshCertificateLocations, getFreshRelatedCertificates]);

    useEffect(() => {
        getFreshCertificateDetail();
    }, [getFreshCertificateDetail, id]);

    // The hook asks for the allowed actions once on mount; a later refetch has to ask again or the answer goes stale.
    const refreshCertificateDetail = useCallback(() => {
        getFreshCertificateDetail();
        if (id) dispatch(resourceActions.listObjectAllowedActions({ resource: Resource.Certificates, uuids: [id] }));
    }, [dispatch, id, getFreshCertificateDetail]);

    const validates = supportsOperation(certificate, CertificateOperation.Validate);
    // The stored result may be the one of the certificate shown before, which a certificate that is not validated never replaces.
    const validationResult = validates ? storedValidationResult : undefined;
    const checksCompliance = supportsOperation(certificate, CertificateOperation.CheckCompliance);

    const getFreshCertificateValidations = useCallback(() => {
        if (!certificate) return;
        if (certificate.state === CertStatus.Requested) return;
        if (!supportsOperation(certificate, CertificateOperation.Validate)) return;
        dispatch(actions.getCertificateValidationResult({ uuid: certificate.uuid }));
    }, [dispatch, certificate]);

    useEffect(() => {
        getFreshCertificateValidations();
    }, [getFreshCertificateValidations]);

    useEffect(() => {
        if (!certificate || !locations || locations.length === 0) return;

        const locationToEntityMapLocal: { [key: string]: string } = {};

        for (const location of locations) {
            locationToEntityMapLocal[location.uuid] = location.entityInstanceUuid;
        }

        setLocationToEntityMap(locationToEntityMapLocal);
    }, [certificate, locations]);

    useEffect(() => {
        dispatch(connectorActions.clearCallbackData());
        setGroupAttributesCallbackAttributes([]);

        selectLocationsCheckedRows.length === 0
            ? dispatch(locationActions.clearPushAttributeDescriptors())
            : dispatch(
                  locationActions.getPushAttributes({
                      uuid: selectLocationsCheckedRows[0],
                      entityUuid: locationToEntityMap[selectLocationsCheckedRows[0]],
                  }),
              );
    }, [dispatch, locationToEntityMap, selectLocationsCheckedRows]);

    const onAddCertToLocations = useCallback(
        (values: FieldValues) => {
            setAddCertToLocation(false);

            if (selectLocationsCheckedRows.length === 0 || !certificate) return;

            dispatch(
                locationActions.pushCertificate({
                    certificateUuid: certificate.uuid,
                    locationUuid: selectLocationsCheckedRows[0],
                    entityUuid: locationToEntityMap[selectLocationsCheckedRows[0]],
                    pushRequest: {
                        attributes: collectFormAttributes(
                            'locationAttributes',
                            [...(locationAttributeDescriptors ?? []), ...groupAttributesCallbackAttributes],
                            values,
                        ),
                    },
                }),
            );
        },
        [
            selectLocationsCheckedRows,
            certificate,
            dispatch,
            locationAttributeDescriptors,
            locationToEntityMap,
            groupAttributesCallbackAttributes,
        ],
    );

    const onRemove = useCallback(() => {
        if (locationsCheckedRows.length === 0 || !certificate) return;

        setConfirmRemove(false);

        const entityUuidByLocation = new Map(certLocations?.map((l) => [l.uuid, l.entityInstanceUuid]));

        locationsCheckedRows.forEach((uuid) => {
            const entityUuid = entityUuidByLocation.get(uuid);
            if (!entityUuid) return;

            dispatch(
                locationActions.removeCertificate({
                    certificateUuid: certificate.uuid,
                    locationUuid: uuid,
                    entityUuid,
                }),
            );
        });
    }, [dispatch, certificate, locationsCheckedRows, certLocations]);

    const buttonsLocations: WidgetButtonProps[] = useMemo(() => {
        const pushToLocation: WidgetButtonProps = {
            icon: 'plus',
            disabled: isCertificateArchived,
            requires: canPushToLocation,
            tooltip: 'Push to location',
            onClick: () => {
                if (locationListFailed) dispatch(locationActions.listAllLocations());
                setSelectLocationsCheckedRows([]);
                setAddCertToLocation(true);
            },
        };
        const remove: WidgetButtonProps = {
            icon: 'trash',
            disabled: locationsCheckedRows.length === 0,
            requires: canOnLocations(ResourceAction.Update, { onObjects: true, objects: locationsCheckedRows }),
            tooltip: 'Remove',
            onClick: () => {
                setConfirmRemove(true);
            },
        };
        return supportsOperation(certificate, CertificateOperation.PushToLocation) ? [pushToLocation, remove] : [remove];
    }, [certificate, locationsCheckedRows, isCertificateArchived, canOnLocations, canPushToLocation, locationListFailed, dispatch]);

    const historyHeaders: TableHeader[] = useMemo(
        () => [
            {
                id: 'time',
                content: 'Time',
            },
            {
                id: 'user',
                content: 'User',
            },
            {
                id: 'event',
                content: 'Event',
            },
            {
                id: 'status',
                content: 'Status',
            },
            {
                id: 'message',
                content: 'Message',
            },
            {
                id: 'additionalMessage',
                content: 'Additional Message',
            },
        ],
        [],
    );

    const historyEntry: TableDataRow[] = useMemo(
        () =>
            eventHistory
                ? eventHistory.map((history) => ({
                      id: history.uuid,
                      columns: [
                          <span key="created" style={{ whiteSpace: 'nowrap' }}>
                              {dateFormatter(history.created)}
                          </span>,

                          history.createdBy,

                          history.event,

                          <CertificateStatus key="status" status={history.status} />,

                          <div key="message" style={{ wordBreak: 'break-all' }}>
                              {history.message}
                          </div>,

                          history.additionalInformation ? (
                              <Button
                                  key="info"
                                  variant="transparent"
                                  onClick={() => setCurrentInfoId(history.uuid)}
                                  title="Show Additional Information"
                              >
                                  <Info size={16} aria-hidden="true" />
                              </Button>
                          ) : (
                              ''
                          ),
                      ],
                  }))
                : [],
        [eventHistory],
    );

    const additionalInfoEntry = (): React.ReactElement[] | undefined => {
        const returnList: React.ReactElement[] = [];

        if (!currentInfoId) return;

        const currentHistory = eventHistory?.filter((history) => history.uuid === currentInfoId);

        for (const [key, value] of Object.entries(currentHistory![0]?.additionalInformation ?? {})) {
            returnList.push(
                <tr>
                    <td style={{ padding: '0.25em' }}>{key}</td>
                    <td style={{ padding: '0.25em' }}>
                        <p
                            style={{
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-all',
                            }}
                        >
                            {JSON.stringify(value)}
                        </p>
                    </td>
                </tr>,
            );
        }

        return returnList;
    };

    const validationHeaders: TableHeader[] = useMemo(
        () => [
            {
                id: 'validationType',
                content: 'Validation check',
            },
            {
                id: 'status',
                content: 'Status',
            },
            {
                id: 'message',
                content: 'Message',
                width: '70%',
            },
        ],
        [],
    );

    const relatedCertificatesHeaders: TableHeader[] = useMemo(
        () => [
            {
                id: 'name',
                content: 'Name',
            },
            {
                id: 'relation',
                content: 'Relation',
            },
            {
                id: 'relationType',
                content: (
                    <span className="inline-flex items-center gap-1">
                        Relation Type
                        <EnumColumnDescription platformEnum={PlatformEnum.CertificateRelationType} title="Relation Type" />
                    </span>
                ),
            },
            {
                id: 'state',
                content: (
                    <span className="inline-flex items-center gap-1">
                        State
                        <EnumColumnDescription
                            platformEnum={PlatformEnum.CertificateState}
                            title="State"
                            colorResolver={(code) => getCertificateStatusColor(code as CertStatus)}
                        />
                    </span>
                ),
            },
            { id: 'serialNumber', content: 'Serial Number' },
            { id: 'valid', content: 'Valid From' },
            { id: 'expires', content: 'Expires At' },
        ],
        [],
    );

    const validationData: TableDataRow[] = useMemo(() => {
        const validationDataRows =
            certificate && validationResult?.validationChecks
                ? [
                      ...Object.entries(validationResult?.validationChecks ?? {}).map(([key, value]) => ({
                          id: key,
                          columns: [
                              getEnumLabel(certificateValidationCheck, key),
                              value?.status ? <CertificateStatus key="status" status={value.status} /> : '',
                              <div key="message" style={{ wordBreak: 'break-all' }}>
                                  {value.message?.split('\n').map((str: string, i) => (
                                      <div key={`${key}-line-${i}`}>
                                          {str}
                                          <br />
                                      </div>
                                  ))}
                              </div>,
                          ],
                      })),
                  ]
                : [];

        validationDataRows.push({
            id: 'validationStatus',
            columns: [
                <div key="validationStatus">
                    <span className="font-bold">Validation Result</span>{' '}
                    {validationResult?.validationTimestamp ? `(${dateFormatter(validationResult?.validationTimestamp)})` : ''}
                </div>,
                validationResult?.resultStatus ? <CertificateStatus status={validationResult?.resultStatus}></CertificateStatus> : <></>,
                <div key="validationMessage" style={{ wordBreak: 'break-all' }}>
                    {validationResult?.message}
                </div>,
            ],
        });

        return validationDataRows;
    }, [certificate, validationResult, certificateValidationCheck]);

    const validationPanelState = useMemo(() => getValidationPanelState(certificate, validationResult), [certificate, validationResult]);

    const setRelatedCertificatesRelation = (relatedCertificates: CertificateSimpleDto[], type: 'predecessor' | 'successor') => {
        const withRelationType = relatedCertificates.map((c) => ({
            ...c,
            relation: type,
        }));
        return withRelationType;
    };

    const relatedCertificates = useMemo(() => {
        if (!certificateRelations) return [];
        return [
            ...setRelatedCertificatesRelation(certificateRelations?.predecessorCertificates ?? [], 'predecessor'),
            ...setRelatedCertificatesRelation(certificateRelations?.successorCertificates ?? [], 'successor'),
        ];
    }, [certificateRelations]);

    const getCertificateIsAlreadyRelated = useCallback(
        (associateId: string | undefined) => {
            if (!relatedCertificates || !associateId) return false;
            return relatedCertificates.some((c) => c.uuid === associateId);
        },
        [relatedCertificates],
    );

    const relatedCertificateResolution = useMemo(
        () => (certificate && selectedCertificate ? resolveRelatedCertificateRelation(certificate, selectedCertificate) : undefined),
        [certificate, selectedCertificate],
    );

    const relatedCertificateNote = useMemo(() => {
        if (isAlreadyRelatedError) return <span className="text-danger">Certificate is already related</span>;
        if (relatedCertificateResolution?.relation) {
            return (
                <span className="text-content-muted">
                    Selected certificate will be added as a {relatedCertificateResolution.relation} of this certificate.
                </span>
            );
        }
        if (relatedCertificateResolution) return <span className="text-danger">{relatedCertificateResolution.reason}</span>;
        return null;
    }, [isAlreadyRelatedError, relatedCertificateResolution]);

    const getRelatedCertificateName = useCallback(
        (uuid: string) => {
            if (!relatedCertificates) return '';
            return relatedCertificates.find((c) => c.uuid === uuid)?.displayName;
        },
        [relatedCertificates],
    );

    const relatedCertificatesData: TableDataRow[] = useMemo(() => {
        if (!relatedCertificates) return [];

        return relatedCertificates.map((c) => ({
            id: `${c.uuid}`,
            columns: [
                <Link key={`${c.uuid}-name`} to={`../../certificates/detail/${c.uuid}`}>
                    {c.displayName}
                </Link>,
                <div key={`${c.uuid}-relation`} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                    {c.relation === 'successor' && <span>{capitalize(c.relation)}</span>}
                    <i
                        className="fa-solid fa-arrow-right"
                        style={{ transform: c.relation === 'predecessor' ? 'rotate(180deg)' : 'rotate(0deg)' }}
                    ></i>
                    {c.relation === 'predecessor' && <span>{capitalize(c.relation)}</span>}
                </div>,
                <Badge key={`${c.uuid}-type`} color="success">
                    {capitalize(c.relationType)}
                </Badge>,
                <CertificateStatus key={`${c.uuid}-status`} status={c.state} />,
                c.serialNumber || '',
                c.notBefore ? (
                    <span key={`${c.uuid}-notbefore`} style={{ whiteSpace: 'nowrap' }}>
                        {c.certificateType === CertificateType.Cvc ? cvcValidityDate(c.notBefore) : dateFormatter(c.notBefore)}
                    </span>
                ) : (
                    ''
                ),
                c.notAfter ? (
                    <span key={`${c.uuid}-notafter`} style={{ whiteSpace: 'nowrap' }}>
                        {c.certificateType === CertificateType.Cvc ? cvcValidityDate(c.notAfter, 1) : dateFormatter(c.notAfter)}
                    </span>
                ) : (
                    ''
                ),
            ],
        }));
    }, [relatedCertificates]);

    const onDeleteRelatedCertificate = useCallback(() => {
        if (relatedCertificateCheckedRows.length === 0 || !id) return;

        const relatedCertificateUuid = relatedCertificateCheckedRows[0];
        const relation = relatedCertificates.find((c) => c.uuid === relatedCertificateUuid)?.relation;

        if (!relation) return;

        dispatch(actions.deassociateCertificate({ uuid: id, certificateUuid: relatedCertificateUuid, relation }));
        setConfirmDeleteRelatedCertificate(false);
        setRelatedCertificateCheckedRows([]);
    }, [relatedCertificateCheckedRows, id, dispatch, relatedCertificates]);

    const cloneCertificateFilters = useCallback((filters: typeof currentFilters) => {
        return filters.map((filter) => ({
            ...filter,
            value: Array.isArray(filter.value) ? [...filter.value] : filter.value,
        }));
    }, []);

    const setRelatedCertificatesFilters = useCallback(() => {
        let subjectTypeFilter: SearchFilterRequestDto | null = null;

        if (
            certificate?.subjectType === CertificateSubjectType.EndEntity ||
            certificate?.subjectType === CertificateSubjectType.SelfSignedEndEntity
        ) {
            subjectTypeFilter = {
                fieldSource: FilterFieldSource.Property,
                fieldIdentifier: 'SUBJECT_TYPE',
                condition: FilterConditionOperator.Equals,
                value: [CertificateSubjectType.EndEntity, CertificateSubjectType.SelfSignedEndEntity],
            };
        } else if (certificate?.subjectType) {
            subjectTypeFilter = {
                fieldSource: FilterFieldSource.Property,
                fieldIdentifier: 'SUBJECT_TYPE',
                condition: FilterConditionOperator.Equals,
                value: [certificate.subjectType],
            };
        }

        const modalFilters = subjectTypeFilter ? [subjectTypeFilter] : [];

        dispatch(
            filterActions.setCurrentFilters({
                entity: EntityType.CERTIFICATE,
                currentFilters: modalFilters,
            }),
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [certificate?.subjectType]);

    const restoreCertificateListFilters = useCallback(() => {
        const snapshot = relatedCertificatesFiltersSnapshotRef.current;
        if (!snapshot) return;

        dispatch(
            filterActions.setCurrentFilters({
                entity: EntityType.CERTIFICATE,
                currentFilters: snapshot,
            }),
        );

        relatedCertificatesFiltersSnapshotRef.current = null;
    }, [dispatch]);

    const openAddRelatedCertificateDialog = useCallback(() => {
        relatedCertificatesFiltersSnapshotRef.current = cloneCertificateFilters(currentFilters);
        setRelatedCertificatesFilters();
        setRelatedCertificateCheckedRows([]);
        setIsAlreadyRelatedError(false);
        setIsAddingRelatedCertificate(true);
    }, [cloneCertificateFilters, currentFilters, setRelatedCertificatesFilters]);

    const closeAddRelatedCertificateDialog = useCallback(() => {
        setIsAddingRelatedCertificate(false);
        setSelectedCertificate(undefined);
        restoreCertificateListFilters();
    }, [restoreCertificateListFilters]);

    const onCertificateAssociate = useCallback(
        (certificateId: string | undefined, associateId: string | undefined, relation: 'predecessor' | 'successor') => {
            if (!certificateId || !associateId) return;
            closeAddRelatedCertificateDialog();
            setIsAlreadyRelatedError(false);
            dispatch(actions.associateCertificate({ uuid: certificateId, certificateUuid: associateId, relation }));
        },
        [dispatch, closeAddRelatedCertificateDialog],
    );

    const relatedCertificatesButtons: WidgetButtonProps[] = useMemo(() => {
        return [
            {
                id: 'add_related_certificate',
                icon: 'plus',
                disabled: isCertificateArchived,
                requires: can(ResourceAction.Update),
                tooltip: 'Add related certificate',
                onClick: () => {
                    openAddRelatedCertificateDialog();
                },
            },
            {
                id: 'remove_related_certificate',
                icon: 'trash',
                disabled: relatedCertificateCheckedRows.length === 0,
                requires: can(ResourceAction.Update),
                tooltip: 'Remove',
                onClick: () => {
                    setConfirmDeleteRelatedCertificate(true);
                },
            },
        ];
    }, [isCertificateArchived, relatedCertificateCheckedRows.length, openAddRelatedCertificateDialog, can]);

    useEffect(() => {
        if (!selectedCertificate) {
            setIsAlreadyRelatedError(false);
        }
        const isAlreadyRelated = getCertificateIsAlreadyRelated(selectedCertificate?.uuid);

        setIsAlreadyRelatedError(isAlreadyRelated);
    }, [selectedCertificate, getCertificateIsAlreadyRelated]);

    useEffect(() => {
        return () => {
            const snapshot = relatedCertificatesFiltersSnapshotRef.current;
            if (!snapshot) return;

            dispatch(
                filterActions.setCurrentFilters({
                    entity: EntityType.CERTIFICATE,
                    currentFilters: snapshot,
                }),
            );

            relatedCertificatesFiltersSnapshotRef.current = null;
        };
    }, [dispatch]);

    const locationsHeaders: TableHeader[] = useMemo(
        () => [
            {
                content: 'Name',
                sortable: true,
                sort: 'asc',
                id: 'locationName',
                width: 'auto',
            },
            {
                content: 'Description',
                sortable: true,
                id: 'locationDescription',
                width: 'auto',
            },
            {
                content: 'Entity',
                sortable: true,
                id: 'locationEntity',
                width: 'auto',
            },
            {
                content: 'Multiple Entries',
                align: 'center',
                sortable: true,
                id: 'multiEntries',
                width: 'auto',
            },
            {
                content: 'Key Management',
                align: 'center',
                sortable: true,
                id: 'keyMgmt',
                width: 'auto',
            },
            {
                content: 'State',
                align: 'center',
                sortable: true,
                id: 'state',
                width: '15%',
            },
            {
                content: 'Validation Status',
                align: 'center',
                sortable: true,
                id: 'validationStatus',
                width: '15%',
            },
        ],
        [],
    );

    const locationsData: TableDataRow[] = useMemo(
        () =>
            certLocations
                ? certLocations.map((location) => ({
                      id: location.uuid,

                      columns: [
                          <Link key="link" to={`../../locations/detail/${location.entityInstanceUuid}/${location.uuid}`}>
                              {location.name}
                          </Link>,

                          location.description || '',

                          <Badge key="entity" color="primary">
                              {location.entityInstanceName}
                          </Badge>,

                          location.supportMultipleEntries ? (
                              <Badge key="multi" color="success">
                                  Yes
                              </Badge>
                          ) : (
                              <Badge key="multi" color="danger">
                                  No
                              </Badge>
                          ),

                          location.supportKeyManagement ? (
                              <Badge key="km" color="success">
                                  Yes
                              </Badge>
                          ) : (
                              <Badge key="km" color="danger">
                                  No
                              </Badge>
                          ),

                          certificate?.state ? <CertificateStatus key="state" status={certificate?.state} /> : '',

                          certificate?.validationStatus ? <CertificateStatus key="vstate" status={certificate?.validationStatus} /> : '',
                      ],
                  }))
                : [],
        [certLocations, certificate?.state, certificate?.validationStatus],
    );

    const selectLocationsHeaders: TableHeader[] = useMemo(
        () => [
            {
                content: 'Name',
                sortable: true,
                sort: 'asc',
                id: 'locationName',
                width: 'auto',
            },
            {
                content: 'Description',
                sortable: true,
                id: 'locationDescription',
                width: 'auto',
            },
            {
                content: 'Entity',
                sortable: true,
                id: 'locationEntity',
                width: 'auto',
            },
            {
                content: 'Multiple Entries',
                align: 'center',
                sortable: true,
                id: 'multiEntries',
                width: 'auto',
            },
            {
                content: 'Key Management',
                align: 'center',
                sortable: true,
                id: 'keyMgmt',
                width: 'auto',
            },
            {
                content: 'Status',
                align: 'center',
                sortable: true,
                id: 'Status',
                width: '15%',
            },
        ],
        [],
    );

    const selectLocationsData: TableDataRow[] = useMemo(
        () =>
            locations
                ? (locations
                      .map((location) => {
                          if (!pushableLocationUuids.has(location.uuid)) return undefined;

                          return {
                              id: location.uuid,

                              columns: [
                                  location.name,

                                  location.description || '',

                                  <Badge key="entity" color="primary">
                                      {location.entityInstanceName}
                                  </Badge>,

                                  location.supportMultipleEntries ? (
                                      <Badge key="multi" color="success">
                                          Yes
                                      </Badge>
                                  ) : (
                                      <Badge key="multi" color="danger">
                                          No
                                      </Badge>
                                  ),

                                  location.supportKeyManagement ? (
                                      <Badge key="km" color="success">
                                          Yes
                                      </Badge>
                                  ) : (
                                      <Badge key="km" color="danger">
                                          No
                                      </Badge>
                                  ),

                                  <StatusBadge key="enabled" enabled={location.enabled} />,
                              ],
                          };
                      })
                      .filter((location) => location !== undefined) as TableDataRow[])
                : [],
        [pushableLocationUuids, locations],
    );

    const approvalsHeader: TableHeader[] = useMemo(
        () => [
            {
                id: 'approvalUUID',
                content: 'Approval UUID ',
                sort: 'asc',
            },
            {
                id: 'approvalProfile',
                content: 'Approval Profile',
            },
            {
                id: 'status',
                content: 'Status',
            },
            {
                id: 'requestedBy',
                content: 'Requested By',
            },
            {
                id: 'resource',
                content: 'Resource',
            },

            {
                id: 'action',
                content: 'Action',
            },

            {
                id: 'createdAt',
                content: 'Created At',
            },

            {
                id: 'closedAt',
                content: 'Closed At',
            },
        ],
        [],
    );

    const approvalsTableData: TableDataRow[] = useMemo(() => {
        const data = approvals || [];

        return data.map((approval) => ({
            id: approval.approvalUuid,
            columns: [
                <Link key="uuid" to={`../../../approvals/detail/${approval.approvalUuid}`}>
                    {approval.approvalUuid}
                </Link>,
                <Link key="profile" to={`../../../approvalprofiles/detail/${approval.approvalProfileUuid}`}>
                    {approval.approvalProfileName}
                </Link>,
                <StatusBadge key="status" textStatus={approval.status} />,
                approval.creatorUsername || '',
                approval.resource || '',
                approval.resourceAction || '',
                approval.createdAt ? dateFormatter(approval.createdAt) : '',
                approval.closedAt ? dateFormatter(approval.closedAt) : '',
            ],
        }));
    }, [approvals]);

    const defaultViewport = useMemo(() => {
        const xOffset = deviceType === DeviceType.Mobile ? -150 : 300;
        return {
            zoom: 0.5,
            x: deviceType === DeviceType.Tablet ? -50 : xOffset,
            y: 0,
        };
    }, [deviceType]);

    if (isFetching) {
        return <DetailPageSkeleton layout="tabs" tabCount={9} />;
    }

    return (
        <div>
            <CertificateDetailHeader
                certificate={certificate}
                getFreshCertificateDetail={refreshCertificateDetail}
                can={can}
                breadcrumbs={[
                    { label: `${getEnumLabel(resourceEnum, Resource.Certificates)} Inventory`, href: '/certificates' },
                    { label: certificate?.displayName || 'Certificate Details' },
                ]}
            />
            <Widget widgetLockName={LockWidgetNameEnum.CertificateDetailsWidget} busy={isBusy} noBorder>
                <TabLayout
                    tabUrlParam="tab"
                    tabs={[
                        {
                            title: 'Details',
                            content: (
                                <CertificateDetailsContent
                                    certificate={certificate}
                                    validationResult={validationResult}
                                    isBusy={isBusy}
                                    getFreshCertificateDetail={refreshCertificateDetail}
                                    can={can}
                                />
                            ),
                        },
                        {
                            title: 'Request',
                            hidden: !certificate?.certificateRequest?.content,
                            content: (
                                <CertificateRequestContent
                                    certificate={certificate}
                                    isBusy={isBusy}
                                    getFreshCertificateDetail={refreshCertificateDetail}
                                    setSelectedAttributesInfo={setSelectedAttributesInfo}
                                />
                            ),
                        },
                        {
                            title: 'Attributes',
                            content: (
                                <Container>
                                    <Widget title="Metadata" titleSize="large">
                                        <AttributeViewer viewerType={ATTRIBUTE_VIEWER_TYPE.METADATA} metadata={certificate?.metadata} />
                                    </Widget>

                                    {certificate?.issueAttributes && certificate.issueAttributes.length > 0 ? (
                                        <Widget title="Issue Attributes" titleSize="large">
                                            <AttributeViewer attributes={certificate.issueAttributes} />
                                        </Widget>
                                    ) : null}

                                    {certificate?.revokeAttributes && certificate.revokeAttributes.length > 0 ? (
                                        <Widget title="Revoke Attributes" titleSize="large">
                                            <AttributeViewer attributes={certificate.revokeAttributes} />
                                        </Widget>
                                    ) : null}

                                    {certificate?.registerAttributes && certificate.registerAttributes.length > 0 ? (
                                        <Widget title="Register Attributes" titleSize="large">
                                            <AttributeViewer attributes={certificate.registerAttributes} />
                                        </Widget>
                                    ) : null}

                                    {certificate?.renewAttributes && certificate.renewAttributes.length > 0 ? (
                                        <Widget title="Renew Attributes" titleSize="large">
                                            <AttributeViewer attributes={certificate.renewAttributes} />
                                        </Widget>
                                    ) : null}

                                    {certificate?.identifyAttributes && certificate.identifyAttributes.length > 0 ? (
                                        <Widget title="Identify Attributes" titleSize="large">
                                            <AttributeViewer attributes={certificate.identifyAttributes} />
                                        </Widget>
                                    ) : null}

                                    {certificate?.registrationRequestAttributes && certificate.registrationRequestAttributes.length > 0 ? (
                                        <Widget title="Registration Request Attributes" titleSize="large">
                                            <AttributeViewer attributes={certificate.registrationRequestAttributes} />
                                        </Widget>
                                    ) : null}

                                    {certificate && (
                                        <CustomAttributeWidget
                                            resource={Resource.Certificates}
                                            resourceUuid={certificate.uuid}
                                            requires={can(ResourceAction.Update)}
                                            attributes={certificate.customAttributes}
                                        />
                                    )}
                                </Container>
                            ),
                        },
                        {
                            title: 'Validation',
                            hidden: !isValidationTabVisible(certificate) || !(validates || checksCompliance),
                            content: (
                                <Container>
                                    {validates && (
                                        <Widget
                                            title="Validation Status"
                                            busy={isFetchingValidationResult}
                                            titleSize="large"
                                            refreshAction={
                                                validationPanelState === 'pending-issuance' ? undefined : getFreshCertificateValidations
                                            }
                                        >
                                            {validationPanelState === 'results' ? (
                                                <CustomTable headers={validationHeaders} data={validationData} />
                                            ) : (
                                                <div data-testid="validation-panel-notice" className="text-center text-content-muted">
                                                    {validationPanelMessages[validationPanelState]}
                                                </div>
                                            )}
                                        </Widget>
                                    )}
                                    {checksCompliance && certificate?.certificateContent ? (
                                        <ComplianceCheckResultWidget
                                            resource={Resource.Certificates}
                                            widgetLockName={LockWidgetNameEnum.CertificateDetailsWidget}
                                            objectUuid={certificate?.uuid ?? ''}
                                            setSelectedAttributesInfo={setSelectedAttributesInfo}
                                        />
                                    ) : null}
                                </Container>
                            ),
                        },
                        {
                            title: 'Approvals',
                            hidden: !mayListApprovals,
                            content: (
                                <Widget
                                    title="Certificate Approvals"
                                    busy={isFetchingApprovals}
                                    titleSize="large"
                                    refreshAction={getFreshApprovalList}
                                >
                                    <CustomTable headers={approvalsHeader} data={approvalsTableData} />
                                </Widget>
                            ),
                        },
                        {
                            title: 'Locations',
                            hidden: !mayListLocations,
                            onClick: () => {
                                if (id && mayListLocations && !isFetchingAllLocations) dispatch(locationActions.listAllLocations());
                            },
                            content: (
                                <Widget
                                    title="Certificate Locations"
                                    busy={isFetchingLocations || isRemovingCertificate || isPushingCertificate}
                                    widgetButtons={buttonsLocations}
                                    titleSize="large"
                                    refreshAction={() => {
                                        getFreshCertificateLocations();
                                        dispatch(locationActions.listAllLocations());
                                    }}
                                    widgetLockName={LockWidgetNameEnum.CertificationLocations}
                                >
                                    <CustomTable
                                        headers={locationsHeaders}
                                        data={locationsData}
                                        hasCheckboxes
                                        onCheckedRowsChanged={(rows) => setCheckedLocationRows(rows as string[])}
                                    />
                                </Widget>
                            ),
                        },
                        {
                            title: 'History',
                            content: (
                                <Widget
                                    title="History"
                                    busy={isFetchingHistory}
                                    titleSize="large"
                                    refreshAction={getFreshCertificateHistory}
                                    widgetLockName={LockWidgetNameEnum.CertificateEventHistory}
                                >
                                    <CustomTable headers={historyHeaders} data={historyEntry} hasPagination={true} />
                                </Widget>
                            ),
                        },
                        {
                            title: 'Event History',
                            content: certificate ? (
                                <Container>
                                    <ObjectEventHistoryWidget resource={Resource.Certificates} uuid={certificate.uuid} />
                                </Container>
                            ) : null,
                        },
                        {
                            title: 'Flow',
                            onClick: getCertificateChainDetails,
                            content: certificateNodes.length ? (
                                <FlowChart
                                    busy={isBusy}
                                    flowChartTitle="Certificate Flow"
                                    flowChartEdges={certificateEdges}
                                    flowChartNodes={certificateNodes}
                                    defaultViewport={defaultViewport}
                                    flowDirection="TB"
                                />
                            ) : (
                                <div className="p-4 text-sm text-content-subtle">No flow chart data available.</div>
                            ),
                        },
                        {
                            title: 'Related Certificates',
                            content: (
                                <Widget
                                    title="Related Certificates"
                                    busy={isDeassociating || isAssociating || isFetchingRelations}
                                    titleSize="large"
                                    widgetButtons={relatedCertificatesButtons}
                                    refreshAction={getFreshRelatedCertificates}
                                >
                                    <CustomTable
                                        headers={relatedCertificatesHeaders}
                                        data={relatedCertificatesData}
                                        hasCheckboxes={true}
                                        hasPagination={true}
                                        onCheckedRowsChanged={(rows) => setRelatedCertificateCheckedRows(rows as string[])}
                                        multiSelect={false}
                                    />
                                </Widget>
                            ),
                        },
                        {
                            title: 'Comments',
                            content: certificate ? (
                                <Container>
                                    <CommentPanel resource={Resource.Certificates} objectUuid={certificate.uuid} />
                                </Container>
                            ) : null,
                        },
                    ]}
                />
            </Widget>

            <Dialog
                isOpen={currentInfoId !== ''}
                caption={`Additional Information`}
                body={additionalInfoEntry()}
                toggle={() => setCurrentInfoId('')}
                buttons={[]}
                size="lg"
            />

            <Dialog
                isOpen={Boolean(selectedAttributesInfo)}
                caption="Attributes Info"
                body={<AttributeViewer attributes={selectedAttributesInfo ?? []} />}
                toggle={() => setSelectedAttributesInfo(null)}
                buttons={[]}
            />

            <Dialog
                size="xl"
                isOpen={isAddingRelatedCertificate}
                caption={`Add Related Certificate`}
                toggle={closeAddRelatedCertificateDialog}
                buttons={[]}
                body={
                    <>
                        <RelatedCertificatePicker onSelect={setSelectedCertificate} />
                        <Container className="flex-row items-center justify-end modal-footer" gap={4}>
                            <div className="mr-auto" aria-live="polite">
                                {relatedCertificateNote}
                            </div>
                            <ProgressButton
                                title="Add"
                                inProgressTitle="Adding..."
                                inProgress={false}
                                disabled={!relatedCertificateResolution?.relation || isAlreadyRelatedError}
                                type="button"
                                onClick={() => {
                                    if (selectedCertificate && relatedCertificateResolution?.relation) {
                                        onCertificateAssociate(id, selectedCertificate.uuid, relatedCertificateResolution.relation);
                                    }
                                }}
                            />

                            <Button variant="outline" color="secondary" onClick={closeAddRelatedCertificateDialog} type="button">
                                Cancel
                            </Button>
                        </Container>
                    </>
                }
            />

            <Dialog
                isOpen={confirmDeleteRelatedCertificate}
                caption="Delete Related Certificate"
                body={
                    <>
                        You are about to delete a{' '}
                        <span style={{ fontWeight: 'bold' }}>{getRelatedCertificateName(relatedCertificateCheckedRows[0] ?? '')} </span>
                        Related Certificate.
                        <br />
                        <br />
                        Is this what you want to do?
                    </>
                }
                toggle={() => setConfirmDeleteRelatedCertificate(false)}
                icon="delete"
                buttons={[
                    { color: 'danger', onClick: () => onDeleteRelatedCertificate(), body: 'Delete' },
                    { color: 'secondary', variant: 'outline', onClick: () => setConfirmDeleteRelatedCertificate(false), body: 'Cancel' },
                ]}
            />

            <Dialog
                size="xl"
                isOpen={addCertToLocation}
                caption={`Push certificate to the Location`}
                toggle={() => setAddCertToLocation(false)}
                buttons={[]}
                body={
                    <>
                        <LocationPushForm
                            onSubmit={onAddCertToLocations}
                            selectLocationsHeaders={selectLocationsHeaders}
                            selectLocationsData={selectLocationsData}
                            selectLocationsCheckedRows={selectLocationsCheckedRows}
                            setSelectLocationsCheckedRows={setSelectLocationsCheckedRows}
                            locationAttributeDescriptors={locationAttributeDescriptors}
                            groupAttributesCallbackAttributes={groupAttributesCallbackAttributes}
                            setGroupAttributesCallbackAttributes={setGroupAttributesCallbackAttributes}
                            onCancel={() => setAddCertToLocation(false)}
                            isPushing={isPushingCertificate || isFetchingLocationPushAttributeDescriptors}
                            requires={canOnPushableLocations(ResourceAction.Update, {
                                onObjects: true,
                                objects: selectLocationsCheckedRows,
                            })}
                        />

                        <Spinner active={isPushingCertificate || isFetchingLocationPushAttributeDescriptors} />
                    </>
                }
            />

            <Dialog
                isOpen={confirmRemove}
                caption={`Remove Certificate from Location`}
                size="lg"
                body={
                    <>
                        You are about to remove a Certificate from selected locations:
                        <br />
                        <br />
                        {locationsCheckedRows.map((uuid) => {
                            const loc = certLocations?.find((l) => l.uuid === uuid);
                            return loc ? (
                                <>
                                    {loc.name}
                                    <br />
                                </>
                            ) : (
                                <></>
                            );
                        })}
                        <br />
                        Is this what you want to do?
                    </>
                }
                toggle={() => setConfirmRemove(false)}
                buttons={[
                    { color: 'secondary', variant: 'outline', onClick: () => setConfirmRemove(false), body: 'Cancel' },
                    { color: 'primary', onClick: onRemove, body: 'Remove' },
                ]}
            />
        </div>
    );
}
