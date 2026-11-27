import type { AppEpic } from 'ducks';
import { EMPTY, of } from 'rxjs';
import { catchError, filter, map, switchMap, takeUntil } from 'rxjs/operators';

import { extractError } from 'utils/net';
import { ParseRequestRequestTypeEnum } from '../types/openapi/utils';
import { actions as appRedirectActions } from './app-redirect';

import { slice } from './utilsCertificateRequest';

const parseCertificateRequest: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.parseCertificateRequest.match),
        switchMap(
            (action) =>
                deps.apiClients.utilsCertificateRequest
                    ?.parseRequest({
                        requestType: ParseRequestRequestTypeEnum.Pkcs10,
                        parseRequestRequestDto: {
                            request: action.payload.content,
                            parseType: action.payload.requestParseType,
                        },
                    })
                    .pipe(
                        // A reset drops the request being parsed, so its answer must not come back after it.
                        takeUntil(action$.pipe(filter(slice.actions.reset.match))),
                        map((request) => slice.actions.parseCertificateRequestSuccess(request)),
                        catchError((err) =>
                            of(
                                slice.actions.parseCertificateRequestFailure({
                                    error: extractError(err, 'Failed to get certificate request.'),
                                }),
                                appRedirectActions.fetchError({ error: err, message: 'Failed to get certificate request.' }),
                            ),
                        ),
                    ) ?? EMPTY,
        ),
    );
};

const epics = [parseCertificateRequest];

export default epics;
