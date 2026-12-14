import { describe, expect, test } from 'vitest';

import { TrustedCertificatePlatformSource, TrustedCertificatePurpose } from 'types/openapi';
import type { CertificateListResponseModel } from 'types/certificate';
import type {
    TrustedCertificateBulkResultModel,
    TrustedCertificateModel,
    TrustedCertificatePlatformModel,
} from 'types/trusted-certificates';
import reducer, { actions, initialState, selectors } from './trusted-certificates';

const row = (uuid: string): TrustedCertificateModel => ({
    uuid,
    certificateUuid: `cert-${uuid}`,
    purposes: [TrustedCertificatePurpose.Validation],
    expiring: false,
    archived: false,
});

const platform: TrustedCertificatePlatformModel = {
    managed: true,
    source: TrustedCertificatePlatformSource.Provisioning,
    sync: { initialImportDone: true },
};

const result: TrustedCertificateBulkResultModel = { items: [{ reference: 'cert-1', uuid: 'tc-1', success: true }] };

describe('trustedCertificates slice', () => {
    test('returns initial state for unknown action', () => {
        expect(reducer(undefined, { type: 'unknown' })).toEqual(initialState);
    });

    test('resetState restores initialState', () => {
        const dirty = { ...initialState, isFetchingCandidates: true, trustedCertificates: [row('tc-1')] };
        expect(reducer(dirty, actions.resetState())).toEqual(initialState);
    });

    test('resetState keeps the refresh tokens, so a page opened again does not list twice', () => {
        const dirty = { ...initialState, trustedCertificates: [row('tc-1')], listRefreshToken: 3, listBackgroundRefreshToken: 2 };
        expect(reducer(dirty, actions.resetState())).toEqual({ ...initialState, listRefreshToken: 3, listBackgroundRefreshToken: 2 });
    });

    // A write's request keeps running when the page is left, so the page opened again must not start another beside it.
    test('resetState keeps the write flags of requests still running', () => {
        const running = { isAdding: true, isUpdating: true, isRemoving: true, isApplying: true };
        const dirty = { ...initialState, ...running, trustedCertificates: [row('tc-1')] };
        expect(reducer(dirty, actions.resetState())).toEqual({ ...initialState, ...running });
    });

    test('listTrustedCertificatesSuccess stores the page of rows', () => {
        const next = reducer(initialState, actions.listTrustedCertificatesSuccess({ trustedCertificates: [row('tc-1')] }));
        expect(next.trustedCertificates).toEqual([row('tc-1')]);
    });

    test('getPlatformTrustSuccess stores the platform and clears platformUnavailable', () => {
        const next = reducer({ ...initialState, platformUnavailable: true }, actions.getPlatformTrustSuccess({ platform }));
        expect(next.platform).toEqual(platform);
        expect(next.platformUnavailable).toBe(false);
    });

    test('getPlatformTrustFailure sets platformUnavailable and leaves the platform undefined', () => {
        const next = reducer({ ...initialState, platform }, actions.getPlatformTrustFailure({ error: 'failed' }));
        expect(next.platformUnavailable).toBe(true);
        expect(next.platform).toBeUndefined();
    });

    test('listCandidatesSuccess stores one page of candidates and how many matched', () => {
        const candidates = [{ uuid: 'cert-9', subjectDn: 'CN=Root' } as CertificateListResponseModel];
        let next = reducer(initialState, actions.listCandidates({ search: 'Root', pageNumber: 2 }));
        expect(next.isFetchingCandidates).toBe(true);

        next = reducer(next, actions.listCandidatesSuccess({ candidates, totalItems: 41 }));
        expect(next.candidates).toEqual(candidates);
        expect(next.candidatesTotal).toBe(41);
        expect(next.isFetchingCandidates).toBe(false);

        // Rows of the search before would read as the answer to the one that failed.
        next = reducer({ ...next, isFetchingCandidates: true }, actions.listCandidatesFailure({ error: 'failed' }));
        expect(next.isFetchingCandidates).toBe(false);
        expect(next.candidates).toEqual([]);
        expect(next.candidatesTotal).toBe(0);
    });

    test('addTrustedCertificatesSuccess stores lastResult, clears isAdding and asks the list to list again', () => {
        let next = reducer(
            initialState,
            actions.addTrustedCertificates({ request: { certificateUuids: ['cert-1'], purposes: [TrustedCertificatePurpose.Validation] } }),
        );
        expect(next.isAdding).toBe(true);

        next = reducer(next, actions.addTrustedCertificatesSuccess({ result }));
        expect(next.lastResult).toEqual(result);
        expect(next.isAdding).toBe(false);
        expect(next.listRefreshToken).toBe(initialState.listRefreshToken + 1);
    });

    test('addTrustedCertificatesFailure clears isAdding and lists nothing again', () => {
        const next = reducer({ ...initialState, isAdding: true }, actions.addTrustedCertificatesFailure({ error: 'x' }));
        expect(next.isAdding).toBe(false);
        expect(next.listRefreshToken).toBe(initialState.listRefreshToken);
    });

    test('updateTrustedCertificatesFailure lists again keeping the selection, since an earlier request may have applied', () => {
        const next = reducer({ ...initialState, isUpdating: true }, actions.updateTrustedCertificatesFailure({ error: 'x' }));
        expect(next.isUpdating).toBe(false);
        expect(next.listBackgroundRefreshToken).toBe(initialState.listBackgroundRefreshToken + 1);
        expect(next.listRefreshToken).toBe(initialState.listRefreshToken);
    });

    test.each([
        [
            'update',
            actions.updateTrustedCertificates({ requests: [{ uuids: ['tc-1'], purposes: [TrustedCertificatePurpose.Platform] }] }),
            actions.updateTrustedCertificatesSuccess({ result }),
            actions.updateTrustedCertificatesFailure({ error: 'x' }),
            'isUpdating',
        ],
        [
            'remove',
            actions.removeTrustedCertificates({ request: { uuids: ['tc-1'] } }),
            actions.removeTrustedCertificatesSuccess({ result }),
            actions.removeTrustedCertificatesFailure({ error: 'x' }),
            'isRemoving',
        ],
    ] as const)(
        '%s / success / failure track the busy flag and lastResult, and list again after a success',
        (_name, start, success, failure, flag) => {
            let next = reducer(initialState, start);
            expect(next[flag]).toBe(true);

            next = reducer(next, success);
            expect(next[flag]).toBe(false);
            expect(next.lastResult).toEqual(result);
            expect(next.listRefreshToken).toBe(initialState.listRefreshToken + 1);

            next = reducer({ ...next, [flag]: true }, failure);
            expect(next[flag]).toBe(false);
            expect(next.listRefreshToken).toBe(initialState.listRefreshToken + 1);
        },
    );

    test('clearLastResult forgets the last bulk result', () => {
        const next = reducer({ ...initialState, lastResult: result }, actions.clearLastResult());
        expect(next.lastResult).toBeUndefined();
    });

    test('selectors read every state field', () => {
        const state = {
            ...initialState,
            trustedCertificates: [row('tc-1')],
            platform,
            platformUnavailable: true,
            candidates: [{ uuid: 'cert-9' } as CertificateListResponseModel],
            candidatesTotal: 41,
            preselectedCandidate: { uuid: 'cert-z' } as CertificateListResponseModel,
            lastResult: result,
            listRefreshToken: 4,
            listBackgroundRefreshToken: 5,
            isFetchingCandidates: true,
            isAdding: true,
            isUpdating: true,
            isRemoving: true,
            isApplying: true,
        };
        const appState = { trustedCertificates: state } as never;

        expect(selectors.trustedCertificates(appState)).toEqual(state.trustedCertificates);
        expect(selectors.platform(appState)).toEqual(platform);
        expect(selectors.platformUnavailable(appState)).toBe(true);
        expect(selectors.candidates(appState)).toEqual(state.candidates);
        expect(selectors.lastResult(appState)).toEqual(result);
        expect(selectors.candidatesTotal(appState)).toBe(41);
        expect(selectors.listRefreshToken(appState)).toBe(4);
        expect(selectors.listBackgroundRefreshToken(appState)).toBe(5);
        expect(selectors.preselectedCandidate(appState)).toEqual(state.preselectedCandidate);
        for (const flag of ['isFetchingCandidates', 'isAdding', 'isUpdating', 'isRemoving', 'isApplying'] as const) {
            expect(selectors[flag](appState)).toBe(true);
        }
    });

    test('apply / success / failure track isApplying and lastResult, and list again keeping the selection', () => {
        let next = reducer(initialState, actions.applyTrustedCertificates({ request: { uuids: ['tc-1'] } }));
        expect(next.isApplying).toBe(true);

        next = reducer(next, actions.applyTrustedCertificatesSuccess({ result }));
        expect(next.isApplying).toBe(false);
        expect(next.lastResult).toEqual(result);
        expect(next.listBackgroundRefreshToken).toBe(initialState.listBackgroundRefreshToken + 1);
        expect(next.listRefreshToken).toBe(initialState.listRefreshToken);

        next = reducer({ ...next, isApplying: true }, actions.applyTrustedCertificatesFailure({ error: 'x' }));
        expect(next.isApplying).toBe(false);
    });

    test('getPreselectedCandidate / success / failure hold the certificate the detail page asked to trust', () => {
        const candidate = { uuid: 'cert-z', subjectDn: 'CN=Z' } as CertificateListResponseModel;
        let next = reducer({ ...initialState, preselectedCandidate: candidate }, actions.getPreselectedCandidate({ uuid: 'cert-y' }));
        expect(next.preselectedCandidate).toBeUndefined();

        next = reducer(next, actions.getPreselectedCandidateSuccess({ candidate }));
        expect(next.preselectedCandidate).toEqual(candidate);
        expect(selectors.preselectedCandidate({ trustedCertificates: next } as never)).toEqual(candidate);

        next = reducer(next, actions.getPreselectedCandidateFailure({ error: 'x' }));
        expect(next.preselectedCandidate).toBeUndefined();
    });
});
