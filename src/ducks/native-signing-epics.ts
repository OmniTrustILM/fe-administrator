import type { AppEpic } from 'ducks';
import { EMPTY, of } from 'rxjs';
import { catchError, exhaustMap, expand, filter, map, mergeMap, switchMap, takeUntil, toArray } from 'rxjs/operators';
import { AjaxError } from 'rxjs/ajax';
import { FilterConditionOperator, FilterFieldSource, SigningWorkflowType } from 'types/openapi';
import { extractErrorReason } from 'utils/net';
import { expiredSessionActions } from './app-redirect';
import { isEnabledWithIlmNative, isRefusal, type SignDocumentOutcome, slice } from './native-signing';

const SIGNABLE_PROFILES_PAGE_SIZE = 100;

const noResponse = 0;

const payloadTooLarge = 413;

/** The reasons an error body gives: a list of messages, or an object with a message. */
function reasonsIn(response: unknown): string[] | undefined {
    if (Array.isArray(response)) {
        const reasons = response.filter((reason): reason is string => typeof reason === 'string');
        return reasons.length > 0 ? reasons : undefined;
    }
    if (typeof response === 'object' && response !== null && 'message' in response && typeof response.message === 'string') {
        return [response.message];
    }
    return undefined;
}

/**
 * The outcome of a failed signing request, known only for a refusal. After a server error or without an answer, Core may have signed,
 * because a gateway in front of it can report an error of its own.
 */
export function failedSignDocumentOutcomeOf(error: unknown): Exclude<SignDocumentOutcome, { kind: 'signed' }> {
    if (!(error instanceof AjaxError) || error.status === noResponse) return { kind: 'unknown' };
    const reasons = reasonsIn(error.response);
    if (!isRefusal(error.status)) return { kind: 'unknown', reasons };
    if (reasons) return { kind: 'failed', status: error.status, reasons };
    if (error.status === payloadTooLarge)
        return { kind: 'failed', status: error.status, reasons: ['The document is larger than the server accepts.'] };
    return { kind: 'failed', status: error.status, reasons: [extractErrorReason(error)].filter((reason): reason is string => !!reason) };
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
                            value: SigningWorkflowType.ContentSigning,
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

/** Signs one document at a time, because a second request would be a second signing. */
const signDocument: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.signDocument.match),
        exhaustMap((action) =>
            deps.apiClients.nativeSigning
                .signDocument({ signingProfileUuid: action.payload.signingProfileUuid, signDocumentRequestBody: action.payload.request })
                .pipe(
                    map((response) => slice.actions.signDocumentSuccess({ result: response.results[0] })),
                    catchError((error) =>
                        of(
                            slice.actions.signDocumentFailure({ outcome: failedSignDocumentOutcomeOf(error) }),
                            ...expiredSessionActions(error),
                        ),
                    ),
                    takeUntil(action$.pipe(filter(slice.actions.clearSignDocumentOutcome.match))),
                ),
        ),
    );
};

const epics = [listSignableProfiles, signDocument];

export default epics;
