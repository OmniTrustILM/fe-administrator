import { isAnyOf } from '@reduxjs/toolkit';
import type { AppEpic } from 'ducks';
import { EMPTY, from, iif, of } from 'rxjs';
import { catchError, concatMap, exhaustMap, expand, filter, map, mergeMap, reduce, switchMap, toArray } from 'rxjs/operators';

import { extractError } from 'utils/net';

import { store } from '../App';
import { LockWidgetNameEnum } from 'types/user-interface';
import { actions as appRedirectActions } from './app-redirect';
import { slice as certsSlice } from './certificates';
import { EntityType } from './filters';
import { slice } from './locations';
import { actions as pagingActions } from './paging';
import type { LocationDto, SearchRequestDto } from 'types/openapi';
import type { SearchRequestModel } from 'types/certificate';
import { transformAttributeDescriptorDtoToModel } from './transform/attributes';
import { transformSearchRequestModelToDto } from './transform/certificates';
import {
    transformLocationAddRequestModelToDto,
    transformLocationIssueRequestModelToDto,
    transformLocationPushRequestModelToDto,
    transformLocationResponseDtoToModel,
} from './transform/locations';
import { actions as userInterfaceActions } from './user-interface';

// Core's largest page.
export const ALL_LOCATIONS_PAGE_SIZE = 1000;

// One epic serves both reads, since they fill the same list and only the newest request may answer it.
const listLocations: AppEpic = (action$, state, deps) => {
    const readPage = (searchRequestDto: SearchRequestDto) =>
        deps.apiClients.locations.listLocations({ searchRequestDto }).pipe(map((response) => ({ searchRequestDto, response })));
    // Every page is read, since a location left off the list could be neither offered nor picked for a push.
    const readAllPages = () =>
        readPage({ itemsPerPage: ALL_LOCATIONS_PAGE_SIZE, pageNumber: 1, filters: [] }).pipe(
            expand(({ searchRequestDto, response }) =>
                (searchRequestDto.pageNumber ?? 1) < response.totalPages
                    ? readPage({ ...searchRequestDto, pageNumber: (searchRequestDto.pageNumber ?? 1) + 1 })
                    : EMPTY,
            ),
            reduce((locations: LocationDto[], { response }) => [...locations, ...response.locations], []),
            map((locations) => ({ locations, totalItems: locations.length })),
        );
    const readOnePage = (request: SearchRequestModel) =>
        readPage(transformSearchRequestModelToDto(request)).pipe(
            map(({ response }) => ({ locations: response.locations, totalItems: response.totalItems })),
        );

    return action$.pipe(
        filter(isAnyOf(slice.actions.listLocations, slice.actions.listAllLocations)),
        switchMap((action) => {
            store.dispatch(pagingActions.list(EntityType.LOCATION));
            const read$ = slice.actions.listLocations.match(action) ? readOnePage(action.payload) : readAllPages();
            return read$.pipe(
                mergeMap(({ locations, totalItems }) =>
                    of(
                        slice.actions.listLocationsSuccess(locations.map(transformLocationResponseDtoToModel)),
                        pagingActions.listSuccess({ entity: EntityType.LOCATION, totalItems }),
                        userInterfaceActions.removeWidgetLock(LockWidgetNameEnum.LocationsStore),
                    ),
                ),
                catchError((error) =>
                    of(
                        slice.actions.listLocationsFailure(),
                        pagingActions.listFailure(EntityType.LOCATION),
                        userInterfaceActions.insertWidgetLock(error, LockWidgetNameEnum.LocationsStore),
                    ),
                ),
            );
        }),
    );
};

const getLocationDetail: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.getLocationDetail.match),
        switchMap((action) =>
            deps.apiClients.locations.getLocation({ entityUuid: action.payload.entityUuid, locationUuid: action.payload.uuid }).pipe(
                switchMap((location) =>
                    of(
                        slice.actions.getLocationDetailSuccess({ location: transformLocationResponseDtoToModel(location) }),
                        userInterfaceActions.removeWidgetLock(LockWidgetNameEnum.LocationDetails),
                    ),
                ),

                catchError((error) =>
                    of(
                        slice.actions.getLocationDetailFailure({ error: extractError(error, 'Failed to get Location detail') }),
                        userInterfaceActions.insertWidgetLock(error, LockWidgetNameEnum.LocationDetails),
                    ),
                ),
            ),
        ),
    );
};

