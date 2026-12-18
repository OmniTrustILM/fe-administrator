import { describe, expect, test, vi } from 'vitest';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import { take, toArray } from 'rxjs/operators';

import epics, { ALL_LOCATIONS_PAGE_SIZE } from './locations-epics';
import { EntityType } from './filters';
import { actions as pagingActions } from './paging';
import { actions as userInterfaceActions } from './user-interface';
import { LockWidgetNameEnum } from 'types/user-interface';
import { slice } from './locations';
import { actions as appRedirectActions } from './app-redirect';

vi.mock('../App', () => ({
    store: {
        dispatch: vi.fn(),
        getState: vi.fn(() => ({})),
    },
}));

async function runBulkDeleteEpic(
    action: ReturnType<typeof slice.actions.bulkDeleteLocations>,
    depsOverrides: any,
    takeCount: number,
): Promise<any[]> {
    const deps = {
        apiClients: {
            locations: {
                deleteLocation: () => of(undefined),
                ...depsOverrides,
            },
        },
    };

    return firstValueFrom((epics[5] as any)(of(action), of({}) as any, deps as any).pipe(take(takeCount), toArray())) as Promise<any[]>;
}

describe('locations epics', () => {
    test('bulkDeleteLocations success emits bulkDeleteLocationsSuccess', async () => {
        const calls: string[] = [];
        const emitted = await runBulkDeleteEpic(
            slice.actions.bulkDeleteLocations({
                locations: [
                    { entityUuid: 'entity-1', uuid: 'l-1' },
                    { entityUuid: 'entity-2', uuid: 'l-2' },
                ],
            }),
            {
                deleteLocation: ({ locationUuid }: { locationUuid: string }) => {
                    calls.push(locationUuid);
                    return of(undefined);
                },
            },
            1,
        );

        expect(calls).toEqual(['l-1', 'l-2']);
        expect(emitted).toEqual([slice.actions.bulkDeleteLocationsSuccess({ uuids: ['l-1', 'l-2'] })]);
    });

    test('bulkDeleteLocations partial failure emits success, failure and fetchError', async () => {
        const emitted = await runBulkDeleteEpic(
            slice.actions.bulkDeleteLocations({
                locations: [
                    { entityUuid: 'entity-1', uuid: 'l-1' },
                    { entityUuid: 'entity-2', uuid: 'l-2' },
                ],
            }),
            {
                deleteLocation: ({ locationUuid }: { locationUuid: string }) =>
                    locationUuid === 'l-2' ? throwError(() => new Error('delete failed')) : of(undefined),
            },
            3,
        );

        expect(emitted.slice(0, 2)).toEqual([
            slice.actions.bulkDeleteLocationsSuccess({ uuids: ['l-1'] }),
            slice.actions.bulkDeleteLocationsFailure({ error: 'Failed to delete 1 location' }),
        ]);
        expect(emitted[2].type).toBe(appRedirectActions.fetchError.type);
        expect(emitted[2].payload).toEqual({ error: undefined, message: 'Failed to delete 1 location' });
    });

    test('bulkDeleteLocations multiple failures uses plural message', async () => {
        const emitted = await runBulkDeleteEpic(
            slice.actions.bulkDeleteLocations({
                locations: [
                    { entityUuid: 'entity-1', uuid: 'l-1' },
                    { entityUuid: 'entity-2', uuid: 'l-2' },
                ],
            }),
            {
                deleteLocation: () => throwError(() => new Error('delete failed')),
            },
            3,
        );

        expect(emitted.slice(0, 2)).toEqual([
            slice.actions.bulkDeleteLocationsSuccess({ uuids: [] }),
            slice.actions.bulkDeleteLocationsFailure({ error: 'Failed to delete 2 locations' }),
        ]);
        expect(emitted[2].payload).toEqual({ error: undefined, message: 'Failed to delete 2 locations' });
    });

    test('bulkDeleteLocations sync throw emits bulkDeleteLocationsFailure and fetchError', async () => {
        const err = new Error('sync fail');
        const emitted = await runBulkDeleteEpic(
            slice.actions.bulkDeleteLocations({
                locations: [{ entityUuid: 'entity-1', uuid: 'l-1' }],
            }),
            {
                deleteLocation: () => {
                    throw err;
                },
            },
            2,
        );

        expect(emitted).toEqual([
            slice.actions.bulkDeleteLocationsFailure({ error: 'Failed to delete Locations. sync fail' }),
            appRedirectActions.fetchError({ error: err, message: 'Failed to delete Locations' }),
        ]);
    });
});

