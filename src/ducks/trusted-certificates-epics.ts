import type { UnknownAction } from '@reduxjs/toolkit';
import type { AppEpic } from 'ducks';
import { concat, type Observable, of } from 'rxjs';
import { catchError, filter, map, mergeMap, switchMap, toArray } from 'rxjs/operators';
import {
    CertificateSubjectType,
    CertificateType,
    FilterConditionOperator,
    FilterFieldSource,
    type SearchFilterRequestDto,
    type TrustedCertificateBulkResultDto,
} from 'types/openapi';
import type { CertificateListResponseModel } from 'types/certificate';
import type { TrustedCertificateBulkResultModel } from 'types/trusted-certificates';
import { LockWidgetNameEnum } from 'types/user-interface';
import { extractError } from 'utils/net';
import { actions as appRedirectActions } from './app-redirect';
import { EntityType } from './filters';
import { actions as pagingActions } from './paging';
import { transformSearchRequestModelToDto } from './transform/certificates';
import { slice, TRUST_CANDIDATES_PAGE_SIZE } from './trusted-certificates';
import {
    transformTrustedCertificateAddRequestModelToDto,
    transformTrustedCertificateApplyRequestModelToDto,
    transformTrustedCertificateBulkResultDtoToModel,
    transformTrustedCertificateDtoToModel,
    transformTrustedCertificatePlatformDtoToModel,
    transformTrustedCertificateRemoveRequestModelToDto,
    transformTrustedCertificateUpdateRequestModelToDto,
} from './transform/trusted-certificates';
import { actions as userInterfaceActions } from './user-interface';

// X.509 CA and self-signed certificates that may be trusted: not archived and trusted for nothing yet. A certificate whose
// platform removal is still pending is trusted for nothing too, so it is offered again.
const CANDIDATE_FILTERS: readonly SearchFilterRequestDto[] = [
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
    { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'ARCHIVED', condition: FilterConditionOperator.Equals, value: false },
    { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'TRUSTED_FOR', condition: FilterConditionOperator.Empty },
];

const candidateFilters = (search: string): SearchFilterRequestDto[] => {
    const subject = search.trim();
    return subject
        ? [
              ...CANDIDATE_FILTERS,
              {
                  fieldSource: FilterFieldSource.Property,
                  fieldIdentifier: 'SUBJECTDN',
                  condition: FilterConditionOperator.Contains,
                  value: subject,
              },
          ]
        : [...CANDIDATE_FILTERS];
};

// Core tries to settle the rows that are mid-change before it answers a list call, which can end a platform deployment,
// so the platform health is read again after each list rather than beside it.
const listTrustedCertificates: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listTrustedCertificates.match),
        switchMap((action) =>
            concat(
                of(pagingActions.list(EntityType.TRUSTED_CERTIFICATE)),
                deps.apiClients.trustedCertificates
                    .listTrustedCertificatesV2({ searchRequestDto: transformSearchRequestModelToDto(action.payload) })
                    .pipe(
                        mergeMap((response) =>
                            of(
                                slice.actions.listTrustedCertificatesSuccess({
                                    trustedCertificates: response.items.map(transformTrustedCertificateDtoToModel),
                                }),
                                pagingActions.listSuccess({ entity: EntityType.TRUSTED_CERTIFICATE, totalItems: response.totalItems }),
                                userInterfaceActions.removeWidgetLock(LockWidgetNameEnum.ListOfTrustedCertificates),
                                slice.actions.getPlatformTrust(),
                            ),
                        ),
                        catchError((error) =>
                            of(
                                slice.actions.listTrustedCertificatesFailure({
                                    error: extractError(error, 'Failed to get Trusted Certificate list'),
                                }),
                                pagingActions.listFailure(EntityType.TRUSTED_CERTIFICATE),
                                userInterfaceActions.insertWidgetLock(error, LockWidgetNameEnum.ListOfTrustedCertificates),
                                appRedirectActions.fetchError({ error, message: 'Failed to get Trusted Certificate list' }),
                            ),
                        ),
                    ),
            ),
        ),
    );
};

// A failed platform read never locks the page, redirects or alerts: the list still loads and the page marks platform trust
// as unavailable. The read follows every list call, so an alert would repeat on each page turn.
const getPlatformTrust: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.getPlatformTrust.match),
        switchMap(() =>
            deps.apiClients.trustedCertificates.getPlatformTrustV2().pipe(
                map((platform) =>
                    slice.actions.getPlatformTrustSuccess({ platform: transformTrustedCertificatePlatformDtoToModel(platform) }),
                ),
                catchError((error) =>
                    of(slice.actions.getPlatformTrustFailure({ error: extractError(error, 'Platform trust state is unavailable') })),
                ),
            ),
        ),
    );
};

