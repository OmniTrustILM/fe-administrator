import type { Action } from '@reduxjs/toolkit';
import type { AppEpic } from 'ducks';
import { EMPTY, merge, of, timer } from 'rxjs';
import { AjaxError } from 'rxjs/ajax';
import { catchError, endWith, filter, map, mergeMap, switchMap, takeUntil, takeWhile, tap, timeout } from 'rxjs/operators';
import { extractError, withReadableResponse } from 'utils/net';
import { extractComplianceErrors } from 'utils/raProfileValidation';
import { fileNameFromContentDisposition, triggerBlobDownload } from 'utils/download';
import { actions as alertActions } from './alerts';
import { actions as appRedirectActions } from './app-redirect';
import { actions as resourceActions } from './resource';

import * as slice from './certificates';
import { transformAttributeDescriptorDtoToModel, transformAttributeRequestModelToDto } from './transform/attributes';

import { store } from '../App';
import { BulkOperationResponseStatusEnum, Resource } from 'types/openapi';
import { LockWidgetNameEnum } from 'types/user-interface';
import { EntityType } from './filters';
import { actions as pagingActions, selectors as pagingSelectors } from './paging';
import {
    transformCertificateBulkDeleteRequestModelToDto,
    transformCertificateBulkDeleteResponseDtoToModel,
    transformCertificateBulkObjectModelToDto,
    transformCertificateComplianceCheckModelToDto,
    transformCertificateContentResponseDtoToModel,
    transformCertificateDetailResponseDtoToModel,
    transformCertificateHistoryDtoToModel,
    transformCertificateListResponseDtoToModel,
    transformCertificateObjectModelToDto,
    transformCertificateRegistrationRequestModelToDto,
    transformCertificateRekeyRequestModelToDto,
    transformCertificateRenewRequestModelToDto,
    transformCertificateRevokeRequestModelToDto,
    transformCertificateSignRequestModelToDto,
    transformCertificateUploadModelToDto,
    transformSearchRequestModelToDto,
} from './transform/certificates';
import { transformLocationResponseDtoToModel } from './transform/locations';
import { transformRaProfileResponseDtoToModel } from './transform/ra-profiles';
import { actions as userInterfaceActions } from './user-interface';

const listCertificates: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.listCertificates.match),
        switchMap((action) => {
            store.dispatch(pagingActions.list(EntityType.CERTIFICATE));
            return deps.apiClients.certificates
                .listCertificates({ certificateSearchRequestDto: transformSearchRequestModelToDto(action.payload) })
                .pipe(
                    mergeMap((list) =>
                        of(
                            slice.actions.listCertificatesSuccess(list.certificates.map(transformCertificateListResponseDtoToModel)),
                            pagingActions.listSuccess({ entity: EntityType.CERTIFICATE, totalItems: list.totalItems }),
                            userInterfaceActions.removeWidgetLock(LockWidgetNameEnum.ListOfCertificates),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            pagingActions.listFailure(EntityType.CERTIFICATE),
                            userInterfaceActions.insertWidgetLock(err, LockWidgetNameEnum.ListOfCertificates),
                        ),
                    ),
                );
        }),
    );
};

const getCertificateDetail: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.getCertificateDetail.match),
        switchMap((action) =>
            deps.apiClients.certificates.getCertificate({ uuid: action.payload.uuid }).pipe(
                switchMap((certificate) =>
                    of(
                        slice.actions.getCertificateDetailSuccess({
                            certificate: transformCertificateDetailResponseDtoToModel(certificate),
                        }),
                        userInterfaceActions.removeWidgetLock(LockWidgetNameEnum.CertificateDetailsWidget),
                    ),
                ),
                catchError((err) =>
                    of(
                        slice.actions.getCertificateDetailFailure({ error: extractError(err, 'Failed to get certificate detail') }),
                        userInterfaceActions.insertWidgetLock(err, LockWidgetNameEnum.CertificateDetailsWidget),
                    ),
                ),
            ),
        ),
    );
};

const getCertificateRelations: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.getCertificateRelations.match),
        switchMap((action) =>
            deps.apiClients.certificates.getCertificateRelations({ uuid: action.payload.uuid }).pipe(
                map((response) => slice.actions.getCertificateRelationsSuccess({ certificateRelations: response })),
                catchError((error) =>
                    of(
                        slice.actions.getCertificateRelationsFailure({ error: extractError(error, 'Failed to get certificate relations') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to get certificate relations' }),
                    ),
                ),
            ),
        ),
    );
};

const associateCertificate: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.associateCertificate.match),
        switchMap((action) => {
            const { uuid, certificateUuid, relation } = action.payload;
            const [successorUuid, predecessorUuid] = relation === 'successor' ? [certificateUuid, uuid] : [uuid, certificateUuid];

            return deps.apiClients.certificates.associateCertificates({ uuid: successorUuid, certificateUuid: predecessorUuid }).pipe(
                mergeMap(() => of(slice.actions.associateCertificateSuccess(action.payload))),
                catchError((err) =>
                    of(
                        slice.actions.associateCertificateFailure({ error: extractError(err, 'Failed to associate certificate') }),
                        appRedirectActions.fetchError({ error: err, message: 'Failed to associate certificate' }),
                    ),
                ),
            );
        }),
    );
};

const handleAssociateCertificateSuccess: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.associateCertificateSuccess.match),
        map((action) => slice.actions.getCertificateRelations({ uuid: action.payload.uuid })),
    );
};

const deassociateCertificate: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.deassociateCertificate.match),
        switchMap((action) => {
            // The relation is stored as (successorCertificateUuid, predecessorCertificateUuid) and the DELETE
            // endpoint expects {uuid} = successor and {certificateUuid} = predecessor. action.payload.uuid is the
            // certificate currently open in the UI; when the related certificate is its successor we must swap the
            // two UUIDs, otherwise the API cannot find the relation row and returns 404.
            const { uuid, certificateUuid, relation } = action.payload;
            const [successorUuid, predecessorUuid] = relation === 'successor' ? [certificateUuid, uuid] : [uuid, certificateUuid];

            return deps.apiClients.certificates
                .removeCertificateAssociation({ uuid: successorUuid, certificateUuid: predecessorUuid })
                .pipe(
                    mergeMap(() => of(slice.actions.deassociateCertificateSuccess(action.payload))),
                    catchError((err) =>
                        of(
                            slice.actions.deassociateCertificateFailure({
                                error: extractError(err, 'Failed to deassociate certificate'),
                            }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to deassociate certificate' }),
                        ),
                    ),
                );
        }),
    );
};

const handleDeassociateCertificateSuccess: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.deassociateCertificateSuccess.match),
        map((action) => slice.actions.getCertificateRelations({ uuid: action.payload.uuid })),
    );
};

