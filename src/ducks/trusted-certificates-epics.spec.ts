import { describe, expect, test } from 'vitest';
import type { UnknownAction } from '@reduxjs/toolkit';
import { firstValueFrom, of, throwError, timer } from 'rxjs';
import { map, take, toArray } from 'rxjs/operators';

import { actions as alertActions } from './alerts';
import { actions as appRedirectActions } from './app-redirect';
import { actions as trustedCertificatesActions, initialState } from './trusted-certificates';
import { actions as userInterfaceActions } from './user-interface';
import {
    CertificateSubjectType,
    CertificateType,
    FilterConditionOperator,
    FilterFieldSource,
    TrustedCertificatePlatformSource,
    TrustedCertificatePurpose,
} from 'types/openapi';
import { LockWidgetNameEnum } from 'types/user-interface';

type EpicDeps = {
    apiClients: {
        trustedCertificates: {
            listTrustedCertificatesV2: () => any;
            getPlatformTrustV2: () => any;
            addTrustedCertificatesV2: (args: any) => any;
            updateTrustedCertificatesV2: (args: any) => any;
            removeTrustedCertificatesV2: (args: any) => any;
            applyTrustedCertificatesV2: (args: any) => any;
        };
        certificates: {
            listCertificates: (args: any) => any;
            getCertificate: (args: any) => any;
        };
    };
};

const listedRow = {
    uuid: 'tc-1',
    certificateUuid: 'cert-trusted',
    certificateContent: 'BASE64',
    purposes: [TrustedCertificatePurpose.Platform],
    expiring: false,
    archived: false,
};

const platform = { managed: true, source: TrustedCertificatePlatformSource.Provisioning, certificates: [] };

const bulkResult = { items: [{ reference: 'cert-1', uuid: 'tc-2', success: true }] };

function createDeps(overrides: { [K in keyof EpicDeps['apiClients']]?: Partial<EpicDeps['apiClients'][K]> } = {}): EpicDeps {
    return {
        apiClients: {
            trustedCertificates: {
                listTrustedCertificatesV2: () => of([listedRow]),
                getPlatformTrustV2: () => of(platform),
                addTrustedCertificatesV2: () => of(bulkResult),
                updateTrustedCertificatesV2: () => of(bulkResult),
                removeTrustedCertificatesV2: () => of(bulkResult),
                applyTrustedCertificatesV2: () => of(bulkResult),
                ...overrides.trustedCertificates,
            },
            certificates: {
                listCertificates: () => of({ certificates: [] }),
                getCertificate: ({ uuid }: { uuid: string }) =>
                    of({ uuid, subjectDn: 'CN=Z', issuerDn: 'CN=Root', notAfter: '2030-01-01T00:00:00Z', commonName: 'Z' }),
                ...overrides.certificates,
            },
        },
    };
}

async function runEpic(
    epicIndex: number,
    action: UnknownAction,
    depsOverrides: Parameters<typeof createDeps>[0] = {},
    takeCount = 1,
    state: unknown = { trustedCertificates: initialState },
): Promise<UnknownAction[]> {
    const { default: epics } = await import('./trusted-certificates-epics');
    const deps = createDeps(depsOverrides);
    const epic = (epics as any)[epicIndex];
    const output$ = epic(of(action), of(state) as any, deps as any);
    return firstValueFrom(output$.pipe(take(takeCount), toArray()));
}

