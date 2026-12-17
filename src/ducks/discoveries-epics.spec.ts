import { describe, expect, test, vi } from 'vitest';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import { AjaxError } from 'rxjs/ajax';
import { take, toArray } from 'rxjs/operators';

import {
    cancelDiscovery,
    createDiscovery,
    describeLifecycleRefusal,
    getDiscoveryDetail,
    getDiscoveryInterfaceAttributesDescriptors,
    getDiscoveryResourceAttributesDescriptors,
    listDiscoveryProviders,
    listDiscoveryResources,
    resumeDiscovery,
    stopDiscovery,
} from './discoveries-epics';
import { slice } from './discoveries';
import { alertsSlice } from './alert-slice';
import { actions as userInterfaceActions } from './user-interface';
import { ConnectorInterface, Resource } from 'types/openapi';

vi.mock('./alerts', () => ({
    actions: {
        error: (message: string) => alertsSlice.actions.error(message),
        success: (message: string) => alertsSlice.actions.success(message),
        info: (message: string) => alertsSlice.actions.info(message),
    },
}));

vi.mock('../App', () => ({ store: { dispatch: vi.fn() } }));

type ApiClients = Record<string, Record<string, (args: any) => any>>;

function ajaxError(status: number, response: unknown): AjaxError {
    return Object.assign(Object.create(AjaxError.prototype), { status, message: `HTTP ${status}`, response });
}

async function runEpic(epic: any, action: any, apiClients: ApiClients, takeCount?: number, stateValue: any = {}): Promise<any[]> {
    const state$ = of(stateValue) as any;
    state$.value = stateValue;
    const output$ = epic(of(action), state$, { apiClients });
    return firstValueFrom(takeCount === undefined ? output$.pipe(toArray()) : output$.pipe(take(takeCount), toArray()));
}

// The detail page that dispatched the lifecycle action is still showing the run.
const showing = (uuid: string) => ({ discoveries: { discovery: { uuid } } });

const emptyPage = { items: [], totalItems: 0, pageNumber: 1, itemsPerPage: 1000, totalPages: 0 };

const legacyConnector = (uuid: string, name: string) => ({
    uuid,
    name,
    url: 'http://legacy',
    authType: 'none',
    status: 'connected',
    functionGroups: [{ functionGroupCode: 'discoveryProvider', kinds: ['IP-HostName'], endPoints: [] }],
});

const ngConnector = (uuid: string, name: string) => ({
    uuid,
    name,
    url: 'http://ng',
    status: 'connected',
    version: 'v2',
    functionGroups: [],
    interfaces: [{ uuid: `${uuid}-iface`, code: ConnectorInterface.Discovery, version: 'v2' }],
});

describe('listDiscoveryProviders', () => {
    test('offers both generations: the function-group list and the DISCOVERY-interface list', async () => {
        const listConnectorsV2 = vi.fn(() => of({ ...emptyPage, items: [ngConnector('ng-1', 'v2 scanner')], totalItems: 1 }));
        const emitted = await runEpic(
            listDiscoveryProviders,
            slice.actions.listDiscoveryProviders(),
            {
                connectors: { listConnectors: () => of([legacyConnector('legacy-1', 'Legacy scanner')]) },
                connectorsV2: { listConnectorsV2 },
            },
            1,
        );

        expect(emitted[0].type).toBe(slice.actions.listDiscoveryProvidersSuccess.type);
        expect(emitted[0].payload.connectors.map((c: any) => c.uuid).sort()).toEqual(['legacy-1', 'ng-1']);

        const { searchRequestDto } = (listConnectorsV2.mock.calls[0] as unknown as [any])[0];
        expect(searchRequestDto.filters).toEqual([
            expect.objectContaining({ fieldIdentifier: 'CONNECTOR_INTERFACE', value: ConnectorInterface.Discovery }),
        ]);
    });

    test('a connector in both lists keeps the model that carries its interfaces', async () => {
        const emitted = await runEpic(
            listDiscoveryProviders,
            slice.actions.listDiscoveryProviders(),
            {
                connectors: { listConnectors: () => of([legacyConnector('shared', 'Both')]) },
                connectorsV2: { listConnectorsV2: () => of({ ...emptyPage, items: [ngConnector('shared', 'Both')], totalItems: 1 }) },
            },
            1,
        );

        const connectors = emitted[0].payload.connectors;
        expect(connectors).toHaveLength(1);
        expect(connectors[0].interfaces?.[0]?.code).toBe(ConnectorInterface.Discovery);
    });

    test('still offers legacy providers when the interface listing is unavailable (404)', async () => {
        const emitted = await runEpic(
            listDiscoveryProviders,
            slice.actions.listDiscoveryProviders(),
            {
                connectors: { listConnectors: () => of([legacyConnector('legacy-1', 'Legacy scanner')]) },
                connectorsV2: { listConnectorsV2: () => throwError(() => ajaxError(404, undefined)) },
            },
            1,
        );

        expect(emitted[0].type).toBe(slice.actions.listDiscoveryProvidersSuccess.type);
        expect(emitted[0].payload.connectors.map((c: any) => c.uuid)).toEqual(['legacy-1']);
    });
});