const getCertificateValidationResult: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.getCertificateValidationResult.match),
        switchMap((action) =>
            deps.apiClients.certificates.getCertificateValidationResult({ uuid: action.payload.uuid }).pipe(
                map((result) => slice.actions.getCertificateValidationResultSuccess(result)),

                catchError((err) =>
                    of(
                        slice.actions.getCertificateValidationResultFailure({
                            error: extractError(err, 'Failed to get certificate validation result'),
                        }),
                        appRedirectActions.fetchError({ error: err, message: 'Failed to get certificate validation result' }),
                    ),
                ),
            ),
        ),
    );
};

const issueCertificate: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.issueCertificate.match),
        switchMap((action) =>
            deps.apiClients.clientOperations
                .issueCertificate({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                    clientCertificateIssueRequestDto: transformCertificateSignRequestModelToDto(action.payload.signRequest),
                })
                .pipe(
                    mergeMap((operation) => {
                        const success = slice.actions.issueCertificateSuccess({
                            uuid: operation.uuid,
                            certificateData: operation.certificateData,
                            requestAttributeWarnings: operation.requestAttributeWarnings,
                        });
                        // The form stays open to show lenient-validation warnings and links to the certificate itself.
                        if (operation.requestAttributeWarnings?.length) {
                            return of(success);
                        }
                        return of(success, appRedirectActions.redirect({ url: `../certificates/detail/${operation.uuid}` }));
                    }),

                    catchError((err) => {
                        const error = extractError(err, 'Failed to issue certificate');
                        const validationErrors = extractComplianceErrors(err);
                        if (validationErrors) {
                            return of(slice.actions.issueCertificateFailure({ error, validationErrors }));
                        }
                        return of(
                            slice.actions.issueCertificateFailure({ error }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to issue certificate' }),
                        );
                    }),
                ),
        ),
    );
};

const issueCertificateNew: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.issueCertificateNew.match),
        switchMap((action) =>
            deps.apiClients.clientOperations
                .issueExistingCertificate({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                    certificateUuid: action.payload.certificateUuid,
                })
                .pipe(
                    mergeMap((operation) =>
                        of(
                            slice.actions.issueCertificateSuccess({ uuid: operation.uuid, certificateData: operation.certificateData }),
                            appRedirectActions.redirect({ url: `../certificates/detail/${operation.uuid}` }),
                            alertActions.success('Issue new certificate operation successfully initiated'),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.issueCertificateFailure({ error: extractError(err, 'Failed to issue certificate') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to issue certificate' }),
                        ),
                    ),
                ),
        ),
    );
};

// A caller that shows its errors inline skips the global fetchError, but a 401 must still reach it: its reducer is
// what sends an expired session to the login page, and for a 401 it shows no toast that would repeat the error.
const expiredSession = (err: unknown, message: string) =>
    err instanceof AjaxError && err.status === 401 ? [appRedirectActions.fetchError({ error: err, message })] : [];

const isConnectorFailure = (err: unknown) => err instanceof AjaxError && err.status === 502;

const registerCertificate: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.registerCertificate.match),
        switchMap((action) =>
            deps.apiClients.clientOperations
                .registerCertificate({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                    clientCertificateRegistrationRequest: transformCertificateRegistrationRequestModelToDto(action.payload.registerRequest),
                })
                .pipe(
                    mergeMap((operation) =>
                        of(
                            slice.actions.registerCertificateSuccess({ uuid: operation.uuid }),
                            appRedirectActions.redirect({ url: `../certificates/detail/${operation.uuid}` }),
                            alertActions.success('Certificate pre-registration successfully created'),
                        ),
                    ),
                    catchError((err) => {
                        const error = extractError(err, 'Failed to register certificate');
                        const validationErrors = extractComplianceErrors(err);
                        if (action.payload.inlineErrors) {
                            return of(
                                slice.actions.registerCertificateFailure({ error, validationErrors }),
                                ...expiredSession(err, 'Failed to register certificate'),
                            );
                        }
                        if (validationErrors) {
                            return of(slice.actions.registerCertificateFailure({ error, validationErrors }));
                        }
                        return of(
                            slice.actions.registerCertificateFailure({ error }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to register certificate' }),
                        );
                    }),
                ),
        ),
    );
};

const completeRegisteredCertificate: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.completeRegisteredCertificate.match),
        switchMap((action) =>
            deps.apiClients.clientOperations
                .issueExistingCertificate({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                    certificateUuid: action.payload.certificateUuid,
                    clientCertificateIssueRequestDto: {
                        request: action.payload.request,
                        format: action.payload.format,
                        authorizationSecret: action.payload.authorizationSecret,
                        attributes: action.payload.attributes?.map(transformAttributeRequestModelToDto) ?? [],
                        tokenProfileUuid: action.payload.tokenProfileUuid,
                        keyUuid: action.payload.keyUuid,
                        signatureAttributes: action.payload.signatureAttributes?.map(transformAttributeRequestModelToDto),
                        csrAttributes: action.payload.csrAttributes?.map(transformAttributeRequestModelToDto),
                    },
                })
                .pipe(
                    mergeMap((operation) =>
                        of(
                            slice.actions.issueCertificateSuccess({ uuid: operation.uuid, certificateData: operation.certificateData }),
                            appRedirectActions.redirect({ url: `../certificates/detail/${operation.uuid}` }),
                            alertActions.success('Certificate issuance from registration successfully initiated'),
                        ),
                    ),
                    catchError((err) =>
                        // The Complete Registration dialog stays open on failure and renders both the error
                        // message and any compliance/validation errors inline, so it is the single source of
                        // truth. Skip the global fetchError toast (it would double-surface the same message) and
                        // the detail refetch (getCertificateDetail nulls certificateDetail, which would unmount
                        // the still-open dialog and discard everything the user typed).
                        of(
                            slice.actions.issueCertificateFailure({
                                error: extractError(err, 'Failed to complete certificate'),
                                validationErrors: extractComplianceErrors(err),
                            }),
                        ),
                    ),
                ),
        ),
    );
};

const revokeCertificate: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.revokeCertificate.match),
        switchMap((action) =>
            deps.apiClients.clientOperations
                .revokeCertificate({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                    certificateUuid: action.payload.uuid,
                    clientCertificateRevocationDto: transformCertificateRevokeRequestModelToDto(action.payload.revokeRequest),
                })
                .pipe(
                    mergeMap(() =>
                        of(
                            slice.actions.revokeCertificateSuccess({ uuid: action.payload.uuid }),
                            alertActions.success('Revoke certificate operation successfully initiated'),
                            slice.actions.getCertificateDetail({ uuid: action.payload.uuid }),
                            slice.actions.getCertificateHistory({ uuid: action.payload.uuid }),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.revokeCertificateFailure({ error: extractError(err, 'Failed to revoke certificate') }),
                            slice.actions.getCertificateDetail({ uuid: action.payload.uuid }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to revoke certificate' }),
                        ),
                    ),
                ),
        ),
    );
};

