import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import PagedList from 'components/PagedList/PagedList';
import Dialog from 'components/Dialog';
import type { WidgetButtonProps } from 'components/WidgetButtons';
import Select from 'components/Select';
import { EnumColumnDescription } from 'components/EnumDescription';

import type { ApiClients } from '../../../../api';
import { actions, selectors } from 'ducks/secrets';
import { EntityType } from 'ducks/filters';
import { selectors as pagingSelectors } from 'ducks/paging';
import { selectors as enumSelectors, getEnumLabel } from 'ducks/enums';
import { actions as userActions, selectors as userSelectors } from 'ducks/users';
import { actions as groupActions, selectors as groupSelectors } from 'ducks/certificateGroups';
import { actions as vaultProfileActions, selectors as vaultProfileSelectors } from 'ducks/vault-profiles';

import type { SearchRequestModel } from 'types/certificate';
import { LockWidgetNameEnum } from 'types/user-interface';
import { PlatformEnum, Resource, ResourceAction, type SecretDto } from 'types/openapi';
import { buildSecretCellRegistry, SECRET_COLUMNS } from '../secretTableHelpers';

import SecretForm from '../form';
import { requireAll } from 'utils/availability';
import { useActionAvailability } from 'utils/useActionAvailability';
import { useListingAvailability } from 'utils/useListingAvailability';

