import type { UnknownAction } from '@reduxjs/toolkit';
import type { AppState, EpicDependencies } from 'ducks';
import { combineEpics, StateObservable } from 'redux-observable';
import { EMPTY, firstValueFrom, type Observable, of, Subject, throwError } from 'rxjs';
import { toArray } from 'rxjs/operators';
import { AjaxError } from 'rxjs/ajax';
import { describe, expect, onTestFinished, test, vi } from 'vitest';
import {
    type OnboardTokenKeysResponseDto,
    KeyAlgorithm,
    TokenKeyOnboardingOutcome,
    type TokenKeyOnboardingResultDto,
    type RequestAttribute,
    type TokenKeyListResponseDto,
    type TokenKeySelectionDto,
    TokenKeyStatus,
} from 'types/openapi';
import { extractError } from 'utils/net';
import { keyPairMeta } from './__fixtures__/token-keys';
import { actions as alertActions } from './alerts';
import { actions as appRedirectActions } from './app-redirect';
import reducer, { actions, initialState, selectors } from './token-keys';
import tokenKeyEpics from './token-keys-epics';
import { handleOf } from './transform/token-keys';

function epicNamed(epics: unknown[], name: string) {
    const epic = (epics as { name: string }[]).find((candidate) => candidate.name === name);
    if (!epic) throw new Error(`Epic "${name}" not found`);
    return epic as unknown as (action$: unknown, state$: unknown, deps: unknown) => ReturnType<typeof of>;
}

const page: TokenKeyListResponseDto = {
    items: [
        {
            keyPairMeta: keyPairMeta('handle-1'),
            storageName: 'signer',
            keyAlgorithm: KeyAlgorithm.Rsa,
            length: 2048,
            status: TokenKeyStatus.Onboardable,
            suggestedName: 'signer',
        },
    ],
    itemsPerPage: 10,
    pageNumber: 1,
    totalPages: 1,
    totalItems: 1,
};

const onboarded: TokenKeyOnboardingResultDto = {
    keyPairMeta: keyPairMeta('handle-1'),
    outcome: TokenKeyOnboardingOutcome.Onboarded,
    keyUuid: 'key-1',
    keyName: 'signer',
};
const blocked: TokenKeyOnboardingResultDto = {
    keyPairMeta: keyPairMeta('handle-2'),
    outcome: TokenKeyOnboardingOutcome.Blocked,
    status: TokenKeyStatus.InInventory,
    reason: "Key 'signer' already holds this key pair.",
};

const request = { tokenInstanceUuid: 'token', tokenProfileUuid: 'profile' };

/** The key captions the wizard sends with a batch, so an alert can name the keys Core refused. */
const captions = { [handleOf(keyPairMeta('handle-1'))]: 'signer', [handleOf(keyPairMeta('handle-2'))]: 'archive' };

function onboarding(keys: TokenKeySelectionDto[], customAttributes?: RequestAttribute[]) {
    return actions.onboardTokenKeys({ ...request, keys, captions, ...(customAttributes && { customAttributes }) });
}

/** The wizard waits for one onboarding, and a closed wizard waits for none. Any other onboarding reports in an alert. */
function stateAwaiting(onboardingRequestId?: string) {
    return new StateObservable<AppState>(EMPTY, { tokenKeys: { ...initialState, onboardingRequestId } } as AppState);
}

function isOnboarding(tokenKeys: typeof initialState): boolean {
    return selectors.isOnboardingTokenKeys({ tokenKeys } as never);
}

function ajaxError(status: number): AjaxError {
    const error = Object.assign(new Error('Unauthorized'), { name: 'AjaxError', status });
    Object.setPrototypeOf(error, AjaxError.prototype);
    return error as unknown as AjaxError;
}

type TokenKeysClient = {
    onboardTokenKeys: () => Observable<OnboardTokenKeysResponseDto>;
    listTokenKeys: () => Observable<TokenKeyListResponseDto>;
};