const renewCertificate: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.renewCertificate.match),
        switchMap((action) =>
            deps.apiClients.clientOperations
                .renewCertificate({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                    certificateUuid: action.payload.uuid,
                    clientCertificateRenewRequestDto: transformCertificateRenewRequestModelToDto(action.payload.renewRequest),
                })
                .pipe(
                    mergeMap((operation) =>
                        of(
                            slice.actions.renewCertificateSuccess({ uuid: operation.uuid }),
                            appRedirectActions.redirect({ url: `../certificates/detail/${operation.uuid}` }),
                        ),
                    ),

                    // The renew dialog stays open and shows the error inline: with a registration challenge in play a
                    // detached toast would hide which attempt failed, and each wrong challenge spends one attempt.
                    catchError((err) =>
                        of(
                            slice.actions.renewCertificateFailure({ error: extractError(err, 'Failed to renew certificate') }),
                            ...expiredSession(err, 'Failed to renew certificate'),
                        ),
                    ),
                ),
        ),
    );
};

const rekeyCertificate: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.rekeyCertificate.match),
        switchMap((action) =>
            deps.apiClients.clientOperations
                .rekeyCertificate({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                    certificateUuid: action.payload.uuid,
                    clientCertificateRekeyRequestDto: transformCertificateRekeyRequestModelToDto(action.payload.rekey),
                })
                .pipe(
                    mergeMap((operation) =>
                        of(
                            slice.actions.rekeyCertificateSuccess({ uuid: operation.uuid }),
                            appRedirectActions.redirect({ url: `../certificates/detail/${operation.uuid}` }),
                        ),
                    ),

                    // Shown inline by the rekey dialog, which stays open on failure (see renewCertificate).
                    catchError((err) =>
                        of(
                            slice.actions.rekeyCertificateFailure({ error: extractError(err, 'Failed to rekey certificate') }),
                            ...expiredSession(err, 'Failed to rekey certificate'),
                        ),
                    ),
                ),
        ),
    );
};

const manuallyIssueCertificate: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.manuallyIssueCertificate.match),
        mergeMap((action) =>
            deps.apiClients.clientOperations
                .manuallyIssueCertificate({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                    certificateUuid: action.payload.uuid,
                    manuallyIssueCertificateRequestDto: action.payload.uploadRequest,
                })
                .pipe(
                    mergeMap((certificate) =>
                        of(
                            slice.actions.manuallyIssueCertificateSuccess({
                                uuid: action.payload.uuid,
                                certificate: transformCertificateDetailResponseDtoToModel(certificate),
                            }),
                            alertActions.success('Certificate issued and pending operation finalized'),
                            slice.actions.getCertificateDetail({ uuid: action.payload.uuid }),
                            slice.actions.getCertificateHistory({ uuid: action.payload.uuid }),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.manuallyIssueCertificateFailure({
                                uuid: action.payload.uuid,
                                error: extractError(err, 'Failed to finalize certificate issuance'),
                            }),
                            slice.actions.getCertificateDetail({ uuid: action.payload.uuid }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to finalize certificate issuance' }),
                        ),
                    ),
                ),
        ),
    );
};

const manuallyConfirmRevoke: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.manuallyConfirmRevoke.match),
        mergeMap((action) =>
            deps.apiClients.clientOperations
                .manuallyConfirmRevoke({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                    certificateUuid: action.payload.uuid,
                })
                .pipe(
                    mergeMap(() =>
                        of(
                            slice.actions.manuallyConfirmRevokeSuccess({ uuid: action.payload.uuid }),
                            alertActions.success('Pending revocation confirmed'),
                            slice.actions.getCertificateDetail({ uuid: action.payload.uuid }),
                            slice.actions.getCertificateHistory({ uuid: action.payload.uuid }),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.manuallyConfirmRevokeFailure({
                                uuid: action.payload.uuid,
                                error: extractError(err, 'Failed to confirm revocation'),
                            }),
                            slice.actions.getCertificateDetail({ uuid: action.payload.uuid }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to confirm revocation' }),
                        ),
                    ),
                ),
        ),
    );
};

const cancelPendingCertificateOperation: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.cancelPendingCertificateOperation.match),
        mergeMap((action) =>
            deps.apiClients.clientOperations
                .cancelPendingCertificateOperation({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                    certificateUuid: action.payload.uuid,
                    cancelPendingCertificateRequestDto: { reason: action.payload.reason },
                })
                .pipe(
                    mergeMap((certificate) =>
                        of(
                            slice.actions.cancelPendingCertificateOperationSuccess({
                                uuid: action.payload.uuid,
                                certificate: transformCertificateDetailResponseDtoToModel(certificate),
                            }),
                            alertActions.success('Pending operation cancelled'),
                            slice.actions.getCertificateDetail({ uuid: action.payload.uuid }),
                            slice.actions.getCertificateHistory({ uuid: action.payload.uuid }),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.cancelPendingCertificateOperationFailure({
                                uuid: action.payload.uuid,
                                error: extractError(err, 'Failed to cancel pending operation'),
                            }),
                            slice.actions.getCertificateDetail({ uuid: action.payload.uuid }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to cancel pending operation' }),
                        ),
                    ),
                ),
        ),
    );
};

const getCertificateHistory: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.getCertificateHistory.match),
        switchMap((action) =>
            deps.apiClients.certificates.getCertificateEventHistory({ uuid: action.payload.uuid }).pipe(
                mergeMap((records) =>
                    of(
                        slice.actions.getCertificateHistorySuccess({
                            certificateHistory: records.map((record) => transformCertificateHistoryDtoToModel(record)),
                        }),
                        userInterfaceActions.removeWidgetLock(LockWidgetNameEnum.CertificateEventHistory),
                    ),
                ),

                catchError((err) =>
                    of(
                        slice.actions.getCertificateHistoryFailure({ error: extractError(err, 'Failed to get certificate history') }),
                        userInterfaceActions.insertWidgetLock(err, LockWidgetNameEnum.CertificateEventHistory),
                    ),
                ),
            ),
        ),
    );
};

const listCertificateLocations: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.listCertificateLocations.match),
        switchMap((action) =>
            deps.apiClients.certificates.listCertificateLocations({ certificateUuid: action.payload.uuid }).pipe(
                switchMap((locations) =>
                    of(
                        slice.actions.listCertificateLocationsSuccess({
                            certificateLocations: locations.map((location) => transformLocationResponseDtoToModel(location)),
                        }),
                        userInterfaceActions.removeWidgetLock(LockWidgetNameEnum.CertificationLocations),
                    ),
                ),

                catchError((err) =>
                    of(
                        slice.actions.listCertificateLocationsFailure({ error: extractError(err, 'Failed to list certificate locations') }),
                        userInterfaceActions.insertWidgetLock(err, LockWidgetNameEnum.CertificationLocations),
                    ),
                ),
            ),
        ),
    );
};