describe('describeLifecycleRefusal', () => {
    test('reads the array of strings a 422 carries', () => {
        const err = ajaxError(422, ['Run is no longer in progress.', 'Nothing to stop.']);

        expect(describeLifecycleRefusal(err, 'Failed to stop discovery')).toBe(
            'Failed to stop discovery: Run is no longer in progress. Nothing to stop.',
        );
    });

    test('falls back to the generic extraction for any other body', () => {
        const err = ajaxError(500, { message: 'boom' });

        expect(describeLifecycleRefusal(err, 'Failed to stop discovery')).toContain('boom');
    });
});

describe('lifecycle epics', () => {
    test('a stop that is accepted re-reads the detail in place, since the 204 carries no state', async () => {
        const emitted = await runEpic(
            stopDiscovery,
            slice.actions.stopDiscovery({ uuid: 'd-1' }),
            { discoveries: { stopDiscovery: () => of(undefined) } },
            3,
            showing('d-1'),
        );

        expect(emitted.map((a) => a.type)).toEqual([
            slice.actions.stopDiscoverySuccess.type,
            alertsSlice.actions.success.type,
            slice.actions.getDiscoveryDetail.type,
        ]);
        // keepCurrent: the page stays up while the re-read is in flight rather than dropping to its skeleton.
        expect(emitted[2].payload).toEqual({ uuid: 'd-1', keepCurrent: true });
    });

    test('a lifecycle answer for a run the page has left does not drag that run back onto the screen', async () => {
        const emitted = await runEpic(
            stopDiscovery,
            slice.actions.stopDiscovery({ uuid: 'd-1' }),
            { discoveries: { stopDiscovery: () => of(undefined) } },
            undefined,
            showing('d-2'),
        );

        expect(emitted.map((a) => a.type)).toEqual([slice.actions.stopDiscoverySuccess.type, alertsSlice.actions.success.type]);
    });

    test('a refused stop surfaces the returned text and still re-reads the detail, because the button set is stale', async () => {
        const emitted = await runEpic(
            stopDiscovery,
            slice.actions.stopDiscovery({ uuid: 'd-1' }),
            {
                discoveries: {
                    stopDiscovery: () => throwError(() => ajaxError(422, ['The Discovery Provider is past its point of no return.'])),
                },
            },
            3,
            showing('d-1'),
        );

        expect(emitted.map((a) => a.type)).toEqual([
            slice.actions.stopDiscoveryFailure.type,
            alertsSlice.actions.error.type,
            slice.actions.getDiscoveryDetail.type,
        ]);
        expect(emitted[1].payload).toBe('Failed to stop discovery: The Discovery Provider is past its point of no return.');
    });

    test('resume and cancel follow the same shape', async () => {
        const resumed = await runEpic(
            resumeDiscovery,
            slice.actions.resumeDiscovery({ uuid: 'd-1' }),
            { discoveries: { resumeDiscovery: () => of(undefined) } },
            3,
            showing('d-1'),
        );
        expect(resumed[0].type).toBe(slice.actions.resumeDiscoverySuccess.type);
        expect(resumed[2].type).toBe(slice.actions.getDiscoveryDetail.type);

        const cancelled = await runEpic(
            cancelDiscovery,
            slice.actions.cancelDiscovery({ uuid: 'd-1' }),
            { discoveries: { cancelDiscovery: () => of(undefined) } },
            3,
            showing('d-1'),
        );
        expect(cancelled[0].type).toBe(slice.actions.cancelDiscoverySuccess.type);
        expect(cancelled[2].type).toBe(slice.actions.getDiscoveryDetail.type);
    });
});

