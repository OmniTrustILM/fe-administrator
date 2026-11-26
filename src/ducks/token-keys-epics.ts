import type { AppEpic } from 'ducks';
import { defer, of } from 'rxjs';
import { catchError, filter, map, switchMap } from 'rxjs/operators';
import type { TokenKeyOnboardingResultDto } from 'types/openapi';
import { formatKeyCount } from 'utils/keyCount';
import { extractError } from 'utils/net';
import { actions as alertActions } from './alerts';
import { actions as appRedirectActions, expiredSessionActions } from './app-redirect';
import { slice } from './token-keys';
import { isOnboarded } from './transform/token-keys';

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

/** A batch with any refusal raises an error, the only alert that stays on screen until dismissed. */
function onboardingAlert(results: readonly TokenKeyOnboardingResultDto[]) {
    const onboarded = results.filter(isOnboarded).length;
    if (onboarded === results.length) return alertActions.success(`Onboarded ${formatKeyCount(onboarded)}.`);
    return alertActions.error(`Onboarded ${onboarded} of ${formatKeyCount(results.length)}.`);
}

const onboardTokenKeys: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.onboardTokenKeys.match),
        switchMap((action) =>
            defer(() =>
                deps.apiClients.cryptographicKeys.onboardTokenKeys({
                    tokenInstanceUuid: action.payload.tokenInstanceUuid,
                    tokenProfileUuid: action.payload.tokenProfileUuid,
                    onboardTokenKeysRequestDto: { keys: action.payload.keys, customAttributes: action.payload.customAttributes },
                }),
            ).pipe(
                switchMap((response) => {
                    const success = slice.actions.onboardTokenKeysSuccess({ results: response.results });
                    const wizardClosed = !state$.value.tokenKeys.isOnboardingTokenKeys;
                    return wizardClosed ? of(success, onboardingAlert(response.results)) : of(success);
                }),
                catchError((error) => {
                    const failure = slice.actions.onboardTokenKeysFailure({ error: extractError(error, ONBOARDING_FAILED) });
                    const wizardClosed = !state$.value.tokenKeys.isOnboardingTokenKeys;
                    return wizardClosed
                        ? of(failure, appRedirectActions.fetchError({ error, message: ONBOARDING_FAILED }))
                        : of(failure, ...expiredSessionActions(error));
                }),
            ),
        ),
    );
};

const epics = [listTokenKeys, onboardTokenKeys];

export default epics;
