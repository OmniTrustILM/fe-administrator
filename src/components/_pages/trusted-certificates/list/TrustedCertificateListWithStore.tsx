import { useMemo } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';

import { EntityType } from 'ducks/filters';
import { testInitialState } from 'ducks/test-reducers';
import trustedCertificatesReducer, { actions as trustedCertificatesActions } from 'ducks/trusted-certificates';
import type { CertificateListResponseModel } from 'types/certificate';
import { PlatformEnum, Resource, type ResourceAction } from 'types/openapi';
import type {
    TrustedCertificateBulkResultModel,
    TrustedCertificateModel,
    TrustedCertificatePlatformModel,
} from 'types/trusted-certificates';
import { overlaySliceReducer, useRecordingStore } from 'utils/test-helpers';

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
    isRemoving?: boolean;
    trustActions?: ResourceAction[];
    initialRoute?: string;
}>;

const NONE: never[] = [];

const EMPTY_RESULT: TrustedCertificateBulkResultModel = { items: [] };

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

// A Re-apply, a write's outcome and a new page of rows reach the list through the real reducer, so the refresh tokens
// and the busy state move as they do in the app; every other trust action stays a no-op on the stubbed slice.
const rootReducer = overlaySliceReducer('trustedCertificates', trustedCertificatesReducer, [
    trustedCertificatesActions.applyTrustedCertificates,
    trustedCertificatesActions.applyTrustedCertificatesSuccess,
    trustedCertificatesActions.updateTrustedCertificatesSuccess,
    trustedCertificatesActions.listTrustedCertificatesSuccess,
]);

/**
 * The list over the test reducers: the paging reducer is a working one, so ticking rows enables the buttons and a header
 * click or a page turn changes the request the list sends. No epic runs, so the rows passed stand for every answer and
 * the requests are only recorded; the buttons below stand in for the answers the epics would dispatch.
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
    isRemoving = false,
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
                isRemoving,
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
        [platform, platformUnavailable, rows, totalItems, checked, candidates, lastResult, isApplying, isRemoving, trustActions],
    );
    const { store, dispatched } = useRecordingStore(preloaded as never, 'trustedCertificates/', rootReducer);

    return (
        <Provider store={store}>
            <MemoryRouter initialEntries={[initialRoute]}>
                <TrustedCertificatesList />
                <button
                    type="button"
                    data-testid="simulate-update-success"
                    onClick={() => store.dispatch(trustedCertificatesActions.updateTrustedCertificatesSuccess({ result: EMPTY_RESULT }))}
                >
                    update success
                </button>
                <button
                    type="button"
                    data-testid="simulate-apply-success"
                    onClick={() => store.dispatch(trustedCertificatesActions.applyTrustedCertificatesSuccess({ result: EMPTY_RESULT }))}
                >
                    apply success
                </button>
                {/* The same rows as new objects, as a re-list answers. */}
                <button
                    type="button"
                    data-testid="simulate-relist"
                    onClick={() =>
                        store.dispatch(
                            trustedCertificatesActions.listTrustedCertificatesSuccess({
                                trustedCertificates: rows.map((each) => ({ ...each })),
                            }),
                        )
                    }
                >
                    relist
                </button>
                {/* An answer the rows no longer match, as after a Re-apply moves them out of a filter. */}
                <button
                    type="button"
                    data-testid="simulate-relist-empty"
                    onClick={() => store.dispatch(trustedCertificatesActions.listTrustedCertificatesSuccess({ trustedCertificates: [] }))}
                >
                    relist empty
                </button>
                <div data-testid="dispatched">{JSON.stringify(dispatched)}</div>
            </MemoryRouter>
        </Provider>
    );
}
