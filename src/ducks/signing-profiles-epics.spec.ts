import { describe, expect, test, vi } from 'vitest';
import type { UnknownAction } from '@reduxjs/toolkit';
import { BehaviorSubject, firstValueFrom, type Observable, of, Subject, throwError } from 'rxjs';
import { delay, take, toArray } from 'rxjs/operators';
import { AjaxError } from 'rxjs/ajax';

import { actions as signingProfileActions } from './signing-profiles';
import { actions as appRedirectActions } from './app-redirect';
import { actions as alertActions } from './alerts';
import { actions as userInterfaceActions } from './user-interface';
import { actions as pagingActions } from './paging';
import { EntityType } from './filters';
import { LockWidgetNameEnum } from 'types/user-interface';
import {
    ConnectorInterface,
    FilterConditionOperator,
    FilterFieldSource,
    ManagedSigningType,
    type SignatureFamilyDeclaration,
    SignatureLevel,
    SigningRecordPersistenceMode,
    SigningScheme,
    SigningWorkflowType,
} from 'types/openapi';

// Epic indices match the order of the exported `epics` array in signing-profiles-epics.ts
enum SigningProfilesEpicIndex {
    List = 0,
    Detail = 1,
    SearchableFields = 2,
    Create = 3,
    Update = 4,
    Delete = 5,
    Enable = 6,
    Disable = 7,
    BulkDelete = 8,
    BulkEnable = 9,
    BulkDisable = 10,
    ActivateTsp = 11,
    DeactivateTsp = 12,
    GetTspActivationDetails = 13,
    ListSupportedProtocols = 14,
    ListSigningCertificates = 15,
    ListSignatureAttributes = 16,
    ListSignatureFormattingConnectorAttributes = 17,
    ListSignatureFormattingConnectors = 18,
    ListSigningRecords = 19,
    ListSignatureFormattingConnectorDeclarations = 20,
    ListContentSigningProfileAttributes = 21,
    ActivateIlmNative = 22,
    DeactivateIlmNative = 23,
    ListTimestampSourceCandidates = 24,
    ListDeclaredWorkflowTypes = 25,
}

vi.mock('../App', () => ({
    store: {
        dispatch: vi.fn(),
        getState: vi.fn(() => ({})),
    },
}));

async function runEpic(
    epicIndex: number,
    action: any,
    depsOverrides: { signingProfiles?: any; connectorsV2?: any } = {},
    takeCount = 1,
    state?: any,
): Promise<UnknownAction[]> {
    const { default: epics } = await import('./signing-profiles-epics');

    const defaultSigningProfiles = {
        listSigningProfiles: () =>
            of({
                items: [{ uuid: 'p-1', name: 'Profile 1', enabled: true }],
                totalItems: 1,
            }),
        getSigningProfile: () => of({ uuid: 'p-1', name: 'Profile 1', enabled: true }),
        listSigningProfileSearchableFields: () => of([{ searchGroupEnum: 'g-1' }]),
        createSigningProfile: () => of({ uuid: 'p-new', name: 'New Profile' }),
        updateSigningProfile: () => of({ uuid: 'p-1', name: 'Updated Profile' }),
        deleteSigningProfile: () => of(null),
        enableSigningProfile: () => of(undefined),
        disableSigningProfile: () => of(undefined),
        bulkDeleteSigningProfiles: () => of([]),
        bulkEnableSigningProfiles: () => of(undefined),
        bulkDisableSigningProfiles: () => of([]),
        activateTsp: () => of({ uuid: 'tsp-1' }),
        deactivateTsp: () => of(undefined),
        getTspActivationDetails: () => of({ uuid: 'tsp-1' }),
        listSupportedProtocols: () => of(['tsp']),
        listSigningCertificates: () => of([{ uuid: 'c-1' }]),
        listSignatureAttributesForCertificate: () => of([{ uuid: 'a-1' }]),
        listSignatureFormattingConnectorAttributes: () => of([{ uuid: 'a-1' }]),
        listSigningRecordsForSigningProfile: () => of({ items: [], totalItems: 0 }),
        listSignatureFormattingConnectorDeclarations: () => of([]),
    };

    const defaultConnectorsV2 = {
        listConnectorsV2: () => of({ items: [] }),
    };

    const deps = {
        apiClients: {
            signingProfiles: { ...defaultSigningProfiles, ...depsOverrides.signingProfiles },
            connectorsV2: { ...defaultConnectorsV2, ...depsOverrides.connectorsV2 },
        },
    };

    const epic = (epics as any)[epicIndex];
    const output$ = epic(of(action), new BehaviorSubject(state ?? { signingProfiles: {} }) as any, deps as any);
    return firstValueFrom(output$.pipe(take(takeCount), toArray()));
}

/** A connector's list attribute declaring two choices, and the edited profile's saved selection of one of them. */
const listDescriptor = { uuid: 'a-list', properties: { list: true }, content: [{ data: 'A' }, { data: 'B' }] };
const savedChoice = { uuid: 'a-list', content: [{ data: 'A' }] };