export default function SecretsList() {
    const dispatch = useDispatch();
    const can = useActionAvailability(Resource.Secrets);
    const listing = useListingAvailability();
    const usersListing = listing(Resource.Users);
    const groupsListing = listing(Resource.Groups);
    const vaultProfilesListing = useMemo(() => listing(Resource.VaultProfiles, Resource.Vaults), [listing]);
    const mayListUsers = usersListing.available;
    const mayListGroups = groupsListing.available;
    const mayListVaultProfiles = vaultProfilesListing.available;

    const secrets = useSelector(selectors.secrets);
    const checkedRows = useSelector(pagingSelectors.checkedRows(EntityType.SECRET));

    const isFetchingList = useSelector(selectors.isFetchingList);
    const isDeleting = useSelector(selectors.isDeleting);
    const isUpdating = useSelector(selectors.isUpdating);

    const isBusy = isFetchingList || isDeleting || isUpdating;

    const secretTypeEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.SecretType));
    const secretStateEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.SecretState));

    const users = useSelector(userSelectors.users);
    const groups = useSelector(groupSelectors.certificateGroups);
    const vaultProfiles = useSelector(vaultProfileSelectors.vaultProfiles);

    const [isAddOpen, setIsAddOpen] = useState(false);
    const [isUpdateOwnerOpen, setIsUpdateOwnerOpen] = useState(false);
    const [isUpdateGroupsOpen, setIsUpdateGroupsOpen] = useState(false);
    const [isUpdateVaultProfileOpen, setIsUpdateVaultProfileOpen] = useState(false);
    const [isEnableSecretsOpen, setIsEnableSecretsOpen] = useState(false);
    const [isDisableSecretsOpen, setIsDisableSecretsOpen] = useState(false);

    const [ownerUuid, setOwnerUuid] = useState<string>('');
    const [selectedGroups, setSelectedGroups] = useState<{ value: string; label: string }[]>([]);
    const [selectedVaultProfileUuid, setSelectedVaultProfileUuid] = useState<string>('');

    useEffect(() => {
        if (mayListUsers) dispatch(userActions.list());
    }, [dispatch, mayListUsers]);

    useEffect(() => {
        if (mayListGroups) dispatch(groupActions.listGroups());
    }, [dispatch, mayListGroups]);

    useEffect(() => {
        if (mayListVaultProfiles) dispatch(vaultProfileActions.listVaultProfiles());
    }, [dispatch, mayListVaultProfiles]);

    const registry = useMemo(
        () => buildSecretCellRegistry({ secretTypeEnum, secretStateEnum, getEnumLabel, vaultProfiles }),
        [secretTypeEnum, secretStateEnum, vaultProfiles],
    );

    const headerInfo = useMemo(
        () => ({
            'property:SECRET_TYPE': <EnumColumnDescription platformEnum={PlatformEnum.SecretType} title="Type" />,
            'property:SECRET_STATE': <EnumColumnDescription platformEnum={PlatformEnum.SecretState} title="State" />,
        }),
        [],
    );

    const configurableColumns = useMemo(
        () => ({
            resource: Resource.Secrets,
            standardColumns: SECRET_COLUMNS,
            rows: secrets,
            getRowId: (secret: SecretDto) => secret.uuid,
            registry,
            headerInfo,
        }),
        [secrets, registry, headerInfo],
    );

    const onListCallback = useCallback((filters: SearchRequestModel) => dispatch(actions.listSecrets(filters)), [dispatch]);

    const handleEnableSecrets = useCallback(() => {
        checkedRows.forEach((uuid) => dispatch(actions.enableSecret({ uuid: String(uuid) })));
        setIsEnableSecretsOpen(false);
    }, [dispatch, checkedRows]);

    const handleDisableSecrets = useCallback(() => {
        checkedRows.forEach((uuid) => dispatch(actions.disableSecret({ uuid: String(uuid) })));
        setIsDisableSecretsOpen(false);
    }, [dispatch, checkedRows]);

    const buttons: WidgetButtonProps[] = useMemo(
        () => [
            {
                icon: 'plus',
                disabled: false,
                tooltip: 'Create Secret',
                requires: requireAll(can(ResourceAction.Create), vaultProfilesListing),
                onClick: () => setIsAddOpen(true),
            },
            {
                icon: 'check',
                disabled: checkedRows.length === 0,
                tooltip: 'Enable selected Secrets',
                requires: can(ResourceAction.Enable),
                onClick: () => setIsEnableSecretsOpen(true),
            },
            {
                icon: 'times',
                disabled: checkedRows.length === 0,
                tooltip: 'Disable selected Secrets',
                requires: can(ResourceAction.Enable),
                onClick: () => setIsDisableSecretsOpen(true),
            },
            {
                icon: 'user-check',
                disabled: checkedRows.length === 0,
                tooltip: 'Override Owner',
                requires: can(ResourceAction.Update),
                onClick: () => setIsUpdateOwnerOpen(true),
            },
            {
                icon: 'group',
                disabled: checkedRows.length === 0,
                tooltip: 'Override Groups',
                requires: can(ResourceAction.Update),
                onClick: () => setIsUpdateGroupsOpen(true),
            },
            {
                icon: 'shield-check',
                disabled: checkedRows.length === 0,
                tooltip: 'Override Source Vault Profile',
                requires: requireAll(can(ResourceAction.Update), vaultProfilesListing),
                onClick: () => setIsUpdateVaultProfileOpen(true),
            },
        ],
        [checkedRows, setIsUpdateGroupsOpen, setIsUpdateOwnerOpen, setIsUpdateVaultProfileOpen, can, vaultProfilesListing],
    );

    const userOptions = useMemo(
        () =>
            users.map((user) => ({
                value: user.uuid,
                label: user.username,
            })),
        [users],
    );

    const groupOptions = useMemo(
        () =>
            groups.map((group) => ({
                value: group.uuid,
                label: group.name,
            })),
        [groups],
    );

    const vaultProfileOptions = useMemo(
        () =>
            vaultProfiles
                .filter((profile) => profile.enabled)
                .map((profile) => ({
                    value: profile.uuid,
                    label: profile.name,
                })),
        [vaultProfiles],
    );

    const handleDeleteSecrets = useCallback(
        (uuids: (string | number)[]) => {
            uuids.forEach((uuid) => dispatch(actions.deleteSecret({ uuid: String(uuid) })));
        },
        [dispatch],
    );

    const handleUpdateOwner = useCallback(() => {
        if (!ownerUuid) return;
        checkedRows.forEach((uuid) => dispatch(actions.updateSecretObjects({ uuid: String(uuid), update: { ownerUuid } })));
        setIsUpdateOwnerOpen(false);
        setOwnerUuid('');
    }, [dispatch, checkedRows, ownerUuid]);

    const handleRemoveOwner = useCallback(() => {
        checkedRows.forEach((uuid) => dispatch(actions.updateSecretObjects({ uuid: String(uuid), update: { ownerUuid: '' } })));
        setIsUpdateOwnerOpen(false);
        setOwnerUuid('');
    }, [dispatch, checkedRows]);

    const handleUpdateGroups = useCallback(() => {
        const groupUuids = selectedGroups.map((g) => g.value);
        checkedRows.forEach((uuid) => dispatch(actions.updateSecretObjects({ uuid: String(uuid), update: { groupUuids } })));
        setIsUpdateGroupsOpen(false);
        setSelectedGroups([]);
    }, [dispatch, checkedRows, selectedGroups]);

    const handleClearGroups = useCallback(() => {
        checkedRows.forEach((uuid) => dispatch(actions.updateSecretObjects({ uuid: String(uuid), update: { groupUuids: [] } })));
        setIsUpdateGroupsOpen(false);
        setSelectedGroups([]);
    }, [dispatch, checkedRows]);

    const handleUpdateVaultProfile = useCallback(() => {
        if (!selectedVaultProfileUuid) return;
        checkedRows.forEach((uuid) =>
            dispatch(
                actions.updateSecretObjects({
                    uuid: String(uuid),
                    update: { sourceVaultProfileUuid: selectedVaultProfileUuid },
                }),
            ),
        );
        setIsUpdateVaultProfileOpen(false);
        setSelectedVaultProfileUuid('');
    }, [dispatch, checkedRows, selectedVaultProfileUuid]);

    return (
        <>
            <PagedList
                entity={EntityType.SECRET}
                onListCallback={onListCallback}
                deleteRequires={can(ResourceAction.Delete)}
                onDeleteCallback={handleDeleteSecrets}
                configurableColumns={configurableColumns}
                isBusy={isBusy}
                title="List of Secrets"
                entityNameSingular="Secret"
                entityNamePlural="Secrets"
                filterTitle="Secrets Inventory Filter"
                pageWidgetLockName={LockWidgetNameEnum.ListOfSecrets}
                getAvailableFiltersApi={useCallback((apiClients: ApiClients) => apiClients.secrets.getSecretSearchableFields(), [])}
                additionalButtons={buttons}
                addHidden
            />

            <Dialog
                isOpen={isAddOpen}
                caption="Create Secret"
                size="xl"
                toggle={() => setIsAddOpen(false)}
                body={<SecretForm onCancel={() => setIsAddOpen(false)} onSuccess={() => setIsAddOpen(false)} />}
            />

            <Dialog
                isOpen={isUpdateOwnerOpen}
                caption="Override Secret Owner"
                body={
                    <Select
                        id="secret-owner"
                        label="Owner"
                        placeholder="Select owner"
                        options={userOptions}
                        value={ownerUuid || ''}
                        onChange={(value) => setOwnerUuid(value as string)}
                        isDisabled={!mayListUsers}
                    />
                }
                toggle={() => setIsUpdateOwnerOpen(false)}
                size="md"
                buttons={[
                    {
                        key: 'cancel',
                        color: 'secondary',
                        variant: 'outline',
                        body: 'Cancel',
                        onClick: () => setIsUpdateOwnerOpen(false),
                    },
                    {
                        key: 'remove',
                        color: 'danger',
                        body: 'Remove',
                        onClick: handleRemoveOwner,
                    },
                    {
                        key: 'update',
                        color: 'primary',
                        body: 'Update',
                        disabled: !ownerUuid,
                        requires: usersListing,
                        onClick: handleUpdateOwner,
                    },
                ]}
            />

            <Dialog
                isOpen={isEnableSecretsOpen}
                caption={`Enable ${checkedRows.length === 1 ? 'Secret' : 'Secrets'}`}
                icon="check"
                body={`You are about to enable the selected ${checkedRows.length === 1 ? 'Secret' : 'Secrets'}. Is this what you want to do?`}
                toggle={() => setIsEnableSecretsOpen(false)}
                size="md"
                buttons={[
                    { color: 'secondary', variant: 'outline', onClick: () => setIsEnableSecretsOpen(false), body: 'Cancel' },
                    { color: 'primary', onClick: handleEnableSecrets, body: 'Enable' },
                ]}
            />

            <Dialog
                isOpen={isDisableSecretsOpen}
                caption={`Disable ${checkedRows.length === 1 ? 'Secret' : 'Secrets'}`}
                icon="warning"
                body={`You are about to disable the selected ${checkedRows.length === 1 ? 'Secret' : 'Secrets'}. Is this what you want to do?`}
                toggle={() => setIsDisableSecretsOpen(false)}
                size="md"
                buttons={[
                    { color: 'secondary', variant: 'outline', onClick: () => setIsDisableSecretsOpen(false), body: 'Cancel' },
                    { color: 'danger', onClick: handleDisableSecrets, body: 'Disable' },
                ]}
            />

            <Dialog
                isOpen={isUpdateGroupsOpen}
                caption="Override Secret Groups"
                body={
                    <Select
                        id="secret-groups-update"
                        label="Groups"
                        placeholder="Select groups"
                        options={groupOptions}
                        value={selectedGroups}
                        onChange={(value) => setSelectedGroups((value as { value: string; label: string }[]) || [])}
                        isMulti
                        isDisabled={!mayListGroups}
                    />
                }
                toggle={() => setIsUpdateGroupsOpen(false)}
                size="md"
                buttons={[
                    {
                        key: 'cancel',
                        color: 'secondary',
                        variant: 'outline',
                        body: 'Cancel',
                        onClick: () => setIsUpdateGroupsOpen(false),
                    },
                    {
                        key: 'clear',
                        color: 'danger',
                        body: 'Clear',
                        onClick: handleClearGroups,
                    },
                    {
                        key: 'update',
                        color: 'primary',
                        body: 'Update',
                        disabled: selectedGroups.length === 0,
                        requires: groupsListing,
                        onClick: handleUpdateGroups,
                    },
                ]}
            />

            <Dialog
                isOpen={isUpdateVaultProfileOpen}
                caption="Override Source Vault Profile"
                body={
                    <Select
                        id="secret-vault-profile"
                        label="Source Vault Profile"
                        placeholder="Select vault profile"
                        options={vaultProfileOptions}
                        value={selectedVaultProfileUuid || ''}
                        onChange={(value) => setSelectedVaultProfileUuid(value as string)}
                    />
                }
                toggle={() => setIsUpdateVaultProfileOpen(false)}
                size="md"
                buttons={[
                    {
                        key: 'cancel',
                        color: 'secondary',
                        variant: 'outline',
                        body: 'Cancel',
                        onClick: () => setIsUpdateVaultProfileOpen(false),
                    },
                    {
                        key: 'update',
                        color: 'primary',
                        body: 'Update',
                        disabled: !selectedVaultProfileUuid,
                        onClick: handleUpdateVaultProfile,
                    },
                ]}
            />
        </>
    );
}