const addLocation: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.addLocation.match),
        switchMap((action) =>
            deps.apiClients.locations
                .addLocation({
                    entityUuid: action.payload.entityUuid,
                    addLocationRequestDto: transformLocationAddRequestModelToDto(action.payload.addLocationRequest),
                })
                .pipe(
                    switchMap((obj) =>
                        deps.apiClients.locations.getLocation({ entityUuid: action.payload.entityUuid, locationUuid: obj.uuid }).pipe(
                            mergeMap((location) =>
                                of(
                                    slice.actions.addLocationSuccess({
                                        location: transformLocationResponseDtoToModel(location),
                                        entityUuid: action.payload.entityUuid,
                                    }),
                                    appRedirectActions.redirect({
                                        url: `../locations/detail/${action.payload.entityUuid}/${location.uuid}`,
                                    }),
                                ),
                            ),
                        ),
                    ),

                    catchError((error) =>
                        of(
                            slice.actions.addLocationFailure({ error: extractError(error, 'Failed to add Location') }),
                            appRedirectActions.fetchError({ error, message: 'Failed to add Location' }),
                        ),
                    ),
                ),
        ),
    );
};

const editLocation: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.editLocation.match),
        switchMap((action) =>
            deps.apiClients.locations
                .editLocation({
                    locationUuid: action.payload.uuid,
                    entityUuid: action.payload.entityUuid,
                    editLocationRequestDto: action.payload.editLocationRequest,
                })
                .pipe(
                    mergeMap((location) =>
                        of(
                            slice.actions.editLocationSuccess({ location: transformLocationResponseDtoToModel(location) }),
                            appRedirectActions.redirect({ url: `../../../locations/detail/${action.payload.entityUuid}/${location.uuid}` }),
                        ),
                    ),

                    catchError((error) =>
                        of(
                            slice.actions.editLocationFailure({ error: extractError(error, 'Failed to edit Location') }),
                            appRedirectActions.fetchError({ error, message: 'Failed to edit Location' }),
                        ),
                    ),
                ),
        ),
    );
};

const deleteLocation: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.deleteLocation.match),
        mergeMap((action) =>
            deps.apiClients.locations.deleteLocation({ entityUuid: action.payload.entityUuid, locationUuid: action.payload.uuid }).pipe(
                mergeMap(() =>
                    iif(
                        () => !!action.payload.redirect,
                        of(
                            slice.actions.deleteLocationSuccess({ uuid: action.payload.uuid, redirect: action.payload.redirect }),
                            appRedirectActions.redirect({ url: action.payload.redirect! }),
                        ),
                        of(slice.actions.deleteLocationSuccess({ uuid: action.payload.uuid, redirect: action.payload.redirect })),
                    ),
                ),

                catchError((error) =>
                    of(
                        slice.actions.deleteLocationFailure({ error: extractError(error, 'Failed to delete Location') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to delete Location' }),
                    ),
                ),
            ),
        ),
    );
};