describe('getDiscoveryDetail', () => {
    const failingWith = (status: number) => ({
        discoveries: { getDiscovery: () => throwError(() => ajaxError(status, { message: `HTTP ${status}` })) },
    });

    test.each([0, 408, 429, 502, 503])('drops a poll that failed with %i quietly, since it can clear by itself', async (status) => {
        const emitted = await runEpic(
            getDiscoveryDetail,
            slice.actions.getDiscoveryDetail({ uuid: 'd-1', poll: true }),
            failingWith(status),
        );

        expect(emitted.map((a) => a.type)).toEqual([slice.actions.getDiscoveryDetailFailure.type]);
    });

    test.each([401, 403])(
        'locks the page when a poll is refused with %i, since lost access does not come back by itself',
        async (status) => {
            const emitted = await runEpic(
                getDiscoveryDetail,
                slice.actions.getDiscoveryDetail({ uuid: 'd-1', poll: true }),
                failingWith(status),
            );

            expect(emitted.map((a) => a.type)).toEqual([
                slice.actions.getDiscoveryDetailFailure.type,
                userInterfaceActions.insertWidgetLock.type,
            ]);
        },
    );

    test('locks the page when a poll finds the run gone, as a refresh would', async () => {
        const emitted = await runEpic(getDiscoveryDetail, slice.actions.getDiscoveryDetail({ uuid: 'd-1', poll: true }), failingWith(404));

        expect(emitted.map((a) => a.type)).toEqual([
            slice.actions.getDiscoveryDetailFailure.type,
            userInterfaceActions.insertWidgetLock.type,
        ]);
    });

    describe('a read overtaken by deleting its run', () => {
        function readThenDelete(
            deletedUuid: string,
            land: (answer$: Subject<any>) => void,
            read: { uuid: string; poll?: boolean; keepCurrent?: boolean } = { uuid: 'd-1', poll: true },
        ): any[] {
            const action$ = new Subject<any>();
            const answer$ = new Subject<any>();
            const emitted: any[] = [];
            getDiscoveryDetail(
                action$ as any,
                of({}) as any,
                {
                    apiClients: { discoveries: { getDiscovery: () => answer$ } },
                } as any,
            ).subscribe((emittedAction: any) => emitted.push(emittedAction));

            action$.next(slice.actions.getDiscoveryDetail(read));
            action$.next(slice.actions.deleteDiscovery({ uuid: deletedUuid }));
            land(answer$);
            return emitted;
        }
        const answered = (answer$: Subject<any>) => answer$.next({ uuid: 'd-1', name: 'run', attributes: [] });

        // The read still ends, so the page's read flags clear; only the stale answer and a lock are dropped.
        const endedWithoutAnAnswer = [slice.actions.getDiscoveryDetailFailure.type];

        test('puts nothing back once the delete has started', () => {
            expect(readThenDelete('d-1', answered).map((a) => a.type)).toEqual(endedWithoutAnAnswer);
        });

        test('locks nothing when it then finds the run gone', () => {
            expect(readThenDelete('d-1', (answer$) => answer$.error(ajaxError(404, { message: 'HTTP 404' }))).map((a) => a.type)).toEqual(
                endedWithoutAnAnswer,
            );
        });

        test.each([
            { uuid: 'd-1', poll: true },
            { uuid: 'd-1', keepCurrent: true },
        ])('leaves no read in flight when the delete then fails, so %o does not block the next one', (read) => {
            const started = [slice.actions.getDiscoveryDetail(read), slice.actions.deleteDiscovery({ uuid: 'd-1' })].reduce(
                slice.reducer,
                slice.getInitialState(),
            );
            const settled = [...readThenDelete('d-1', () => {}, read), slice.actions.deleteDiscoveryFailure({ error: 'refused' })].reduce(
                slice.reducer,
                started,
            );

            expect(settled.isPollingDetail).toBe(false);
            expect(settled.isFetchingDetail).toBe(false);
            expect(settled.isDeleting).toBe(false);
        });

        test('still lands when another run is deleted', () => {
            expect(readThenDelete('d-2', answered).map((a) => a.type)).toEqual([
                slice.actions.getDiscoveryDetailSuccess.type,
                userInterfaceActions.removeWidgetLock.type,
            ]);
        });
    });

    test('still locks the page when a refresh the user asked for fails', async () => {
        const emitted = await runEpic(
            getDiscoveryDetail,
            slice.actions.getDiscoveryDetail({ uuid: 'd-1', keepCurrent: true }),
            failingWith(502),
        );

        expect(emitted.map((a) => a.type)).toEqual([
            slice.actions.getDiscoveryDetailFailure.type,
            userInterfaceActions.insertWidgetLock.type,
        ]);
    });
});