describe('trusted certificates epics', () => {
    test('listTrustedCertificates success emits listTrustedCertificatesSuccess and removeWidgetLock', async () => {
        const emitted = await runEpic(0, trustedCertificatesActions.listTrustedCertificates(), {}, 2);

        expect(emitted[0]).toEqual(trustedCertificatesActions.listTrustedCertificatesSuccess({ trustedCertificates: [listedRow] }));
        expect(emitted[1]).toEqual(userInterfaceActions.removeWidgetLock(LockWidgetNameEnum.ListOfTrustedCertificates));
    });

    test('listTrustedCertificates failure emits listTrustedCertificatesFailure, insertWidgetLock and fetchError', async () => {
        const err = new Error('failed');
        const emitted = await runEpic(
            0,
            trustedCertificatesActions.listTrustedCertificates(),
            { trustedCertificates: { listTrustedCertificatesV2: () => throwError(() => err) } },
            3,
        );

        expect(emitted[0].type).toBe(trustedCertificatesActions.listTrustedCertificatesFailure.type);
        expect(emitted[1].type).toBe(userInterfaceActions.insertWidgetLock.type);
        expect(emitted[2]).toEqual(appRedirectActions.fetchError({ error: err, message: 'Failed to get Trusted Certificate list' }));
    });

    test('getPlatformTrust success dispatches getPlatformTrustSuccess', async () => {
        const emitted = await runEpic(1, trustedCertificatesActions.getPlatformTrust());

        expect(emitted).toEqual([trustedCertificatesActions.getPlatformTrustSuccess({ platform })]);
    });

    test('getPlatformTrustFailure dispatches the failure and an info alert, never fetchError', async () => {
        const emitted = await runEpic(
            1,
            trustedCertificatesActions.getPlatformTrust(),
            { trustedCertificates: { getPlatformTrustV2: () => throwError(() => new Error('500')) } },
            2,
        );

        expect(emitted[0].type).toBe(trustedCertificatesActions.getPlatformTrustFailure.type);
        expect(emitted[1]).toEqual(alertActions.info('Platform trust state is unavailable'));
        expect(emitted.map((action) => action.type)).not.toContain(appRedirectActions.fetchError.type);
    });

    test('listCandidates sends one search with the candidate filters and the subject, and excludes a candidate that is already trusted', async () => {
        const requests: any[] = [];
        const candidate = { uuid: 'cert-free', subjectDn: 'CN=Free Root' };
        const platformOnly = { uuid: 'cert-trusted', subjectDn: 'CN=Platform Only' };
        const emitted = await runEpic(
            2,
            trustedCertificatesActions.listCandidates({ search: 'Root' }),
            {
                certificates: {
                    listCertificates: (args: any) => {
                        requests.push(args);
                        return of({ certificates: [candidate, platformOnly], totalItems: 2 });
                    },
                },
            },
            1,
            { trustedCertificates: { ...initialState, trustedCertificates: [listedRow] } },
        );

        expect(requests).toHaveLength(1);
        const { certificateSearchRequestDto } = requests[0];
        expect(certificateSearchRequestDto.itemsPerPage).toBe(50);
        expect(certificateSearchRequestDto.pageNumber).toBe(1);
        expect(certificateSearchRequestDto.filters).toEqual([
            {
                fieldSource: FilterFieldSource.Property,
                fieldIdentifier: 'CERTIFICATE_TYPE',
                condition: FilterConditionOperator.Equals,
                value: [CertificateType.X509],
            },
            {
                fieldSource: FilterFieldSource.Property,
                fieldIdentifier: 'SUBJECT_TYPE',
                condition: FilterConditionOperator.Equals,
                value: [CertificateSubjectType.RootCa, CertificateSubjectType.IntermediateCa, CertificateSubjectType.SelfSignedEndEntity],
            },
            {
                fieldSource: FilterFieldSource.Property,
                fieldIdentifier: 'ARCHIVED',
                condition: FilterConditionOperator.Equals,
                value: false,
            },
            {
                fieldSource: FilterFieldSource.Property,
                fieldIdentifier: 'TRUSTED_CA',
                condition: FilterConditionOperator.Equals,
                value: false,
            },
            {
                fieldSource: FilterFieldSource.Property,
                fieldIdentifier: 'SUBJECTDN',
                condition: FilterConditionOperator.Contains,
                value: 'Root',
            },
        ]);
        expect(emitted).toEqual([trustedCertificatesActions.listCandidatesSuccess({ candidates: [candidate as any], truncated: false })]);
    });

    test('listCandidates leaves out the subject filter for an empty search', async () => {
        const requests: any[] = [];
        await runEpic(2, trustedCertificatesActions.listCandidates({ search: '  ' }), {
            certificates: {
                listCertificates: (args: any) => {
                    requests.push(args);
                    return of({ certificates: [] });
                },
            },
        });

        expect(requests[0].certificateSearchRequestDto.filters.map((filter: any) => filter.fieldIdentifier)).toEqual([
            'CERTIFICATE_TYPE',
            'SUBJECT_TYPE',
            'ARCHIVED',
            'TRUSTED_CA',
        ]);
    });

    test('listCandidates failure emits listCandidatesFailure and fetchError', async () => {
        const err = new Error('failed');
        const emitted = await runEpic(
            2,
            trustedCertificatesActions.listCandidates({ search: '' }),
            { certificates: { listCertificates: () => throwError(() => err) } },
            2,
        );

        expect(emitted[0].type).toBe(trustedCertificatesActions.listCandidatesFailure.type);
        expect(emitted[1]).toEqual(appRedirectActions.fetchError({ error: err, message: 'Failed to get certificates to trust' }));
    });

    test('addTrustedCertificates sends the request, then dispatches success and list', async () => {
        const request = { certificateUuids: ['cert-1'], purposes: [TrustedCertificatePurpose.Validation] };
        const sent: any[] = [];
        const emitted = await runEpic(
            3,
            trustedCertificatesActions.addTrustedCertificates({ request }),
            {
                trustedCertificates: {
                    addTrustedCertificatesV2: (args: any) => {
                        sent.push(args);
                        return of(bulkResult);
                    },
                },
            },
            2,
        );

        expect(sent).toEqual([{ trustedCertificateAddRequestDto: request }]);
        expect(emitted).toEqual([
            trustedCertificatesActions.addTrustedCertificatesSuccess({ result: bulkResult }),
            trustedCertificatesActions.listTrustedCertificates(),
        ]);
    });

    test('addTrustedCertificates failure emits addTrustedCertificatesFailure and fetchError', async () => {
        const err = new Error('failed');
        const emitted = await runEpic(
            3,
            trustedCertificatesActions.addTrustedCertificates({ request: { certificateContent: 'MIIB', purposes: [] } }),
            { trustedCertificates: { addTrustedCertificatesV2: () => throwError(() => err) } },
            2,
        );

        expect(emitted[0].type).toBe(trustedCertificatesActions.addTrustedCertificatesFailure.type);
        expect(emitted[1]).toEqual(appRedirectActions.fetchError({ error: err, message: 'Failed to add Trusted Certificates' }));
    });

    test.each([
        [
            4,
            'updateTrustedCertificatesV2',
            'trustedCertificateUpdateRequestDto',
            trustedCertificatesActions.updateTrustedCertificates({
                request: { uuids: ['tc-1'], purposes: [TrustedCertificatePurpose.Validation] },
            }),
            trustedCertificatesActions.updateTrustedCertificatesSuccess({ result: bulkResult }),
            trustedCertificatesActions.updateTrustedCertificatesFailure.type,
            'Failed to update Trusted Certificates',
        ],
        [
            5,
            'removeTrustedCertificatesV2',
            'trustedCertificateRemoveRequestDto',
            trustedCertificatesActions.removeTrustedCertificates({ request: { uuids: ['tc-1'] } }),
            trustedCertificatesActions.removeTrustedCertificatesSuccess({ result: bulkResult }),
            trustedCertificatesActions.removeTrustedCertificatesFailure.type,
            'Failed to remove Trusted Certificates',
        ],
        [
            6,
            'applyTrustedCertificatesV2',
            'trustedCertificateApplyRequestDto',
            trustedCertificatesActions.applyTrustedCertificates({ request: { uuids: ['tc-1'] } }),
            trustedCertificatesActions.applyTrustedCertificatesSuccess({ result: bulkResult }),
            trustedCertificatesActions.applyTrustedCertificatesFailure.type,
            'Failed to apply Trusted Certificates',
        ],
    ] as const)(
        'epic %i calls %s with %s, then success and list; errors go to fetchError',
        async (index, method, field, action, success, failureType, message) => {
            const sent: any[] = [];
            const emitted = await runEpic(
                index,
                action,
                {
                    trustedCertificates: {
                        [method]: (args: any) => {
                            sent.push(args);
                            return of(bulkResult);
                        },
                    },
                },
                2,
            );

            expect(sent).toEqual([{ [field]: (action.payload as { request: unknown }).request }]);
            expect(emitted).toEqual([success, trustedCertificatesActions.listTrustedCertificates()]);

            const err = new Error('failed');
            const failed = await runEpic(index, action, { trustedCertificates: { [method]: () => throwError(() => err) } }, 2);
            expect(failed[0].type).toBe(failureType);
            expect(failed[1]).toEqual(appRedirectActions.fetchError({ error: err, message }));
        },
    );

    test('listCandidates reports a search that matched more certificates than one page', async () => {
        const emitted = await runEpic(2, trustedCertificatesActions.listCandidates({ search: '' }), {
            certificates: { listCertificates: () => of({ certificates: [{ uuid: 'cert-1' }], totalItems: 51 }) },
        });

        expect(emitted).toEqual([
            trustedCertificatesActions.listCandidatesSuccess({ candidates: [{ uuid: 'cert-1' } as any], truncated: true }),
        ]);
    });

    test('getPreselectedCandidate reads the certificate and keeps what the picker shows of it', async () => {
        const emitted = await runEpic(7, trustedCertificatesActions.getPreselectedCandidate({ uuid: 'cert-z' }));

        expect(emitted).toEqual([
            trustedCertificatesActions.getPreselectedCandidateSuccess({
                candidate: { uuid: 'cert-z', subjectDn: 'CN=Z', issuerDn: 'CN=Root', notAfter: '2030-01-01T00:00:00Z' } as any,
            }),
        ]);
    });

    test('getPreselectedCandidate failure falls back quietly, without fetchError', async () => {
        const emitted = await runEpic(
            7,
            trustedCertificatesActions.getPreselectedCandidate({ uuid: 'cert-z' }),
            { certificates: { getCertificate: () => throwError(() => new Error('403')) } },
            1,
        );

        expect(emitted.map((action) => action.type)).toEqual([trustedCertificatesActions.getPreselectedCandidateFailure.type]);
    });

    test('a second Re-apply while the first is in flight does not cancel the first', async () => {
        const { default: epics } = await import('./trusted-certificates-epics');
        const deps = createDeps({ trustedCertificates: { applyTrustedCertificatesV2: () => timer(10).pipe(map(() => bulkResult)) } });
        const actions$ = of(
            trustedCertificatesActions.applyTrustedCertificates({ request: { uuids: ['tc-1'] } }),
            trustedCertificatesActions.applyTrustedCertificates({ request: { uuids: ['tc-2'] } }),
        );
        const emitted = await firstValueFrom((epics as any)[6](actions$, of({}), deps).pipe(toArray()));

        expect(
            (emitted as UnknownAction[]).filter(
                (action) => action.type === trustedCertificatesActions.applyTrustedCertificatesSuccess.type,
            ),
        ).toHaveLength(2);
    });
});
