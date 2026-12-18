import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useSearchParams } from 'react-router';

import Badge from 'components/Badge';
import Breadcrumb from 'components/Breadcrumb';
import Button from 'components/Button';
import Callout from 'components/Callout';
import Container from 'components/Container';
import type { TableDataRow, TableHeader } from 'components/CustomTable';
import Dialog from 'components/Dialog';
import PagedList from 'components/PagedList/PagedList';
import type { WidgetButtonProps } from 'components/WidgetButtons';
import { EntityType } from 'ducks/filters';
import { selectors as pagingSelectors } from 'ducks/paging';
import { actions, selectors } from 'ducks/trusted-certificates';
import type { ApiClients } from 'src/api';
import type { SearchRequestModel } from 'types/certificate';
import {
    Resource,
    ResourceAction,
    TrustedCertificateApplyState,
    TrustedCertificatePlatformSource,
    TrustedCertificatePlatformState,
} from 'types/openapi';
import type { TrustedCertificateModel, TrustedCertificatePlatformModel } from 'types/trusted-certificates';
import { LockWidgetNameEnum } from 'types/user-interface';
import { dateFormatter, formatTimeAgo } from 'utils/dateUtil';
import { expiryBadge, formatTrustedCertificateValue } from 'utils/trusted-certificate';
import { useActionAvailability } from 'utils/useActionAvailability';

import { DEPLOYMENT_PLATFORM_CHANGE_HINT, DEPLOYMENT_PLATFORM_HINT, hasPlatformPurpose } from '../deploymentTrust';
import LastPlatformDeployment from '../LastPlatformDeployment';
import PlatformStateCell from '../PlatformStateCell';
import PurposeChips from '../PurposeChips';
import SerialNumberCell from '../SerialNumberCell';
import TrustedCertificateAddDialog from '../TrustedCertificateAddDialog';
import TrustedCertificateUpdateDialog from '../TrustedCertificateUpdateDialog';

const ADD_QUERY = 'add';
const SUBJECT_MAX_WIDTH = 300;
const ISSUER_MAX_WIDTH = 220;

// The fields Core orders the list by; it refuses any other.
const SORT_FIELDS: Readonly<Record<string, string>> = {
    subject: 'TRUSTED_CERTIFICATE_SUBJECT_DN',
    issuer: 'TRUSTED_CERTIFICATE_ISSUER_DN',
    serialNumber: 'TRUSTED_CERTIFICATE_SERIAL_NUMBER',
    notAfter: 'TRUSTED_CERTIFICATE_EXPIRES',
};

const listSearchableFields = (apiClients: ApiClients) => apiClients.trustedCertificates.listTrustedCertificateSearchableFieldsV2();

// Under a second old there is no relative time to give, and a check is often that fresh when the page renders.
const sinceNow = (timestamp: string) => formatTimeAgo(timestamp) ?? 'just now';

/** The banner the sync of the deployment configuration calls for, if any. */
function deploymentSyncBanner(platform: TrustedCertificatePlatformModel | undefined): string | undefined {
    const sync = platform?.source === TrustedCertificatePlatformSource.Deployment ? platform.sync : undefined;
    if (!sync) return undefined;
    if (sync.lastError) return "Syncing the deployment's trusted certificates failed at the last start.";
    if (!sync.initialImportDone) return "The deployment's trusted certificates are not synced yet.";
    return undefined;
}

/** The banner the platform's sync health calls for, if any. The recovery step is for users who see the Re-apply and Retry links. */
function platformBanner(
    platform: TrustedCertificatePlatformModel | undefined,
    rows: TrustedCertificateModel[],
    canUpdate: boolean,
): string | undefined {
    const sync = platform?.managed ? platform.sync : undefined;
    if (!sync) return undefined;
    if (!sync.initialImportDone) {
        return 'Platform trust not loaded yet. Certificates the platform trusts appear after the first successful check; validation trust works as usual.';
    }
    // Core leaves lastError absent when the platform answers without states, so that case never reads as an outage.
    if (sync.lastError) {
        const since = sync.lastSuccessfulCheckAt
            ? ` since ${dateFormatter(sync.lastSuccessfulCheckAt)} (${sinceNow(sync.lastSuccessfulCheckAt)})`
            : '';
        const outage = `Platform unreachable${since}. Most rows show Unknown until Core's next successful check, which runs every hour`;
        if (!canUpdate) return `${outage}.`;
        return `${outage} and before each Re-apply or Retry. Nothing is resent on its own; once the platform answers, use Re-apply or Retry where a row offers it.`;
    }
    if (rows.some((row) => row.platformState === TrustedCertificatePlatformState.Unknown)) {
        return 'The platform does not report the state of trusted certificates yet.';
    }
    return undefined;
}

