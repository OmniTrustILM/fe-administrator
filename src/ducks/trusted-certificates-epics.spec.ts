import { describe, expect, test } from 'vitest';
import type { UnknownAction } from '@reduxjs/toolkit';
import { firstValueFrom, of, throwError, timer } from 'rxjs';
import { map, take, toArray } from 'rxjs/operators';

import { actions as appRedirectActions } from './app-redirect';
import { EntityType } from './filters';
import { actions as pagingActions } from './paging';
import { actions as trustedCertificatesActions, initialState } from './trusted-certificates';
import { actions as userInterfaceActions } from './user-interface';
import {
    CertificateSubjectType,
    CertificateType,
    FilterConditionOperator,
    FilterFieldSource,
    SortDirection,
    TrustedCertificatePlatformSource,
    TrustedCertificatePurpose,
} from 'types/openapi';
import { LockWidgetNameEnum } from 'types/user-interface';

type EpicDeps = {
    apiClients: {
        trustedCertificates: {
            listTrustedCertificatesV2: (args: any) => any;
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
    purposes: [TrustedCertificatePurpose.Platform],
    expiring: false,
    archived: false,
};

const platform = { managed: true, source: TrustedCertificatePlatformSource.Provisioning };

const bulkResult = { items: [{ reference: 'cert-1', uuid: 'tc-2', success: true }] };

function createDeps(overrides: { [K in keyof EpicDeps['apiClients']]?: Partial<EpicDeps['apiClients'][K]> } = {}): EpicDeps {
    return {
        apiClients: {
            trustedCertificates: {
                listTrustedCertificatesV2: () => of({ items: [listedRow], totalItems: 21, itemsPerPage: 10, pageNumber: 2, totalPages: 3 }),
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
    const listRequest = {
        itemsPerPage: 10,
        pageNumber: 2,
        filters: [
            {
                fieldSource: FilterFieldSource.Property,
                fieldIdentifier: 'TRUSTED_CERTIFICATE_ARCHIVED',
                condition: FilterConditionOperator.Equals,
                value: true,
            },
        ],
        sort: { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'TRUSTED_CERTIFICATE_EXPIRES', direction: SortDirection.Desc },
    };

    test('listTrustedCertificates sends the page, filters and order, then stores the page, its total and the platform read', async () => {
        const sent: any[] = [];
        const emitted = await runEpic(
            0,
            trustedCertificatesActions.listTrustedCertificates(listRequest),
            {
                trustedCertificates: {
                    listTrustedCertificatesV2: (args: any) => {
                        sent.push(args);
                        return of({ items: [listedRow], totalItems: 21, itemsPerPage: 10, pageNumber: 2, totalPages: 3 });
                    },
                },
            },
            5,
        );

        expect(sent).toEqual([{ searchRequestDto: listRequest }]);
        expect(emitted).toEqual([
            pagingActions.list(EntityType.TRUSTED_CERTIFICATE),
            trustedCertificatesActions.listTrustedCertificatesSuccess({ trustedCertificates: [listedRow] }),
            pagingActions.listSuccess({ entity: EntityType.TRUSTED_CERTIFICATE, totalItems: 21 }),
            userInterfaceActions.removeWidgetLock(LockWidgetNameEnum.ListOfTrustedCertificates),
            // The list call settles rows that were mid-change, so the platform health is read after it.
            trustedCertificatesActions.getPlatformTrust(),
        ]);
    });

    test('listTrustedCertificates failure emits listTrustedCertificatesFailure, the paging failure, insertWidgetLock and fetchError', async () => {
        const err = new Error('failed');
        const emitted = await runEpic(
            0,
            trustedCertificatesActions.listTrustedCertificates(listRequest),
            { trustedCertificates: { listTrustedCertificatesV2: () => throwError(() => err) } },
            5,
        );

        expect(emitted[0]).toEqual(pagingActions.list(EntityType.TRUSTED_CERTIFICATE));
        expect(emitted[1].type).toBe(trustedCertificatesActions.listTrustedCertificatesFailure.type);
        expect(emitted[2]).toEqual(pagingActions.listFailure(EntityType.TRUSTED_CERTIFICATE));
        expect(emitted[3].type).toBe(userInterfaceActions.insertWidgetLock.type);
        expect(emitted[4]).toEqual(appRedirectActions.fetchError({ error: err, message: 'Failed to get Trusted Certificate list' }));
    });

    test('getPlatformTrust success dispatches getPlatformTrustSuccess', async () => {
        const emitted = await runEpic(1, trustedCertificatesActions.getPlatformTrust());

        expect(emitted).toEqual([trustedCertificatesActions.getPlatformTrustSuccess({ platform })]);
    });

    // The page reads the platform after every list call and says the read failed in a callout, so a toast would repeat.
    test('getPlatformTrustFailure dispatches only the failure, with no alert and never fetchError', async () => {
        const emitted = await runEpic(
            1,
            trustedCertificatesActions.getPlatformTrust(),
            { trustedCertificates: { getPlatformTrustV2: () => throwError(() => new Error('500')) } },
            2,
        );

        expect(emitted.map((action) => action.type)).toEqual([trustedCertificatesActions.getPlatformTrustFailure.type]);
    });

    test('listCandidates asks the inventory for one page of untrusted CA and self-signed certificates matching the subject', async () => {
        const requests: any[] = [];
        const candidate = { uuid: 'cert-free', subjectDn: 'CN=Free Root' };
        const emitted = await runEpic(2, trustedCertificatesActions.listCandidates({ search: 'Root', pageNumber: 3 }), {
            certificates: {
                listCertificates: (args: any) => {
                    requests.push(args);
                    return of({ certificates: [candidate], totalItems: 41 });
                },
            },
        });

        expect(requests).toHaveLength(1);
        const { certificateSearchRequestDto } = requests[0];
        expect(certificateSearchRequestDto.itemsPerPage).toBe(20);
        expect(certificateSearchRequestDto.pageNumber).toBe(3);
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
            // Trusted for nothing: not trusted yet, or only waiting for the platform to drop it.
            { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'TRUSTED_FOR', condition: FilterConditionOperator.Empty },
            {
                fieldSource: FilterFieldSource.Property,
                fieldIdentifier: 'SUBJECTDN',
                condition: FilterConditionOperator.Contains,
                value: 'Root',
            },
        ]);
        expect(emitted).toEqual([trustedCertificatesActions.listCandidatesSuccess({ candidates: [candidate as any], totalItems: 41 })]);
    });

    test('listCandidates leaves out the subject filter for an empty search', async () => {
        const requests: any[] = [];
        await runEpic(2, trustedCertificatesActions.listCandidates({ search: '  ', pageNumber: 1 }), {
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
            'TRUSTED_FOR',
        ]);
    });

    test('listCandidates failure emits listCandidatesFailure and fetchError', async () => {
        const err = new Error('failed');
        const emitted = await runEpic(
            2,
            trustedCertificatesActions.listCandidates({ search: '', pageNumber: 1 }),
            { certificates: { listCertificates: () => throwError(() => err) } },
            2,
        );

        expect(emitted[0].type).toBe(trustedCertificatesActions.listCandidatesFailure.type);
        expect(emitted[1]).toEqual(appRedirectActions.fetchError({ error: err, message: 'Failed to get certificates to trust' }));
    });

    test('addTrustedCertificates sends the request, then dispatches success', async () => {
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
        // The success bumps the list's refresh token, and the list re-sends its own paged request.
        expect(emitted).toEqual([trustedCertificatesActions.addTrustedCertificatesSuccess({ result: bulkResult })]);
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
        'epic %i calls %s with %s, then success; errors go to fetchError',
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
            expect(emitted).toEqual([success]);

            const err = new Error('failed');
            const failed = await runEpic(index, action, { trustedCertificates: { [method]: () => throwError(() => err) } }, 2);
            expect(failed[0].type).toBe(failureType);
            expect(failed[1]).toEqual(appRedirectActions.fetchError({ error: err, message }));
        },
    );

    test('updateTrustedCertificates sends every request it is given and reports their results as one', async () => {
        const withPlatform = { uuids: ['tc-1'], purposes: [TrustedCertificatePurpose.Validation, TrustedCertificatePurpose.Platform] };
        const withoutPlatform = { uuids: ['tc-2'], purposes: [TrustedCertificatePurpose.Validation] };
        const sent: any[] = [];
        const answers = [
            { items: [{ reference: 'tc-1', uuid: 'tc-1', success: true }] },
            { items: [{ reference: 'tc-2', uuid: 'tc-2', success: false, message: 'Certificate is archived' }] },
        ];

        const emitted = await runEpic(
            4,
            trustedCertificatesActions.updateTrustedCertificates({ requests: [withPlatform, withoutPlatform] }),
            {
                trustedCertificates: {
                    updateTrustedCertificatesV2: (args: any) => {
                        sent.push(args);
                        return of(answers[sent.length - 1]);
                    },
                },
            },
        );

        expect(sent).toEqual([
            { trustedCertificateUpdateRequestDto: withPlatform },
            { trustedCertificateUpdateRequestDto: withoutPlatform },
        ]);
        expect(emitted).toEqual([
            trustedCertificatesActions.updateTrustedCertificatesSuccess({ result: { items: [...answers[0].items, ...answers[1].items] } }),
        ]);
    });

    test('updateTrustedCertificates fails with fetchError when a request fails', async () => {
        const err = new Error('failed');
        const action = trustedCertificatesActions.updateTrustedCertificates({
            requests: [{ uuids: ['tc-1'], purposes: [TrustedCertificatePurpose.Validation] }],
        });

        const failed = await runEpic(4, action, { trustedCertificates: { updateTrustedCertificatesV2: () => throwError(() => err) } }, 2);

        expect(failed[0].type).toBe(trustedCertificatesActions.updateTrustedCertificatesFailure.type);
        expect(failed[1]).toEqual(appRedirectActions.fetchError({ error: err, message: 'Failed to update Trusted Certificates' }));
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

    test('listCandidates drops the answer to a search the user has already replaced', async () => {
        const { default: epics } = await import('./trusted-certificates-epics');
        const older = { uuid: 'cert-old', subjectDn: 'CN=Old' };
        const newer = { uuid: 'cert-new', subjectDn: 'CN=New' };
        // The older search answers last.
        const deps = createDeps({
            certificates: {
                listCertificates: (args: any) =>
                    args.certificateSearchRequestDto.pageNumber === 1
                        ? timer(30).pipe(map(() => ({ certificates: [older], totalItems: 1 })))
                        : timer(5).pipe(map(() => ({ certificates: [newer], totalItems: 7 }))),
            },
        });
        const actions$ = of(
            trustedCertificatesActions.listCandidates({ search: 'Old', pageNumber: 1 }),
            trustedCertificatesActions.listCandidates({ search: 'New', pageNumber: 2 }),
        );
        const emitted = await firstValueFrom((epics as any)[2](actions$, of({}), deps).pipe(toArray()));

        expect(emitted).toEqual([trustedCertificatesActions.listCandidatesSuccess({ candidates: [newer] as any, totalItems: 7 })]);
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
