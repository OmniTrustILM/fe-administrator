import { useDispatch, useSelector } from 'react-redux';

import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { actions, selectors } from 'ducks/trusted-certificates';
import { PlatformEnum, TrustedCertificatePlatformState } from 'types/openapi';
import type { TrustedCertificateModel } from 'types/trusted-certificates';

type Props = {
    row: TrustedCertificateModel;
    /** Whether the user may re-apply; without it the Re-apply and Retry links are not offered. */
    canUpdate: boolean;
};

// The states Core re-applies, apart from Removal Failed, which offers Retry instead.
const REAPPLY_STATES = new Set([
    TrustedCertificatePlatformState.Pending,
    TrustedCertificatePlatformState.Failed,
    TrustedCertificatePlatformState.Missing,
]);
// A failure's reason is shown on the row, so it reads on touch. An unknown state is no failure: the page banner explains
// it, and its message stays on hover.
const PROBLEM_STATES = new Set([
    TrustedCertificatePlatformState.Failed,
    TrustedCertificatePlatformState.Missing,
    TrustedCertificatePlatformState.RemovalFailed,
]);

// Gated on the state, not on the platform purpose: a row whose platform removal is pending has no purpose left, and
// its Retry link must still be offered.
export default function PlatformStateCell({ row, canUpdate }: Readonly<Props>) {
    const dispatch = useDispatch();
    const platformStateEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.TrustedCertificatePlatformState));
    // One write at a time, so each result is shown before the next replaces it. The busy overlay stops the pointer only.
    const isAdding = useSelector(selectors.isAdding);
    const isUpdating = useSelector(selectors.isUpdating);
    const isRemoving = useSelector(selectors.isRemoving);
    const isApplying = useSelector(selectors.isApplying);
    const isBusy = isAdding || isUpdating || isRemoving || isApplying;
    const state = row.platformState;

    if (!state) return <span>-</span>;

    const link = (kind: 'reapply' | 'retry', label: string) => (
        <button
            type="button"
            className="ml-2 text-brand hover:text-brand-hover underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
            data-testid={`trusted-certificates-${kind}-${row.uuid}`}
            disabled={isBusy}
            onClick={(event) => {
                // The row toggles its selection on click; a Re-apply must not.
                event.stopPropagation();
                dispatch(actions.applyTrustedCertificates({ request: { uuids: [row.uuid] } }));
            }}
        >
            {label}
        </button>
    );

    const problem = PROBLEM_STATES.has(state);
    const reason = problem ? row.platformStateMessage : undefined;

    return (
        <div>
            <span className="whitespace-nowrap">
                <span
                    data-testid={`trusted-certificates-platform-state-${row.uuid}`}
                    title={state === TrustedCertificatePlatformState.Unknown ? row.platformStateMessage : undefined}
                    className={problem ? 'text-danger' : undefined}
                >
                    {getEnumLabel(platformStateEnum, state)}
                </span>
                {canUpdate && REAPPLY_STATES.has(state) && link('reapply', 'Re-apply')}
                {canUpdate && state === TrustedCertificatePlatformState.RemovalFailed && link('retry', 'Retry')}
            </span>
            {reason && (
                <p
                    className="mt-0.5 max-w-56 whitespace-normal break-words text-xs font-normal text-content-subtle"
                    data-testid={`trusted-certificates-platform-reason-${row.uuid}`}
                >
                    {reason}
                </p>
            )}
        </div>
    );
}