describe('connector-keyed relays', () => {
    test('listDiscoveryResources unwraps the wire codes', async () => {
        const list = vi.fn(() => of([{ resource: Resource.Certificates }, { resource: Resource.Keys }]));
        const emitted = await runEpic(
            listDiscoveryResources,
            slice.actions.listDiscoveryResources({ connectorUuid: 'c-1' }),
            { discoveries: { listDiscoveryResources: list } },
            1,
        );

        expect(list).toHaveBeenCalledWith({ connectorUuid: 'c-1' });
        expect(emitted[0]).toEqual(slice.actions.listDiscoveryResourcesSuccess({ resources: [Resource.Certificates, Resource.Keys] }));
    });

    test('per-resource attribute definitions land keyed by the resource they were asked for', async () => {
        const getDiscoveryResourceAttributes = vi.fn(() => of([]));
        const emitted = await runEpic(
            getDiscoveryResourceAttributesDescriptors,
            slice.actions.getDiscoveryResourceAttributesDescriptors({ connectorUuid: 'c-1', resource: Resource.Keys }),
            { discoveries: { getDiscoveryResourceAttributes } },
            1,
        );

        expect(getDiscoveryResourceAttributes).toHaveBeenCalledWith({ connectorUuid: 'c-1', resource: Resource.Keys });
        expect(emitted[0].type).toBe(slice.actions.getDiscoveryResourceAttributesDescriptorsSuccess.type);
        expect(emitted[0].payload.resource).toBe(Resource.Keys);
        // The reducer drops an answer for a connector the user has since left, so the answer must say whose it is.
        expect(emitted[0].payload.connectorUuid).toBe('c-1');
    });

    test('a failed per-resource fetch releases that resource, and only that resource, from the in-flight set', async () => {
        const emitted = await runEpic(
            getDiscoveryResourceAttributesDescriptors,
            slice.actions.getDiscoveryResourceAttributesDescriptors({ connectorUuid: 'c-1', resource: Resource.Keys }),
            { discoveries: { getDiscoveryResourceAttributes: () => throwError(() => ajaxError(422, { message: 'not discoverable' })) } },
            1,
        );

        expect(emitted[0].type).toBe(slice.actions.getDiscoveryResourceAttributesDescriptorsFailure.type);
        expect(emitted[0].payload.resource).toBe(Resource.Keys);
        expect(emitted[0].payload.connectorUuid).toBe('c-1');
    });

    test('the v2 run-level relay lands in the same descriptor slot the v1 path fills', async () => {
        const emitted = await runEpic(
            getDiscoveryInterfaceAttributesDescriptors,
            slice.actions.getDiscoveryInterfaceAttributesDescriptors({ connectorUuid: 'c-1' }),
            { discoveries: { getDiscoveryAttributes: () => of([]) } },
            1,
        );

        expect(emitted[0].type).toBe(slice.actions.getDiscoveryProviderAttributesDescriptorsSuccess.type);
        expect(emitted[0].payload.connectorUuid).toBe('c-1');
    });
});