const deleteCertificate: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.deleteCertificate.match),
        switchMap((action) =>
            deps.apiClients.certificates.deleteCertificate({ uuid: action.payload.uuid }).pipe(
                mergeMap(() =>
                    of(
                        slice.actions.deleteCertificateSuccess({ uuid: action.payload.uuid }),
                        appRedirectActions.redirect({ url: '../../certificates' }),
                    ),
                ),

                catchError((err) =>
                    of(
                        slice.actions.deleteCertificateFailure({ error: extractError(err, 'Failed to delete certificate') }),
                        appRedirectActions.fetchError({ error: err, message: 'Failed to delete certificate' }),
                    ),
                ),
            ),
        ),
    );
};

// Core answers a certificate's allowed actions from its owner, groups and RA profile, so a change to them invalidates the answer.
const refreshAllowedActions = (uuid: string) =>
    resourceActions.listObjectAllowedActions({ resource: Resource.Certificates, uuids: [uuid] });

const updateGroup: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.updateGroup.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .updateCertificateObjects({
                    uuid: action.payload.uuid,
                    certificateUpdateObjectsDto: transformCertificateObjectModelToDto(action.payload.updateGroupRequest),
                })
                .pipe(
                    mergeMap(() =>
                        of(
                            slice.actions.updateGroupSuccess({
                                uuid: action.payload.uuid,
                            }),
                            slice.actions.getCertificateHistory({ uuid: action.payload.uuid }),
                            refreshAllowedActions(action.payload.uuid),
                            slice.actions.getCertificateDetail({ uuid: action.payload.uuid }),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.updateGroupFailure({ error: extractError(err, 'Failed to update group') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to update group' }),
                        ),
                    ),
                ),
        ),
    );
};

const deleteGroups: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.deleteGroups.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .updateCertificateObjects({
                    uuid: action.payload.uuid,
                    certificateUpdateObjectsDto: { groupUuids: [] },
                })
                .pipe(
                    mergeMap(() =>
                        of(
                            slice.actions.deleteGroupsSuccess({
                                uuid: action.payload.uuid,
                            }),
                            slice.actions.getCertificateHistory({ uuid: action.payload.uuid }),
                            refreshAllowedActions(action.payload.uuid),
                            slice.actions.getCertificateDetail({ uuid: action.payload.uuid }),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.deleteGroupsFailure({ error: extractError(err, 'Failed to delete group') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to delete group' }),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.deleteGroupsFailure({ error: extractError(err, 'Failed to delete group') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to delete group' }),
                        ),
                    ),
                ),
        ),
    );
};

const updateRaProfile: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.updateRaProfile.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .updateCertificateObjects({
                    uuid: action.payload.uuid,
                    certificateUpdateObjectsDto: transformCertificateObjectModelToDto(action.payload.updateRaProfileRequest),
                })
                .pipe(
                    switchMap(() =>
                        deps.apiClients.raProfiles
                            .getRaProfile({
                                authorityUuid: action.payload.authorityUuid,
                                raProfileUuid: action.payload.updateRaProfileRequest.raProfileUuid!,
                            })
                            .pipe(
                                mergeMap((raProfile) =>
                                    of(
                                        slice.actions.updateRaProfileSuccess({
                                            uuid: action.payload.uuid,
                                            raProfileUuid: action.payload.updateRaProfileRequest.raProfileUuid!,
                                            raProfile: transformRaProfileResponseDtoToModel(raProfile),
                                        }),
                                        slice.actions.getCertificateHistory({ uuid: action.payload.uuid }),
                                    ),
                                ),

                                catchError((err) =>
                                    of(
                                        slice.actions.updateRaProfileFailure({ error: extractError(err, 'Failed to update RA profile') }),
                                        appRedirectActions.fetchError({ error: err, message: 'Failed to update RA profile' }),
                                    ),
                                ),
                                // The switch has already gone through, so the certificate is re-read even when the lookup fails.
                                endWith(
                                    slice.actions.getCertificateDetail({ uuid: action.payload.uuid }),
                                    refreshAllowedActions(action.payload.uuid),
                                ),
                            ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.updateRaProfileFailure({ error: extractError(err, 'Failed to update RA profile') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to update RA profile' }),
                        ),
                    ),
                ),
        ),
    );
};

const deleteRaProfile: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.deleteRaProfile.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .updateCertificateObjects({
                    uuid: action.payload.uuid,
                    certificateUpdateObjectsDto: { raProfileUuid: '' },
                })
                .pipe(
                    mergeMap(() =>
                        of(
                            slice.actions.deleteRaProfileSuccess({
                                uuid: action.payload.uuid,
                            }),
                            slice.actions.getCertificateHistory({ uuid: action.payload.uuid }),
                            refreshAllowedActions(action.payload.uuid),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.deleteRaProfileFailure({ error: extractError(err, 'Failed to delete RA profile') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to delete RA profile' }),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.deleteRaProfileFailure({ error: extractError(err, 'Failed to delete RA profile') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to delete RA profile' }),
                        ),
                    ),
                ),
        ),
    );
};

const updateOwner: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.updateOwner.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .updateCertificateObjects({
                    uuid: action.payload.uuid,
                    certificateUpdateObjectsDto: action.payload.updateOwnerRequest,
                })
                .pipe(
                    mergeMap(() =>
                        of(
                            slice.actions.updateOwnerSuccess({
                                uuid: action.payload.uuid,
                                user: action.payload.user,
                            }),
                            slice.actions.getCertificateHistory({ uuid: action.payload.uuid }),
                            refreshAllowedActions(action.payload.uuid),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.updateOwnerFailure({ error: extractError(err, 'Failed to update owner') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to update owner' }),
                        ),
                    ),
                ),
        ),
    );
};

const deleteOwner: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.deleteOwner.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .updateCertificateObjects({
                    uuid: action.payload.uuid,
                    certificateUpdateObjectsDto: { ownerUuid: '' },
                })
                .pipe(
                    mergeMap(() =>
                        of(
                            slice.actions.deleteOwnerSuccess({
                                uuid: action.payload.uuid,
                            }),
                            slice.actions.getCertificateHistory({ uuid: action.payload.uuid }),
                            refreshAllowedActions(action.payload.uuid),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.deleteOwnerFailure({ error: extractError(err, 'Failed to delete owner') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to delete owner' }),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.deleteOwnerFailure({ error: extractError(err, 'Failed to delete owner') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to delete owner' }),
                        ),
                    ),
                ),
        ),
    );
};

const updateCertificateTrustedStatus: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.updateCertificateTrustedStatus.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .updateCertificateObjects({
                    uuid: action.payload.uuid,
                    certificateUpdateObjectsDto: action.payload.updateCertificateTrustedStatusRequest,
                })
                .pipe(
                    mergeMap(() =>
                        of(
                            slice.actions.updateCertificateTrustedStatusSuccess({
                                uuid: action.payload.uuid,
                                trustedCa: action.payload.updateCertificateTrustedStatusRequest.trustedCa,
                            }),
                            slice.actions.getCertificateHistory({ uuid: action.payload.uuid }),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.updateCertificateTrustedStatusFailure({
                                error: extractError(err, 'Failed to update certificate trusted status'),
                            }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to update certificate trusted status' }),
                        ),
                    ),
                ),
        ),
    );
};

