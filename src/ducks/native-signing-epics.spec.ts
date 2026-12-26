import type { UnknownAction } from '@reduxjs/toolkit';
import { firstValueFrom, NEVER, of, Subject, throwError } from 'rxjs';
import { AjaxError } from 'rxjs/ajax';
import { toArray } from 'rxjs/operators';
import { DocumentTransferMode, SigningProtocol, type SigningProfileListDto, SigningWorkflowType } from 'types/openapi';
import { describe, expect, test, vi } from 'vitest';
import epics, { failedSignDocumentOutcomeOf } from './native-signing-epics';
import { actions as alertActions } from './alerts';
import { actions as appRedirectActions } from './app-redirect';
import { actions, isEnabledWithIlmNative, type SingleDocumentRequest } from './native-signing';

const ajaxError = (status: number, response: unknown) => new AjaxError('failed', { status, response } as never, {} as never);

const profile = (uuid: string, enabled: boolean, enabledProtocols: SigningProtocol[]) =>
    ({ uuid, name: uuid, enabled, enabledProtocols }) as unknown as SigningProfileListDto;

async function run(epicName: string, action: UnknownAction, apiClients: Record<string, unknown>): Promise<UnknownAction[]> {
    const epic = epics.find((candidate) => candidate.name === epicName);
    if (!epic) throw new Error(`Epic "${epicName}" not found`);
    return firstValueFrom(epic(of(action), of({}) as never, { apiClients } as never).pipe(toArray()));
}

describe('isEnabledWithIlmNative', () => {
    test('accepts an enabled profile with ILM Native active', () => {
        expect(isEnabledWithIlmNative(profile('p', true, [SigningProtocol.IlmNative]))).toBe(true);
    });

    test('rejects a disabled profile', () => {
        expect(isEnabledWithIlmNative(profile('p', false, [SigningProtocol.IlmNative]))).toBe(false);
    });

    test('rejects a profile without ILM Native active', () => {
        expect(isEnabledWithIlmNative(profile('p', true, []))).toBe(false);
    });
});

describe('failedSignDocumentOutcomeOf', () => {
    test('keeps the detail and each cause of a refusal problem document', () => {
        const problem = {
            detail: "Item 'a.pdf': the formatting connector refuses 2 attributes.",
            itemIdentifier: 'a.pdf',
            errorCode: 'ATTRIBUTES_REJECTED',
            causes: [
                { name: 'visibleSignature', reason: 'No placement mode is set', fillableBy: 'visible_signature_placement' },
                { name: 'signatureText', reason: 'signatureText is blank' },
            ],
        };
        expect(failedSignDocumentOutcomeOf(ajaxError(422, problem))).toEqual({
            kind: 'failed',
            status: 422,
            refusal: {
                detail: "Item 'a.pdf': the formatting connector refuses 2 attributes.",
                itemIdentifier: 'a.pdf',
                causes: [
                    { name: 'visibleSignature', reason: 'No placement mode is set', fillableBy: 'visible_signature_placement' },
                    { name: 'signatureText', reason: 'signatureText is blank' },
                ],
            },
        });
    });

    test('lists each reason of an older validation refusal', () => {
        expect(failedSignDocumentOutcomeOf(ajaxError(422, ['placementWidth is missing', 'reason is not allowed']))).toEqual({
            kind: 'failed',
            status: 422,
            refusal: { causes: [{ reason: 'placementWidth is missing' }, { reason: 'reason is not allowed' }] },
        });
    });

    test('keeps the message of a server error, whose outcome stays unknown because a gateway sends the same shape', () => {
        expect(failedSignDocumentOutcomeOf(ajaxError(502, { message: 'The stamp reaches past the page' }))).toEqual({
            kind: 'unknown',
            refusal: { causes: [{ reason: 'The stamp reaches past the page' }] },
        });
    });

    test('falls back to the error text when a refusal lists no message', () => {
        expect(failedSignDocumentOutcomeOf(ajaxError(422, [{ field: 'placementWidth' }]))).toEqual({
            kind: 'failed',
            status: 422,
            refusal: { causes: [{ reason: 'failed' }] },
        });
    });

    test('says the document is too large for a 413 whose error page the browser could not parse', () => {
        expect(failedSignDocumentOutcomeOf(ajaxError(413, null))).toEqual({
            kind: 'failed',
            status: 413,
            refusal: { causes: [{ reason: 'The document is larger than the server accepts.' }] },
        });
    });

    test('reads the text of a client error from a gateway, which never reached Core', () => {
        expect(failedSignDocumentOutcomeOf(ajaxError(400, 'Bad Request'))).toEqual({
            kind: 'failed',
            status: 400,
            refusal: { causes: [{ reason: 'Bad Request' }] },
        });
    });

    test.each([
        ['a dropped connection', ajaxError(0, null)],
        ['a gateway timeout', ajaxError(504, 'Gateway Timeout')],
        ['a gateway error without a body', ajaxError(502, null)],
        ['a gateway error page', ajaxError(503, '<html>Service Unavailable</html>')],
        ['a network event', new Event('error')],
    ])('takes %s as an unknown outcome, because the document may have been signed', (_, error) => {
        expect(failedSignDocumentOutcomeOf(error)).toEqual({ kind: 'unknown' });
    });
});

