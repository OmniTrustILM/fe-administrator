import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router';

import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import Dialog from 'components/Dialog';
import Select from 'components/Select';
import Widget from 'components/Widget';
import type { WidgetButtonProps } from 'components/WidgetButtons';
import { actions, selectors } from 'ducks/proxies';
import { LockWidgetNameEnum } from 'types/user-interface';
import { type ProxyStatus, Resource, ResourceAction } from 'types/openapi';
import { dateFormatter } from 'utils/dateUtil';
import { PROXY_STATUS_OPTIONS } from 'utils/proxy';
import { useRunOnSuccessfulFinish } from 'utils/common-hooks';
import { ProxyStatusBadge } from '../ProxyStatusBadge';
import { ProxyForm } from '../form/ProxyForm';
import { useActionAvailability } from 'utils/useActionAvailability';

export const ProxiesList = () => {
    const dispatch = useDispatch();
    const can = useActionAvailability(Resource.Proxies);

    const checkedRows = useSelector(selectors.checkedRows);
    const proxies = useSelector(selectors.proxies);

    const isFetching = useSelector(selectors.isFetchingList);
    const isDeleting = useSelector(selectors.isDeleting);
    const isBulkDeleting = useSelector(selectors.isBulkDeleting);
    const isCreating = useSelector(selectors.isCreating);
    const createProxySucceeded = useSelector(selectors.createProxySucceeded);
    const isBusy = isFetching || isDeleting || isBulkDeleting;

    const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
    const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
    const [filterStatus, setFilterStatus] = useState<ProxyStatus | undefined>(undefined);

    const getFreshData = useCallback(() => {
        dispatch(actions.clearDeleteErrorMessages());
        dispatch(actions.listProxies({ status: filterStatus }));
    }, [dispatch, filterStatus]);

    useEffect(() => {
        getFreshData();
    }, [getFreshData]);

    useRunOnSuccessfulFinish(isCreating, createProxySucceeded, () => {
        setIsAddModalOpen(false);
        getFreshData();
    });

    const handleOpenAddModal = useCallback(() => {
        setIsAddModalOpen(true);
    }, []);

    const handleCloseAddModal = useCallback(() => {
        setIsAddModalOpen(false);
    }, []);

    const setCheckedRows = useCallback(
        (rows: (string | number)[]) => {
            dispatch(actions.setCheckedRows({ checkedRows: rows as string[] }));
        },
        [dispatch],
    );

    const onDeleteConfirmed = useCallback(() => {
        setConfirmDelete(false);
        dispatch(actions.clearDeleteErrorMessages());
        dispatch(actions.bulkDeleteProxies({ uuids: checkedRows }));
    }, [dispatch, checkedRows]);

    const buttons: WidgetButtonProps[] = useMemo(
        () => [
            {
                key: 'filter',
                icon: 'search',
                disabled: false,
                tooltip: 'Filter by Status',
                onClick: () => {},
                custom: (
                    <Select
                        placeholder="Filter by Status"
                        minWidth={200}
                        id="proxyStatus"
                        options={PROXY_STATUS_OPTIONS}
                        value={filterStatus ?? ''}
                        onChange={(value) => {
                            const normalized = value === '' || value === undefined ? undefined : (value as ProxyStatus);
                            setFilterStatus(normalized);
                        }}
                        isClearable
                    />
                ),
            },
            {
                key: 'create',
                icon: 'plus',
                disabled: false,
                tooltip: 'Create',
                requires: can(ResourceAction.Create),
                onClick: handleOpenAddModal,
            },
            {
                key: 'delete',
                icon: 'trash',
                disabled: checkedRows.length === 0,
                tooltip: 'Delete',
                onClick: () => {
                    setConfirmDelete(true);
                },
            },
        ],
        [checkedRows, filterStatus, handleOpenAddModal, can],
    );

    const proxiesRowHeaders: TableHeader[] = useMemo(
        () => [
            {
                content: 'Name',
                sortable: true,
                sort: 'asc',
                id: 'proxyName',
                width: '30%',
            },
            {
                content: 'Description',
                sortable: true,
                id: 'proxyDescription',
                width: '30%',
            },
            {
                content: 'Status',
                sortable: true,
                id: 'proxyStatus',
                width: '20%',
            },
            {
                content: 'Last Activity',
                sortable: true,
                id: 'proxyLastActivity',
                width: '20%',
            },
        ],
        [],
    );

    const proxiesList: TableDataRow[] = useMemo(
        () =>
            proxies.map((proxy) => ({
                id: proxy.uuid,
                columns: [
                    <span style={{ whiteSpace: 'nowrap' }} key="name">
                        <Link to={`./detail/${proxy.uuid}`}>{proxy.name}</Link>
                    </span>,
                    <span style={{ whiteSpace: 'nowrap' }} key="description">
                        {proxy.description || '-'}
                    </span>,
                    <ProxyStatusBadge status={proxy.status} key="status" />,
                    <span style={{ whiteSpace: 'nowrap' }} key="lastActivity">
                        {proxy.lastActivity ? dateFormatter(new Date(proxy.lastActivity)) : '-'}
                    </span>,
                ],
            })),
        [proxies],
    );

    return (
        <div>
            <Widget
                dataTestId="proxies-list-widget"
                title="Proxies"
                busy={isBusy}
                widgetLockName={LockWidgetNameEnum.ProxyStore}
                refreshAction={getFreshData}
                widgetButtons={buttons}
                titleSize="large"
            >
                <CustomTable
                    headers={proxiesRowHeaders}
                    data={proxiesList}
                    onCheckedRowsChanged={setCheckedRows}
                    hasCheckboxes={true}
                    hasPagination={true}
                />
            </Widget>

            <Dialog
                caption={`Delete ${checkedRows.length > 1 ? 'Proxies' : 'a Proxy'}`}
                icon="delete"
                toggle={() => setConfirmDelete(false)}
                isOpen={confirmDelete}
                body={`You are about to delete ${checkedRows.length > 1 ? 'Proxies' : 'a Proxy'}. Is this what you want to do?`}
                buttons={[
                    { color: 'secondary', variant: 'outline', onClick: () => setConfirmDelete(false), body: 'Cancel' },
                    { color: 'danger', onClick: onDeleteConfirmed, body: 'Delete' },
                ]}
            />

            <Dialog
                isOpen={isAddModalOpen}
                toggle={handleCloseAddModal}
                caption="Create Proxy"
                size="xl"
                body={<ProxyForm onCancel={handleCloseAddModal} onSuccess={handleCloseAddModal} />}
                noBorder
            />
        </div>
    );
};
