import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router';
import { Trash2 } from 'lucide-react';

import Button from 'components/Button';
import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import Dialog from 'components/Dialog';
import Widget from 'components/Widget';
import type { WidgetButtonProps } from 'components/WidgetButtons';

import { actions as approvalProfileActions, selectors as approvalProfileSelectors } from 'ducks/approval-profiles';
import { selectors as authSelectors } from 'ducks/auth';
import { selectors as enumSelectors, getEnumLabel } from 'ducks/enums';
import { actions as raProfileActions, selectors as raProfileSelectors } from 'ducks/ra-profiles';
import { actions as vaultProfileActions, selectors as vaultProfileSelectors } from 'ducks/vault-profiles';

import { PlatformEnum, Resource, type ResourceObjectDto } from 'types/openapi';
import { LockWidgetNameEnum } from 'types/user-interface';
import type { Availability } from 'utils/availability';

import ApprovalProfileAssociationsDialog from './ApprovalProfileAssociationsDialog';

type Props = Readonly<{
    approvalProfileUuid: string;
    requires?: Availability;
}>;

const ALL_VAULT_PROFILES_SEARCH = { pageNumber: 1, itemsPerPage: 1000, filters: [] };

const headers: TableHeader[] = [
    { id: 'name', content: 'Name' },
    { id: 'resource', content: 'Resource' },
    { id: 'action', content: 'Action' },
];

export default function ApprovalProfileAssociations({ approvalProfileUuid, requires }: Props) {
    const dispatch = useDispatch();
    const associations = useSelector(approvalProfileSelectors.approvalProfileAssociations);
    const isFetchingAssociations = useSelector(approvalProfileSelectors.isFetchingAssociations);
    const raProfiles = useSelector(raProfileSelectors.raProfiles);
    const vaultProfiles = useSelector(vaultProfileSelectors.vaultProfiles);
    const resourceEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.Resource));
    const [isAssociateDialogOpen, setIsAssociateDialogOpen] = useState(false);
    const [associationToRemove, setAssociationToRemove] = useState<ResourceObjectDto>();

    const profile = useSelector(authSelectors.profile);
    const mayListRaProfiles = !!profile?.permissions?.allowedListings?.includes(Resource.RaProfiles);
    const mayListVaultProfiles = !!profile?.permissions?.allowedListings?.includes(Resource.VaultProfiles);

    const getFreshData = useCallback(() => {
        dispatch(approvalProfileActions.getApprovalProfileAssociations({ uuid: approvalProfileUuid }));
        if (mayListRaProfiles) dispatch(raProfileActions.listRaProfiles());
        if (mayListVaultProfiles) dispatch(vaultProfileActions.listVaultProfiles(ALL_VAULT_PROFILES_SEARCH));
    }, [dispatch, approvalProfileUuid, mayListRaProfiles, mayListVaultProfiles]);

    useEffect(() => {
        getFreshData();
    }, [getFreshData]);

    useEffect(
        () => () => {
            dispatch(approvalProfileActions.clearApprovalProfileAssociations());
        },
        [dispatch],
    );

    const detailPath = useCallback(
        (association: ResourceObjectDto): string | undefined => {
            if (association.resource === Resource.RaProfiles) {
                const raProfile = raProfiles.find((profile) => profile.uuid === association.objectUuid);
                return raProfile
                    ? `/raprofiles/detail/${raProfile.authorityInstanceUuid || 'unknown'}/${association.objectUuid}`
                    : undefined;
            }
            if (association.resource === Resource.VaultProfiles) {
                const vaultUuid = vaultProfiles.find((profile) => profile.uuid === association.objectUuid)?.vaultInstance?.uuid;
                return vaultUuid ? `/vaultprofiles/detail/${vaultUuid}/${association.objectUuid}` : undefined;
            }
            return undefined;
        },
        [raProfiles, vaultProfiles],
    );

    const rows: TableDataRow[] = useMemo(
        () =>
            associations.map((association) => {
                const path = detailPath(association);
                return {
                    id: `${association.resource}-${association.objectUuid}`,
                    columns: [
                        path ? (
                            <Link key="name" to={path}>
                                {association.name}
                            </Link>
                        ) : (
                            association.name
                        ),
                        getEnumLabel(resourceEnum, association.resource),
                        <Button
                            key="action"
                            variant="transparent"
                            color="danger"
                            title="Remove"
                            requires={requires}
                            data-testid="remove-association-button"
                            onClick={() => setAssociationToRemove(association)}
                        >
                            <Trash2 size={16} />
                        </Button>,
                    ],
                };
            }),
        [associations, detailPath, resourceEnum, requires],
    );

    const onRemoveConfirmed = useCallback(() => {
        if (!associationToRemove) return;
        dispatch(
            approvalProfileActions.dissociateApprovalProfileFromResource({
                uuid: approvalProfileUuid,
                resource: associationToRemove.resource,
                associationObjectUuid: associationToRemove.objectUuid,
            }),
        );
        setAssociationToRemove(undefined);
    }, [associationToRemove, dispatch, approvalProfileUuid]);

    const widgetButtons: WidgetButtonProps[] = useMemo(
        () => [
            {
                icon: 'plus',
                disabled: false,
                requires,
                tooltip: 'Associate',
                onClick: () => setIsAssociateDialogOpen(true),
            },
        ],
        [requires],
    );

    return (
        <>
            <Widget
                title="Associations"
                busy={isFetchingAssociations}
                widgetButtons={widgetButtons}
                refreshAction={getFreshData}
                widgetLockName={LockWidgetNameEnum.ApprovalProfileAssociations}
                refreshThroughLock
            >
                <CustomTable headers={headers} data={rows} />
            </Widget>
            <ApprovalProfileAssociationsDialog
                isOpen={isAssociateDialogOpen}
                onClose={() => setIsAssociateDialogOpen(false)}
                approvalProfileUuid={approvalProfileUuid}
                associations={associations}
            />
            <Dialog
                isOpen={!!associationToRemove}
                caption="Remove Association"
                body={
                    <p>
                        You are about to remove the association of{' '}
                        {associationToRemove && getEnumLabel(resourceEnum, associationToRemove.resource)} <b>{associationToRemove?.name}</b>{' '}
                        from this approval profile. Its operations will no longer go through this approval process.
                    </p>
                }
                toggle={() => setAssociationToRemove(undefined)}
                icon="delete"
                buttons={[
                    { color: 'danger', onClick: onRemoveConfirmed, body: 'Remove' },
                    { color: 'secondary', variant: 'outline', onClick: () => setAssociationToRemove(undefined), body: 'Cancel' },
                ]}
            />
        </>
    );
}