describe('listLocations epic', () => {
    const listLocationsEpic = epics[0] as any;
    const locationDto = (uuid: string) => ({
        uuid,
        name: uuid,
        entityInstanceUuid: 'entity-1',
        entityInstanceName: 'Entity',
        enabled: true,
        supportMultipleEntries: false,
        supportKeyManagement: false,
        attributes: [],
        certificates: [],
    });

    const run = (listLocations: (request: any) => any) =>
        firstValueFrom(
            listLocationsEpic(
                of(slice.actions.listAllLocations()),
                of({}) as any,
                { apiClients: { locations: { listLocations } } } as any,
            ).pipe(toArray()),
        ) as Promise<any[]>;

    test('reads every page at the largest page size and stores the locations of all of them', async () => {
        const pages: Record<number, string[]> = { 1: ['l-3', 'l-2'], 2: ['l-1'] };
        const requests: any[] = [];
        const coreTotalItems = 4;
        const emitted = await run((request) => {
            requests.push(request.searchRequestDto);
            const pageNumber = request.searchRequestDto.pageNumber;
            return of({
                locations: pages[pageNumber].map(locationDto),
                totalPages: 2,
                totalItems: coreTotalItems,
                pageNumber,
                itemsPerPage: 1000,
            });
        });

        expect(requests).toEqual([
            { itemsPerPage: ALL_LOCATIONS_PAGE_SIZE, pageNumber: 1, filters: [] },
            { itemsPerPage: ALL_LOCATIONS_PAGE_SIZE, pageNumber: 2, filters: [] },
        ]);
        expect(ALL_LOCATIONS_PAGE_SIZE).toBe(1000);
        expect(emitted[0].type).toBe(slice.actions.listLocationsSuccess.type);
        expect(emitted[0].payload.map((location: { uuid: string }) => location.uuid)).toEqual(['l-3', 'l-2', 'l-1']);
        expect(emitted[1]).toEqual(pagingActions.listSuccess({ entity: EntityType.LOCATION, totalItems: 3 }));
        expect(emitted[2]).toEqual(userInterfaceActions.removeWidgetLock(LockWidgetNameEnum.LocationsStore));
    });

    test('stops after the only page', async () => {
        let requests = 0;
        const emitted = await run(() => {
            requests++;
            return of({ locations: [locationDto('l-1')], totalPages: 1, totalItems: 1, pageNumber: 1, itemsPerPage: 1000 });
        });

        expect(requests).toBe(1);
        expect(emitted[0].payload.map((location: { uuid: string }) => location.uuid)).toEqual(['l-1']);
    });

    test('stores nothing and locks the list when a later page fails', async () => {
        const err = new Error('page 2 failed');
        const emitted = await run((request) =>
            request.searchRequestDto.pageNumber === 1
                ? of({ locations: [locationDto('l-2')], totalPages: 2, totalItems: 2, pageNumber: 1, itemsPerPage: 1000 })
                : throwError(() => err),
        );

        expect(emitted).toEqual([
            slice.actions.listLocationsFailure(),
            pagingActions.listFailure(EntityType.LOCATION),
            userInterfaceActions.insertWidgetLock(err, LockWidgetNameEnum.LocationsStore),
        ]);
    });

    const overlapping = (first: any, second: any, failing: 'none' | 'older' | 'newer') => {
        const older = new Subject<any>();
        const newer = new Subject<any>();
        const actions = new Subject<any>();
        const emitted: any[] = [];
        let calls = 0;
        const listLocations = () => (++calls === 1 ? older : newer);
        listLocationsEpic(actions, of({}) as any, { apiClients: { locations: { listLocations } } } as any).subscribe((action: any) =>
            emitted.push(action),
        );
        actions.next(first);
        actions.next(second);
        const answer = (uuid: string) => ({
            locations: [locationDto(uuid)],
            totalPages: 1,
            totalItems: 1,
            pageNumber: 1,
            itemsPerPage: 1000,
        });
        if (failing === 'newer') newer.error(new Error('newer failed'));
        else newer.next(answer('newer'));
        newer.complete();
        if (failing === 'older') older.error(new Error('older failed'));
        else older.next(answer('older'));
        older.complete();
        return emitted;
    };

    test.each([
        ['a page of the list', slice.actions.listAllLocations(), slice.actions.listLocations({})],
        ['every location', slice.actions.listLocations({}), slice.actions.listAllLocations()],
    ])('keeps only the answer of a newer request for %s when the older answers last', (_, first, second) => {
        const emitted = overlapping(first, second, 'none');

        const stored = emitted.filter((action) => slice.actions.listLocationsSuccess.match(action));
        expect(stored.map((action) => action.payload.map((location: { uuid: string }) => location.uuid))).toEqual([['newer']]);
    });

    test('keeps the newer answer when the older request fails last', () => {
        const emitted = overlapping(slice.actions.listLocations({}), slice.actions.listAllLocations(), 'older');

        expect(emitted.map((action) => action.type)).not.toContain(userInterfaceActions.insertWidgetLock.type);
        expect(emitted.filter((action) => slice.actions.listLocationsSuccess.match(action))).toHaveLength(1);
    });

    test('reports the failure of the newer request even when the older answers last', () => {
        const emitted = overlapping(slice.actions.listAllLocations(), slice.actions.listLocations({}), 'newer');

        expect(emitted.filter((action) => slice.actions.listLocationsSuccess.match(action))).toHaveLength(0);
        expect(emitted.map((action) => action.type)).toContain(userInterfaceActions.insertWidgetLock.type);
    });
});