const bulkDeleteLocations: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.bulkDeleteLocations.match),
        exhaustMap((action) =>
            from(action.payload.locations).pipe(
                concatMap((location) =>
                    deps.apiClients.locations.deleteLocation({ entityUuid: location.entityUuid, locationUuid: location.uuid }).pipe(
                        map(() => ({ uuid: location.uuid, ok: true })),
                        catchError(() => of({ uuid: location.uuid, ok: false })),
                    ),
                ),
                toArray(),
                mergeMap((results) => {
                    const deletedUuids = results.filter((result) => result.ok).map((result) => result.uuid);
                    const failedDeletes = results.length - deletedUuids.length;

                    if (failedDeletes === 0) {
                        return of(slice.actions.bulkDeleteLocationsSuccess({ uuids: deletedUuids }));
                    }

                    return of(
                        slice.actions.bulkDeleteLocationsSuccess({ uuids: deletedUuids }),
                        slice.actions.bulkDeleteLocationsFailure({
                            error: `Failed to delete ${failedDeletes} location${failedDeletes === 1 ? '' : 's'}`,
                        }),
                        appRedirectActions.fetchError({
                            error: undefined,
                            message: `Failed to delete ${failedDeletes} location${failedDeletes === 1 ? '' : 's'}`,
                        }),
                    );
                }),
                catchError((error) =>
                    of(
                        slice.actions.bulkDeleteLocationsFailure({ error: extractError(error, 'Failed to delete Locations') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to delete Locations' }),
                    ),
                ),
            ),
        ),
    );
};

const enableLocation: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.enableLocation.match),
        mergeMap((action) =>
            deps.apiClients.locations.enableLocation({ entityUuid: action.payload.entityUuid, locationUuid: action.payload.uuid }).pipe(
                map(() => slice.actions.enableLocationSuccess({ uuid: action.payload.uuid })),

                catchError((error) =>
                    of(
                        slice.actions.enableLocationFailure({ error: extractError(error, 'Failed to enable Location') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to enable Location' }),
                    ),
                ),
            ),
        ),
    );
};

const disableLocation: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.disableLocation.match),
        mergeMap((action) =>
            deps.apiClients.locations.disableLocation({ entityUuid: action.payload.entityUuid, locationUuid: action.payload.uuid }).pipe(
                map(() => slice.actions.disableLocationSuccess({ uuid: action.payload.uuid })),

                catchError((error) =>
                    of(
                        slice.actions.disableLocationFailure({ error: extractError(error, 'Failed to disable Location') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to disable Location' }),
                    ),
                ),
            ),
        ),
    );
};

const getPushAttributes: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.getPushAttributes.match),
        switchMap((action) =>
            deps.apiClients.locations.listPushAttributes({ entityUuid: action.payload.entityUuid, locationUuid: action.payload.uuid }).pipe(
                map((attributes) =>
                    slice.actions.getPushAttributesSuccess({ attributes: attributes.map(transformAttributeDescriptorDtoToModel) }),
                ),

                catchError((error) =>
                    of(
                        slice.actions.getPushAttributesFailure({ error: extractError(error, 'Failed to get Push Attributes') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to get Push Attributes' }),
                    ),
                ),
            ),
        ),
    );
};

const getCSRAttributes: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.getCSRAttributes.match),
        switchMap((action) =>
            deps.apiClients.locations.listCsrAttributes({ entityUuid: action.payload.entityUuid, locationUuid: action.payload.uuid }).pipe(
                map((attributes) =>
                    slice.actions.getCSRAttributesSuccess({ attributes: attributes.map(transformAttributeDescriptorDtoToModel) }),
                ),

                catchError((error) =>
                    of(
                        slice.actions.getCSRAttributesFailure({ error: extractError(error, 'Failed to get CSR Attributes') }),
                        appRedirectActions.fetchError({ error, message: 'Failed to get CSR Attributes' }),
                    ),
                ),
            ),
        ),
    );
};

