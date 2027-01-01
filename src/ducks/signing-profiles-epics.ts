import type { AppEpic, EpicDependencies } from 'ducks';
import { EMPTY, of, throwError } from 'rxjs';
import { catchError, expand, filter, map, mergeMap, switchMap, toArray } from 'rxjs/operators';
import type { UnknownAction } from '@reduxjs/toolkit';
import { AjaxError } from 'rxjs/ajax';
import { extractError, extractErrorReason } from 'utils/net';
import { joinSentences, refusalOf } from 'utils/refusal';
import { isContentSigningWorkflowType } from 'utils/signing-workflow-type';

import { LockWidgetNameEnum } from 'types/user-interface';
import { actions as alertActions } from './alerts';
import { actions as appRedirectActions, expiredSessionActions, isExpiredSession } from './app-redirect';
import { EntityType } from './filters';
import { actions as pagingActions, selectors as pagingSelectors, entityListParams, listParamsAfterDelete } from './paging';
import { type SaveFailure, slice } from './signing-profiles';
import { isEligibleTimestampSource } from 'utils/timestamp-source';
import { transformSearchRequestModelToDto } from './transform/certificates';
import { transformConnectorDtoV2ToModel } from './transform/connectors';
import {
    ConnectorInterface,
    FeatureFlag,
    FilterConditionOperator,
    FilterFieldSource,
    type SigningProfileDto,
    type SigningProfileListDto,
    SigningScheme,
    SigningWorkflowType,
} from 'types/openapi';
import { actions as userInterfaceActions } from './user-interface';
import { store } from '../App';

const listSigningProfiles: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listSigningProfiles.match),
        switchMap((action) => {
            store.dispatch(pagingActions.list(EntityType.SIGNING_PROFILE));
            return deps.apiClients.signingProfiles
                .listSigningProfiles({ searchRequestDto: action.payload ? transformSearchRequestModelToDto(action.payload) : {} })
                .pipe(
                    switchMap((response) =>
                        of(
                            slice.actions.listSigningProfilesSuccess({
                                signingProfiles: response.items ?? [],
                            }),
                            pagingActions.listSuccess({ entity: EntityType.SIGNING_PROFILE, totalItems: response.totalItems ?? 0 }),
                            userInterfaceActions.removeWidgetLock(LockWidgetNameEnum.ListOfSigningProfiles),
                        ),
                    ),
                    catchError((error) =>
                        of(
                            slice.actions.listSigningProfilesFailure({ error: extractError(error, 'Failed to get Signing Profiles list') }),
                            pagingActions.listFailure(EntityType.SIGNING_PROFILE),
                            userInterfaceActions.insertWidgetLock(error, LockWidgetNameEnum.ListOfSigningProfiles),
                        ),
                    ),
                );
        }),
    );
};

const getSigningProfile: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.getSigningProfile.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles.getSigningProfile({ uuid: action.payload.uuid, version: action.payload.version }).pipe(
                switchMap((detail) =>
                    of(
                        slice.actions.getSigningProfileSuccess({ signingProfile: detail }),
                        userInterfaceActions.removeWidgetLock(LockWidgetNameEnum.SigningProfileDetails),
                    ),
                ),
                catchError((error) =>
                    of(
                        slice.actions.getSigningProfileFailure({ error: extractError(error, 'Failed to get Signing Profile details') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to get Signing Profile details' }),
                        userInterfaceActions.insertWidgetLock(error, LockWidgetNameEnum.SigningProfileDetails),
                    ),
                ),
            ),
        ),
    );
};

const listSigningProfileSearchableFields: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listSigningProfileSearchableFields.match),
        switchMap(() =>
            deps.apiClients.signingProfiles.listSigningProfileSearchableFields().pipe(
                map((fields) => slice.actions.listSigningProfileSearchableFieldsSuccess({ searchableFields: fields })),
                catchError((error) =>
                    of(
                        slice.actions.listSigningProfileSearchableFieldsFailure({
                            error: extractError(error, 'Failed to get Signing Profile searchable fields'),
                        }),
                    ),
                ),
            ),
        ),
    );
};

const unprocessable = 422;