describe('createDiscovery', () => {
    const request = { name: 'nightly-scan', connectorUuid: 'c-1', kind: 'IP-HostName', attributes: [] } as any;

    test('schedules a scheduled discovery with its cron and opens the job', async () => {
        const scheduleDiscovery = vi.fn(() => of({ uuid: 'job-1' }));
        const createDiscoveryCall = vi.fn();

        const emitted = await runEpic(
            createDiscovery,
            slice.actions.createDiscovery({ scheduled: true, request, jobName: 'nightly', cronExpression: '0 0 2 * * ?', oneTime: false }),
            { discoveries: { scheduleDiscovery, createDiscovery: createDiscoveryCall } },
        );

        expect(scheduleDiscovery).toHaveBeenCalledWith({
            scheduleDiscoveryDto: expect.objectContaining({ jobName: 'nightly', cronExpression: '0 0 2 * * ?', oneTime: false }),
        });
        expect(createDiscoveryCall).not.toHaveBeenCalled();
        expect(emitted).toContainEqual(slice.actions.createDiscoverySuccess({ uuid: 'job-1' }));
        expect(emitted.at(-1).payload).toEqual({ url: '../../jobs/detail/job-1' });
    });

    test.each([
        ['omitted', {}],
        ['empty', { cronExpression: '' }],
    ])('refuses a scheduled discovery whose cron is %s before calling Core', async (_case, cron) => {
        const scheduleDiscovery = vi.fn();
        const createDiscoveryCall = vi.fn();

        const emitted = await runEpic(createDiscovery, slice.actions.createDiscovery({ scheduled: true, request, ...cron }), {
            discoveries: { scheduleDiscovery, createDiscovery: createDiscoveryCall },
        });

        expect(scheduleDiscovery).not.toHaveBeenCalled();
        expect(createDiscoveryCall).not.toHaveBeenCalled();
        expect(emitted).toEqual([
            slice.actions.createDiscoveryFailure({ error: 'A scheduled discovery needs a cron expression.' }),
            alertsSlice.actions.error('A scheduled discovery needs a cron expression.'),
        ]);
    });

    test('runs a one-off discovery without asking the scheduler', async () => {
        const scheduleDiscovery = vi.fn();
        const createDiscoveryCall = vi.fn(() => of({ uuid: 'd-1' }));

        const emitted = await runEpic(createDiscovery, slice.actions.createDiscovery({ scheduled: false, request }), {
            discoveries: { scheduleDiscovery, createDiscovery: createDiscoveryCall },
        });

        expect(createDiscoveryCall).toHaveBeenCalledTimes(1);
        expect(scheduleDiscovery).not.toHaveBeenCalled();
        expect(emitted.at(-1).payload).toEqual({ url: '../discoveries/detail/d-1' });
    });

    test('runs a one-off discovery without the scheduler even when a cron is left in the form', async () => {
        const scheduleDiscovery = vi.fn();
        const createDiscoveryCall = vi.fn(() => of({ uuid: 'd-2' }));

        const emitted = await runEpic(
            createDiscovery,
            slice.actions.createDiscovery({ scheduled: false, request, jobName: 'nightly', cronExpression: '0 0 2 * * ?' }),
            { discoveries: { scheduleDiscovery, createDiscovery: createDiscoveryCall } },
        );

        expect(createDiscoveryCall).toHaveBeenCalledTimes(1);
        expect(scheduleDiscovery).not.toHaveBeenCalled();
        expect(emitted.at(-1).payload).toEqual({ url: '../discoveries/detail/d-2' });
    });
});