const pushCertificate: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.pushCertificate.match),
        mergeMap((action) =>
            deps.apiClients.locations
                .pushCertificate({
                    entityUuid: action.payload.entityUuid,
                    locationUuid: action.payload.locationUuid,
                    certificateUuid: action.payload.certificateUuid,
                    pushToLocationRequestDto: transformLocationPushRequestModelToDto(action.payload.pushRequest),
                })
                .pipe(
                    mergeMap((location) =>
                        of(
                            slice.actions.pushCertificateSuccess({
                                location: transformLocationResponseDtoToModel(location),
                                certificateUuid: action.payload.certificateUuid,
                            }),
                            certsSlice.actions.getCertificateHistory({ uuid: action.payload.certificateUuid }),
                        ),
                    ),

                    catchError((error) =>
                        of(
                            slice.actions.pushCertificateFailure({ error: extractError(error, 'Failed to push Certificate') }),
                            appRedirectActions.fetchError({ error, message: 'Failed to push Certificate' }),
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
            deps.apiClients.locations
                .issueCertificateToLocation({
                    locationUuid: action.payload.locationUuid,
                    entityUuid: action.payload.entityUuid,
                    issueToLocationRequestDto: transformLocationIssueRequestModelToDto(action.payload.issueRequest),
                })
                .pipe(
                    map((location) => slice.actions.issueCertificateSuccess({ location: transformLocationResponseDtoToModel(location) })),

                    catchError((error) =>
                        of(
                            slice.actions.issueCertificateFailure({ error: extractError(error, 'Failed to issue Certificate') }),
                            appRedirectActions.fetchError({ error, message: 'Failed to issue Certificate' }),
                        ),
                    ),
                ),
        ),
    );
};

const autoRenewCertificate: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.autoRenewCertificate.match),
        mergeMap((action) =>
            deps.apiClients.locations
                .renewCertificateInLocation({
                    entityUuid: action.payload.entityUuid,
                    locationUuid: action.payload.locationUuid,
                    certificateUuid: action.payload.certificateUuid,
                })
                .pipe(
                    mergeMap((location) =>
                        of(
                            slice.actions.autoRenewCertificateSuccess({
                                location: transformLocationResponseDtoToModel(location),
                                certificateUuid: action.payload.certificateUuid,
                            }),
                            certsSlice.actions.getCertificateHistory({ uuid: action.payload.certificateUuid }),
                        ),
                    ),

                    catchError((error) =>
                        of(
                            slice.actions.autoRenewCertificateFailure({ error: extractError(error, 'Failed to auto-renew Certificate') }),
                            appRedirectActions.fetchError({ error, message: 'Failed to auto-renew Certificate' }),
                        ),
                    ),
                ),
        ),
    );
};

const removeCertificate: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.removeCertificate.match),
        mergeMap((action) =>
            deps.apiClients.locations
                .removeCertificate({
                    entityUuid: action.payload.entityUuid,
                    locationUuid: action.payload.locationUuid,
                    certificateUuid: action.payload.certificateUuid,
                })
                .pipe(
                    mergeMap((location) =>
                        of(
                            slice.actions.removeCertificateSuccess({
                                location: transformLocationResponseDtoToModel(location),
                                certificateUuid: action.payload.certificateUuid,
                            }),
                            certsSlice.actions.getCertificateHistory({ uuid: action.payload.certificateUuid }),
                        ),
                    ),

                    catchError((error) =>
                        of(
                            slice.actions.removeCertificateFailure({ error: extractError(error, 'Failed to remove Certificate') }),
                            appRedirectActions.fetchError({ error, message: 'Failed to remove Certificate' }),
                        ),
                    ),
                ),
        ),
    );
};

const syncLocation: AppEpic = (action$, state, deps) => {
    return action$.pipe(
        filter(slice.actions.syncLocation.match),
        switchMap((action) =>
            deps.apiClients.locations
                .updateLocationContent({ entityUuid: action.payload.entityUuid, locationUuid: action.payload.uuid })
                .pipe(
                    map((location) => slice.actions.syncLocationSuccess({ location: transformLocationResponseDtoToModel(location) })),

                    catchError((error) =>
                        of(
                            slice.actions.syncLocationFailure({ error: extractError(error, 'Failed to sync Location') }),
                            appRedirectActions.fetchError({ error, message: 'Failed to sync Location' }),
                        ),
                    ),
                ),
        ),
    );
};

const epics = [
    listLocations,
    getLocationDetail,
    addLocation,
    editLocation,
    deleteLocation,
    bulkDeleteLocations,
    enableLocation,
    disableLocation,
    getPushAttributes,
    getCSRAttributes,
    pushCertificate,
    issueCertificate,
    autoRenewCertificate,
    removeCertificate,
    syncLocation,
];

export default epics;