/** The line under the list: when the platform state was checked, or where platform trust comes from instead. */
function footerNote(checkedAt: string | undefined, source: TrustedCertificatePlatformSource | undefined): string | undefined {
    if (checkedAt) return `Platform state checked ${sinceNow(checkedAt)}.`;
    if (source === TrustedCertificatePlatformSource.Deployment) {
        return `Platform trust comes from the deployment configuration and cannot be changed here. ${DEPLOYMENT_PLATFORM_CHANGE_HINT}`;
    }
    return undefined;
}

export const TrustedCertificatesList = () => {
    const dispatch = useDispatch();
    const can = useActionAvailability(Resource.TrustedCertificates);
    const [searchParams, setSearchParams] = useSearchParams();

    const trustedCertificates = useSelector(selectors.trustedCertificates);
    const platform = useSelector(selectors.platform);
    const platformUnavailable = useSelector(selectors.platformUnavailable);
    const checkedRows = useSelector(pagingSelectors.checkedRows(EntityType.TRUSTED_CERTIFICATE));
    const lastResult = useSelector(selectors.lastResult);
    const refreshToken = useSelector(selectors.listRefreshToken);
    const backgroundRefreshToken = useSelector(selectors.listBackgroundRefreshToken);
    const isAdding = useSelector(selectors.isAdding);
    const isUpdating = useSelector(selectors.isUpdating);
    const isRemoving = useSelector(selectors.isRemoving);
    const isApplying = useSelector(selectors.isApplying);
    // Every dialog reads the one shared result, so none opens while another operation's result is still due.
    const isBusy = isAdding || isUpdating || isRemoving || isApplying;

    const managed = platform?.managed ?? false;
    // A failed platform read leaves it unknown whether platform trust is managed here, so the page claims nothing about it.
    const platformUnknown = platformUnavailable && !platform;
    const source = platform?.source;
    // The deployment configuration sets the platform purpose of every row, so it is read-only here.
    const platformFromDeployment = source === TrustedCertificatePlatformSource.Deployment;
    const canCreate = can(ResourceAction.Create);
    const canUpdate = can(ResourceAction.Update);
    const canDelete = can(ResourceAction.Delete);

    const [isAddOpen, setAddOpen] = useState(false);
    const [isUpdateOpen, setUpdateOpen] = useState(false);
    const [isRemoveOpen, setRemoveOpen] = useState(false);

    // The certificate detail's "Trust…" link opens the Add dialog here with its certificate ticked.
    const addFromQuery = searchParams.get(ADD_QUERY) ?? undefined;
    const showAdd = isAddOpen || (!!addFromQuery && canCreate.available);

    // The list asks for its own pages; each answer is followed by a fresh platform read. Read once here as well, so the
    // platform state column is known as the first page arrives.
    useEffect(() => {
        dispatch(actions.resetState());
        dispatch(actions.getPlatformTrust());
    }, [dispatch]);

    const onListCallback = useCallback((request: SearchRequestModel) => dispatch(actions.listTrustedCertificates(request)), [dispatch]);

    const closeAdd = useCallback(() => {
        setAddOpen(false);
        if (addFromQuery) {
            setSearchParams(
                (params) => {
                    params.delete(ADD_QUERY);
                    return params;
                },
                { replace: true },
            );
        }
    }, [addFromQuery, setSearchParams]);

    const selectedRows = useMemo(
        () => trustedCertificates.filter((row) => checkedRows.includes(row.uuid)),
        [trustedCertificates, checkedRows],
    );
    // Remove cannot end platform trust the deployment sets, so those rows are listed as kept and left out of the request.
    const keptByDeployment = useMemo(
        () => (platformFromDeployment ? selectedRows.filter(hasPlatformPurpose) : []),
        [platformFromDeployment, selectedRows],
    );
    const removableRows = useMemo(() => selectedRows.filter((row) => !keptByDeployment.includes(row)), [selectedRows, keptByDeployment]);
    const nothingRemovable = selectedRows.length > 0 && removableRows.length === 0;

    const headers: TableHeader[] = useMemo(
        () => [
            // Cells do not wrap, so a long DN is cut short with its full value on hover, leaving room for the other columns.
            { id: 'subject', content: 'Subject DN', sortable: true, sort: 'asc', maxWidth: SUBJECT_MAX_WIDTH },
            { id: 'issuer', content: 'Issuer DN', sortable: true, maxWidth: ISSUER_MAX_WIDTH },
            { id: 'serialNumber', content: 'Serial number', sortable: true },
            // Core's table holds the purposes, so they are known even when the platform read fails.
            { id: 'purposes', content: 'Trusted for' },
            { id: 'notAfter', content: 'Expires', sortable: true },
            { id: 'status', content: 'Status' },
            ...(managed ? [{ id: 'platformState', content: 'Platform state' }] : []),
        ],
        [managed],
    );

    const data: TableDataRow[] = useMemo(
        () =>
            trustedCertificates.map((row) => {
                const expiry = expiryBadge(row.notAfter ? new Date(row.notAfter) : undefined, row.expiring);
                return {
                    id: row.uuid,
                    columns: [
                        <Link
                            key="subject"
                            to={`/certificates/detail/${row.certificateUuid}`}
                            title={row.subject}
                            data-testid={`trusted-certificates-subject-${row.uuid}`}
                        >
                            {formatTrustedCertificateValue(row.subject, true)}
                        </Link>,
                        <span key="issuer" title={row.issuer} data-testid={`trusted-certificates-issuer-${row.uuid}`}>
                            {formatTrustedCertificateValue(row.issuer)}
                        </span>,
                        <SerialNumberCell key="serial" id={row.uuid} serialNumber={row.serialNumber} />,
                        <PurposeChips
                            key="purposes"
                            purposes={row.purposes}
                            platformFromDeployment={platformFromDeployment}
                            rowId={row.uuid}
                        />,
                        row.notAfter ? dateFormatter(row.notAfter) : '-',
                        <span key="status" className="inline-flex flex-wrap gap-1" data-testid={`trusted-certificates-status-${row.uuid}`}>
                            {row.archived && (
                                <Badge color="gray" size="small" dataTestId={`trusted-certificates-archived-${row.uuid}`}>
                                    Archived
                                </Badge>
                            )}
                            {expiry && (
                                <Badge color={expiry.color} size="small" dataTestId={`trusted-certificates-expiry-${row.uuid}`}>
                                    {expiry.label}
                                </Badge>
                            )}
                        </span>,
                        ...(managed ? [<PlatformStateCell key="state" row={row} canUpdate={canUpdate.available} />] : []),
                    ],
                };
            }),
        [trustedCertificates, managed, platformFromDeployment, canUpdate.available],
    );

    const buttons: WidgetButtonProps[] = useMemo(
        () => [
            {
                icon: 'plus',
                id: 'trusted-certificates-add',
                tooltip: 'Add trusted certificates',
                'aria-label': 'Add trusted certificates',
                disabled: isBusy,
                requires: canCreate,
                onClick: () => setAddOpen(true),
            },
            ...(managed || platformFromDeployment
                ? [
                      {
                          icon: 'pencil' as const,
                          id: 'trusted-certificates-update',
                          tooltip: 'Update purposes',
                          'aria-label': 'Update purposes',
                          disabled: isBusy || selectedRows.length === 0,
                          requires: canUpdate,
                          onClick: () => setUpdateOpen(true),
                      },
                  ]
                : []),
            {
                icon: 'trash',
                id: 'trusted-certificates-remove',
                tooltip: 'Remove trust',
                disabledTooltip: nothingRemovable ? DEPLOYMENT_PLATFORM_HINT : undefined,
                'aria-label': 'Remove trust',
                disabled: isBusy || selectedRows.length === 0 || nothingRemovable,
                requires: canDelete,
                onClick: () => setRemoveOpen(true),
            },
        ],
        [managed, platformFromDeployment, isBusy, selectedRows.length, nothingRemovable, canCreate, canUpdate, canDelete],
    );

    const onRemoveConfirmed = useCallback(() => {
        dispatch(actions.removeTrustedCertificates({ request: { uuids: removableRows.map((row) => row.uuid) } }));
        setRemoveOpen(false);
    }, [dispatch, removableRows]);

    const banner = platformBanner(platform, trustedCertificates, canUpdate.available);
    const syncBanner = deploymentSyncBanner(platform);
    // Platform-wide, so the line stays when the page or the filter holds no platform row.
    const footer = footerNote(managed ? platform?.sync?.lastSuccessfulCheckAt : undefined, source);
    const lastApply = managed ? platform?.sync?.lastApply : undefined;
    const lastApplyFailed = lastApply?.state === TrustedCertificateApplyState.Failed;
    const refused = showAdd ? [] : (lastResult?.items.filter((item) => !item.success) ?? []);
    const subjectOf = (uuid: string) => trustedCertificates.find((row) => row.uuid === uuid)?.subject ?? uuid;

    return (
        <div>
            <Breadcrumb
                items={[
                    { label: 'Settings', href: '/settings' },
                    { label: 'Trusted Certificates', href: `/${Resource.TrustedCertificates.toLowerCase()}` },
                ]}
            />
            <Container>
                {platformUnavailable && (
                    <Callout severity="warning" dataTestId="trusted-certificates-platform-unavailable">
                        Platform trust state is unavailable. The trusted certificates are listed without their platform state.
                    </Callout>
                )}
                {banner && (
                    <Callout severity="warning" dataTestId="trusted-certificates-platform-banner">
                        {banner}
                    </Callout>
                )}
                {syncBanner && (
                    <Callout severity="warning" dataTestId="trusted-certificates-deployment-sync-banner">
                        {syncBanner}
                    </Callout>
                )}
                {lastApply && lastApplyFailed && <LastPlatformDeployment lastApply={lastApply} />}
                {refused.length > 0 && (
                    <Callout severity="warning" role="alert" dataTestId="trusted-certificates-results">
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <p className="font-medium mb-1">Not every certificate was changed:</p>
                                <ul className="space-y-1">
                                    {refused.map((item) => (
                                        <li
                                            key={item.reference}
                                            data-testid={`trusted-certificates-result-${item.reference}`}
                                            className="break-all"
                                        >
                                            {subjectOf(item.reference)}: {item.message ?? 'refused'}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <Button variant="transparent" onClick={() => dispatch(actions.clearLastResult())}>
                                Dismiss
                            </Button>
                        </div>
                    </Callout>
                )}
                <PagedList
                    entity={EntityType.TRUSTED_CERTIFICATE}
                    title="Trusted Certificates"
                    filterTitle="Trusted Certificates Filter"
                    headers={headers}
                    data={data}
                    sortFields={SORT_FIELDS}
                    onListCallback={onListCallback}
                    getAvailableFiltersApi={listSearchableFields}
                    isBusy={isBusy}
                    addHidden
                    additionalButtons={buttons}
                    pageWidgetLockName={LockWidgetNameEnum.ListOfTrustedCertificates}
                    entityNameSingular="a Trusted Certificate"
                    entityNamePlural="Trusted Certificates"
                    emptyStateDescription="No trusted certificate matches."
                    refreshToken={refreshToken}
                    backgroundRefreshToken={backgroundRefreshToken}
                />
                {(footer || (lastApply && !lastApplyFailed)) && (
                    <div className="space-y-1">
                        {lastApply && !lastApplyFailed && <LastPlatformDeployment lastApply={lastApply} />}
                        {footer && <p className="text-sm text-content-subtle">{footer}</p>}
                    </div>
                )}
            </Container>

            <TrustedCertificateAddDialog isOpen={showAdd} onClose={closeAdd} preselect={addFromQuery} />
            <TrustedCertificateUpdateDialog
                isOpen={isUpdateOpen}
                onClose={() => setUpdateOpen(false)}
                rows={selectedRows}
                platformFromDeployment={platformFromDeployment}
            />
            <Dialog
                isOpen={isRemoveOpen}
                toggle={() => setRemoveOpen(false)}
                icon="delete"
                caption="Remove trust"
                dataTestId="trusted-certificates-remove-dialog"
                body={
                    <div className="space-y-3">
                        <p>Remove trust from the selected certificates? The certificates stay in the inventory.</p>
                        <ul className="text-sm text-content break-all">
                            {removableRows.map((row) => (
                                <li key={row.uuid}>{row.subject ?? row.uuid}</li>
                            ))}
                        </ul>
                        {keptByDeployment.length > 0 && (
                            <div data-testid="trusted-certificates-remove-kept" className="space-y-1">
                                <p className="text-sm">Kept, because their platform trust is set in the deployment configuration:</p>
                                <ul className="text-sm text-content break-all">
                                    {keptByDeployment.map((row) => (
                                        <li key={row.uuid}>{row.subject ?? row.uuid}</li>
                                    ))}
                                </ul>
                                <p className="text-xs text-content-subtle">{DEPLOYMENT_PLATFORM_HINT}</p>
                            </div>
                        )}
                        <p className="text-xs text-content-subtle">
                            Validation trust ends at once and chained certificates are revalidated.
                            {managed && ' Platform trust ends when the platform applies the change; until then the row shows Removing.'}
                            {platformUnknown && ' Platform trust, where the certificate has it, ends when the platform applies the change.'}
                        </p>
                    </div>
                }
                buttons={[
                    { color: 'danger', onClick: onRemoveConfirmed, body: 'Remove', disabled: removableRows.length === 0 },
                    { color: 'secondary', variant: 'outline', onClick: () => setRemoveOpen(false), body: 'Cancel' },
                ]}
            />
        </div>
    );
};