/** A refusal of a save raises Core's summary as an alert, and the form shows each cause beside the field it names. */
function saveFailureActions(error: Error, requestId: string, headline: string, failure: (payload: SaveFailure) => UnknownAction) {
    const refusal = error instanceof AjaxError && error.status === unprocessable ? refusalOf(error.response) : undefined;
    if (refusal) return of(failure({ requestId, refusal }), alertActions.error(joinSentences(headline, refusal.detail)));
    return of(failure({ requestId }), appRedirectActions.fetchError({ error, message: headline }));
}

const createSigningProfile: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.createSigningProfile.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles
                .createSigningProfile({ signingProfileRequestDto: action.payload.signingProfileRequestDto })
                .pipe(
                    mergeMap((created) =>
                        of(
                            slice.actions.createSigningProfileSuccess({ signingProfile: created }),
                            appRedirectActions.redirect({ url: `../signingprofiles/detail/${created.uuid}` }),
                        ),
                    ),
                    catchError((error) =>
                        saveFailureActions(
                            error,
                            action.payload.requestId,
                            'Failed to create Signing Profile',
                            slice.actions.createSigningProfileFailure,
                        ),
                    ),
                ),
        ),
    );
};

const updateSigningProfile: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.updateSigningProfile.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles
                .updateSigningProfile({
                    uuid: action.payload.uuid,
                    signingProfileRequestDto: action.payload.signingProfileRequestDto,
                })
                .pipe(
                    mergeMap((updated) =>
                        of(
                            slice.actions.updateSigningProfileSuccess({ signingProfile: updated }),
                            appRedirectActions.redirect({ url: `../../signingprofiles/detail/${updated.uuid}` }),
                        ),
                    ),
                    catchError((error) =>
                        saveFailureActions(
                            error,
                            action.payload.requestId,
                            'Failed to update Signing Profile',
                            slice.actions.updateSigningProfileFailure,
                        ),
                    ),
                ),
        ),
    );
};

const deleteSigningProfile: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.deleteSigningProfile.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles.deleteSigningProfile({ uuid: action.payload.uuid }).pipe(
                mergeMap(() =>
                    of(
                        slice.actions.deleteSigningProfileSuccess({ uuid: action.payload.uuid }),
                        appRedirectActions.redirect({ url: '../../signingprofiles' }),
                    ),
                ),
                catchError((error) =>
                    of(
                        slice.actions.deleteSigningProfileFailure({ error: extractError(error, 'Failed to delete Signing Profile') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to delete Signing Profile' }),
                    ),
                ),
            ),
        ),
    );
};

const enableSigningProfile: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.enableSigningProfile.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles.enableSigningProfile({ uuid: action.payload.uuid }).pipe(
                map(() => slice.actions.enableSigningProfileSuccess({ uuid: action.payload.uuid })),
                catchError((error) =>
                    of(
                        slice.actions.enableSigningProfileFailure({ error: extractError(error, 'Failed to enable Signing Profile') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to enable Signing Profile' }),
                    ),
                ),
            ),
        ),
    );
};

const disableSigningProfile: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.disableSigningProfile.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles.disableSigningProfile({ uuid: action.payload.uuid }).pipe(
                map(() => slice.actions.disableSigningProfileSuccess({ uuid: action.payload.uuid })),
                catchError((error) =>
                    of(
                        slice.actions.disableSigningProfileFailure({ error: extractError(error, 'Failed to disable Signing Profile') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to disable Signing Profile' }),
                    ),
                ),
            ),
        ),
    );
};