const listCandidates: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listCandidates.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .listCertificates({
                    certificateSearchRequestDto: {
                        filters: candidateFilters(action.payload.search),
                        itemsPerPage: TRUST_CANDIDATES_PAGE_SIZE,
                        pageNumber: action.payload.pageNumber,
                    },
                })
                .pipe(
                    map((response) =>
                        slice.actions.listCandidatesSuccess({ candidates: response.certificates, totalItems: response.totalItems }),
                    ),
                    catchError((error) =>
                        of(
                            slice.actions.listCandidatesFailure({ error: extractError(error, 'Failed to get certificates to trust') }),
                            appRedirectActions.fetchError({ error, message: 'Failed to get certificates to trust' }),
                        ),
                    ),
                ),
        ),
    );
};

// Item failures arrive inside a successful result; only a refused request goes to fetchError. The bulk epics merge
// rather than switch: a write already sent is never dropped because the next one starts. A success bumps the list's
// refresh token, so the list sends its own paged request again.
const bulkOutcome = (
    call: Observable<TrustedCertificateBulkResultDto>,
    success: (result: TrustedCertificateBulkResultModel) => UnknownAction,
    failure: (error: string | undefined) => UnknownAction,
    message: string,
): Observable<UnknownAction> =>
    call.pipe(
        map((result) => success(transformTrustedCertificateBulkResultDtoToModel(result))),
        catchError((error) => of(failure(extractError(error, message)), appRedirectActions.fetchError({ error, message }))),
    );

const addTrustedCertificates: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.addTrustedCertificates.match),
        mergeMap((action) =>
            bulkOutcome(
                deps.apiClients.trustedCertificates.addTrustedCertificatesV2({
                    trustedCertificateAddRequestDto: transformTrustedCertificateAddRequestModelToDto(action.payload.request),
                }),
                (result) => slice.actions.addTrustedCertificatesSuccess({ result }),
                (error) => slice.actions.addTrustedCertificatesFailure({ error }),
                'Failed to add Trusted Certificates',
            ),
        ),
    );
};

const updateTrustedCertificates: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.updateTrustedCertificates.match),
        mergeMap((action) =>
            bulkOutcome(
                // One after the other: where the deployment sets platform trust, a selection is split by platform purpose.
                concat(
                    ...action.payload.requests.map((request) =>
                        deps.apiClients.trustedCertificates.updateTrustedCertificatesV2({
                            trustedCertificateUpdateRequestDto: transformTrustedCertificateUpdateRequestModelToDto(request),
                        }),
                    ),
                ).pipe(
                    toArray(),
                    map((results) => ({ items: results.flatMap((result) => result.items) })),
                ),
                (result) => slice.actions.updateTrustedCertificatesSuccess({ result }),
                (error) => slice.actions.updateTrustedCertificatesFailure({ error }),
                'Failed to update Trusted Certificates',
            ),
        ),
    );
};

const removeTrustedCertificates: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.removeTrustedCertificates.match),
        mergeMap((action) =>
            bulkOutcome(
                deps.apiClients.trustedCertificates.removeTrustedCertificatesV2({
                    trustedCertificateRemoveRequestDto: transformTrustedCertificateRemoveRequestModelToDto(action.payload.request),
                }),
                (result) => slice.actions.removeTrustedCertificatesSuccess({ result }),
                (error) => slice.actions.removeTrustedCertificatesFailure({ error }),
                'Failed to remove Trusted Certificates',
            ),
        ),
    );
};

const applyTrustedCertificates: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.applyTrustedCertificates.match),
        mergeMap((action) =>
            bulkOutcome(
                deps.apiClients.trustedCertificates.applyTrustedCertificatesV2({
                    trustedCertificateApplyRequestDto: transformTrustedCertificateApplyRequestModelToDto(action.payload.request),
                }),
                (result) => slice.actions.applyTrustedCertificatesSuccess({ result }),
                (error) => slice.actions.applyTrustedCertificatesFailure({ error }),
                'Failed to apply Trusted Certificates',
            ),
        ),
    );
};

// The certificate the detail page asked to trust may lie beyond the candidate page, so it is read on its own. Its
// subject only labels the picker row, so a failed read falls back to the UUID without an error.
const getPreselectedCandidate: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.getPreselectedCandidate.match),
        switchMap((action) =>
            deps.apiClients.certificates.getCertificate({ uuid: action.payload.uuid }).pipe(
                map((certificate) =>
                    slice.actions.getPreselectedCandidateSuccess({
                        candidate: {
                            uuid: certificate.uuid,
                            subjectDn: certificate.subjectDn,
                            issuerDn: certificate.issuerDn,
                            notAfter: certificate.notAfter,
                        } as CertificateListResponseModel,
                    }),
                ),
                catchError((error) =>
                    of(
                        slice.actions.getPreselectedCandidateFailure({
                            error: extractError(error, 'Failed to get the certificate to trust'),
                        }),
                    ),
                ),
            ),
        ),
    );
};

const epics = [
    listTrustedCertificates,
    getPlatformTrust,
    listCandidates,
    addTrustedCertificates,
    updateTrustedCertificates,
    removeTrustedCertificates,
    applyTrustedCertificates,
    getPreselectedCandidate,
];

export default epics;