describe('listSignableProfiles', () => {
    test('pages through the content-signing profiles and keeps the signable ones', async () => {
        const listSigningProfiles = vi.fn(({ searchRequestDto }) =>
            of(
                searchRequestDto.pageNumber === 1
                    ? {
                          items: [profile('a', true, [SigningProtocol.IlmNative]), profile('b', false, [SigningProtocol.IlmNative])],
                          totalPages: 2,
                      }
                    : { items: [profile('c', true, [SigningProtocol.IlmNative])], totalPages: 2 },
            ),
        );
        const emitted = await run('listSignableProfiles', actions.listSignableProfiles(), { signingProfiles: { listSigningProfiles } });
        expect(emitted).toEqual([
            actions.listSignableProfilesSuccess({
                signingProfiles: [profile('a', true, [SigningProtocol.IlmNative]), profile('c', true, [SigningProtocol.IlmNative])],
            }),
        ]);
        expect(listSigningProfiles.mock.calls[0][0].searchRequestDto.filters).toEqual([
            expect.objectContaining({
                fieldIdentifier: 'SIGNING_PROFILE_WORKFLOW_TYPE',
                value: ['document_signing', 'code_signing', 'custom_signing'],
            }),
        ]);
    });

    test('sends an expired session to the login page as well as reporting the failure', async () => {
        const listSigningProfiles = () => throwError(() => ajaxError(401, { message: 'Unauthorized' }));
        expect(await run('listSignableProfiles', actions.listSignableProfiles(), { signingProfiles: { listSigningProfiles } })).toEqual([
            actions.listSignableProfilesFailure({ reason: 'Unauthorized' }),
            appRedirectActions.setUnAuthorized(),
        ]);
    });

    test('reports why the profiles could not be listed', async () => {
        const listSigningProfiles = () => throwError(() => ajaxError(403, { message: 'Access Denied' }));
        expect(await run('listSignableProfiles', actions.listSignableProfiles(), { signingProfiles: { listSigningProfiles } })).toEqual([
            actions.listSignableProfilesFailure({ reason: 'Access Denied' }),
        ]);
    });
});

describe('signDocument', () => {
    const request: SingleDocumentRequest = {
        transferMode: DocumentTransferMode.Inline,
        items: [{ identifier: 'a.pdf', document: 'JVBERg==' }],
    };

    test('keeps the signed result', async () => {
        const result = { identifier: 'a.pdf', output: 'c2lnbmVk', mediaType: 'application/pdf', signingRecordUuid: 'r-1' };
        const signDocument = vi.fn(() => of({ results: [result] }));
        const emitted = await run('signDocument', actions.signDocument({ signingProfileUuid: 'p-1', request }), {
            nativeSigning: { signDocument },
        });
        expect(emitted).toEqual([actions.signDocumentSuccess({ result })]);
        expect(signDocument).toHaveBeenCalledWith({ signingProfileUuid: 'p-1', signDocumentRequestBody: request });
    });

    test('keeps the outcome of a failed request', async () => {
        const signDocument = () => throwError(() => ajaxError(504, ''));
        expect(
            await run('signDocument', actions.signDocument({ signingProfileUuid: 'p-1', request }), { nativeSigning: { signDocument } }),
        ).toEqual([actions.signDocumentFailure({ outcome: { kind: 'unknown' } })]);
    });

    test('alerts with the summary of a refusal', async () => {
        const detail = "The formatting connector refuses 1 attribute of Signing Profile 'PAdES invoices'.";
        const signDocument = () =>
            throwError(() => ajaxError(422, { detail, causes: [{ name: 'placementPage', reason: 'Set beside a field.' }] }));
        expect(
            await run('signDocument', actions.signDocument({ signingProfileUuid: 'p-1', request }), { nativeSigning: { signDocument } }),
        ).toEqual([
            actions.signDocumentFailure({
                outcome: {
                    kind: 'failed',
                    status: 422,
                    refusal: { detail, causes: [{ name: 'placementPage', reason: 'Set beside a field.' }] },
                },
            }),
            alertActions.error(`Signing was refused (422). ${detail}`),
        ]);
    });

    test('sends an expired session to the login page as well as showing the failure', async () => {
        const expired = ajaxError(401, { message: 'Unauthorized' });
        const signDocument = () => throwError(() => expired);
        expect(
            await run('signDocument', actions.signDocument({ signingProfileUuid: 'p-1', request }), { nativeSigning: { signDocument } }),
        ).toEqual([
            actions.signDocumentFailure({ outcome: { kind: 'failed', status: 401, refusal: { causes: [{ reason: 'Unauthorized' }] } } }),
            appRedirectActions.setUnAuthorized(),
        ]);
    });

    const epic = epics.find((candidate) => candidate.name === 'signDocument')!;

    test('ignores another signing while one is in flight', () => {
        const action$ = new Subject<UnknownAction>();
        const signDocument = vi.fn(() => NEVER);
        epic(action$ as never, of({}) as never, { apiClients: { nativeSigning: { signDocument } } } as never).subscribe();
        action$.next(actions.signDocument({ signingProfileUuid: 'p-1', request }));
        action$.next(actions.signDocument({ signingProfileUuid: 'p-1', request }));
        expect(signDocument).toHaveBeenCalledTimes(1);
    });

    test('drops the answer of a signing abandoned by clearing its outcome', () => {
        const action$ = new Subject<UnknownAction>();
        const answer$ = new Subject<{ results: unknown[] }>();
        const signDocument = vi.fn(() => answer$);
        const emitted: UnknownAction[] = [];
        epic(action$ as never, of({}) as never, { apiClients: { nativeSigning: { signDocument } } } as never).subscribe((action) =>
            emitted.push(action),
        );
        action$.next(actions.signDocument({ signingProfileUuid: 'p-1', request }));
        action$.next(actions.clearSignDocumentOutcome());
        answer$.next({ results: [{ identifier: 'a.pdf', output: 'c2lnbmVk', mediaType: 'application/pdf' }] });
        action$.next(actions.signDocument({ signingProfileUuid: 'p-1', request }));
        expect(emitted).toEqual([]);
        expect(signDocument).toHaveBeenCalledTimes(2);
    });
});
