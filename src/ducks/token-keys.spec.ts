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
    TokenKeyStatus,
} from 'types/openapi';
import { extractError } from 'utils/net';
import { keyPairMeta } from './__fixtures__/token-keys';
import { actions as alertActions } from './alerts';
import { actions as appRedirectActions } from './app-redirect';
import reducer, { actions, initialState, selectors } from './token-keys';
import tokenKeyEpics from './token-keys-epics';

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

/** Closing the wizard clears the onboarding in progress, which leaves its results to an alert. */
function stateWhileOnboarding(isOnboardingTokenKeys: boolean) {
    return new StateObservable<AppState>(EMPTY, { tokenKeys: { ...initialState, isOnboardingTokenKeys } } as AppState);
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
    const state$ = new StateObservable<AppState>(EMPTY, { tokenKeys: initialState } as AppState);
    const dependencies = { apiClients: { cryptographicKeys } } as unknown as EpicDependencies;
    let state = initialState;
    const subscription = combineEpics(...tokenKeyEpics)(action$, state$, dependencies).subscribe((action) => {
        state = reducer(state, action);
    });
    onTestFinished(() => {
        subscription.unsubscribe();
        action$.complete();
    });
    return {
        dispatch: (action: UnknownAction) => {
            state = reducer(state, action);
            action$.next(action);
        },
        state: () => state,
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

        // when
        const onboarding = reducer(earlier, actions.onboardTokenKeys({ ...request, keys: [{ keyPairMeta: keyPairMeta('handle-1') }] }));
        const done = reducer(onboarding, actions.onboardTokenKeysSuccess({ results: [onboarded] }));

        // then
        expect(onboarding.isOnboardingTokenKeys).toBe(true);
        expect(onboarding.tokenKeyOnboardingResults).toBeUndefined();
        expect(done.isOnboardingTokenKeys).toBe(false);
        expect(done.tokenKeyOnboardingResults).toEqual([onboarded]);
    });

    test('a refused onboarding keeps its error until the next onboarding or clearing', () => {
        // given
        const onboarding = actions.onboardTokenKeys({ ...request, keys: [{ keyPairMeta: keyPairMeta('handle-1') }] });
        const refused = reducer(reducer(initialState, onboarding), actions.onboardTokenKeysFailure({ error: 'refused' }));

        // when
        const onboardingAgain = reducer(refused, onboarding);
        const cleared = reducer(refused, actions.clearTokenKeys());

        // then
        expect(selectors.tokenKeyOnboardingError({ tokenKeys: refused } as never)).toBe('refused');
        expect(refused.isOnboardingTokenKeys).toBe(false);
        expect(onboardingAgain.tokenKeyOnboardingError).toBeUndefined();
        expect(cleared.tokenKeyOnboardingError).toBeUndefined();
    });

    test('an onboarding refused after clearing leaves the state cleared', () => {
        // given
        const cleared = reducer(
            reducer(initialState, actions.onboardTokenKeys({ ...request, keys: [{ keyPairMeta: keyPairMeta('handle-1') }] })),
            actions.clearTokenKeys(),
        );

        // when
        const refused = reducer(cleared, actions.onboardTokenKeysFailure({ error: 'refused' }));

        // then
        expect(refused).toEqual(initialState);
    });

    test('clearing forgets the page, the results and the pending onboarding', () => {
        // given
        const onboarding = reducer(
            { ...initialState, tokenKeys: page, tokenKeyOnboardingResults: [onboarded] },
            actions.onboardTokenKeys({ ...request, keys: [{ keyPairMeta: keyPairMeta('handle-1') }] }),
        );

        // when
        const cleared = reducer(onboarding, actions.clearTokenKeys());

        // then
        expect(cleared).toEqual(initialState);
    });

    test('an onboarding answered after clearing leaves the next profile untouched', () => {
        // given
        const lateOnboarding = new Subject<OnboardTokenKeysResponseDto>();
        const { dispatch, state } = observeTokenKeys({ onboardTokenKeys: () => lateOnboarding, listTokenKeys: () => of(page) });
        dispatch(actions.onboardTokenKeys({ ...request, keys: [{ keyPairMeta: keyPairMeta('handle-1') }] }));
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
        const action = actions.onboardTokenKeys({ ...request, keys: results.map((result) => ({ keyPairMeta: result.keyPairMeta })) });

        // when
        const emitted = await firstValueFrom(
            epicNamed(tokenKeyEpics, 'onboardTokenKeys')(of(action), stateWhileOnboarding(true), {
                apiClients: { cryptographicKeys: { onboardTokenKeys } },
            }).pipe(toArray()),
        );

        // then
        expect(emitted).toEqual([actions.onboardTokenKeysSuccess({ results })]);
    });

    test.each([
        { batch: 'every key onboarded', results: [onboarded], alert: alertActions.success('Onboarded 1 key.') },
        { batch: 'a key not onboarded', results: [onboarded, blocked], alert: alertActions.error('Onboarded 1 of 2 keys.') },
    ])('onboardTokenKeys alerts the outcome of a batch with $batch once the wizard has closed', async ({ results, alert }) => {
        // given
        const onboardTokenKeys = vi.fn(() => of({ results }));
        const action = actions.onboardTokenKeys({ ...request, keys: results.map((result) => ({ keyPairMeta: result.keyPairMeta })) });

        // when
        const emitted = await firstValueFrom(
            epicNamed(tokenKeyEpics, 'onboardTokenKeys')(of(action), stateWhileOnboarding(false), {
                apiClients: { cryptographicKeys: { onboardTokenKeys } },
            }).pipe(toArray()),
        );

        // then
        expect(emitted).toEqual([actions.onboardTokenKeysSuccess({ results }), alert]);
    });

    test('onboardTokenKeys sends the selected keys', async () => {
        // given
        const onboardTokenKeys = vi.fn(() => of({ results: [onboarded, blocked] }));
        const keys = [{ keyPairMeta: keyPairMeta('handle-1') }, { keyPairMeta: keyPairMeta('handle-2'), name: 'archive' }];
        const action = actions.onboardTokenKeys({ ...request, keys });

        // when
        await firstValueFrom(
            epicNamed(tokenKeyEpics, 'onboardTokenKeys')(of(action), stateWhileOnboarding(true), {
                apiClients: { cryptographicKeys: { onboardTokenKeys } },
            }).pipe(toArray()),
        );

        // then
        expect(onboardTokenKeys).toHaveBeenCalledWith({ ...request, onboardTokenKeysRequestDto: { keys } });
    });

    test('onboardTokenKeys leaves a refused onboarding to the wizard to show', async () => {
        // given
        const onboardTokenKeys = vi.fn(() => throwError(() => new Error('refused')));
        const action = actions.onboardTokenKeys({ ...request, keys: [{ keyPairMeta: keyPairMeta('handle-1') }] });

        // when
        const emitted = await firstValueFrom(
            epicNamed(tokenKeyEpics, 'onboardTokenKeys')(of(action), stateWhileOnboarding(true), {
                apiClients: { cryptographicKeys: { onboardTokenKeys } },
            }).pipe(toArray()),
        );

        // then
        expect(emitted).toEqual([actions.onboardTokenKeysFailure({ error: 'Failed to onboard the keys. refused' })]);
    });

    test('onboardTokenKeys reports a refused onboarding to the app once the wizard has closed', async () => {
        // given
        const refusal = new Error('refused');
        const onboardTokenKeys = vi.fn(() => throwError(() => refusal));
        const action = actions.onboardTokenKeys({ ...request, keys: [{ keyPairMeta: keyPairMeta('handle-1') }] });

        // when
        const emitted = await firstValueFrom(
            epicNamed(tokenKeyEpics, 'onboardTokenKeys')(of(action), stateWhileOnboarding(false), {
                apiClients: { cryptographicKeys: { onboardTokenKeys } },
            }).pipe(toArray()),
        );

        // then
        expect(emitted).toEqual([
            actions.onboardTokenKeysFailure({ error: 'Failed to onboard the keys. refused' }),
            appRedirectActions.fetchError({ error: refusal, message: 'Failed to onboard the keys' }),
        ]);
    });

    test('onboardTokenKeys sends an expired session to the login page', async () => {
        // given
        const refusal = ajaxError(401);
        const onboardTokenKeys = vi.fn(() => throwError(() => refusal));
        const action = actions.onboardTokenKeys({ ...request, keys: [{ keyPairMeta: keyPairMeta('handle-1') }] });

        // when
        const emitted = await firstValueFrom(
            epicNamed(tokenKeyEpics, 'onboardTokenKeys')(of(action), stateWhileOnboarding(true), {
                apiClients: { cryptographicKeys: { onboardTokenKeys } },
            }).pipe(toArray()),
        );

        // then
        expect(emitted).toEqual([
            actions.onboardTokenKeysFailure({ error: extractError(refusal, 'Failed to onboard the keys') }),
            appRedirectActions.setUnAuthorized(),
        ]);
    });

    test('onboardTokenKeys sends the custom attributes of the new keys', async () => {
        // given
        const onboardTokenKeys = vi.fn(() => of({ results: [onboarded] }));
        const customAttributes = [{ name: 'department', version: 'v3', uuid: 'department-uuid', content: [] }] as RequestAttribute[];
        const action = actions.onboardTokenKeys({
            ...request,
            keys: [{ keyPairMeta: keyPairMeta('handle-1') }],
            customAttributes,
        });

        // when
        await firstValueFrom(
            epicNamed(tokenKeyEpics, 'onboardTokenKeys')(of(action), stateWhileOnboarding(true), {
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
