import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useRunOnSuccessfulFinish } from 'utils/common-hooks';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router';

import { actions, selectors } from 'ducks/users';
import { selectors as authSelectors } from 'ducks/auth';

import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import Dialog from 'components/Dialog';
import StatusBadge from 'components/StatusBadge';
import Widget from 'components/Widget';
import type { WidgetButtonProps } from 'components/WidgetButtons';
import UserForm from '../form';
import { LockWidgetNameEnum } from 'types/user-interface';
import Badge from 'components/Badge';
import { Resource, ResourceAction } from 'types/openapi';
import { useActionAvailability } from 'utils/useActionAvailability';

export default function UsersList() {
    const dispatch = useDispatch();
    const can = useActionAvailability(Resource.Users);

    const checkedRows = useSelector(selectors.usersListCheckedRows);
    const users = useSelector(selectors.users);
    const profile = useSelector(authSelectors.profile);

    const isFetching = useSelector(selectors.isFetchingList);
    const isDeleting = useSelector(selectors.isDeleting);
    const isUpdating = useSelector(selectors.isUpdating);
    const isEnabling = useSelector(selectors.isEnabling);
    const isDisabling = useSelector(selectors.isDisabling);
    const isCreating = useSelector(selectors.isCreating);
    const createUserSucceeded = useSelector(selectors.createUserSucceeded);
    const updateUserSucceeded = useSelector(selectors.updateUserSucceeded);

    const isBusy = isFetching || isDeleting || isUpdating || isEnabling || isDisabling;

    const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
    const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
    const [editingUserId, setEditingUserId] = useState<string | undefined>(undefined);

    const getFreshData = useCallback(() => {
        dispatch(actions.resetState());
        dispatch(actions.setUserListCheckedRows({ checkedRows: [] }));
        dispatch(actions.list());
    }, [dispatch]);

    useEffect(() => {
        getFreshData();
    }, [getFreshData]);

    useRunOnSuccessfulFinish(isCreating, createUserSucceeded, () => {
        setIsAddModalOpen(false);
        getFreshData();
    });
    useRunOnSuccessfulFinish(isUpdating, updateUserSucceeded, () => {
        setEditingUserId(undefined);
        getFreshData();
    });

    const handleOpenAddModal = useCallback(() => {
        setIsAddModalOpen(true);
    }, []);

    const handleCloseAddModal = useCallback(() => {
        setIsAddModalOpen(false);
        setEditingUserId(undefined);
    }, []);

    const onEnableClick = useCallback(() => {
        checkedRows.forEach((uuid) => dispatch(actions.enable({ uuid })));
    }, [checkedRows, dispatch]);

    const onDisableClick = useCallback(() => {
        checkedRows.forEach((uuid) => dispatch(actions.disable({ uuid })));
    }, [checkedRows, dispatch]);

    const onDeleteConfirmed = useCallback(() => {
        setConfirmDelete(false);

        dispatch(actions.bulkDeleteUsers({ uuids: checkedRows }));
    }, [checkedRows, dispatch]);

    const setCheckedRows = useCallback(
        (rows: (string | number)[]) => {
            dispatch(actions.setUserListCheckedRows({ checkedRows: rows as string[] }));
        },
        [dispatch],
    );

    const isSystemUserSelected = useMemo(() => {
        return checkedRows.some((uuid) => {
            const user = users.find((user) => user.uuid === uuid);
            return user?.systemUser;
        });
    }, [checkedRows, users]);

    const isCurrentUserSelected = useMemo(() => {
        return checkedRows.includes(profile?.uuid ?? '');
    }, [checkedRows, profile]);

    const canEnable: boolean = useMemo(() => {
        if (checkedRows.length === 0) return false;
        if (isCurrentUserSelected) return false;
        if (checkedRows.length > 1) return true;
        const user = users.find((user) => user.uuid === checkedRows[0]);
        if (user && !user.enabled) return true;
        return false;
    }, [checkedRows, users, isCurrentUserSelected]);

    const canDisable: boolean = useMemo(() => {
        if (isCurrentUserSelected) return false;
        if (checkedRows.length > 1) return true;
        const user = users.find((user) => user.uuid === checkedRows[0]);
        return user?.enabled ?? false;
    }, [checkedRows, users, isCurrentUserSelected]);

    const isRestricted = isSystemUserSelected || isCurrentUserSelected;
    const buttons: WidgetButtonProps[] = useMemo(
        () => [
            {
                icon: 'plus',
                disabled: isBusy,
                tooltip: 'Create',
                requires: can(ResourceAction.Create),
                onClick: handleOpenAddModal,
            },
            {
                icon: 'trash',
                disabled: checkedRows.length === 0 || isRestricted || isBusy,
                tooltip: 'Delete',
                disabledTooltip: isCurrentUserSelected ? 'You cannot delete your own account' : undefined,
                onClick: () => setConfirmDelete(true),
            },
            {
                icon: 'check',
                disabled: isRestricted || !canEnable || isBusy,
                tooltip: 'Enable',
                disabledTooltip: isCurrentUserSelected ? 'You cannot enable your own account' : undefined,
                onClick: onEnableClick,
            },
            {
                icon: 'times',
                disabled: isRestricted || !canDisable || isBusy,
                tooltip: 'Disable',
                disabledTooltip: isCurrentUserSelected ? 'You cannot disable your own account' : undefined,
                onClick: onDisableClick,
            },
        ],
        [
            isBusy,
            checkedRows.length,
            isRestricted,
            isCurrentUserSelected,
            canEnable,
            canDisable,
            handleOpenAddModal,
            onEnableClick,
            onDisableClick,
            setConfirmDelete,
            can,
        ],
    );

    const userTableHeader: TableHeader[] = useMemo(
        () => [
            {
                id: 'username',
                content: 'Username',
                sortable: true,
                sort: 'asc',
                width: '10%',
            },
            {
                id: 'group',
                content: 'Group',
                sortable: true,
            },
            {
                id: 'description',
                content: 'Description',
                sortable: true,
                width: '5%',
            },
            {
                id: 'firstName',
                content: 'First name',
                sortable: true,
                width: '5%',
            },
            {
                id: 'lastName',
                content: 'Last name',
                sortable: true,
                width: '5%',
            },
            {
                id: 'email',
                content: 'Email',
                sortable: true,
            },
            {
                id: 'systemUser',
                content: 'System user',
                align: 'center',
                sortable: true,
                width: '7%',
            },
            {
                id: 'userStatus',
                content: 'Status',
                align: 'center',
                sortable: true,
                width: '7%',
            },
        ],
        [],
    );

    const userTableData: TableDataRow[] = useMemo(
        () =>
            users.map((user) => ({
                id: user.uuid,

                columns: [
                    <span key="username" style={{ whiteSpace: 'nowrap' }}>
                        <Link to={`./detail/${user.uuid}`}>{user.username}</Link>
                    </span>,

                    <Fragment key="groups">
                        {user?.groups?.length
                            ? user?.groups.map((group, i) => (
                                  <Fragment key={group.uuid}>
                                      <Link to={`../../groups/detail/${group.uuid}`}>{group.name}</Link>
                                      {user?.groups?.length && i !== user.groups.length - 1 ? `, ` : ``}
                                  </Fragment>
                              ))
                            : 'Unassigned'}
                    </Fragment>,

                    <span key="description" style={{ whiteSpace: 'nowrap' }}>
                        {user.description || ''}
                    </span>,

                    <span key="firstName" style={{ whiteSpace: 'nowrap' }}>
                        {user.firstName || ''}
                    </span>,

                    <span key="lastName" style={{ whiteSpace: 'nowrap' }}>
                        {user.lastName || ''}
                    </span>,

                    <span key="email" style={{ whiteSpace: 'nowrap' }}>
                        {user.email || ''}
                    </span>,

                    <Badge key="sysUser" color={user.systemUser ? 'danger' : 'success'}>
                        {user.systemUser ? 'Yes' : 'No'}
                    </Badge>,

                    <StatusBadge key="enabled" enabled={user.enabled} />,
                ],
            })),
        [users],
    );

    return (
        <div>
            <Widget
                title="List of Users"
                busy={isBusy && (!isFetching || users.length > 0)}
                disableRefresh={isBusy}
                enableBusyOverlay
                widgetLockName={LockWidgetNameEnum.ListOfUsers}
                widgetButtons={buttons}
                titleSize="large"
                refreshAction={getFreshData}
            >
                <CustomTable
                    headers={userTableHeader}
                    data={userTableData}
                    onCheckedRowsChanged={setCheckedRows}
                    canSearch={true}
                    hasCheckboxes={true}
                    hasPagination={true}
                    disableSearchControls={isBusy}
                    disableSelectionControls={isBusy}
                    disablePaginationControls={isBusy}
                    isLoading={isFetching && users.length === 0}
                />
            </Widget>

            <Dialog
                isOpen={confirmDelete}
                caption={`Delete ${checkedRows.length > 1 ? 'Users' : 'a User'}`}
                body={`You are about to delete ${checkedRows.length > 1 ? 'Users' : 'a User'}. Is this what you want to do?`}
                toggle={() => setConfirmDelete(false)}
                icon="delete"
                buttons={[
                    { color: 'secondary', variant: 'outline', onClick: () => setConfirmDelete(false), body: 'Cancel' },
                    { color: 'danger', onClick: onDeleteConfirmed, body: 'Delete' },
                ]}
            />

            <Dialog
                isOpen={isAddModalOpen || Boolean(editingUserId)}
                toggle={handleCloseAddModal}
                caption={editingUserId ? 'Edit User' : 'Create User'}
                size="xl"
                body={<UserForm userId={editingUserId} onCancel={handleCloseAddModal} />}
            />
        </div>
    );
}
