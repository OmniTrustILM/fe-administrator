import { useMemo } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';

import { EntityType } from 'ducks/filters';
import { testInitialState } from 'ducks/test-reducers';
import type { CertificateListResponseModel } from 'types/certificate';
import { PlatformEnum, Resource, type ResourceAction } from 'types/openapi';
import type {
    TrustedCertificateBulkResultModel,
    TrustedCertificateModel,
    TrustedCertificatePlatformModel,
} from 'types/trusted-certificates';
import { useRecordingStore } from 'utils/test-helpers';

import { TrustedCertificatesList } from './TrustedCertificateList';

export type TrustedCertificateListWithStoreProps = Readonly<{
    platform?: TrustedCertificatePlatformModel;
    platformUnavailable?: boolean;
    rows?: TrustedCertificateModel[];
    /** How many trusted certificates Core says match, across every page; the rows passed by default. */
    totalItems?: number;
    /** Rows ticked when the list mounts. */
    checked?: string[];
    candidates?: CertificateListResponseModel[];
    lastResult?: TrustedCertificateBulkResultModel;
    isApplying?: boolean;
    trustActions?: ResourceAction[];
    initialRoute?: string;
}>;

const NONE: never[] = [];

const platformEnums = {
    [PlatformEnum.TrustedCertificatePurpose]: {
        validation: { code: 'validation', label: 'Validation' },
        platform: { code: 'platform', label: 'Platform' },
    },
    [PlatformEnum.TrustedCertificatePlatformState]: {
        pending: { code: 'pending', label: 'Pending' },
        applying: { code: 'applying', label: 'Applying' },
        applied: { code: 'applied', label: 'Applied' },
        failed: { code: 'failed', label: 'Failed' },
        removing: { code: 'removing', label: 'Removing' },
        removalFailed: { code: 'removalFailed', label: 'Removal failed' },
        missing: { code: 'missing', label: 'Missing on platform' },
        unknown: { code: 'unknown', label: 'Unknown' },
    },
    [PlatformEnum.TrustedCertificateApplyState]: {
        inProgress: { code: 'inProgress', label: 'In Progress' },
        succeeded: { code: 'succeeded', label: 'Succeeded' },
        failed: { code: 'failed', label: 'Failed' },
    },
};

/**
 * The list over the test reducers: the paging reducer is a working one, so ticking rows enables the buttons and a header
 * click or a page turn changes the request the list sends. No epic runs, so the rows passed stand for every answer and
 * the requests are only recorded.
 */
export default function TrustedCertificateListWithStore({
    platform,
    platformUnavailable = false,
    rows = NONE,
    totalItems,
    checked = NONE,
    candidates = NONE,
    lastResult,
    isApplying = false,
    trustActions = NONE,
    initialRoute = '/trustedcertificates',
}: TrustedCertificateListWithStoreProps) {
    const preloaded = useMemo(
        () => ({
            trustedCertificates: {
                ...testInitialState.trustedCertificates,
                platform,
                platformUnavailable,
                trustedCertificates: rows,
                candidates,
                lastResult,
                isApplying,
            },
            pagings: {
                pagings: [
                    {
                        entity: EntityType.TRUSTED_CERTIFICATE,
                        paging: {
                            totalItems: totalItems ?? rows.length,
                            checkedRows: checked,
                            isFetchingList: false,
                            pageNumber: 1,
                            pageSize: 10,
                        },
                    },
                ],
            },
            enums: { platformEnums },
            auth: {
                ...testInitialState.auth,
                profile: {
                    username: 'user',
                    permissions: {
                        allowedListings: [Resource.TrustedCertificates],
                        allowedActions: [{ resource: Resource.TrustedCertificates, actions: trustActions }],
                    },
                },
            },
        }),
        [platform, platformUnavailable, rows, totalItems, checked, candidates, lastResult, isApplying, trustActions],
    );
    const { store, dispatched } = useRecordingStore(preloaded as never, 'trustedCertificates/');

    return (
        <Provider store={store}>
            <MemoryRouter initialEntries={[initialRoute]}>
                <TrustedCertificatesList />
                <div data-testid="dispatched">{JSON.stringify(dispatched)}</div>
            </MemoryRouter>
        </Provider>
    );
}