const bulkUpdateGroup: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.bulkUpdateGroup.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .bulkUpdateCertificateObjects({
                    multipleCertificateObjectUpdateDto: transformCertificateBulkObjectModelToDto(action.payload),
                })
                .pipe(
                    mergeMap(() =>
                        of(
                            slice.actions.bulkUpdateGroupSuccess({
                                uuids: action.payload.certificateUuids!,
                            }),
                            alertActions.success('Update operation for selected certificates groups completed.'),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.updateOwnerFailure({ error: extractError(err, 'Failed to bulk update update group') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to bulk update update group' }),
                        ),
                    ),
                ),
        ),
    );
};

const bulkDeleteGroup: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.bulkDeleteGroup.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .bulkUpdateCertificateObjects({
                    multipleCertificateObjectUpdateDto: transformCertificateBulkObjectModelToDto({
                        certificateUuids: action.payload.certificateUuids,
                        groupUuids: [],
                    }),
                })
                .pipe(
                    mergeMap(() =>
                        of(
                            slice.actions.bulkDeleteGroupSuccess({
                                uuids: action.payload.certificateUuids,
                            }),
                            alertActions.success('Delete operation for selected certificates groups completed.'),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.updateOwnerFailure({ error: extractError(err, 'Failed to bulk delete certificates groups') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to bulk delete certificates groups' }),
                        ),
                    ),
                ),
        ),
    );
};

const bulkUpdateRaProfile: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.bulkUpdateRaProfile.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .bulkUpdateCertificateObjects({
                    multipleCertificateObjectUpdateDto: transformCertificateBulkObjectModelToDto(action.payload.raProfileRequest),
                })
                .pipe(
                    // Core switches the RA profiles in the background after answering and reports each failure as
                    // a notification, so the listing the success triggers cannot tell whether the switch worked.
                    // The success bumps the page's refresh token, so `PagedList` rebuilds the request. Replaying a
                    // captured one would, under `switchMap`, cancel a newer listing the user had started meanwhile.
                    mergeMap(() =>
                        of(
                            slice.actions.bulkUpdateRaProfileSuccess({ uuids: action.payload.raProfileRequest.certificateUuids ?? [] }),
                            alertActions.success(
                                'RA profile update for selected certificates initiated. Certificates that cannot be updated are reported in notifications.',
                            ),
                        ),
                    ),
                    catchError((err) =>
                        of(
                            slice.actions.bulkUpdateRaProfileFailure({
                                error: extractError(err, 'Failed to bulk update RA profile'),
                            }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to bulk update RA profile' }),
                        ),
                    ),
                ),
        ),
    );
};

const bulkDeleteRaProfile: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.bulkDeleteRaProfile.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .bulkUpdateCertificateObjects({
                    multipleCertificateObjectUpdateDto: transformCertificateBulkObjectModelToDto({
                        certificateUuids: action.payload.certificateUuids,
                        raProfileUuid: '',
                    }),
                })
                .pipe(
                    mergeMap(() =>
                        of(
                            slice.actions.bulkDeleteRaProfileSuccess({
                                uuids: action.payload.certificateUuids,
                            }),
                            alertActions.success('Delete operation for selected Certificates RA profiles completed.'),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.updateOwnerFailure({
                                error: extractError(err, 'Failed to bulk delete Certificates RA profiles'),
                            }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to bulk delete Certificates RA profiles' }),
                        ),
                    ),
                ),
        ),
    );
};

const bulkUpdateOwner: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.bulkUpdateOwner.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .bulkUpdateCertificateObjects({
                    multipleCertificateObjectUpdateDto: transformCertificateBulkObjectModelToDto(action.payload.request),
                })
                .pipe(
                    map(() =>
                        slice.actions.bulkUpdateOwnerSuccess({
                            uuids: action.payload.request.certificateUuids!,
                            user: action.payload.user,
                        }),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.updateOwnerFailure({ error: extractError(err, 'Failed to bulk update update owner') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to bulk update update owner' }),
                        ),
                    ),
                ),
        ),
    );
};

const bulkDeleteOwner: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.bulkDeleteOwner.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .bulkUpdateCertificateObjects({
                    multipleCertificateObjectUpdateDto: transformCertificateBulkObjectModelToDto({
                        certificateUuids: action.payload.certificateUuids,
                        ownerUuid: '',
                    }),
                })
                .pipe(
                    mergeMap(() =>
                        of(
                            slice.actions.bulkDeleteOwnerSuccess({
                                uuids: action.payload.certificateUuids,
                            }),
                            alertActions.success('Delete operation for selected certificates owners completed.'),
                        ),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.updateOwnerFailure({ error: extractError(err, 'Failed to bulk delete certificates owners') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to bulk delete certificates owners' }),
                        ),
                    ),
                ),
        ),
    );
};

const BULK_DELETE_REREAD_BASE_DELAY_MS = 1000;
const BULK_DELETE_MAX_REREADS = 5;
const BULK_DELETE_STILL_LISTED_MESSAGE =
    'Some certificates selected for deletion are still listed. Refresh the list later to see whether the deletion has finished.';
// Resets on every listing and outlasts the longest back-off step, so it only disarms a listener nothing answers.
const BULK_DELETE_REREAD_IDLE_MS = 90_000;

