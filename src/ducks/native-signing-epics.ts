import type { AppEpic } from 'ducks';
import { EMPTY, of } from 'rxjs';
import { catchError, exhaustMap, expand, filter, map, mergeMap, switchMap, takeUntil, toArray } from 'rxjs/operators';
import { AjaxError } from 'rxjs/ajax';
import { FilterConditionOperator, FilterFieldSource } from 'types/openapi';
import { extractErrorReason } from 'utils/net';
import { joinSentences, refusalOf } from 'utils/refusal';
import { contentSigningWorkflowTypes } from 'utils/signing-workflow-type';
import { actions as alertActions } from './alerts';
import { expiredSessionActions } from './app-redirect';
import { isEnabledWithIlmNative, isRefusal, type SignDocumentOutcome, slice } from './native-signing';

const SIGNABLE_PROFILES_PAGE_SIZE = 100;

const noResponse = 0;

const payloadTooLarge = 413;

/**
 * The outcome of a failed signing request, known only for a refusal. After a server error or without an answer, Core may have signed,
 * because a gateway in front of it can report an error of its own.
 */
export function failedSignDocumentOutcomeOf(error: unknown): Exclude<SignDocumentOutcome, { kind: 'signed' }> {
    if (!(error instanceof AjaxError) || error.status === noResponse) return { kind: 'unknown' };
    const refusal = refusalOf(error.response);
    if (!isRefusal(error.status)) return refusal ? { kind: 'unknown', refusal } : { kind: 'unknown' };
    if (refusal) return { kind: 'failed', status: error.status, refusal };
    if (error.status === payloadTooLarge)
        return {
            kind: 'failed',
            status: error.status,
            refusal: { causes: [{ reason: 'The document is larger than the server accepts.' }] },
        };
    const reason = extractErrorReason(error);
    return { kind: 'failed', status: error.status, refusal: { causes: reason ? [{ reason }] : [] } };
}

const listSignableProfiles: AppEpic = (action$, _state$, deps) => {
    const readPage = (pageNumber: number) =>
        deps.apiClients.signingProfiles
            .listSigningProfiles({
                searchRequestDto: {
                    pageNumber,
                    itemsPerPage: SIGNABLE_PROFILES_PAGE_SIZE,
                    filters: [
                        {
                            fieldSource: FilterFieldSource.Property,
                            fieldIdentifier: 'SIGNING_PROFILE_WORKFLOW_TYPE',
                            condition: FilterConditionOperator.Equals,
                            value: [...contentSigningWorkflowTypes],
                        },
                    ],
                },
            })
            .pipe(map((response) => ({ pageNumber, response })));
    return action$.pipe(
        filter(slice.actions.listSignableProfiles.match),
        switchMap(() =>
            readPage(1).pipe(
                expand(({ pageNumber, response }) => (pageNumber < response.totalPages ? readPage(pageNumber + 1) : EMPTY)),
                mergeMap(({ response }) => response.items),
                filter((profile) => isEnabledWithIlmNative(profile)),
                toArray(),
                map((signingProfiles) => slice.actions.listSignableProfilesSuccess({ signingProfiles })),
                catchError((error) =>
                    of(slice.actions.listSignableProfilesFailure({ reason: extractErrorReason(error) }), ...expiredSessionActions(error)),
                ),
            ),
        ),
    );
};

const unauthorized = 401;

/** A refusal raises Core's summary as an alert; the page shows each cause beside the field it names. An expired session alerts nothing. */
function refusalAlertActions(outcome: SignDocumentOutcome) {
    if (outcome.kind !== 'failed' || outcome.status === unauthorized) return [];
    return [alertActions.error(joinSentences(`Signing was refused (${outcome.status})`, outcome.refusal.detail))];
}

/** Signs one document at a time, because a second request would be a second signing. */
const signDocument: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.signDocument.match),
        exhaustMap((action) =>
            deps.apiClients.nativeSigning
                .signDocument({ signingProfileUuid: action.payload.signingProfileUuid, signDocumentRequestBody: action.payload.request })
                .pipe(
                    map((response) => slice.actions.signDocumentSuccess({ result: response.results[0] })),
                    catchError((error) => {
                        const outcome = failedSignDocumentOutcomeOf(error);
                        return of(
                            slice.actions.signDocumentFailure({ outcome }),
                            ...refusalAlertActions(outcome),
                            ...expiredSessionActions(error),
                        );
                    }),
                    takeUntil(action$.pipe(filter(slice.actions.clearSignDocumentOutcome.match))),
                ),
        ),
    );
};

const epics = [listSignableProfiles, signDocument];

export default epics;
