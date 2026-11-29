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

const REAPPLY_STATES = new Set([TrustedCertificatePlatformState.Failed, TrustedCertificatePlatformState.Missing]);
const MESSAGE_STATES = new Set([
    TrustedCertificatePlatformState.Failed,
    TrustedCertificatePlatformState.Missing,
    TrustedCertificatePlatformState.RemovalFailed,
    TrustedCertificatePlatformState.Unknown,
]);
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
    // One apply at a time, so each row's result is shown before the next replaces it.
    const isApplying = useSelector(selectors.isApplying);
    const state = row.platformState;

    if (!state) return <span>-</span>;

    const link = (kind: 'reapply' | 'retry', label: string) => (
        <button
            type="button"
            className="ml-2 text-brand hover:text-brand-hover underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
            data-testid={`trusted-certificates-${kind}-${row.uuid}`}
            disabled={isApplying}
            onClick={(event) => {
                // The row toggles its selection on click; a Re-apply must not.
                event.stopPropagation();
                dispatch(actions.applyTrustedCertificates({ request: { uuids: [row.uuid] } }));
            }}
        >
            {label}
        </button>
    );

    return (
        <span className="whitespace-nowrap">
            <span
                data-testid={`trusted-certificates-platform-state-${row.uuid}`}
                title={MESSAGE_STATES.has(state) ? row.platformStateMessage : undefined}
                className={PROBLEM_STATES.has(state) ? 'text-danger' : undefined}
            >
                {getEnumLabel(platformStateEnum, state)}
            </span>
            {canUpdate && REAPPLY_STATES.has(state) && link('reapply', 'Re-apply')}
            {canUpdate && state === TrustedCertificatePlatformState.RemovalFailed && link('retry', 'Retry')}
        </span>
    );
}