describe('signingProfiles epics', () => {
    test('listSigningProfiles success emits listSuccess, pagingListSuccess and removeWidgetLock', async () => {
        const emitted = await runEpic(
            SigningProfilesEpicIndex.List,
            signingProfileActions.listSigningProfiles({ itemsPerPage: 10, pageNumber: 1, filters: [] }),
            {},
            3,
        );

        expect(emitted[0]).toEqual(
            signingProfileActions.listSigningProfilesSuccess({
                signingProfiles: [{ uuid: 'p-1', name: 'Profile 1', enabled: true }] as any,
            }),
        );
        expect(emitted[1]).toEqual(pagingActions.listSuccess({ entity: EntityType.SIGNING_PROFILE, totalItems: 1 }));
        expect(emitted[2]).toEqual(userInterfaceActions.removeWidgetLock(LockWidgetNameEnum.ListOfSigningProfiles));
    });

    test('listSigningProfiles handles undefined payload and empty response', async () => {
        const emitted = await runEpic(
            SigningProfilesEpicIndex.List,
            signingProfileActions.listSigningProfiles(undefined),
            {
                signingProfiles: {
                    listSigningProfiles: () => of({}),
                },
            },
            3,
        );

        expect(emitted[0]).toEqual(signingProfileActions.listSigningProfilesSuccess({ signingProfiles: [] }));
        expect(emitted[1]).toEqual(pagingActions.listSuccess({ entity: EntityType.SIGNING_PROFILE, totalItems: 0 }));
    });

    test('listSigningProfiles failure emits listFailure, pagingListFailure and insertWidgetLock', async () => {
        const err = new Error('failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.List,
            signingProfileActions.listSigningProfiles({ itemsPerPage: 10, pageNumber: 1, filters: [] }),
            {
                signingProfiles: {
                    listSigningProfiles: () => throwError(() => err),
                },
            },
            3,
        );

        expect(emitted[0].type).toBe(signingProfileActions.listSigningProfilesFailure.type);
        expect(emitted[1]).toEqual(pagingActions.listFailure(EntityType.SIGNING_PROFILE));
        expect(emitted[2].type).toBe(userInterfaceActions.insertWidgetLock.type);
    });

    test('getSigningProfile success emits getSuccess and removeWidgetLock', async () => {
        const profile = { uuid: 'p-1', name: 'Profile 1', enabled: true };
        const emitted = await runEpic(
            SigningProfilesEpicIndex.Detail,
            signingProfileActions.getSigningProfile({ uuid: 'p-1' }),
            {
                signingProfiles: {
                    getSigningProfile: () => of(profile),
                },
            },
            2,
        );

        expect(emitted[0]).toEqual(signingProfileActions.getSigningProfileSuccess({ signingProfile: profile as any }));
        expect(emitted[1]).toEqual(userInterfaceActions.removeWidgetLock(LockWidgetNameEnum.SigningProfileDetails));
    });

    test('getSigningProfile failure emits getFailure, fetchError and insertWidgetLock', async () => {
        const err = new Error('failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.Detail,
            signingProfileActions.getSigningProfile({ uuid: 'p-1' }),
            {
                signingProfiles: {
                    getSigningProfile: () => throwError(() => err),
                },
            },
            3,
        );

        expect(emitted[0].type).toBe(signingProfileActions.getSigningProfileFailure.type);
        expect(emitted[1].type).toBe(appRedirectActions.fetchError.type);
        expect(emitted[2].type).toBe(userInterfaceActions.insertWidgetLock.type);
    });

    test('listSigningProfileSearchableFields success emits searchableFieldsSuccess', async () => {
        const fields = [{ searchGroupEnum: 'g-1' }];
        const emitted = await runEpic(
            SigningProfilesEpicIndex.SearchableFields,
            signingProfileActions.listSigningProfileSearchableFields(),
            {
                signingProfiles: {
                    listSigningProfileSearchableFields: () => of(fields),
                },
            },
            1,
        );

        expect(emitted[0]).toEqual(signingProfileActions.listSigningProfileSearchableFieldsSuccess({ searchableFields: fields as any }));
    });

    test('listSigningProfileSearchableFields failure emits searchableFieldsFailure', async () => {
        const err = new Error('failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.SearchableFields,
            signingProfileActions.listSigningProfileSearchableFields(),
            {
                signingProfiles: {
                    listSigningProfileSearchableFields: () => throwError(() => err),
                },
            },
            1,
        );

        expect(emitted[0].type).toBe(signingProfileActions.listSigningProfileSearchableFieldsFailure.type);
    });

    test('createSigningProfile success emits createSuccess and redirect', async () => {
        const emitted = await runEpic(
            SigningProfilesEpicIndex.Create,
            signingProfileActions.createSigningProfile({ signingProfileRequestDto: {} as any, requestId: 'r-1' }),
            {},
            2,
        );

        expect(emitted[0].type).toBe(signingProfileActions.createSigningProfileSuccess.type);
        expect(emitted[1].type).toBe(appRedirectActions.redirect.type);
    });

    test('createSigningProfile failure emits createFailure and fetchError', async () => {
        const err = new Error('create failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.Create,
            signingProfileActions.createSigningProfile({ signingProfileRequestDto: {} as any, requestId: 'r-1' }),
            {
                signingProfiles: {
                    createSigningProfile: () => throwError(() => err),
                },
            },
            2,
        );

        expect(emitted[0].type).toBe(signingProfileActions.createSigningProfileFailure.type);
        expect(emitted[1].type).toBe(appRedirectActions.fetchError.type);
    });

    test('updateSigningProfile success emits updateSuccess and redirect', async () => {
        const emitted = await runEpic(
            SigningProfilesEpicIndex.Update,
            signingProfileActions.updateSigningProfile({ uuid: 'p-1', signingProfileRequestDto: {} as any, requestId: 'r-1' }),
            {},
            2,
        );

        expect(emitted[0].type).toBe(signingProfileActions.updateSigningProfileSuccess.type);
        expect(emitted[1].type).toBe(appRedirectActions.redirect.type);
    });

    test('updateSigningProfile failure emits updateFailure and fetchError', async () => {
        const err = new Error('update failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.Update,
            signingProfileActions.updateSigningProfile({ uuid: 'p-1', signingProfileRequestDto: {} as any, requestId: 'r-1' }),
            {
                signingProfiles: {
                    updateSigningProfile: () => throwError(() => err),
                },
            },
            2,
        );

        expect(emitted[0].type).toBe(signingProfileActions.updateSigningProfileFailure.type);
        expect(emitted[1].type).toBe(appRedirectActions.fetchError.type);
    });

    const problem = {
        detail: "The formatting connector refuses 2 attributes of Signing Profile 'PAdES invoices'.",
        errorCode: 'ATTRIBUTES_REJECTED',
        causes: [
            { name: 'visibleSignature', reason: 'No placement mode is set.', fillableBy: 'visible_signature_placement' },
            { name: 'font', reason: 'The font attribute cannot be parsed.' },
        ],
    };
    const refusal = {
        detail: "The formatting connector refuses 2 attributes of Signing Profile 'PAdES invoices'.",
        causes: [
            { name: 'visibleSignature', reason: 'No placement mode is set.', fillableBy: 'visible_signature_placement' },
            { name: 'font', reason: 'The font attribute cannot be parsed.' },
        ],
    };
    const unprocessable = (response: unknown) => new AjaxError('ajax error 422', { status: 422, response } as never, {} as never);

    test.each([
        [
            'createSigningProfile',
            signingProfileActions.createSigningProfile({ signingProfileRequestDto: {} as any, requestId: 'r-1' }),
            SigningProfilesEpicIndex.Create,
            signingProfileActions.createSigningProfileFailure({ requestId: 'r-1', refusal }),
            'Failed to create Signing Profile',
        ],
        [
            'updateSigningProfile',
            signingProfileActions.updateSigningProfile({ uuid: 'p-1', signingProfileRequestDto: {} as any, requestId: 'r-1' }),
            SigningProfilesEpicIndex.Update,
            signingProfileActions.updateSigningProfileFailure({ requestId: 'r-1', refusal }),
            'Failed to update Signing Profile',
        ],
    ])('%s keeps the refusal of a 422 for the form and alerts with its summary', async (method, action, epicIndex, failure, headline) => {
        const emitted = await runEpic(
            epicIndex,
            action,
            { signingProfiles: { [method]: () => throwError(() => unprocessable(problem)) } },
            5,
        );

        expect(emitted).toEqual([failure, alertActions.error(`${headline}. ${refusal.detail}`)]);
    });

    test('createSigningProfile reads the messages of an older 422 as causes without a name', async () => {
        const emitted = await runEpic(
            SigningProfilesEpicIndex.Create,
            signingProfileActions.createSigningProfile({ signingProfileRequestDto: {} as any, requestId: 'r-1' }),
            { signingProfiles: { createSigningProfile: () => throwError(() => unprocessable(['Name is already taken'])) } },
            5,
        );

        expect(emitted).toEqual([
            signingProfileActions.createSigningProfileFailure({
                requestId: 'r-1',
                refusal: { causes: [{ reason: 'Name is already taken' }] },
            }),
            alertActions.error('Failed to create Signing Profile'),
        ]);
    });

    test('updateSigningProfile alerts about a server error whose body names causes and keeps no refusal for the form', async () => {
        const serverError = new AjaxError('ajax error 500', { status: 500, response: problem } as never, {} as never);
        const emitted = await runEpic(
            SigningProfilesEpicIndex.Update,
            signingProfileActions.updateSigningProfile({ uuid: 'p-1', signingProfileRequestDto: {} as any, requestId: 'r-1' }),
            { signingProfiles: { updateSigningProfile: () => throwError(() => serverError) } },
            5,
        );

        expect(emitted).toEqual([
            signingProfileActions.updateSigningProfileFailure({ requestId: 'r-1' }),
            appRedirectActions.fetchError({ error: serverError, message: 'Failed to update Signing Profile' }),
        ]);
    });

    test('createSigningProfile alerts about a 422 whose body it cannot read', async () => {
        const emitted = await runEpic(
            SigningProfilesEpicIndex.Create,
            signingProfileActions.createSigningProfile({ signingProfileRequestDto: {} as any, requestId: 'r-1' }),
            { signingProfiles: { createSigningProfile: () => throwError(() => unprocessable(null)) } },
            5,
        );

        expect(emitted.map((emittedAction: UnknownAction) => emittedAction.type)).toEqual([
            signingProfileActions.createSigningProfileFailure.type,
            appRedirectActions.fetchError.type,
        ]);
    });

    test('deleteSigningProfile success emits deleteSuccess and redirect', async () => {
        const emitted = await runEpic(SigningProfilesEpicIndex.Delete, signingProfileActions.deleteSigningProfile({ uuid: 'p-1' }), {}, 2);

        expect(emitted[0]).toEqual(signingProfileActions.deleteSigningProfileSuccess({ uuid: 'p-1' }));
        expect(emitted[1].type).toBe(appRedirectActions.redirect.type);
    });

    test('deleteSigningProfile failure emits deleteFailure and fetchError', async () => {
        const err = new Error('delete failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.Delete,
            signingProfileActions.deleteSigningProfile({ uuid: 'p-1' }),
            {
                signingProfiles: {
                    deleteSigningProfile: () => throwError(() => err),
                },
            },
            2,
        );

        expect(emitted[0].type).toBe(signingProfileActions.deleteSigningProfileFailure.type);
        expect(emitted[1].type).toBe(appRedirectActions.fetchError.type);
    });

    test('enableSigningProfile success emits enableSuccess', async () => {
        const emitted = await runEpic(SigningProfilesEpicIndex.Enable, signingProfileActions.enableSigningProfile({ uuid: 'p-1' }), {}, 1);

        expect(emitted[0]).toEqual(signingProfileActions.enableSigningProfileSuccess({ uuid: 'p-1' }));
    });

    test('enableSigningProfile failure emits enableFailure and fetchError', async () => {
        const err = new Error('enable failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.Enable,
            signingProfileActions.enableSigningProfile({ uuid: 'p-1' }),
            {
                signingProfiles: {
                    enableSigningProfile: () => throwError(() => err),
                },
            },
            2,
        );

        expect(emitted[0].type).toBe(signingProfileActions.enableSigningProfileFailure.type);
        expect(emitted[1].type).toBe(appRedirectActions.fetchError.type);
    });

    test('disableSigningProfile success emits disableSuccess', async () => {
        const emitted = await runEpic(
            SigningProfilesEpicIndex.Disable,
            signingProfileActions.disableSigningProfile({ uuid: 'p-1' }),
            {},
            1,
        );

        expect(emitted[0]).toEqual(signingProfileActions.disableSigningProfileSuccess({ uuid: 'p-1' }));
    });

    test('disableSigningProfile failure emits disableFailure and fetchError', async () => {
        const err = new Error('disable failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.Disable,
            signingProfileActions.disableSigningProfile({ uuid: 'p-1' }),
            {
                signingProfiles: {
                    disableSigningProfile: () => throwError(() => err),
                },
            },
            2,
        );

        expect(emitted[0].type).toBe(signingProfileActions.disableSigningProfileFailure.type);
        expect(emitted[1].type).toBe(appRedirectActions.fetchError.type);
    });

    test('bulkDeleteSigningProfiles success (page unchanged) emits success, alert and a re-fetch without setPagination', async () => {
        // On page 1 with 5 items, deleting 2 still leaves page 1 populated, so the page does not
        // shift and no setPagination is dispatched — only the re-fetch of the current page.
        const state = {
            pagings: {
                pagings: [
                    {
                        entity: EntityType.SIGNING_PROFILE,
                        paging: { pageNumber: 1, pageSize: 10, totalItems: 5, checkedRows: [], isFetchingList: false },
                    },
                ],
            },
            filters: {
                filters: [{ entity: EntityType.SIGNING_PROFILE, filter: { currentFilters: [] } }],
            },
        };

        const emitted = await runEpic(
            SigningProfilesEpicIndex.BulkDelete,
            signingProfileActions.bulkDeleteSigningProfiles({ uuids: ['p-1', 'p-2'] }),
            {},
            3,
            state,
        );

        expect(emitted[0]).toEqual(signingProfileActions.bulkDeleteSigningProfilesSuccess({ uuids: ['p-1', 'p-2'], errors: [] }));
        expect(emitted[1].type).toBe(alertActions.success.type);
        expect(emitted[2]).toEqual(signingProfileActions.listSigningProfiles({ pageNumber: 1, itemsPerPage: 10, filters: [] }));
        expect(emitted.some((a: any) => a.type === pagingActions.setPagination.type)).toBe(false);
    });

    test('bulkDeleteSigningProfiles success steps back to last valid page when current page becomes empty', async () => {
        // 10 items total, pageSize 5, user on page 2 (items 6–10). Deleting all 5 leaves 5 total →
        // only page 1 exists. safePage = min(2, ceil(5/5)=1) = 1, so it steps back and re-fetches page 1.
        const state = {
            pagings: {
                pagings: [
                    {
                        entity: EntityType.SIGNING_PROFILE,
                        paging: { pageNumber: 2, pageSize: 5, totalItems: 10, checkedRows: [], isFetchingList: false },
                    },
                ],
            },
            filters: {
                filters: [{ entity: EntityType.SIGNING_PROFILE, filter: { currentFilters: [] } }],
            },
        };

        const emitted = await runEpic(
            SigningProfilesEpicIndex.BulkDelete,
            signingProfileActions.bulkDeleteSigningProfiles({ uuids: ['p1', 'p2', 'p3', 'p4', 'p5'] }),
            {},
            4,
            state,
        );

        expect(emitted[2]).toEqual(pagingActions.setPagination({ entity: EntityType.SIGNING_PROFILE, pageNumber: 1, pageSize: 5 }));
        expect(emitted[3]).toEqual(signingProfileActions.listSigningProfiles({ pageNumber: 1, itemsPerPage: 5, filters: [] }));
    });

    test('bulkDeleteSigningProfiles with partial errors re-fetches the list without a success alert', async () => {
        // p-1 fails, p-2 is deleted server-side. The reducers no longer splice locally, so the
        // deleted row must be removed by a re-fetch — but with no success alert.
        const errors = [{ uuid: 'p-1', name: 'p-1', message: 'In use' }] as any;
        const state = {
            pagings: {
                pagings: [
                    {
                        entity: EntityType.SIGNING_PROFILE,
                        paging: { pageNumber: 1, pageSize: 10, totalItems: 5, checkedRows: [], isFetchingList: false },
                    },
                ],
            },
            filters: { filters: [{ entity: EntityType.SIGNING_PROFILE, filter: { currentFilters: [] } }] },
        };

        const emitted = await runEpic(
            SigningProfilesEpicIndex.BulkDelete,
            signingProfileActions.bulkDeleteSigningProfiles({ uuids: ['p-1', 'p-2'] }),
            { signingProfiles: { bulkDeleteSigningProfiles: () => of(errors) } },
            4,
            state,
        );

        expect(emitted[0]).toEqual(signingProfileActions.bulkDeleteSigningProfilesSuccess({ uuids: ['p-1', 'p-2'], errors }));
        expect(emitted.some((a: any) => a.type === signingProfileActions.listSigningProfiles.type)).toBe(true);
        expect(emitted.some((a: any) => a.type === alertActions.success.type)).toBe(false);
        expect(emitted.some((a: any) => a.type === pagingActions.setPagination.type)).toBe(false);
    });

    test('bulkDeleteSigningProfiles with all items failing emits only success (no alert, no re-fetch)', async () => {
        // Every uuid errored → nothing was deleted, so there is nothing to re-fetch or re-page.
        const errors = [
            { uuid: 'p-1', name: 'p-1', message: 'In use' },
            { uuid: 'p-2', name: 'p-2', message: 'In use' },
        ] as any;

        const emitted = await runEpic(
            SigningProfilesEpicIndex.BulkDelete,
            signingProfileActions.bulkDeleteSigningProfiles({ uuids: ['p-1', 'p-2'] }),
            { signingProfiles: { bulkDeleteSigningProfiles: () => of(errors) } },
            4,
        );

        expect(emitted).toEqual([signingProfileActions.bulkDeleteSigningProfilesSuccess({ uuids: ['p-1', 'p-2'], errors })]);
    });

    test('bulkDeleteSigningProfiles failure emits bulkDeleteFailure and fetchError', async () => {
        const err = new Error('bulk delete failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.BulkDelete,
            signingProfileActions.bulkDeleteSigningProfiles({ uuids: ['p-1'] }),
            {
                signingProfiles: {
                    bulkDeleteSigningProfiles: () => throwError(() => err),
                },
            },
            2,
        );

        expect(emitted[0].type).toBe(signingProfileActions.bulkDeleteSigningProfilesFailure.type);
        expect(emitted[1].type).toBe(appRedirectActions.fetchError.type);
    });

    test('bulkEnableSigningProfiles success emits bulkEnableSuccess', async () => {
        const emitted = await runEpic(
            SigningProfilesEpicIndex.BulkEnable,
            signingProfileActions.bulkEnableSigningProfiles({ uuids: ['p-1', 'p-2'] }),
            {},
            1,
        );

        expect(emitted[0]).toEqual(signingProfileActions.bulkEnableSigningProfilesSuccess({ uuids: ['p-1', 'p-2'] }));
    });

    test('bulkEnableSigningProfiles failure emits bulkEnableFailure and fetchError', async () => {
        const err = new Error('bulk enable failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.BulkEnable,
            signingProfileActions.bulkEnableSigningProfiles({ uuids: ['p-1'] }),
            {
                signingProfiles: {
                    bulkEnableSigningProfiles: () => throwError(() => err),
                },
            },
            2,
        );

        expect(emitted[0].type).toBe(signingProfileActions.bulkEnableSigningProfilesFailure.type);
        expect(emitted[1].type).toBe(appRedirectActions.fetchError.type);
    });

    test('bulkDisableSigningProfiles success emits bulkDisableSuccess', async () => {
        const emitted = await runEpic(
            SigningProfilesEpicIndex.BulkDisable,
            signingProfileActions.bulkDisableSigningProfiles({ uuids: ['p-1', 'p-2'] }),
            {},
            1,
        );

        expect(emitted[0]).toEqual(signingProfileActions.bulkDisableSigningProfilesSuccess({ uuids: ['p-1', 'p-2'], errors: [] }));
    });

    test('bulkDisableSigningProfiles with refused profiles passes the refusals on and alerts each one', async () => {
        const refusal =
            "Cannot disable Signing Profile 'TSA': it is named as the timestamp source by these Signing Profile(s): Doc. Repoint them, or set their level to SIGNED and drop their timestamp source";
        const refused = [{ uuid: 'tsa-1', name: 'TSA', message: refusal }];
        const emitted = await runEpic(
            SigningProfilesEpicIndex.BulkDisable,
            signingProfileActions.bulkDisableSigningProfiles({ uuids: ['p-1', 'tsa-1'] }),
            {
                signingProfiles: {
                    bulkDisableSigningProfiles: () => of(refused),
                },
            },
            2,
        );

        expect(emitted[0]).toEqual(signingProfileActions.bulkDisableSigningProfilesSuccess({ uuids: ['p-1', 'tsa-1'], errors: refused }));
        expect(emitted[1]).toEqual(alertActions.error(refusal));
    });

    test('bulkDisableSigningProfiles failure emits bulkDisableFailure and fetchError', async () => {
        const err = new Error('bulk disable failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.BulkDisable,
            signingProfileActions.bulkDisableSigningProfiles({ uuids: ['p-1'] }),
            {
                signingProfiles: {
                    bulkDisableSigningProfiles: () => throwError(() => err),
                },
            },
            2,
        );

        expect(emitted[0].type).toBe(signingProfileActions.bulkDisableSigningProfilesFailure.type);
        expect(emitted[1].type).toBe(appRedirectActions.fetchError.type);
    });

    test('activateTsp success emits activateTspSuccess', async () => {
        const details = { uuid: 'tsp-1' };
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ActivateTsp,
            signingProfileActions.activateTsp({ signingProfileUuid: 'p-1', tspProfileUuid: 'tsp-1' }),
            {
                signingProfiles: {
                    activateTsp: () => of(details),
                },
            },
            1,
        );

        expect(emitted[0]).toEqual(signingProfileActions.activateTspSuccess({ tspActivationDetails: details as any }));
    });

    test('activateTsp failure emits activateTspFailure and fetchError', async () => {
        const err = new Error('activate TSP failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ActivateTsp,
            signingProfileActions.activateTsp({ signingProfileUuid: 'p-1', tspProfileUuid: 'tsp-1' }),
            {
                signingProfiles: {
                    activateTsp: () => throwError(() => err),
                },
            },
            2,
        );

        expect(emitted[0].type).toBe(signingProfileActions.activateTspFailure.type);
        expect(emitted[1]).toEqual(appRedirectActions.fetchError({ error: err, message: 'Failed to activate TSP' }));
    });

    test('deactivateTsp success emits deactivateTspSuccess', async () => {
        const emitted = await runEpic(SigningProfilesEpicIndex.DeactivateTsp, signingProfileActions.deactivateTsp({ uuid: 'p-1' }), {}, 1);

        expect(emitted[0]).toEqual(signingProfileActions.deactivateTspSuccess({ uuid: 'p-1' }));
    });

    test('deactivateTsp failure emits deactivateTspFailure and fetchError', async () => {
        const err = new Error('deactivate TSP failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.DeactivateTsp,
            signingProfileActions.deactivateTsp({ uuid: 'p-1' }),
            {
                signingProfiles: {
                    deactivateTsp: () => throwError(() => err),
                },
            },
            2,
        );

        expect(emitted[0].type).toBe(signingProfileActions.deactivateTspFailure.type);
        expect(emitted[1].type).toBe(appRedirectActions.fetchError.type);
    });

    test('getTspActivationDetails success emits getTspDetailsSuccess', async () => {
        const details = { uuid: 'tsp-1' };
        const emitted = await runEpic(
            SigningProfilesEpicIndex.GetTspActivationDetails,
            signingProfileActions.getTspActivationDetails({ uuid: 'p-1' }),
            {
                signingProfiles: {
                    getTspActivationDetails: () => of(details),
                },
            },
            1,
        );

        expect(emitted[0]).toEqual(signingProfileActions.getTspActivationDetailsSuccess({ tspActivationDetails: details as any }));
    });

    test('getTspActivationDetails failure emits getTspDetailsFailure', async () => {
        const err = new Error('tsp details failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.GetTspActivationDetails,
            signingProfileActions.getTspActivationDetails({ uuid: 'p-1' }),
            {
                signingProfiles: {
                    getTspActivationDetails: () => throwError(() => err),
                },
            },
            1,
        );

        expect(emitted[0].type).toBe(signingProfileActions.getTspActivationDetailsFailure.type);
    });

    test('listSupportedProtocols success emits listSupportedProtocolsSuccess', async () => {
        const protocols = ['tsp'];
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSupportedProtocols,
            signingProfileActions.listSupportedProtocols({ workflowType: SigningWorkflowType.Timestamping }),
            {
                signingProfiles: {
                    listSupportedProtocols: () => of(protocols),
                },
            },
            1,
        );

        expect(emitted[0]).toEqual(signingProfileActions.listSupportedProtocolsSuccess({ supportedProtocols: protocols as any }));
    });

    test('listSupportedProtocols forwards workflowType as signingWorkflowType to API', async () => {
        let capturedArgs: any;
        await runEpic(
            SigningProfilesEpicIndex.ListSupportedProtocols,
            signingProfileActions.listSupportedProtocols({ workflowType: SigningWorkflowType.Timestamping }),
            {
                signingProfiles: {
                    listSupportedProtocols: (args: any) => {
                        capturedArgs = args;
                        return of(['tsp']);
                    },
                },
            },
            1,
        );

        expect(capturedArgs).toEqual({ signingWorkflowType: SigningWorkflowType.Timestamping });
    });

    test('listSupportedProtocols failure emits listSupportedProtocolsFailure', async () => {
        const err = new Error('protocols failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSupportedProtocols,
            signingProfileActions.listSupportedProtocols({ workflowType: SigningWorkflowType.Timestamping }),
            {
                signingProfiles: {
                    listSupportedProtocols: () => throwError(() => err),
                },
            },
            1,
        );

        expect(emitted[0].type).toBe(signingProfileActions.listSupportedProtocolsFailure.type);
    });

    test('listSigningCertificates success emits listSigningCertificatesSuccess', async () => {
        const certs = [{ uuid: 'c-1' }];
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSigningCertificates,
            signingProfileActions.listSigningCertificates({ workflowType: SigningWorkflowType.Timestamping }),
            {
                signingProfiles: {
                    listSigningCertificates: () => of(certs),
                },
            },
            1,
        );

        expect(emitted[0]).toEqual(signingProfileActions.listSigningCertificatesSuccess({ signingCertificates: certs as any }));
    });

    test('listSigningCertificates failure emits listSigningCertificatesFailure', async () => {
        const err = new Error('certs failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSigningCertificates,
            signingProfileActions.listSigningCertificates({ workflowType: SigningWorkflowType.Timestamping }),
            {
                signingProfiles: {
                    listSigningCertificates: () => throwError(() => err),
                },
            },
            1,
        );

        expect(emitted[0].type).toBe(signingProfileActions.listSigningCertificatesFailure.type);
    });

    test('listSigningCertificates forwards workflowType and qualifiedTimestamp to API', async () => {
        const certs = [{ uuid: 'c-2' }];
        let capturedArgs: any;
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSigningCertificates,
            signingProfileActions.listSigningCertificates({ workflowType: SigningWorkflowType.Timestamping, qualifiedTimestamp: true }),
            {
                signingProfiles: {
                    listSigningCertificates: (args: any) => {
                        capturedArgs = args;
                        return of(certs);
                    },
                },
            },
            1,
        );

        expect(capturedArgs).toEqual({ signingWorkflowType: SigningWorkflowType.Timestamping, qualifiedTimestamp: true });
        expect(emitted[0]).toEqual(signingProfileActions.listSigningCertificatesSuccess({ signingCertificates: certs as any }));
    });

    test('listSigningCertificates forwards the certificate-purpose knobs to API', async () => {
        let capturedArgs: any;
        await runEpic(
            SigningProfilesEpicIndex.ListSigningCertificates,
            signingProfileActions.listSigningCertificates({
                workflowType: SigningWorkflowType.DocumentSigning,
                requireNonRepudiation: true,
                requiredExtendedKeyUsageOids: ['1.3.6.1.5.5.7.3.36'],
            }),
            {
                signingProfiles: {
                    listSigningCertificates: (args: any) => {
                        capturedArgs = args;
                        return of([]);
                    },
                },
            },
            1,
        );

        expect(capturedArgs).toEqual({
            signingWorkflowType: SigningWorkflowType.DocumentSigning,
            requireNonRepudiation: true,
            requiredExtendedKeyUsageOids: ['1.3.6.1.5.5.7.3.36'],
        });
    });

    test('listSignatureAttributesForCertificate success emits success action', async () => {
        const descriptors = [{ uuid: 'a-1' }];
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSignatureAttributes,
            signingProfileActions.listSignatureAttributesForCertificate({ certificateUuid: 'c-1' }),
            {
                signingProfiles: {
                    listSignatureAttributesForCertificate: () => of(descriptors),
                },
            },
            1,
        );

        expect(emitted[0]).toEqual(
            signingProfileActions.listSignatureAttributesForCertificateSuccess({ attributeDescriptors: descriptors as any }),
        );
    });

    test('listSignatureAttributesForCertificate failure emits failure action', async () => {
        const err = new Error('attrs failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSignatureAttributes,
            signingProfileActions.listSignatureAttributesForCertificate({ certificateUuid: 'c-1' }),
            {
                signingProfiles: {
                    listSignatureAttributesForCertificate: () => throwError(() => err),
                },
            },
            1,
        );

        expect(emitted[0].type).toBe(signingProfileActions.listSignatureAttributesForCertificateFailure.type);
    });

    test('listSignatureFormattingConnectorAttributes keeps the declared choices of a list attribute with a saved selection', async () => {
        const descriptors = [listDescriptor];
        const state = {
            signingProfiles: {
                signingProfile: {
                    uuid: 'p-1',
                    workflow: { type: SigningWorkflowType.Timestamping, signatureFormattingConnectorAttributes: [savedChoice] },
                },
            },
        };

        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSignatureFormattingConnectorAttributes,
            signingProfileActions.listSignatureFormattingConnectorAttributes({ connectorUuid: 'cn-1', signingProfileUuid: 'p-1' }),
            {
                signingProfiles: {
                    listSignatureFormattingConnectorAttributes: () => of(descriptors),
                },
            },
            1,
            state,
        );

        expect(emitted[0]).toEqual(
            signingProfileActions.listSignatureFormattingConnectorAttributesSuccess({ attributeDescriptors: descriptors as any }),
        );
    });

    test('listSignatureFormattingConnectorAttributes leaves descriptors unchanged without a saved profile', async () => {
        const descriptors = [{ uuid: 'a-1' }];
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSignatureFormattingConnectorAttributes,
            signingProfileActions.listSignatureFormattingConnectorAttributes({ connectorUuid: 'cn-1' }),
            {
                signingProfiles: {
                    listSignatureFormattingConnectorAttributes: () => of(descriptors),
                },
            },
            1,
        );

        expect((emitted[0] as any).payload.attributeDescriptors).toEqual(descriptors);
    });

    test('listSignatureFormattingConnectorAttributes failure emits failure action', async () => {
        const err = new Error('formatter attrs failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSignatureFormattingConnectorAttributes,
            signingProfileActions.listSignatureFormattingConnectorAttributes({ connectorUuid: 'cn-1' }),
            {
                signingProfiles: {
                    listSignatureFormattingConnectorAttributes: () => throwError(() => err),
                },
            },
            1,
        );

        expect(emitted[0].type).toBe(signingProfileActions.listSignatureFormattingConnectorAttributesFailure.type);
    });

    test('listSignatureFormattingConnectors success applies feature filter for timestamping', async () => {
        let capturedArgs: any;
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSignatureFormattingConnectors,
            signingProfileActions.listSignatureFormattingConnectors({ workflowType: SigningWorkflowType.Timestamping }),
            {
                connectorsV2: {
                    listConnectorsV2: (args: any) => {
                        capturedArgs = args;
                        return of({ items: [] });
                    },
                },
            },
            1,
        );

        expect(emitted[0]).toEqual(signingProfileActions.listSignatureFormattingConnectorsSuccess({ connectors: [] }));
        const filters = capturedArgs.searchRequestDto.filters;
        expect(filters.some((f: any) => f.fieldIdentifier === 'CONNECTOR_FEATURES' && f.value === 'timestamping')).toBe(true);
        expect(
            filters.some((f: any) => f.fieldIdentifier === 'CONNECTOR_INTERFACE' && f.value === ConnectorInterface.SignatureFormatting),
        ).toBe(true);
    });

    test.each([SigningWorkflowType.DocumentSigning, SigningWorkflowType.CodeSigning, SigningWorkflowType.CustomSigning])(
        'listSignatureFormattingConnectors filters by the contentSigning feature for %s',
        async (workflowType) => {
            let capturedArgs: any;
            await runEpic(
                SigningProfilesEpicIndex.ListSignatureFormattingConnectors,
                signingProfileActions.listSignatureFormattingConnectors({ workflowType }),
                {
                    connectorsV2: {
                        listConnectorsV2: (args: any) => {
                            capturedArgs = args;
                            return of({ items: [] });
                        },
                    },
                },
                1,
            );

            const filters = capturedArgs.searchRequestDto.filters;
            const property = { fieldSource: FilterFieldSource.Property, condition: FilterConditionOperator.Equals };
            expect(filters).toEqual([
                { ...property, fieldIdentifier: 'CONNECTOR_FEATURES', value: 'contentSigning' },
                { ...property, fieldIdentifier: 'CONNECTOR_INTERFACE', value: ConnectorInterface.SignatureFormatting },
            ]);
        },
    );

    describe('listDeclaredWorkflowTypes', () => {
        const err = new Error('unreachable');
        const pades = { code: 'pades', workflowType: SigningWorkflowType.DocumentSigning };
        const xades = { code: 'xades', workflowType: SigningWorkflowType.DocumentSigning };
        const securityObject = { code: 'mrtd-sod', workflowType: SigningWorkflowType.CustomSigning };
        const declaredTypes = (
            answersByConnector: Record<string, () => Observable<unknown>>,
            listConnectorsV2: () => Observable<unknown> = () => of({ items: Object.keys(answersByConnector).map((uuid) => ({ uuid })) }),
        ) =>
            runEpic(
                SigningProfilesEpicIndex.ListDeclaredWorkflowTypes,
                signingProfileActions.listDeclaredWorkflowTypes({ signingProfileUuid: 'sp-1' }),
                {
                    connectorsV2: { listConnectorsV2 },
                    signingProfiles: {
                        listSignatureFormattingConnectorDeclarations: ({ connectorUuid }: any) => answersByConnector[connectorUuid](),
                    },
                },
                2,
            );

        test('names the types each connector declares', async () => {
            const emitted = await declaredTypes({ 'c-ades': () => of([pades, xades]), 'c-mrtd': () => of([securityObject]) });

            expect(emitted).toEqual([
                signingProfileActions.listDeclaredWorkflowTypesSuccess({
                    workflowTypesByConnector: {
                        'c-ades': [SigningWorkflowType.DocumentSigning, SigningWorkflowType.DocumentSigning],
                        'c-mrtd': [SigningWorkflowType.CustomSigning],
                    },
                    hasUnreadableConnector: false,
                }),
            ]);
        });

        test('leaves out a connector whose declarations cannot be read and reports it', async () => {
            const emitted = await declaredTypes({ 'c-broken': () => throwError(() => err), 'c-mrtd': () => of([securityObject]) });

            expect(emitted).toEqual([
                signingProfileActions.listDeclaredWorkflowTypesSuccess({
                    workflowTypesByConnector: { 'c-mrtd': [SigningWorkflowType.CustomSigning] },
                    hasUnreadableConnector: true,
                }),
            ]);
        });

        test('fails when the connectors cannot be listed', async () => {
            const emitted = await declaredTypes({}, () => throwError(() => err));

            expect(emitted).toEqual([signingProfileActions.listDeclaredWorkflowTypesFailure()]);
        });

        test('sends an expired session to the login page as well as reporting the failure', async () => {
            const unauthorized = new AjaxError('ajax error 401', { status: 401 } as never, {} as never);

            const emitted = await declaredTypes({}, () => throwError(() => unauthorized));

            expect(emitted).toEqual([signingProfileActions.listDeclaredWorkflowTypesFailure(), appRedirectActions.setUnAuthorized()]);
        });

        test('sends a session that expires while the declarations are read to the login page', async () => {
            const unauthorized = new AjaxError('ajax error 401', { status: 401 } as never, {} as never);

            const emitted = await declaredTypes({ 'c-ades': () => of([pades]), 'c-mrtd': () => throwError(() => unauthorized) });

            expect(emitted).toEqual([signingProfileActions.listDeclaredWorkflowTypesFailure(), appRedirectActions.setUnAuthorized()]);
        });

        test.each(['sp-1', undefined])(
            'searches the content-signing connectors and reads each against the edited profile %s',
            async (signingProfileUuid) => {
                const listConnectorsV2 = vi.fn(() => of({ items: [{ uuid: 'c-ades' }, { uuid: 'c-mrtd' }] }));
                const listSignatureFormattingConnectorDeclarations = vi.fn(() => of([pades]));

                await runEpic(
                    SigningProfilesEpicIndex.ListDeclaredWorkflowTypes,
                    signingProfileActions.listDeclaredWorkflowTypes({ signingProfileUuid }),
                    { connectorsV2: { listConnectorsV2 }, signingProfiles: { listSignatureFormattingConnectorDeclarations } },
                );

                expect(listConnectorsV2).toHaveBeenCalledWith({
                    searchRequestDto: expect.objectContaining({
                        filters: expect.arrayContaining([
                            expect.objectContaining({ fieldIdentifier: 'CONNECTOR_FEATURES', value: 'contentSigning' }),
                        ]),
                    }),
                });
                expect(listSignatureFormattingConnectorDeclarations.mock.calls).toEqual([
                    [{ connectorUuid: 'c-ades', signingProfileUuid }],
                    [{ connectorUuid: 'c-mrtd', signingProfileUuid }],
                ]);
            },
        );

        test('drops the answer of an earlier search once a later one starts', async () => {
            const { default: epics } = await import('./signing-profiles-epics');
            const action$ = new Subject<UnknownAction>();
            const answers = { 'sp-old': new Subject<unknown>(), 'sp-new': new Subject<unknown>() };
            const emitted: UnknownAction[] = [];
            const apiClients = {
                connectorsV2: { listConnectorsV2: () => of({ items: [{ uuid: 'c-ades' }] }) },
                signingProfiles: {
                    listSignatureFormattingConnectorDeclarations: (request: { signingProfileUuid: keyof typeof answers }) =>
                        answers[request.signingProfileUuid],
                },
            };
            (epics as any)
                [SigningProfilesEpicIndex.ListDeclaredWorkflowTypes](action$, new BehaviorSubject({}), { apiClients })
                .subscribe((action: UnknownAction) => emitted.push(action));

            action$.next(signingProfileActions.listDeclaredWorkflowTypes({ signingProfileUuid: 'sp-old' }));
            action$.next(signingProfileActions.listDeclaredWorkflowTypes({ signingProfileUuid: 'sp-new' }));
            answers['sp-new'].next([securityObject]);
            answers['sp-new'].complete();
            answers['sp-old'].next([pades]);
            answers['sp-old'].complete();

            expect(emitted).toEqual([
                signingProfileActions.listDeclaredWorkflowTypesSuccess({
                    workflowTypesByConnector: { 'c-ades': [SigningWorkflowType.CustomSigning] },
                    hasUnreadableConnector: false,
                }),
            ]);
        });
    });

    test('listSignatureFormattingConnectors answers raw signing with no connector and calls nothing', async () => {
        const listConnectorsV2 = vi.fn();
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSignatureFormattingConnectors,
            signingProfileActions.listSignatureFormattingConnectors({ workflowType: SigningWorkflowType.RawSigning }),
            { connectorsV2: { listConnectorsV2 } },
            1,
        );

        expect(emitted).toEqual([signingProfileActions.listSignatureFormattingConnectorsSuccess({ connectors: [] })]);
        expect(listConnectorsV2).not.toHaveBeenCalled();
    });

    test('listSignatureFormattingConnectors failure emits failure action', async () => {
        const err = new Error('connectors failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSignatureFormattingConnectors,
            signingProfileActions.listSignatureFormattingConnectors({ workflowType: SigningWorkflowType.Timestamping }),
            {
                connectorsV2: {
                    listConnectorsV2: () => throwError(() => err),
                },
            },
            1,
        );

        expect(emitted[0]).toEqual(signingProfileActions.listSignatureFormattingConnectorsFailure({ reason: 'connectors failed' }));
    });

    test('listSigningRecordsForSigningProfile success emits listSigningRecordsSuccess', async () => {
        const response = { items: [{ uuid: 'ds-1' }], totalItems: 1 };
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSigningRecords,
            signingProfileActions.listSigningRecordsForSigningProfile({ uuid: 'p-1' }),
            {
                signingProfiles: {
                    listSigningRecordsForSigningProfile: () => of(response),
                },
            },
            1,
        );

        expect(emitted[0]).toEqual(signingProfileActions.listSigningRecordsForSigningProfileSuccess({ signingRecords: response as any }));
    });

    test('listSigningRecordsForSigningProfile failure emits listSigningRecordsFailure', async () => {
        const err = new Error('signing records failed');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSigningRecords,
            signingProfileActions.listSigningRecordsForSigningProfile({ uuid: 'p-1' }),
            {
                signingProfiles: {
                    listSigningRecordsForSigningProfile: () => throwError(() => err),
                },
            },
            1,
        );

        expect(emitted[0].type).toBe(signingProfileActions.listSigningRecordsForSigningProfileFailure.type);
    });

    test('listSignatureFormattingConnectorDeclarations success emits the declarations', async () => {
        const declarations = [
            {
                code: 'pades',
                label: 'PAdES',
                levels: [{ level: SignatureLevel.Signed, name: 'PAdES-B-B' }],
                transferModes: [],
            },
        ];
        let capturedArgs: any;
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSignatureFormattingConnectorDeclarations,
            signingProfileActions.listSignatureFormattingConnectorDeclarations({ connectorUuid: 'cn-1', signingProfileUuid: 'p-1' }),
            {
                signingProfiles: {
                    listSignatureFormattingConnectorDeclarations: (args: any) => {
                        capturedArgs = args;
                        return of(declarations);
                    },
                },
            },
            1,
        );

        expect(capturedArgs).toEqual({ connectorUuid: 'cn-1', signingProfileUuid: 'p-1' });
        expect(emitted[0]).toEqual(
            signingProfileActions.listSignatureFormattingConnectorDeclarationsSuccess({ connectorUuid: 'cn-1', declarations }),
        );
    });

    test('listSignatureFormattingConnectorDeclarations answers only the newest of overlapping requests', async () => {
        const { default: epics } = await import('./signing-profiles-epics');
        const answers: Record<string, Subject<SignatureFamilyDeclaration[]>> = { 'cn-old': new Subject(), 'cn-new': new Subject() };
        const deps = {
            apiClients: {
                signingProfiles: {
                    listSignatureFormattingConnectorDeclarations: ({ connectorUuid }: { connectorUuid: string }) => answers[connectorUuid],
                },
            },
        };
        const action$ = new Subject<UnknownAction>();
        const emitted: UnknownAction[] = [];
        const epic = (epics as any)[SigningProfilesEpicIndex.ListSignatureFormattingConnectorDeclarations];
        epic(action$, new BehaviorSubject({ signingProfiles: {} }), deps).subscribe((action: UnknownAction) => emitted.push(action));

        action$.next(signingProfileActions.listSignatureFormattingConnectorDeclarations({ connectorUuid: 'cn-old' }));
        action$.next(signingProfileActions.listSignatureFormattingConnectorDeclarations({ connectorUuid: 'cn-new' }));
        answers['cn-new'].next([]);
        answers['cn-old'].next([{ code: 'old', label: 'Old', levels: [], transferModes: [] }]);

        expect(emitted).toEqual([
            signingProfileActions.listSignatureFormattingConnectorDeclarationsSuccess({ connectorUuid: 'cn-new', declarations: [] }),
        ]);
    });

    test('listSignatureFormattingConnectorDeclarations failure names the connector and the reason', async () => {
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListSignatureFormattingConnectorDeclarations,
            signingProfileActions.listSignatureFormattingConnectorDeclarations({ connectorUuid: 'cn-1' }),
            {
                signingProfiles: {
                    listSignatureFormattingConnectorDeclarations: () => throwError(() => new Error('declarations failed')),
                },
            },
            1,
        );

        expect(emitted[0]).toEqual(
            signingProfileActions.listSignatureFormattingConnectorDeclarationsFailure({
                connectorUuid: 'cn-1',
                reason: 'declarations failed',
            }),
        );
    });

    test('listContentSigningProfileAttributes asks for the chosen family and level', async () => {
        let capturedArgs: any;
        await runEpic(
            SigningProfilesEpicIndex.ListContentSigningProfileAttributes,
            signingProfileActions.listContentSigningProfileAttributes({
                connectorUuid: 'cn-1',
                family: 'pades',
                level: SignatureLevel.Timestamped,
                signingProfileUuid: 'p-1',
            }),
            {
                signingProfiles: {
                    listSignatureFormattingConnectorContentSigningAttributes: (args: any) => {
                        capturedArgs = args;
                        return of({ signingProfileAttributes: [], signingRequestAttributes: [] });
                    },
                },
            },
            1,
        );

        expect(capturedArgs).toEqual({
            connectorUuid: 'cn-1',
            family: 'pades',
            level: SignatureLevel.Timestamped,
            signingProfileUuid: 'p-1',
        });
    });

    test('listContentSigningProfileAttributes keeps the declared choices of a list attribute with a saved selection', async () => {
        const state = {
            signingProfiles: {
                signingProfile: {
                    uuid: 'p-1',
                    workflow: {
                        type: SigningWorkflowType.DocumentSigning,
                        signatureFormattingConnector: { uuid: 'cn-1', name: 'Saved connector' },
                        signatureFormattingConnectorAttributes: [savedChoice],
                    },
                },
            },
        };

        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListContentSigningProfileAttributes,
            signingProfileActions.listContentSigningProfileAttributes({
                connectorUuid: 'cn-1',
                family: 'pades',
                level: SignatureLevel.Signed,
                signingProfileUuid: 'p-1',
            }),
            {
                signingProfiles: {
                    listSignatureFormattingConnectorContentSigningAttributes: () =>
                        of({ signingProfileAttributes: [listDescriptor], signingRequestAttributes: [{ uuid: 'r-1' }] }),
                },
            },
            1,
            state,
        );

        expect(emitted[0]).toEqual(
            signingProfileActions.listContentSigningProfileAttributesSuccess({
                signingProfileAttributes: [listDescriptor] as any,
                signingRequestAttributes: [{ uuid: 'r-1' }] as any,
            }),
        );
    });

    test('listContentSigningProfileAttributes reads an omitted list as empty', async () => {
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListContentSigningProfileAttributes,
            signingProfileActions.listContentSigningProfileAttributes({
                connectorUuid: 'cn-1',
                family: 'pades',
                level: SignatureLevel.Signed,
            }),
            { signingProfiles: { listSignatureFormattingConnectorContentSigningAttributes: () => of({}) } },
            1,
        );

        expect(emitted[0]).toEqual(
            signingProfileActions.listContentSigningProfileAttributesSuccess({
                signingProfileAttributes: [],
                signingRequestAttributes: [],
            }),
        );
    });

    test('listContentSigningProfileAttributes answers only the newest of overlapping requests', async () => {
        const { default: epics } = await import('./signing-profiles-epics');
        const answers: Record<string, Subject<{ signingProfileAttributes: any[]; signingRequestAttributes: any[] }>> = {
            [SignatureLevel.Signed]: new Subject(),
            [SignatureLevel.Timestamped]: new Subject(),
        };
        const deps = {
            apiClients: {
                signingProfiles: {
                    listSignatureFormattingConnectorContentSigningAttributes: ({ level }: { level: SignatureLevel }) => answers[level],
                },
            },
        };
        const action$ = new Subject<UnknownAction>();
        const emitted: UnknownAction[] = [];
        const epic = (epics as any)[SigningProfilesEpicIndex.ListContentSigningProfileAttributes];
        epic(action$, new BehaviorSubject({ signingProfiles: {} }), deps).subscribe((action: UnknownAction) => emitted.push(action));

        const select = (level: SignatureLevel) =>
            signingProfileActions.listContentSigningProfileAttributes({ connectorUuid: 'cn-1', family: 'pades', level });
        action$.next(select(SignatureLevel.Signed));
        action$.next(select(SignatureLevel.Timestamped));
        answers[SignatureLevel.Timestamped].next({ signingProfileAttributes: [{ uuid: 'tsa-url' }], signingRequestAttributes: [] });
        answers[SignatureLevel.Signed].next({ signingProfileAttributes: [{ uuid: 'stale' }], signingRequestAttributes: [] });

        expect(emitted).toEqual([
            signingProfileActions.listContentSigningProfileAttributesSuccess({
                signingProfileAttributes: [{ uuid: 'tsa-url' }] as any,
                signingRequestAttributes: [],
            }),
        ]);
    });

    test('listContentSigningProfileAttributes failure emits failure action', async () => {
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ListContentSigningProfileAttributes,
            signingProfileActions.listContentSigningProfileAttributes({
                connectorUuid: 'cn-1',
                family: 'pades',
                level: SignatureLevel.Signed,
            }),
            {
                signingProfiles: {
                    listSignatureFormattingConnectorContentSigningAttributes: () => throwError(() => new Error('level not executable')),
                },
            },
            1,
        );

        expect(emitted[0]).toEqual(signingProfileActions.listContentSigningProfileAttributesFailure({ reason: 'level not executable' }));
    });

    describe('listTimestampSourceCandidates', () => {
        const durableTsa = {
            uuid: 'tsa-durable',
            name: 'Durable TSA',
            enabled: true,
            workflow: { type: SigningWorkflowType.Timestamping, defaultPolicyId: '1.2.3.4.5' },
            signingScheme: { signingScheme: SigningScheme.Managed, managedSigningType: ManagedSigningType.StaticKey },
            recordPolicy: { recordingEnabled: true, persistenceMode: SigningRecordPersistenceMode.Immediate },
        };
        const policylessTsa = {
            ...durableTsa,
            uuid: 'tsa-policyless',
            name: 'Policyless TSA',
            workflow: { type: SigningWorkflowType.Timestamping },
        };

        test('lists managed TIMESTAMPING profiles, offers those whose detail meets the requirements and names the others', async () => {
            let capturedSearch: any;
            const details: Record<string, any> = { 'tsa-durable': durableTsa, 'tsa-policyless': policylessTsa };
            const emitted = await runEpic(
                SigningProfilesEpicIndex.ListTimestampSourceCandidates,
                signingProfileActions.listTimestampSourceCandidates(),
                {
                    signingProfiles: {
                        listSigningProfiles: (args: any) => {
                            capturedSearch = args.searchRequestDto;
                            return of({ items: [durableTsa, policylessTsa], totalItems: 2 });
                        },
                        getSigningProfile: ({ uuid }: { uuid: string }) => of(details[uuid]),
                    },
                },
                1,
            );

            expect(capturedSearch.filters).toEqual([
                expect.objectContaining({ fieldIdentifier: 'SIGNING_PROFILE_WORKFLOW_TYPE', value: SigningWorkflowType.Timestamping }),
                expect.objectContaining({ fieldIdentifier: 'SIGNING_PROFILE_SIGNING_SCHEME', value: SigningScheme.Managed }),
            ]);
            expect(emitted[0]).toEqual(
                signingProfileActions.listTimestampSourceCandidatesSuccess({
                    candidates: [durableTsa] as any,
                    ineligible: [{ uuid: 'tsa-policyless', name: 'Policyless TSA' }],
                    unreadable: [],
                }),
            );
        });

        test('names a candidate whose detail cannot be read and keeps offering the others', async () => {
            const emitted = await runEpic(
                SigningProfilesEpicIndex.ListTimestampSourceCandidates,
                signingProfileActions.listTimestampSourceCandidates(),
                {
                    signingProfiles: {
                        listSigningProfiles: () => of({ items: [{ uuid: 'tsa-hidden', name: 'Hidden TSA' }, durableTsa], totalItems: 2 }),
                        getSigningProfile: ({ uuid }: { uuid: string }) =>
                            uuid === 'tsa-hidden' ? throwError(() => new Error('forbidden')) : of(durableTsa),
                    },
                },
                1,
            );

            expect(emitted[0]).toEqual(
                signingProfileActions.listTimestampSourceCandidatesSuccess({
                    candidates: [durableTsa] as any,
                    ineligible: [],
                    unreadable: [{ uuid: 'tsa-hidden', name: 'Hidden TSA' }],
                }),
            );
        });

        test('reads every page of TIMESTAMPING profiles', async () => {
            const pages: Record<number, any> = {
                1: { items: [durableTsa], totalPages: 2 },
                2: { items: [{ ...durableTsa, uuid: 'tsa-older', name: 'Older TSA' }], totalPages: 2 },
            };
            const emitted = await runEpic(
                SigningProfilesEpicIndex.ListTimestampSourceCandidates,
                signingProfileActions.listTimestampSourceCandidates(),
                {
                    signingProfiles: {
                        listSigningProfiles: (args: any) => of(pages[args.searchRequestDto.pageNumber]),
                        getSigningProfile: ({ uuid }: { uuid: string }) => of({ ...durableTsa, uuid }),
                    },
                },
                1,
            );

            expect((emitted[0] as any).payload.candidates.map((candidate: any) => candidate.uuid)).toEqual(['tsa-durable', 'tsa-older']);
        });

        test('offers the candidates in list order whatever order their details arrive in', async () => {
            const slowTsa = { ...durableTsa, uuid: 'tsa-slow', name: 'Slow TSA' };
            const emitted = await runEpic(
                SigningProfilesEpicIndex.ListTimestampSourceCandidates,
                signingProfileActions.listTimestampSourceCandidates(),
                {
                    signingProfiles: {
                        listSigningProfiles: () => of({ items: [slowTsa, durableTsa], totalPages: 1 }),
                        getSigningProfile: ({ uuid }: { uuid: string }) =>
                            uuid === 'tsa-slow' ? of(slowTsa).pipe(delay(20)) : of(durableTsa),
                    },
                },
                1,
            );

            expect((emitted[0] as any).payload.candidates.map((candidate: any) => candidate.uuid)).toEqual(['tsa-slow', 'tsa-durable']);
        });

        test('answers an empty list when no TIMESTAMPING profile exists', async () => {
            const emitted = await runEpic(
                SigningProfilesEpicIndex.ListTimestampSourceCandidates,
                signingProfileActions.listTimestampSourceCandidates(),
                { signingProfiles: { listSigningProfiles: () => of({ items: [], totalItems: 0 }) } },
                1,
            );

            expect(emitted[0]).toEqual(
                signingProfileActions.listTimestampSourceCandidatesSuccess({ candidates: [], ineligible: [], unreadable: [] }),
            );
        });

        test('reports the reason when the list cannot be read', async () => {
            const emitted = await runEpic(
                SigningProfilesEpicIndex.ListTimestampSourceCandidates,
                signingProfileActions.listTimestampSourceCandidates(),
                { signingProfiles: { listSigningProfiles: () => throwError(() => new Error('Core unreachable')) } },
                1,
            );

            expect(emitted[0]).toEqual(signingProfileActions.listTimestampSourceCandidatesFailure({ reason: 'Core unreachable' }));
        });
    });

    test('activateIlmNative calls the API with the profile and reports success', async () => {
        let capturedArgs: any;
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ActivateIlmNative,
            signingProfileActions.activateIlmNative({ uuid: 'p-1' }),
            {
                signingProfiles: {
                    activateIlmNative: (args: any) => {
                        capturedArgs = args;
                        return of(undefined);
                    },
                },
            },
            1,
        );

        expect(capturedArgs).toEqual({ uuid: 'p-1' });
        expect(emitted[0]).toEqual(signingProfileActions.activateIlmNativeSuccess({ uuid: 'p-1' }));
    });

    test('activateIlmNative failure emits failure action and alerts the operator', async () => {
        const err = new Error('forbidden');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.ActivateIlmNative,
            signingProfileActions.activateIlmNative({ uuid: 'p-1' }),
            { signingProfiles: { activateIlmNative: () => throwError(() => err) } },
            2,
        );

        expect(emitted[0].type).toBe(signingProfileActions.activateIlmNativeFailure.type);
        expect(emitted[1]).toEqual(appRedirectActions.fetchError({ error: err, message: 'Failed to activate ILM Native' }));
    });

    test('deactivateIlmNative calls the API with the profile and reports success', async () => {
        let capturedArgs: any;
        const emitted = await runEpic(
            SigningProfilesEpicIndex.DeactivateIlmNative,
            signingProfileActions.deactivateIlmNative({ uuid: 'p-1' }),
            {
                signingProfiles: {
                    deactivateIlmNative: (args: any) => {
                        capturedArgs = args;
                        return of(undefined);
                    },
                },
            },
            1,
        );

        expect(capturedArgs).toEqual({ uuid: 'p-1' });
        expect(emitted[0]).toEqual(signingProfileActions.deactivateIlmNativeSuccess({ uuid: 'p-1' }));
    });

    test('deactivateIlmNative failure emits failure action and alerts the operator', async () => {
        const err = new Error('forbidden');
        const emitted = await runEpic(
            SigningProfilesEpicIndex.DeactivateIlmNative,
            signingProfileActions.deactivateIlmNative({ uuid: 'p-1' }),
            { signingProfiles: { deactivateIlmNative: () => throwError(() => err) } },
            2,
        );

        expect(emitted[0].type).toBe(signingProfileActions.deactivateIlmNativeFailure.type);
        expect(emitted[1]).toEqual(appRedirectActions.fetchError({ error: err, message: 'Failed to deactivate ILM Native' }));
    });
});