const bulkDeleteSigningProfiles: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.bulkDeleteSigningProfiles.match),
        switchMap((action) => {
            // Snapshot paging *before* the delete resolves — PagedList fires an immediate
            // pre-commit re-fetch on delete whose listSuccess can overwrite totalItems.
            const paramsBeforeDelete = entityListParams(EntityType.SIGNING_PROFILE, state$.value);
            const totalBeforeDelete = pagingSelectors.totalItems(EntityType.SIGNING_PROFILE)(state$.value);

            return deps.apiClients.signingProfiles.bulkDeleteSigningProfiles({ requestBody: action.payload.uuids }).pipe(
                mergeMap((errors) => {
                    const successAction = slice.actions.bulkDeleteSigningProfilesSuccess({ uuids: action.payload.uuids, errors });
                    // Per-item failures are reported in `errors`; the rest were deleted server-side.
                    const deletedCount = action.payload.uuids.length - errors.length;
                    if (deletedCount === 0) {
                        return of(successAction);
                    }

                    const listParams = listParamsAfterDelete(paramsBeforeDelete, totalBeforeDelete, deletedCount);
                    const pageNumberChanged = listParams.pageNumber !== paramsBeforeDelete.pageNumber;

                    return of(
                        successAction,
                        // Success alert only when every selected profile was deleted; partial
                        // failures surface through bulkDeleteErrorMessages instead.
                        ...(errors.length === 0 ? [alertActions.success('Selected Signing Profiles successfully deleted.')] : []),
                        // Only re-align the paging slice when the deletion emptied the current page
                        // and we had to step back; otherwise the re-fetch below is enough.
                        ...(pageNumberChanged
                            ? [
                                  pagingActions.setPagination({
                                      entity: EntityType.SIGNING_PROFILE,
                                      pageNumber: listParams.pageNumber,
                                      pageSize: listParams.itemsPerPage,
                                  }),
                              ]
                            : []),
                        slice.actions.listSigningProfiles(listParams),
                    );
                }),
                catchError((error) =>
                    of(
                        slice.actions.bulkDeleteSigningProfilesFailure({ error: extractError(error, 'Failed to delete Signing Profiles') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to delete Signing Profiles' }),
                    ),
                ),
            );
        }),
    );
};

const bulkEnableSigningProfiles: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.bulkEnableSigningProfiles.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles.bulkEnableSigningProfiles({ requestBody: action.payload.uuids }).pipe(
                map(() => slice.actions.bulkEnableSigningProfilesSuccess({ uuids: action.payload.uuids })),
                catchError((error) =>
                    of(
                        slice.actions.bulkEnableSigningProfilesFailure({ error: extractError(error, 'Failed to enable Signing Profiles') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to enable Signing Profiles' }),
                    ),
                ),
            ),
        ),
    );
};

const bulkDisableSigningProfiles: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.bulkDisableSigningProfiles.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles.bulkDisableSigningProfiles({ requestBody: action.payload.uuids }).pipe(
                mergeMap((errors) =>
                    of(
                        slice.actions.bulkDisableSigningProfilesSuccess({ uuids: action.payload.uuids, errors }),
                        ...errors.map((error) => alertActions.error(error.message)),
                    ),
                ),
                catchError((error) =>
                    of(
                        slice.actions.bulkDisableSigningProfilesFailure({
                            error: extractError(error, 'Failed to disable Signing Profiles'),
                        }),
                        appRedirectActions.fetchError({ error, message: 'Failed to disable Signing Profiles' }),
                    ),
                ),
            ),
        ),
    );
};

const activateTsp: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.activateTsp.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles
                .activateTsp({
                    signingProfileUuid: action.payload.signingProfileUuid,
                    tspProfileUuid: action.payload.tspProfileUuid,
                })
                .pipe(
                    map((details) => slice.actions.activateTspSuccess({ tspActivationDetails: details })),
                    catchError((error) =>
                        of(
                            slice.actions.activateTspFailure({ error: extractError(error, 'Failed to activate TSP') }),
                            appRedirectActions.fetchError({ error, message: 'Failed to activate TSP' }),
                        ),
                    ),
                ),
        ),
    );
};

const deactivateTsp: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.deactivateTsp.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles.deactivateTsp({ uuid: action.payload.uuid }).pipe(
                map(() => slice.actions.deactivateTspSuccess({ uuid: action.payload.uuid })),
                catchError((error) =>
                    of(
                        slice.actions.deactivateTspFailure({ error: extractError(error, 'Failed to deactivate TSP') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to deactivate TSP' }),
                    ),
                ),
            ),
        ),
    );
};

const getTspActivationDetails: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.getTspActivationDetails.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles.getTspActivationDetails({ uuid: action.payload.uuid }).pipe(
                map((details) => slice.actions.getTspActivationDetailsSuccess({ tspActivationDetails: details })),
                catchError((error) =>
                    of(
                        slice.actions.getTspActivationDetailsFailure({
                            error: extractError(error, 'Failed to get TSP activation details'),
                        }),
                    ),
                ),
            ),
        ),
    );
};

const listSupportedProtocols: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listSupportedProtocols.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles.listSupportedProtocols({ signingWorkflowType: action.payload.workflowType }).pipe(
                map((protocols) => slice.actions.listSupportedProtocolsSuccess({ supportedProtocols: protocols })),
                catchError((error) =>
                    of(
                        slice.actions.listSupportedProtocolsFailure({
                            error: extractError(error, 'Failed to get supported protocols'),
                        }),
                    ),
                ),
            ),
        ),
    );
};