function observeTokenKeys(cryptographicKeys: TokenKeysClient) {
    const action$ = new Subject<UnknownAction>();
    const states = new Subject<AppState>();
    const state$ = new StateObservable<AppState>(states, { tokenKeys: initialState } as AppState);
    const dependencies = { apiClients: { cryptographicKeys } } as unknown as EpicDependencies;
    let state = initialState;
    const emitted: UnknownAction[] = [];
    const reduce = (action: UnknownAction) => {
        state = reducer(state, action);
        states.next({ tokenKeys: state } as AppState);
    };
    const subscription = combineEpics(...tokenKeyEpics)(action$, state$, dependencies).subscribe((action) => {
        emitted.push(action);
        reduce(action);
    });
    onTestFinished(() => {
        subscription.unsubscribe();
        action$.complete();
        states.complete();
    });
    return {
        dispatch: (action: UnknownAction) => {
            reduce(action);
            action$.next(action);
        },
        state: () => state,
        emitted: () => emitted,
    };
}

describe('token keys slice', () => {
    test('a listing is in progress until its page or its failure arrives', () => {
        // given
        const listing = reducer(
            { ...initialState, tokenKeys: page },
            actions.listTokenKeys({ ...request, pageNumber: 2, itemsPerPage: 10 }),
        );

        // when
        const listed = reducer(listing, actions.listTokenKeysSuccess({ tokenKeys: page }));
        const failed = reducer(listing, actions.listTokenKeysFailure({ error: 'down' }));

        // then
        expect(listing.isListingTokenKeys).toBe(true);
        expect(listed.isListingTokenKeys).toBe(false);
        expect(selectors.tokenKeys({ tokenKeys: listed } as never)).toEqual(page);
        expect(failed.isListingTokenKeys).toBe(false);
        expect(failed.tokenKeys).toBeUndefined();
    });

    test('a failed listing keeps its error until the next listing or clearing', () => {
        // given
        const listing = actions.listTokenKeys({ ...request, pageNumber: 1, itemsPerPage: 10 });
        const failed = reducer(reducer(initialState, listing), actions.listTokenKeysFailure({ error: 'down' }));

        // when
        const relisting = reducer(failed, listing);
        const cleared = reducer(failed, actions.clearTokenKeys());

        // then
        expect(selectors.tokenKeysError({ tokenKeys: failed } as never)).toBe('down');
        expect(relisting.tokenKeysError).toBeUndefined();
        expect(cleared.tokenKeysError).toBeUndefined();
    });

    test('an onboarding forgets the previous results and keeps the new ones', () => {
        // given
        const earlier = { ...initialState, tokenKeyOnboardingResults: [blocked] };

        const action = onboarding([{ keyPairMeta: keyPairMeta('handle-1') }]);

        // when
        const pending = reducer(earlier, action);
        const done = reducer(pending, actions.onboardTokenKeysSuccess({ requestId: action.meta.requestId, results: [onboarded] }));

        // then
        expect(isOnboarding(pending)).toBe(true);
        expect(pending.tokenKeyOnboardingResults).toBeUndefined();
        expect(isOnboarding(done)).toBe(false);
        expect(done.tokenKeyOnboardingResults).toEqual([onboarded]);
    });

    test('a refused onboarding keeps its error until the next onboarding or clearing', () => {
        // given
        const action = onboarding([{ keyPairMeta: keyPairMeta('handle-1') }]);
        const refused = reducer(
            reducer(initialState, action),
            actions.onboardTokenKeysFailure({ requestId: action.meta.requestId, error: 'refused' }),
        );

        // when
        const onboardingAgain = reducer(refused, onboarding([{ keyPairMeta: keyPairMeta('handle-1') }]));
        const cleared = reducer(refused, actions.clearTokenKeys());

        // then
        expect(selectors.tokenKeyOnboardingError({ tokenKeys: refused } as never)).toBe('refused');
        expect(isOnboarding(refused)).toBe(false);
        expect(onboardingAgain.tokenKeyOnboardingError).toBeUndefined();
        expect(cleared.tokenKeyOnboardingError).toBeUndefined();
    });

    test('an onboarding refused after clearing leaves the state cleared', () => {
        // given
        const action = onboarding([{ keyPairMeta: keyPairMeta('handle-1') }]);
        const cleared = reducer(reducer(initialState, action), actions.clearTokenKeys());

        // when
        const refused = reducer(cleared, actions.onboardTokenKeysFailure({ requestId: action.meta.requestId, error: 'refused' }));

        // then
        expect(refused).toEqual(initialState);
    });

    test('clearing forgets the page, the results and the pending onboarding', () => {
        // given
        const pending = reducer(
            { ...initialState, tokenKeys: page, tokenKeyOnboardingResults: [onboarded] },
            onboarding([{ keyPairMeta: keyPairMeta('handle-1') }]),
        );

        // when
        const cleared = reducer(pending, actions.clearTokenKeys());

        // then
        expect(cleared).toEqual(initialState);
    });

    test('an onboarding answered after clearing leaves the next profile untouched', () => {
        // given
        const lateOnboarding = new Subject<OnboardTokenKeysResponseDto>();
        const { dispatch, state } = observeTokenKeys({ onboardTokenKeys: () => lateOnboarding, listTokenKeys: () => of(page) });
        dispatch(onboarding([{ keyPairMeta: keyPairMeta('handle-1') }]));
        dispatch(actions.clearTokenKeys());
        dispatch(actions.listTokenKeys({ tokenInstanceUuid: 'token', tokenProfileUuid: 'other-profile', pageNumber: 1, itemsPerPage: 10 }));
        const listed = state();

        // when
        lateOnboarding.next({ results: [onboarded] });
        lateOnboarding.complete();

        // then
        expect(listed.tokenKeys).toEqual(page);
        expect(state()).toEqual(listed);
    });

    test.each([
        { answer: 'page', settle: (listing: Subject<TokenKeyListResponseDto>) => listing.next(page) },
        { answer: 'failure', settle: (listing: Subject<TokenKeyListResponseDto>) => listing.error(new Error('down')) },
    ])('a listing answered with a $answer after clearing leaves the state cleared', ({ settle }) => {
        // given
        const lateListing = new Subject<TokenKeyListResponseDto>();
        const { dispatch, state } = observeTokenKeys({ onboardTokenKeys: () => EMPTY, listTokenKeys: () => lateListing });
        dispatch(actions.listTokenKeys({ ...request, pageNumber: 1, itemsPerPage: 10 }));
        dispatch(actions.clearTokenKeys());
        const cleared = state();

        // when
        settle(lateListing);

        // then
        expect(cleared).toEqual(initialState);
        expect(state()).toEqual(cleared);
    });
});