const bulkDelete: AppEpic = (action$, state, deps) => {
    // Core runs each bulk delete on its own, so a later delete's watch also waits for the earlier ones.
    const pendingUuids = new Set<string>();

    return action$.pipe(
        filter(slice.actions.bulkDelete.match),
        switchMap((action) => {
            const addedUuids = (action.payload.uuids ?? []).filter((uuid) => !pendingUuids.has(uuid));
            for (const uuid of addedUuids) pendingUuids.add(uuid);
            const forgetPending = () => pendingUuids.clear();

            const listings$ = action$.pipe(filter(slice.actions.listCertificatesSuccess.match));
            const stillListsDeleted = (listAction: ReturnType<typeof slice.actions.listCertificatesSuccess>) =>
                listAction.payload.some((certificate) => pendingUuids.has(certificate.uuid));

            // A background read keeps the selection, so a checked certificate it no longer lists is unticked here.
            const pruneSelection$ = (listAction: ReturnType<typeof slice.actions.listCertificatesSuccess>) => {
                const checkedRows = pagingSelectors.checkedRows(EntityType.CERTIFICATE)(state.value);
                const listedUuids = new Set(listAction.payload.map((certificate) => certificate.uuid));
                const stillListed = checkedRows.filter((uuid) => listedUuids.has(uuid));

                return stillListed.length === checkedRows.length
                    ? EMPTY
                    : of(pagingActions.setCheckedRows({ entity: EntityType.CERTIFICATE, checkedRows: stillListed }));
            };

            // Core deletes in the background after answering, so the read the success triggers can still
            // list the certificates. Each listing that does is followed by another read, backing off.
            const rereadUntilRemoved$ = listings$.pipe(
                timeout({
                    each: BULK_DELETE_REREAD_IDLE_MS,
                    with: () => {
                        forgetPending();
                        return EMPTY;
                    },
                }),
                takeWhile((listAction, attempt) => stillListsDeleted(listAction) && attempt < BULK_DELETE_MAX_REREADS, true),
                switchMap((listAction, attempt) => {
                    if (!stillListsDeleted(listAction)) {
                        forgetPending();
                        return pruneSelection$(listAction);
                    }
                    if (attempt >= BULK_DELETE_MAX_REREADS) {
                        forgetPending();
                        return merge(pruneSelection$(listAction), of(alertActions.info(BULK_DELETE_STILL_LISTED_MESSAGE)));
                    }
                    return merge(
                        pruneSelection$(listAction),
                        timer(BULK_DELETE_REREAD_BASE_DELAY_MS * 2 ** attempt).pipe(map(() => slice.actions.refreshListInBackground())),
                    );
                }),
                takeUntil(
                    action$.pipe(
                        filter(pagingActions.listFailure.match),
                        filter((listFailureAction) => listFailureAction.payload === EntityType.CERTIFICATE),
                        tap(forgetPending),
                    ),
                ),
            );

            return deps.apiClients.certificates
                .bulkDeleteCertificate({ removeCertificateDto: transformCertificateBulkDeleteRequestModelToDto(action.payload) })
                .pipe(
                    mergeMap((result) =>
                        merge(
                            of(
                                slice.actions.bulkDeleteSuccess({ response: transformCertificateBulkDeleteResponseDtoToModel(result) }),
                                alertActions.success('Delete operation for selected certificates initiated.'),
                            ),
                            rereadUntilRemoved$,
                        ),
                    ),

                    catchError((err) => {
                        for (const uuid of addedUuids) pendingUuids.delete(uuid);

                        return merge(
                            of(
                                slice.actions.bulkDeleteFailure({ error: extractError(err, 'Failed to bulk delete certificates') }),
                                appRedirectActions.fetchError({ error: err, message: 'Failed to bulk delete certificates' }),
                            ),
                            pendingUuids.size > 0 ? merge(rereadUntilRemoved$, of(slice.actions.refreshListInBackground())) : EMPTY,
                        );
                    }),
                );
        }),
    );
};

const BULK_EARLY_RENEWAL_ALERTS: Partial<Record<BulkOperationResponseStatusEnum, (message: string) => Action>> = {
    [BulkOperationResponseStatusEnum.Success]: alertActions.success,
    [BulkOperationResponseStatusEnum.Partial]: alertActions.info,
    [BulkOperationResponseStatusEnum.Failed]: alertActions.error,
};

const bulkRequestEarlyRenewal: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.bulkRequestEarlyRenewal.match),
        switchMap((action) =>
            deps.apiClients.certificates.bulkRequestEarlyRenewal({ bulkEarlyRenewalRequestDto: action.payload }).pipe(
                mergeMap((response) => {
                    const message = `Early renewal ${response.status}, ${response.failedItem} failed: ${response.message}`;
                    const alertAction = BULK_EARLY_RENEWAL_ALERTS[response.status] ?? alertActions.error;
                    const alert = alertAction(message);
                    return of(slice.actions.bulkRequestEarlyRenewalSuccess({ response }), alert);
                }),

                catchError((err) =>
                    of(
                        slice.actions.bulkRequestEarlyRenewalFailure({ error: extractError(err, 'Failed to request early renewal') }),
                        alertActions.error(extractError(err, 'Failed to request early renewal')),
                    ),
                ),
            ),
        ),
    );
};

const uploadCertificate: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.uploadCertificate.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .uploadAsync({ uploadCertificateRequestDto: transformCertificateUploadModelToDto(action.payload) })
                .pipe(
                    mergeMap(() =>
                        of(
                            slice.actions.uploadCertificateSuccess(),
                            alertActions.success('Certificate upload triggered. It will appear in the list shortly.'),
                        ),
                    ),
                    catchError((err) =>
                        of(
                            slice.actions.uploadCertificateFailure({ error: extractError(err, 'Failed to upload certificate') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to upload certificate' }),
                        ),
                    ),
                ),
        ),
    );
};

const getIssuanceAttributes: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.getIssuanceAttributes.match),
        switchMap((action) =>
            deps.apiClients.clientOperations
                .listIssueCertificateAttributes({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                })
                .pipe(
                    map((attributes) =>
                        slice.actions.getIssuanceAttributesSuccess({
                            raProfileUuid: action.payload.raProfileUuid,
                            issuanceAttributes: attributes.map((attribute) => transformAttributeDescriptorDtoToModel(attribute)),
                        }),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.getIssuanceAttributesFailure({ error: extractError(err, 'Failed to get issue attributes') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to get issue attributes' }),
                        ),
                    ),
                ),
        ),
    );
};

const getRegisterAttributes: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.getRegisterAttributes.match),
        switchMap((action) =>
            deps.apiClients.clientOperations
                .listRegisterCertificateAttributes({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                })
                .pipe(
                    map((attributes) =>
                        slice.actions.getRegisterAttributesSuccess({
                            raProfileUuid: action.payload.raProfileUuid,
                            registerAttributes: attributes.map((attribute) => transformAttributeDescriptorDtoToModel(attribute)),
                        }),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.getRegisterAttributesFailure({
                                raProfileUuid: action.payload.raProfileUuid,
                                error: extractError(err, 'Failed to get register attributes'),
                            }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to get register attributes' }),
                        ),
                    ),
                ),
        ),
    );
};

const listSupportedCertificateTypes: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.listSupportedCertificateTypes.match),
        switchMap((action) =>
            deps.apiClients.clientOperations
                .listSupportedCertificateTypes({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                })
                .pipe(
                    map((types) =>
                        slice.actions.listSupportedCertificateTypesSuccess({
                            raProfileUuid: action.payload.raProfileUuid,
                            certificateTypes: types.map((type) => type.certificateType),
                        }),
                    ),

                    // A Core without the lookup is not reported: the form then sends no type and Core issues X.509, as
                    // before. A connector that fails the lookup would fail the issuance too, so that is reported.
                    catchError((err) =>
                        of(
                            slice.actions.listSupportedCertificateTypesFailure({
                                raProfileUuid: action.payload.raProfileUuid,
                                error: extractError(err, 'Failed to list supported certificate types'),
                            }),
                            ...(isConnectorFailure(err)
                                ? [appRedirectActions.fetchError({ error: err, message: 'Failed to list supported certificate types' })]
                                : expiredSession(err, 'Failed to list supported certificate types')),
                        ),
                    ),
                ),
        ),
    );
};

