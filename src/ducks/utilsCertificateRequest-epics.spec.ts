import type { UnknownAction } from '@reduxjs/toolkit';
import { Subject, of } from 'rxjs';
import { describe, expect, test, vi } from 'vitest';

import { ParseRequestRequestDtoParseTypeEnum, type ParseRequestResponseDto } from '../types/openapi/utils';
import { actions } from './utilsCertificateRequest';
import epics from './utilsCertificateRequest-epics';

vi.mock('../App', async () => ({ store: (await import('./epics-test-mocks')).getEpicMocks().appStore }));
vi.mock('./alerts', async () => ({ actions: (await import('./epics-test-mocks')).getEpicMocks().alertActions }));

const [parseCertificateRequest] = epics;
const parse = actions.parseCertificateRequest({ content: 'request', requestParseType: ParseRequestRequestDtoParseTypeEnum.Basic });
const parsedRequest = { subject: 'CN=test' } as unknown as ParseRequestResponseDto;

/** Runs the parse epic against a response the test settles itself, so that it decides what happens before the answer. */
function startParsing() {
    const action$ = new Subject<UnknownAction>();
    const response$ = new Subject<ParseRequestResponseDto>();
    const emitted: UnknownAction[] = [];
    const deps = { apiClients: { utilsCertificateRequest: { parseRequest: () => response$ } } };
    parseCertificateRequest(action$ as never, of({}) as never, deps as never).subscribe((action) => emitted.push(action));
    action$.next(parse);
    return { action$, response$, emitted };
}

describe('parseCertificateRequest epic', () => {
    test('stores the parsed request when the answer arrives', () => {
        const { response$, emitted } = startParsing();

        response$.next(parsedRequest);

        expect(emitted).toEqual([actions.parseCertificateRequestSuccess(parsedRequest)]);
    });

    test('drops the parsed request when it arrives after a reset', () => {
        const { action$, response$, emitted } = startParsing();
        action$.next(actions.reset());

        response$.next(parsedRequest);

        expect(emitted).toEqual([]);
    });

    test('drops a parse failure when it arrives after a reset', () => {
        const { action$, response$, emitted } = startParsing();
        action$.next(actions.reset());

        response$.error(new Error('not a PKCS#10 request'));

        expect(emitted).toEqual([]);
    });
});