describe('token key epics', () => {
    test('listTokenKeys asks Core for the page', async () => {
        // given
        const listTokenKeys = vi.fn(() => of(page));
        const action = actions.listTokenKeys({ ...request, pageNumber: 2, itemsPerPage: 5 });

        // when
        const emitted = await firstValueFrom(
            epicNamed(tokenKeyEpics, 'listTokenKeys')(of(action), of({}), {
                apiClients: { cryptographicKeys: { listTokenKeys } },
            }).pipe(toArray()),
        );

        // then
        expect(listTokenKeys).toHaveBeenCalledWith({ ...request, pageNumber: 2, itemsPerPage: 5 });
        expect(emitted).toEqual([actions.listTokenKeysSuccess({ tokenKeys: page })]);
    });

    test('listTokenKeys reports a failed listing', async () => {
        // given
        const failure = new Error('down');
        const action = actions.listTokenKeys({ ...request, pageNumber: 1, itemsPerPage: 10 });

        // when
        const emitted = await firstValueFrom(
            epicNamed(tokenKeyEpics, 'listTokenKeys')(of(action), of({}), {
                apiClients: { cryptographicKeys: { listTokenKeys: () => throwError(() => failure) } },
            }).pipe(toArray()),
        );

        // then
        expect(emitted).toEqual([
            actions.listTokenKeysFailure({ error: 'Failed to list the keys in the key storage. down' }),
            appRedirectActions.fetchError({ error: failure, message: 'Failed to list the keys in the key storage' }),
        ]);
    });

    test.each([
        { batch: 'every key onboarded', results: [onboarded] },
        { batch: 'a key not onboarded', results: [onboarded, blocked] },
        { batch: 'no key onboarded', results: [blocked] },
    ])('onboardTokenKeys keeps the results of a batch with $batch, which the wizard shows in place of an alert', async ({ results }) => {
        // given
        const onboardTokenKeys = vi.fn(() => of({ results }));
        const action = onboarding(results.map((result) => ({ keyPairMeta: result.keyPairMeta })));

        // when
        const emitted = await firstValueFrom(
            epicNamed(tokenKeyEpics, 'onboardTokenKeys')(of(action), stateAwaiting(action.meta.requestId), {
                apiClients: { cryptographicKeys: { onboardTokenKeys } },
            }).pipe(toArray()),
        );

        // then
        expect(emitted).toEqual([actions.onboardTokenKeysSuccess({ requestId: action.meta.requestId, results })]);
    });

    test.each([
        { batch: 'every key onboarded', results: [onboarded], alert: alertActions.success('Onboarded 1 key.') },
        {
            batch: 'a key not onboarded',
            results: [onboarded, blocked],
            alert: alertActions.error("Onboarded 1 of 2 keys.\narchive: Key 'signer' already holds this key pair."),
        },
    ])(
        'onboardTokenKeys alerts the outcome of a batch with $batch, naming each refused key, once the wizard has closed',
        async ({ results, alert }) => {
            // given
            const onboardTokenKeys = vi.fn(() => of({ results }));
            const action = onboarding(results.map((result) => ({ keyPairMeta: result.keyPairMeta })));

            // when
            const emitted = await firstValueFrom(
                epicNamed(tokenKeyEpics, 'onboardTokenKeys')(of(action), stateAwaiting(), {
                    apiClients: { cryptographicKeys: { onboardTokenKeys } },
                }).pipe(toArray()),
            );

            // then
            expect(emitted).toEqual([actions.onboardTokenKeysSuccess({ requestId: action.meta.requestId, results }), alert]);
        },
    );

    test('onboardTokenKeys alerts the outcome of a batch left behind while the wizard waits for the next one', () => {
        // given
        const answers = [new Subject<OnboardTokenKeysResponseDto>(), new Subject<OnboardTokenKeysResponseDto>()];
        const [leftBehind, next] = answers;
        const { dispatch, state, emitted } = observeTokenKeys({
            onboardTokenKeys: () => answers.shift() ?? EMPTY,
            listTokenKeys: () => EMPTY,
        });
        dispatch(onboarding([{ keyPairMeta: keyPairMeta('handle-2') }]));
        dispatch(actions.clearTokenKeys());
        dispatch(onboarding([{ keyPairMeta: keyPairMeta('handle-1') }]));

        // when
        next.next({ results: [onboarded] });
        next.complete();
        leftBehind.next({ results: [blocked] });
        leftBehind.complete();

        // then
        expect(state().tokenKeyOnboardingResults).toEqual([onboarded]);
        expect(emitted().filter((action) => action.type.startsWith('alerts/'))).toEqual([
            alertActions.error("Onboarded 0 of 1 key.\narchive: Key 'signer' already holds this key pair."),
        ]);
    });

    test('onboardTokenKeys sends the selected keys', async () => {
        // given
        const onboardTokenKeys = vi.fn(() => of({ results: [onboarded, blocked] }));
        const keys = [{ keyPairMeta: keyPairMeta('handle-1') }, { keyPairMeta: keyPairMeta('handle-2'), name: 'archive' }];
        const action = onboarding(keys);

        // when
        await firstValueFrom(
            epicNamed(tokenKeyEpics, 'onboardTokenKeys')(of(action), stateAwaiting(action.meta.requestId), {
                apiClients: { cryptographicKeys: { onboardTokenKeys } },
            }).pipe(toArray()),
        );

        // then
        expect(onboardTokenKeys).toHaveBeenCalledWith({ ...request, onboardTokenKeysRequestDto: { keys } });
    });

    test('onboardTokenKeys leaves a refused onboarding to the wizard to show', async () => {
        // given
        const onboardTokenKeys = vi.fn(() => throwError(() => new Error('refused')));
        const action = onboarding([{ keyPairMeta: keyPairMeta('handle-1') }]);

        // when
        const emitted = await firstValueFrom(
            epicNamed(tokenKeyEpics, 'onboardTokenKeys')(of(action), stateAwaiting(action.meta.requestId), {
                apiClients: { cryptographicKeys: { onboardTokenKeys } },
            }).pipe(toArray()),
        );

        // then
        expect(emitted).toEqual([
            actions.onboardTokenKeysFailure({ requestId: action.meta.requestId, error: 'Failed to onboard the keys. refused' }),
        ]);
    });

    test('onboardTokenKeys reports a refused onboarding to the app once the wizard has closed', async () => {
        // given
        const refusal = new Error('refused');
        const onboardTokenKeys = vi.fn(() => throwError(() => refusal));
        const action = onboarding([{ keyPairMeta: keyPairMeta('handle-1') }]);

        // when
        const emitted = await firstValueFrom(
            epicNamed(tokenKeyEpics, 'onboardTokenKeys')(of(action), stateAwaiting(), {
                apiClients: { cryptographicKeys: { onboardTokenKeys } },
            }).pipe(toArray()),
        );

        // then
        expect(emitted).toEqual([
            actions.onboardTokenKeysFailure({ requestId: action.meta.requestId, error: 'Failed to onboard the keys. refused' }),
            appRedirectActions.fetchError({ error: refusal, message: 'Failed to onboard the keys' }),
        ]);
    });

    test('onboardTokenKeys sends an expired session to the login page', async () => {
        // given
        const refusal = ajaxError(401);
        const onboardTokenKeys = vi.fn(() => throwError(() => refusal));
        const action = onboarding([{ keyPairMeta: keyPairMeta('handle-1') }]);

        // when
        const emitted = await firstValueFrom(
            epicNamed(tokenKeyEpics, 'onboardTokenKeys')(of(action), stateAwaiting(action.meta.requestId), {
                apiClients: { cryptographicKeys: { onboardTokenKeys } },
            }).pipe(toArray()),
        );

        // then
        expect(emitted).toEqual([
            actions.onboardTokenKeysFailure({
                requestId: action.meta.requestId,
                error: extractError(refusal, 'Failed to onboard the keys'),
            }),
            appRedirectActions.setUnAuthorized(),
        ]);
    });

    test('onboardTokenKeys sends the custom attributes of the new keys', async () => {
        // given
        const onboardTokenKeys = vi.fn(() => of({ results: [onboarded] }));
        const customAttributes = [{ name: 'department', version: 'v3', uuid: 'department-uuid', content: [] }] as RequestAttribute[];
        const action = onboarding([{ keyPairMeta: keyPairMeta('handle-1') }], customAttributes);

        // when
        await firstValueFrom(
            epicNamed(tokenKeyEpics, 'onboardTokenKeys')(of(action), stateAwaiting(action.meta.requestId), {
                apiClients: { cryptographicKeys: { onboardTokenKeys } },
            }).pipe(toArray()),
        );

        // then
        expect(onboardTokenKeys).toHaveBeenCalledWith({
            ...request,
            onboardTokenKeysRequestDto: { keys: [{ keyPairMeta: keyPairMeta('handle-1') }], customAttributes },
        });
    });
});