const getRevocationAttributes: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.getRevocationAttributes.match),
        switchMap((action) =>
            deps.apiClients.clientOperations
                .listRevokeCertificateAttributes({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                })
                .pipe(
                    map((attributes) =>
                        slice.actions.getRevocationAttributesSuccess({
                            raProfileUuid: action.payload.raProfileUuid,
                            revocationAttributes: attributes.map((attribute) => transformAttributeDescriptorDtoToModel(attribute)),
                        }),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.getRevocationAttributesFailure({
                                error: extractError(err, 'Failed to get revocation attributes'),
                            }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to get revocation attributes' }),
                        ),
                    ),
                ),
        ),
    );
};

const checkCompliance: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.checkCompliance.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .checkCertificatesCompliance({
                    certificateComplianceCheckDto: transformCertificateComplianceCheckModelToDto(action.payload),
                })
                .pipe(
                    mergeMap(() =>
                        of(slice.actions.checkComplianceSuccess(), alertActions.success('Compliance Check for the certificates initiated')),
                    ),

                    catchError((err) =>
                        of(
                            slice.actions.checkComplianceFailed({ error: extractError(err, 'Failed to start compliance check') }),
                            appRedirectActions.fetchError({ error: err, message: 'Failed to start compliance check' }),
                        ),
                    ),
                ),
        ),
    );
};

// A 404 means the authority has no connector, so there is no schema: an outcome to render, not an error to report.
const isSchemaAbsent = (err: unknown) => (err as { status?: unknown })?.status === 404;

const getRenewAttributes: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.getRenewAttributes.match),
        switchMap((action) =>
            deps.apiClients.clientOperations
                .listRenewCertificateAttributes({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                })
                .pipe(
                    map((attributes) =>
                        slice.actions.getRenewAttributesSuccess({
                            renewAttributes: attributes.map((attribute) => transformAttributeDescriptorDtoToModel(attribute)),
                        }),
                    ),

                    catchError((err) => {
                        const failure = slice.actions.getRenewAttributesFailure({
                            error: extractError(err, 'Failed to get renew attributes'),
                        });
                        return isSchemaAbsent(err)
                            ? of(failure)
                            : of(failure, appRedirectActions.fetchError({ error: err, message: 'Failed to get renew attributes' }));
                    }),
                    takeUntil(action$.pipe(filter(slice.actions.clearRenewAttributes.match))),
                ),
        ),
    );
};

const getIdentifyAttributes: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.getIdentifyAttributes.match),
        switchMap((action) =>
            deps.apiClients.clientOperations
                .listIdentifyCertificateAttributes({
                    authorityUuid: action.payload.authorityUuid,
                    raProfileUuid: action.payload.raProfileUuid,
                })
                .pipe(
                    map((attributes) =>
                        slice.actions.getIdentifyAttributesSuccess({
                            identifyAttributes: attributes.map((attribute) => transformAttributeDescriptorDtoToModel(attribute)),
                        }),
                    ),

                    catchError((err) => {
                        const failure = slice.actions.getIdentifyAttributesFailure({
                            error: extractError(err, 'Failed to get identify attributes'),
                        });
                        return isSchemaAbsent(err)
                            ? of(failure)
                            : of(failure, appRedirectActions.fetchError({ error: err, message: 'Failed to get identify attributes' }));
                    }),
                    takeUntil(action$.pipe(filter(slice.actions.clearIdentifyAttributes.match))),
                ),
        ),
    );
};

const getCsrAttributes: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.getCsrAttributes.match),
        switchMap((action) =>
            deps.apiClients.certificates.getCsrGenerationAttributes({ raProfileUuid: action.payload.raProfileUuid }).pipe(
                map((attributes) =>
                    slice.actions.getCsrAttributesSuccess({
                        csrAttributes: attributes.map((attribute) => transformAttributeDescriptorDtoToModel(attribute)),
                    }),
                ),

                catchError((err) =>
                    of(
                        slice.actions.getCsrAttributesFailure({ error: extractError(err, 'Failed to get CSR generation attributes') }),
                        appRedirectActions.fetchError({ error: err, message: 'Failed to get CSR generation attributes' }),
                    ),
                ),

                // Cancel the in-flight fetch if the user clears the RA Profile.
                takeUntil(action$.pipe(filter(slice.actions.clearCsrAttributes.match))),
            ),
        ),
    );
};

const getCertificateContent: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.getCertificateContents.match),
        switchMap((action) =>
            deps.apiClients.certificates.getCertificateContent({ requestBody: action.payload.uuids }).pipe(
                map((list) =>
                    slice.actions.getCertificateContentsSuccess({
                        contents: list.map(transformCertificateContentResponseDtoToModel),
                        format: action.payload.format,
                        uuids: action.payload.uuids,
                    }),
                ),

                catchError((error) =>
                    of(
                        slice.actions.getCertificateContentsFailure({ error: extractError(error, 'Failed to download certificates') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to download certificates' }),
                    ),
                ),
            ),
        ),
    );
};

const listCertificateApprovals: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listCertificateApprovals.match),
        switchMap((action) =>
            deps.apiClients.certificates.listCertificateApprovals(action.payload).pipe(
                map((response) => slice.actions.listCertificateApprovalsSuccess({ approvals: response.approvals })),

                catchError((error) =>
                    of(
                        slice.actions.listCertificateApprovalsFailure({
                            error: extractError(error, 'Failed to list certificate approvals'),
                        }),
                        appRedirectActions.fetchError({ error, message: 'Failed to list certificate approvals' }),
                    ),
                ),
            ),
        ),
    );
};

const getCertificateChain: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.getCertificateChain.match),
        switchMap((action) =>
            deps.apiClients.certificates.getCertificateChain(action.payload).pipe(
                map((response) => slice.actions.getCertificateChainSuccess({ certificateChain: response })),

                catchError((error) =>
                    of(
                        slice.actions.getCertificateChainFailure({
                            error: extractError(error, 'Failed to get certificate chain'),
                        }),
                        appRedirectActions.fetchError({ error, message: 'Failed to get certificate chain' }),
                    ),
                ),
            ),
        ),
    );
};

const downloadCertificateChain: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.downloadCertificateChain.match),
        switchMap((action) =>
            deps.apiClients.certificates.downloadCertificateChain(action.payload).pipe(
                map((response) => slice.actions.downloadCertificateChainSuccess({ certificateChainDownloadContent: response })),

                catchError((error) =>
                    of(
                        slice.actions.downloadCertificateChainFailure({
                            error: extractError(error, 'Failed to download certificate chain'),
                        }),
                        appRedirectActions.fetchError({ error, message: 'Failed to download certificate chain' }),
                    ),
                ),
            ),
        ),
    );
};