const listSigningCertificates: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listSigningCertificates.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles
                .listSigningCertificates({
                    signingWorkflowType: action.payload.workflowType,
                    qualifiedTimestamp: action.payload.qualifiedTimestamp,
                    requireNonRepudiation: action.payload.requireNonRepudiation,
                    requiredExtendedKeyUsageOids: action.payload.requiredExtendedKeyUsageOids,
                })
                .pipe(
                    map((certificates) => slice.actions.listSigningCertificatesSuccess({ signingCertificates: certificates })),
                    catchError((error) =>
                        of(
                            slice.actions.listSigningCertificatesFailure({
                                error: extractError(error, 'Failed to get signing certificates'),
                            }),
                        ),
                    ),
                ),
        ),
    );
};

const listSignatureAttributesForCertificate: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listSignatureAttributesForCertificate.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles.listSignatureAttributesForCertificate({ certificateUuid: action.payload.certificateUuid }).pipe(
                map((descriptors) => slice.actions.listSignatureAttributesForCertificateSuccess({ attributeDescriptors: descriptors })),
                catchError((error) =>
                    of(
                        slice.actions.listSignatureAttributesForCertificateFailure({
                            error: extractError(error, 'Failed to get signature attributes for certificate'),
                        }),
                    ),
                ),
            ),
        ),
    );
};

const listContentSigningProfileAttributes: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listContentSigningProfileAttributes.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles.listSignatureFormattingConnectorContentSigningAttributes(action.payload).pipe(
                map(({ signingProfileAttributes, signingRequestAttributes }) =>
                    slice.actions.listContentSigningProfileAttributesSuccess({
                        signingProfileAttributes: signingProfileAttributes ?? [],
                        signingRequestAttributes: signingRequestAttributes ?? [],
                    }),
                ),
                catchError((error) => of(slice.actions.listContentSigningProfileAttributesFailure({ reason: extractErrorReason(error) }))),
            ),
        ),
    );
};

const listSignatureFormattingConnectorAttributes: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listSignatureFormattingConnectorAttributes.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles
                .listSignatureFormattingConnectorAttributes({
                    connectorUuid: action.payload.connectorUuid,
                    signingProfileUuid: action.payload.signingProfileUuid,
                })
                .pipe(
                    map((descriptors) =>
                        slice.actions.listSignatureFormattingConnectorAttributesSuccess({ attributeDescriptors: descriptors }),
                    ),
                    catchError((error) =>
                        of(
                            slice.actions.listSignatureFormattingConnectorAttributesFailure({
                                error: extractError(error, 'Failed to get signature formatting connector attributes'),
                            }),
                        ),
                    ),
                ),
        ),
    );
};

const listSigningRecordsForSigningProfile: AppEpic = (action$, state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listSigningRecordsForSigningProfile.match),
        switchMap((action) => {
            const searchRequest = { filters: [] };
            return deps.apiClients.signingProfiles
                .listSigningRecordsForSigningProfile({ uuid: action.payload.uuid, searchRequestDto: searchRequest })
                .pipe(
                    map((response) => slice.actions.listSigningRecordsForSigningProfileSuccess({ signingRecords: response })),
                    catchError((error) =>
                        of(
                            slice.actions.listSigningRecordsForSigningProfileFailure({
                                error: extractError(error, 'Failed to get signing records for Signing Profile'),
                            }),
                        ),
                    ),
                );
        }),
    );
};

/** Raw signing has no formatting connector. */
function formattingConnectorFeatureOf(workflowType: SigningWorkflowType): FeatureFlag | undefined {
    if (isContentSigningWorkflowType(workflowType)) return FeatureFlag.ContentSigning;
    return workflowType === SigningWorkflowType.Timestamping ? FeatureFlag.Timestamping : undefined;
}

const readFormattingConnectors = (apiClients: EpicDependencies['apiClients'], feature: FeatureFlag) =>
    apiClients.connectorsV2
        .listConnectorsV2({
            searchRequestDto: {
                pageNumber: 1,
                itemsPerPage: 1000,
                filters: [
                    {
                        fieldSource: FilterFieldSource.Property,
                        fieldIdentifier: 'CONNECTOR_FEATURES',
                        condition: FilterConditionOperator.Equals,
                        value: feature,
                    },
                    {
                        fieldSource: FilterFieldSource.Property,
                        fieldIdentifier: 'CONNECTOR_INTERFACE',
                        condition: FilterConditionOperator.Equals,
                        value: ConnectorInterface.SignatureFormatting,
                    },
                ],
            },
        })
        .pipe(map((page) => page.items));

