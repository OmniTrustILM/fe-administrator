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
    certificateContent: 'BASE64',
    purposes: [TrustedCertificatePurpose.Validation],
    expiring: false,
    archived: false,
});

const platform: TrustedCertificatePlatformModel = {
    managed: true,
    source: TrustedCertificatePlatformSource.Provisioning,
    certificates: [],
    sync: { initialImportDone: true },
};

const result: TrustedCertificateBulkResultModel = { items: [{ reference: 'cert-1', uuid: 'tc-1', success: true }] };

describe('trustedCertificates slice', () => {
    test('returns initial state for unknown action', () => {
        expect(reducer(undefined, { type: 'unknown' })).toEqual(initialState);
    });

    test('resetState restores initialState', () => {
        const dirty = { ...initialState, isFetchingList: true, checkedRows: ['tc-1'], trustedCertificates: [row('tc-1')] };
        expect(reducer(dirty, actions.resetState())).toEqual(initialState);
    });

    test('setCheckedRows stores the selected rows', () => {
        const next = reducer(initialState, actions.setCheckedRows({ checkedRows: ['tc-1', 'tc-2'] }));
        expect(next.checkedRows).toEqual(['tc-1', 'tc-2']);
    });

    test('listTrustedCertificates / success / failure update flags and list', () => {
        let next = reducer(initialState, actions.listTrustedCertificates());
        expect(next.isFetchingList).toBe(true);

        next = reducer(next, actions.listTrustedCertificatesSuccess({ trustedCertificates: [row('tc-1')] }));
        expect(next.isFetchingList).toBe(false);
        expect(next.trustedCertificates).toEqual([row('tc-1')]);

        next = reducer({ ...next, isFetchingList: true }, actions.listTrustedCertificatesFailure({ error: 'failed' }));
        expect(next.isFetchingList).toBe(false);
    });

    test('listTrustedCertificatesSuccess drops selected rows that are no longer listed', () => {
        const next = reducer(
            { ...initialState, checkedRows: ['tc-1', 'tc-gone'] },
            actions.listTrustedCertificatesSuccess({ trustedCertificates: [row('tc-1')] }),
        );
        expect(next.checkedRows).toEqual(['tc-1']);
    });

    test('getPlatformTrustSuccess stores the platform and clears platformUnavailable', () => {
        let next = reducer({ ...initialState, platformUnavailable: true }, actions.getPlatformTrust());
        expect(next.isFetchingPlatform).toBe(true);

        next = reducer(next, actions.getPlatformTrustSuccess({ platform }));
        expect(next.platform).toEqual(platform);
        expect(next.platformUnavailable).toBe(false);
        expect(next.isFetchingPlatform).toBe(false);
    });

    test('getPlatformTrustFailure sets platformUnavailable and leaves the platform undefined', () => {
        const next = reducer({ ...initialState, platform, isFetchingPlatform: true }, actions.getPlatformTrustFailure({ error: 'failed' }));
        expect(next.platformUnavailable).toBe(true);
        expect(next.platform).toBeUndefined();
        expect(next.isFetchingPlatform).toBe(false);
    });

    test('listCandidatesSuccess stores candidates', () => {
        const candidates = [{ uuid: 'cert-9', subjectDn: 'CN=Root' } as CertificateListResponseModel];
        let next = reducer(initialState, actions.listCandidates({ search: 'Root' }));
        expect(next.isFetchingCandidates).toBe(true);

        next = reducer(next, actions.listCandidatesSuccess({ candidates, truncated: true }));
        expect(next.candidates).toEqual(candidates);
        expect(next.candidatesTruncated).toBe(true);
        expect(next.isFetchingCandidates).toBe(false);

        next = reducer({ ...next, isFetchingCandidates: true }, actions.listCandidatesFailure({ error: 'failed' }));
        expect(next.isFetchingCandidates).toBe(false);
    });

    test('addTrustedCertificatesSuccess stores lastResult and clears checkedRows and isAdding', () => {
        let next = reducer(
            { ...initialState, checkedRows: ['tc-1'] },
            actions.addTrustedCertificates({ request: { certificateUuids: ['cert-1'], purposes: [TrustedCertificatePurpose.Validation] } }),
        );
        expect(next.isAdding).toBe(true);

        next = reducer(next, actions.addTrustedCertificatesSuccess({ result }));
        expect(next.lastResult).toEqual(result);
        expect(next.checkedRows).toEqual([]);
        expect(next.isAdding).toBe(false);
    });

    test('addTrustedCertificatesFailure clears isAdding and keeps the selection', () => {
        const next = reducer(
            { ...initialState, isAdding: true, checkedRows: ['tc-1'] },
            actions.addTrustedCertificatesFailure({ error: 'x' }),
        );
        expect(next.isAdding).toBe(false);
        expect(next.checkedRows).toEqual(['tc-1']);
    });

    test.each([
        [
            'update',
            actions.updateTrustedCertificates({ request: { uuids: ['tc-1'], purposes: [TrustedCertificatePurpose.Platform] } }),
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
    ] as const)('%s / success / failure track the busy flag, lastResult and selection', (_name, start, success, failure, flag) => {
        let next = reducer({ ...initialState, checkedRows: ['tc-1'] }, start);
        expect(next[flag]).toBe(true);

        next = reducer(next, success);
        expect(next[flag]).toBe(false);
        expect(next.lastResult).toEqual(result);
        expect(next.checkedRows).toEqual([]);

        next = reducer({ ...next, [flag]: true, checkedRows: ['tc-1'] }, failure);
        expect(next[flag]).toBe(false);
        expect(next.checkedRows).toEqual(['tc-1']);
    });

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
            candidatesTruncated: true,
            preselectedCandidate: { uuid: 'cert-z' } as CertificateListResponseModel,
            checkedRows: ['tc-1'],
            lastResult: result,
            isFetchingList: true,
            isFetchingPlatform: true,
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
        expect(selectors.checkedRows(appState)).toEqual(['tc-1']);
        expect(selectors.lastResult(appState)).toEqual(result);
        expect(selectors.candidatesTruncated(appState)).toBe(true);
        expect(selectors.preselectedCandidate(appState)).toEqual(state.preselectedCandidate);
        for (const flag of [
            'isFetchingList',
            'isFetchingPlatform',
            'isFetchingCandidates',
            'isAdding',
            'isUpdating',
            'isRemoving',
            'isApplying',
        ] as const) {
            expect(selectors[flag](appState)).toBe(true);
        }
    });

    test('apply / success / failure track isApplying and lastResult, and keep the selection', () => {
        let next = reducer({ ...initialState, checkedRows: ['tc-2'] }, actions.applyTrustedCertificates({ request: { uuids: ['tc-1'] } }));
        expect(next.isApplying).toBe(true);

        next = reducer(next, actions.applyTrustedCertificatesSuccess({ result }));
        expect(next.isApplying).toBe(false);
        expect(next.lastResult).toEqual(result);
        expect(next.checkedRows).toEqual(['tc-2']);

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