const downloadCertificate: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.downloadCertificate.match),
        switchMap((action) =>
            deps.apiClients.certificates.downloadCertificate(action.payload).pipe(
                map((response) => slice.actions.downloadCertificateSuccess({ certificateDownloadContent: response })),

                catchError((error) =>
                    of(
                        slice.actions.downloadCertificateFailure({
                            error: extractError(error, 'Failed to download certificate'),
                        }),
                        appRedirectActions.fetchError({ error, message: 'Failed to download certificate' }),
                    ),
                ),
            ),
        ),
    );
};

const importCertificates: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.importCertificates.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .importCertificates({ certificateImportRequestDto: action.payload.certificateImportRequestDto })
                .pipe(
                    map((response) => slice.actions.importCertificatesSuccess({ results: response.results })),

                    catchError((error) =>
                        of(
                            slice.actions.importCertificatesFailure({
                                error: extractError(error, 'Failed to import certificates and keys'),
                            }),
                            appRedirectActions.fetchError({ error, message: 'Failed to import certificates and keys' }),
                        ),
                    ),
                ),
        ),
    );
};

const KEYSTORE_DOWNLOAD_FAILED = 'Failed to download the certificate with its private key';

const downloadKeystore: AppEpic = (action$, _state$, deps) =>
    action$.pipe(
        filter(slice.actions.downloadKeystore.match),
        switchMap((action) =>
            deps.apiClients.certificates
                .downloadKeystore(
                    { uuid: action.payload.uuid, certificateKeystoreRequestDto: action.payload.certificateKeystoreRequestDto },
                    { responseOpts: { response: 'raw' } },
                )
                .pipe(
                    tap((response) =>
                        triggerBlobDownload(
                            response.response,
                            fileNameFromContentDisposition(response.responseHeaders['content-disposition'], action.payload.fallbackName),
                        ),
                    ),
                    mergeMap(() =>
                        of(slice.actions.downloadKeystoreSuccess(), alertActions.success('Certificate downloaded with its private key.')),
                    ),
                    catchError((error) =>
                        withReadableResponse(error).pipe(
                            mergeMap((readable) =>
                                of(
                                    slice.actions.downloadKeystoreFailure({ error: extractError(readable, KEYSTORE_DOWNLOAD_FAILED) }),
                                    appRedirectActions.fetchError({ error: readable, message: KEYSTORE_DOWNLOAD_FAILED }),
                                ),
                            ),
                        ),
                    ),
                ),
        ),
    );

const archiveCertificate: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.archiveCertificate.match),
        switchMap((action) =>
            deps.apiClients.certificates.archiveCertificate(action.payload).pipe(
                mergeMap(() => {
                    return of(
                        slice.actions.archiveCertificateSuccess(action.payload),
                        alertActions.success('Archive operation for selected certificate completed.'),
                    );
                }),
                catchError((error) =>
                    of(
                        slice.actions.archiveCertificateFailure({ error: extractError(error, 'Failed to archive certificate') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to archive certificate' }),
                    ),
                ),
            ),
        ),
    );
};

const unarchiveCertificate: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.unarchiveCertificate.match),
        switchMap((action) =>
            deps.apiClients.certificates.unarchiveCertificate(action.payload).pipe(
                mergeMap(() => {
                    return of(
                        slice.actions.unarchiveCertificateSuccess(action.payload),
                        alertActions.success('Unarchive operation for selected certificate completed.'),
                    );
                }),
                catchError((error) =>
                    of(
                        slice.actions.unarchiveCertificateFailure({ error: extractError(error, 'Failed to unarchive certificate') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to unarchive certificate' }),
                    ),
                ),
            ),
        ),
    );
};

const bulkArchiveCertificates: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.bulkArchiveCertificate.match),
        switchMap((action) =>
            deps.apiClients.certificates.bulkArchiveCertificate({ requestBody: action.payload.uuids }).pipe(
                mergeMap(() => {
                    const currentState = state$.value;
                    return of(
                        slice.actions.bulkArchiveCertificateSuccess(action.payload),
                        alertActions.success('Archive operation for selected certificates completed.'),
                        slice.actions.listCertificates({
                            ...action.payload.filters,
                            includeArchived: currentState.certificates.isIncludeArchived,
                        }),
                    );
                }),
                catchError((error) =>
                    of(
                        slice.actions.bulkArchiveCertificateFailure({ error: extractError(error, 'Failed to bulk archive certificates') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to bulk archive certificates' }),
                    ),
                ),
            ),
        ),
    );
};

const bulkUnarchiveCertificates: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.bulkUnarchiveCertificate.match),
        switchMap((action) =>
            deps.apiClients.certificates.bulkUnarchiveCertificate({ requestBody: action.payload.uuids }).pipe(
                mergeMap(() => {
                    const currentState = state$.value;
                    return of(
                        slice.actions.bulkUnarchiveCertificateSuccess(action.payload),
                        alertActions.success('Unarchive operation for selected certificates completed.'),
                        slice.actions.listCertificates({
                            ...action.payload.filters,
                            includeArchived: currentState.certificates.isIncludeArchived,
                        }),
                    );
                }),
                catchError((error) =>
                    of(
                        slice.actions.bulkUnarchiveCertificateFailure({
                            error: extractError(error, 'Failed to bulk unarchive certificates'),
                        }),
                        appRedirectActions.fetchError({ error, message: 'Failed to bulk unarchive certificates' }),
                    ),
                ),
            ),
        ),
    );
};

const epics = [
    listCertificates,
    getCertificateDetail,
    getCertificateRelations,
    associateCertificate,
    deassociateCertificate,
    handleAssociateCertificateSuccess,
    handleDeassociateCertificateSuccess,
    getCertificateValidationResult,
    issueCertificate,
    issueCertificateNew,
    registerCertificate,
    completeRegisteredCertificate,
    revokeCertificate,
    renewCertificate,
    rekeyCertificate,
    manuallyIssueCertificate,
    manuallyConfirmRevoke,
    cancelPendingCertificateOperation,
    getCertificateHistory,
    listCertificateLocations,
    deleteCertificate,
    updateGroup,
    deleteGroups,
    bulkDeleteGroup,
    updateRaProfile,
    deleteRaProfile,
    bulkDeleteRaProfile,
    updateCertificateTrustedStatus,
    updateOwner,
    bulkDeleteOwner,
    deleteOwner,
    bulkUpdateGroup,
    bulkUpdateRaProfile,
    bulkUpdateOwner,
    bulkDelete,
    bulkRequestEarlyRenewal,
    uploadCertificate,
    getIssuanceAttributes,
    getRegisterAttributes,
    listSupportedCertificateTypes,
    getRevocationAttributes,
    getRenewAttributes,
    getIdentifyAttributes,
    checkCompliance,
    getCsrAttributes,
    getCertificateContent,
    listCertificateApprovals,
    getCertificateChain,
    downloadCertificateChain,
    downloadCertificate,
    importCertificates,
    downloadKeystore,
    archiveCertificate,
    unarchiveCertificate,
    bulkArchiveCertificates,
    bulkUnarchiveCertificates,
];

export default epics;