const listSignatureFormattingConnectors: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listSignatureFormattingConnectors.match),
        switchMap((action) => {
            const feature = formattingConnectorFeatureOf(action.payload.workflowType);
            if (!feature) return of(slice.actions.listSignatureFormattingConnectorsSuccess({ connectors: [] }));
            return readFormattingConnectors(deps.apiClients, feature).pipe(
                map((connectors) =>
                    slice.actions.listSignatureFormattingConnectorsSuccess({ connectors: connectors.map(transformConnectorDtoV2ToModel) }),
                ),
                catchError((error) => of(slice.actions.listSignatureFormattingConnectorsFailure({ reason: extractErrorReason(error) }))),
            );
        }),
    );
};

const listSignatureFormattingConnectorDeclarations: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listSignatureFormattingConnectorDeclarations.match),
        switchMap((action) => {
            const { connectorUuid, signingProfileUuid } = action.payload;
            return deps.apiClients.signingProfiles.listSignatureFormattingConnectorDeclarations({ connectorUuid, signingProfileUuid }).pipe(
                map((declarations) => slice.actions.listSignatureFormattingConnectorDeclarationsSuccess({ connectorUuid, declarations })),
                catchError((error) =>
                    of(
                        slice.actions.listSignatureFormattingConnectorDeclarationsFailure({
                            connectorUuid,
                            reason: extractErrorReason(error),
                        }),
                    ),
                ),
            );
        }),
    );
};

const DECLARATIONS_CONCURRENCY = 8;

/** Reads what every content-signing connector declares. One unreadable connector leaves the types of the others usable. */
const listDeclaredWorkflowTypes: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.listDeclaredWorkflowTypes.match),
        switchMap((action) => {
            const { signingProfileUuid } = action.payload;
            const readDeclarations = (connectorUuid: string) =>
                deps.apiClients.signingProfiles.listSignatureFormattingConnectorDeclarations({ connectorUuid, signingProfileUuid }).pipe(
                    map((declarations) => ({
                        connectorUuid,
                        workflowTypes: declarations.flatMap(({ workflowType }) => workflowType ?? []),
                    })),
                    catchError((error) =>
                        isExpiredSession(error) ? throwError(() => error) : of({ connectorUuid, workflowTypes: undefined }),
                    ),
                );
            return readFormattingConnectors(deps.apiClients, FeatureFlag.ContentSigning).pipe(
                mergeMap((connectors) => connectors),
                mergeMap((connector) => readDeclarations(connector.uuid), DECLARATIONS_CONCURRENCY),
                toArray(),
                map((answers) =>
                    slice.actions.listDeclaredWorkflowTypesSuccess({
                        workflowTypesByConnector: Object.fromEntries(
                            answers.flatMap(({ connectorUuid, workflowTypes }) => (workflowTypes ? [[connectorUuid, workflowTypes]] : [])),
                        ),
                        hasUnreadableConnector: answers.some(({ workflowTypes }) => workflowTypes === undefined),
                    }),
                ),
                catchError((error) => of(slice.actions.listDeclaredWorkflowTypesFailure(), ...expiredSessionActions(error))),
            );
        }),
    );
};

const activateIlmNative: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.activateIlmNative.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles.activateIlmNative({ uuid: action.payload.uuid }).pipe(
                map(() => slice.actions.activateIlmNativeSuccess({ uuid: action.payload.uuid })),
                catchError((error) =>
                    of(
                        slice.actions.activateIlmNativeFailure({ error: extractError(error, 'Failed to activate ILM Native') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to activate ILM Native' }),
                    ),
                ),
            ),
        ),
    );
};

