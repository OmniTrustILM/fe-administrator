import type { AppEpic } from 'ducks';
import { defer, of } from 'rxjs';
import { catchError, filter, map, mergeMap, switchMap } from 'rxjs/operators';
import type { TokenKeyOnboardingResultDto } from 'types/openapi';
import { formatKeyCount } from 'utils/keyCount';
import { extractError } from 'utils/net';
import { actions as alertActions } from './alerts';
import { actions as appRedirectActions, expiredSessionActions } from './app-redirect';
import { slice } from './token-keys';
import { type CaptionsByHandle, explanationOf, handleOf, isOnboarded } from './transform/token-keys';

const listTokenKeys: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listTokenKeys.match),
        switchMap((action) =>
            defer(() => deps.apiClients.cryptographicKeys.listTokenKeys(action.payload)).pipe(
                map((tokenKeys) => slice.actions.listTokenKeysSuccess({ tokenKeys })),
                catchError((error) =>
                    of(
                        slice.actions.listTokenKeysFailure({ error: extractError(error, 'Failed to list the keys in the key storage') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to list the keys in the key storage' }),
                    ),
                ),
            ),
        ),
    );
};

const ONBOARDING_FAILED = 'Failed to onboard the keys';

function refusalLine(result: TokenKeyOnboardingResultDto, captions: CaptionsByHandle): string {
    return [captions[handleOf(result.keyPairMeta)], explanationOf(result).join(' ')].filter(Boolean).join(': ');
}

/** A batch with any refusal raises an error, the only alert that stays on screen until dismissed. It names each refused key with Core's reason. */
function onboardingAlert(results: readonly TokenKeyOnboardingResultDto[], captions: CaptionsByHandle) {
    const refused = results.filter((result) => !isOnboarded(result));
    const onboarded = results.length - refused.length;
    if (refused.length === 0) return alertActions.success(`Onboarded ${formatKeyCount(onboarded)}.`);
    const headline = `Onboarded ${onboarded} of ${formatKeyCount(results.length)}.`;
    return alertActions.error([headline, ...refused.map((result) => refusalLine(result, captions))].join('\n'));
}

const onboardTokenKeys: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.onboardTokenKeys.match),
        // Each batch runs to its answer, because Core onboards it even after the wizard has moved on to the next one.
        mergeMap((action) => {
            const { requestId } = action.meta;
            const wizardWaits = () => state$.value.tokenKeys.onboardingRequestId === requestId;
            return defer(() =>
                deps.apiClients.cryptographicKeys.onboardTokenKeys({
                    tokenInstanceUuid: action.payload.tokenInstanceUuid,
                    tokenProfileUuid: action.payload.tokenProfileUuid,
                    onboardTokenKeysRequestDto: { keys: action.payload.keys, customAttributes: action.payload.customAttributes },
                }),
            ).pipe(
                switchMap((response) => {
                    const success = slice.actions.onboardTokenKeysSuccess({ requestId, results: response.results });
                    return wizardWaits() ? of(success) : of(success, onboardingAlert(response.results, action.payload.captions));
                }),
                catchError((error) => {
                    const failure = slice.actions.onboardTokenKeysFailure({ requestId, error: extractError(error, ONBOARDING_FAILED) });
                    return wizardWaits()
                        ? of(failure, ...expiredSessionActions(error))
                        : of(failure, appRedirectActions.fetchError({ error, message: ONBOARDING_FAILED }));
                }),
            );
        }),
    );
};

const epics = [listTokenKeys, onboardTokenKeys];

export default epics;