const deactivateIlmNative: AppEpic = (action$, _state$, deps) => {
    return action$.pipe(
        filter(slice.actions.deactivateIlmNative.match),
        switchMap((action) =>
            deps.apiClients.signingProfiles.deactivateIlmNative({ uuid: action.payload.uuid }).pipe(
                map(() => slice.actions.deactivateIlmNativeSuccess({ uuid: action.payload.uuid })),
                catchError((error) =>
                    of(
                        slice.actions.deactivateIlmNativeFailure({ error: extractError(error, 'Failed to deactivate ILM Native') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to deactivate ILM Native' }),
                    ),
                ),
            ),
        ),
    );
};

const TIMESTAMP_SOURCE_PAGE_SIZE = 1000;
const TIMESTAMP_SOURCE_DETAIL_CONCURRENCY = 8;

type CandidateRead = { listed: SigningProfileListDto; listPosition: number } & (
    | { readable: true; detail: SigningProfileDto }
    | { readable: false }
);

const inListOrder = (reads: CandidateRead[]) => [...reads].sort((a, b) => a.listPosition - b.listPosition);

/** Each candidate's detail is read to decide its eligibility. The list response lacks the managed signing type and the default policy ID. */
const listTimestampSourceCandidates: AppEpic = (action$, _state$, deps) => {
    const readPage = (pageNumber: number) =>
        deps.apiClients.signingProfiles
            .listSigningProfiles({
                searchRequestDto: {
                    pageNumber,
                    itemsPerPage: TIMESTAMP_SOURCE_PAGE_SIZE,
                    filters: [
                        {
                            fieldSource: FilterFieldSource.Property,
                            fieldIdentifier: 'SIGNING_PROFILE_WORKFLOW_TYPE',
                            condition: FilterConditionOperator.Equals,
                            value: SigningWorkflowType.Timestamping,
                        },
                        {
                            fieldSource: FilterFieldSource.Property,
                            fieldIdentifier: 'SIGNING_PROFILE_SIGNING_SCHEME',
                            condition: FilterConditionOperator.Equals,
                            value: SigningScheme.Managed,
                        },
                    ],
                },
            })
            .pipe(map((response) => ({ pageNumber, response })));
    const readDetail = (listed: SigningProfileListDto, listPosition: number) =>
        deps.apiClients.signingProfiles.getSigningProfile({ uuid: listed.uuid }).pipe(
            map((detail): CandidateRead => ({ listed, listPosition, readable: true, detail })),
            catchError(() => of<CandidateRead>({ listed, listPosition, readable: false })),
        );
    return action$.pipe(
        filter(slice.actions.listTimestampSourceCandidates.match),
        switchMap(() =>
            readPage(1).pipe(
                expand(({ pageNumber, response }) => (pageNumber < response.totalPages ? readPage(pageNumber + 1) : EMPTY)),
                mergeMap(({ response }) => response.items),
                mergeMap(readDetail, TIMESTAMP_SOURCE_DETAIL_CONCURRENCY),
                toArray(),
                map(inListOrder),
                map((reads) =>
                    slice.actions.listTimestampSourceCandidatesSuccess({
                        candidates: reads.flatMap((read) => (read.readable && isEligibleTimestampSource(read.detail) ? [read.detail] : [])),
                        ineligible: reads.flatMap((read) =>
                            read.readable && !isEligibleTimestampSource(read.detail)
                                ? [{ uuid: read.listed.uuid, name: read.listed.name }]
                                : [],
                        ),
                        unreadable: reads.flatMap((read) => (read.readable ? [] : [{ uuid: read.listed.uuid, name: read.listed.name }])),
                    }),
                ),
                catchError((error) => of(slice.actions.listTimestampSourceCandidatesFailure({ reason: extractErrorReason(error) }))),
            ),
        ),
    );
};

const epics = [
    listSigningProfiles,
    getSigningProfile,
    listSigningProfileSearchableFields,
    createSigningProfile,
    updateSigningProfile,
    deleteSigningProfile,
    enableSigningProfile,
    disableSigningProfile,
    bulkDeleteSigningProfiles,
    bulkEnableSigningProfiles,
    bulkDisableSigningProfiles,
    activateTsp,
    deactivateTsp,
    getTspActivationDetails,
    listSupportedProtocols,
    listSigningCertificates,
    listSignatureAttributesForCertificate,
    listSignatureFormattingConnectorAttributes,
    listSignatureFormattingConnectors,
    listSigningRecordsForSigningProfile,
    listSignatureFormattingConnectorDeclarations,
    listContentSigningProfileAttributes,
    activateIlmNative,
    deactivateIlmNative,
    listTimestampSourceCandidates,
    listDeclaredWorkflowTypes,
];

export default epics;
