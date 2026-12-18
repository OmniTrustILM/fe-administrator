import type { UnknownAction } from '@reduxjs/toolkit';
import { firstValueFrom, of, Subject, throwError, type Observable } from 'rxjs';
import { AjaxError } from 'rxjs/ajax';
import { take, toArray } from 'rxjs/operators';
import { describe, expect, test, vi } from 'vitest';

import { actions as alertActions } from './alerts';
import { actions as appRedirectActions } from './app-redirect';
import { actions as raProfilesActions } from './ra-profiles';
import raProfilesEpics from './ra-profiles-epics';

type EpicFn = ((action$: any, state$: any, deps: any) => Observable<UnknownAction>) & { name?: string };

// Select an epic by its inferred function name so reordering the exported array can't silently
// point these tests at the wrong epic.
function selectEpic(name: string): EpicFn {
    const epics = raProfilesEpics as EpicFn[];
    const epic = epics.find((e) => e.name === name);
    if (!epic) throw new Error(`Epic "${name}" not found in ra-profiles-epics`);
    return epic;
}

async function runCreateEpic(action: UnknownAction, createRaProfile: (args: any) => any) {
    const deps = { apiClients: { raProfiles: { createRaProfile: (args: any) => createRaProfile(args) } } };
    const output$ = selectEpic('createRaProfile')(of(action), of({}) as any, deps as any);
    return firstValueFrom(output$.pipe(take(4), toArray()));
}

async function runUpdateRequestAttributesEpic(
    action: UnknownAction,
    updateRaProfileRequestAttributesConfiguration: (args: any) => any,
): Promise<{ emitted: UnknownAction[]; calls: any[] }> {
    const calls: any[] = [];
    const deps = {
        apiClients: {
            raProfiles: {
                updateRaProfileRequestAttributesConfiguration: (args: any) => {
                    calls.push(args);
                    return updateRaProfileRequestAttributesConfiguration(args);
                },
            },
        },
    };
    const output$ = selectEpic('updateRaProfileRequestAttributes')(of(action), of({}) as any, deps as any);
    const emitted = await firstValueFrom(output$.pipe(take(4), toArray()));
    return { emitted, calls };
}

async function runUpdateEpic(action: UnknownAction, editRaProfile: (args: any) => any) {
    const deps = { apiClients: { raProfiles: { editRaProfile: (args: any) => editRaProfile(args) } } };
    const output$ = selectEpic('updateRaProfile')(of(action), of({}) as any, deps as any);
    return firstValueFrom(output$.pipe(take(4), toArray()));
}

async function runUpdateValidationEpic(action: UnknownAction, updateRaProfileValidationConfiguration: (args: any) => any) {
    const deps = {
        apiClients: { raProfiles: { updateRaProfileValidationConfiguration: (args: any) => updateRaProfileValidationConfiguration(args) } },
    };
    const output$ = selectEpic('updateRaProfileCertificateValidation')(of(action), of({}) as any, deps as any);
    return firstValueFrom(output$.pipe(take(4), toArray()));
}

async function runUpdateRenewalSettingsEpic(action: UnknownAction, updateRaProfileRenewalSettings: (args: any) => any) {
    const calls: any[] = [];
    const deps = {
        apiClients: {
            raProfiles: {
                updateRaProfileRenewalSettings: (args: any) => {
                    calls.push(args);
                    return updateRaProfileRenewalSettings(args);
                },
            },
        },
    };
    const output$ = selectEpic('updateRaProfileRenewalSettings')(of(action), of({}) as any, deps as any);
    const emitted = await firstValueFrom(output$.pipe(take(4), toArray()));
    return { emitted, calls };
}

describe('ra-profiles epics', () => {
    const updateAction = raProfilesActions.updateRaProfileRequestAttributes({
        profileUuid: 'ra-1',
        authorityInstanceUuid: 'auth-1',
        requestAttributes: { externalCsrValidationStrict: true },
    });

    test('updateRaProfileRequestAttributes sends the payload to the request-attributes endpoint and emits Success', async () => {
        const returnedProfile = {
            uuid: 'ra-1',
            name: 'Profile',
            attributes: [],
            certificateRequestAttributes: { mergeMode: 'merge', externalCsrValidationStrict: true },
        };
        const { emitted, calls } = await runUpdateRequestAttributesEpic(updateAction, () => of(returnedProfile));

        expect(calls[0]).toEqual({
            raProfileUuid: 'ra-1',
            authorityUuid: 'auth-1',
            raProfileCertificateRequestAttributesUpdateDto: { externalCsrValidationStrict: true },
        });
        expect(emitted).toHaveLength(1);
        expect(emitted[0].type).toBe(raProfilesActions.updateRaProfileRequestAttributesSuccess.type);
        expect((emitted[0] as any).payload.raProfile.certificateRequestAttributes.externalCsrValidationStrict).toBe(true);
    });

    test('updateRaProfileRequestAttributes emits Failure and an error alert on API error', async () => {
        const { emitted } = await runUpdateRequestAttributesEpic(updateAction, () =>
            throwError(() => ({ status: 422, response: { message: 'bad' } })),
        );

        expect(emitted).toHaveLength(2);
        expect(emitted[0].type).toBe(raProfilesActions.updateRaProfileRequestAttributesFailure.type);
        expect(emitted[1].type).toBe(alertActions.error.type);
    });

    describe('updateRaProfileRenewalSettings', () => {
        const renewalSettings = {
            windowEnabled: true,
            windowStartPercent: 60,
            windowEndPercent: 85,
            useAuthorityRenewalInfo: false,
            autoRenewalEnabled: true,
            autoRenewalMaxAttempts: 7,
        };
        const action = raProfilesActions.updateRaProfileRenewalSettings({
            profileUuid: 'ra-1',
            authorityInstanceUuid: 'auth-1',
            renewalSettings,
        });

        test('sends the settings, including the auto renewal values, and emits Success', async () => {
            const returnedProfile = { uuid: 'ra-1', name: 'Profile', attributes: [], renewalSettings };
            const { emitted, calls } = await runUpdateRenewalSettingsEpic(action, () => of(returnedProfile));

            expect(calls[0]).toEqual({
                raProfileUuid: 'ra-1',
                authorityUuid: 'auth-1',
                raProfileRenewalSettingsUpdateDto: renewalSettings,
            });
            expect(emitted).toHaveLength(1);
            expect(emitted[0].type).toBe(raProfilesActions.updateRaProfileRenewalSettingsSuccess.type);
            expect((emitted[0] as any).payload.raProfile.renewalSettings).toEqual(renewalSettings);
        });

        test('emits Failure and an error alert on API error', async () => {
            const { emitted } = await runUpdateRenewalSettingsEpic(action, () =>
                throwError(() => ({ status: 422, response: { message: 'bad' } })),
            );

            expect(emitted.map((a) => a.type)).toEqual([
                raProfilesActions.updateRaProfileRenewalSettingsFailure.type,
                alertActions.error.type,
            ]);
        });
    });

    describe('requestRaProfileEarlyRenewal', () => {
        const request = { spreadSeconds: 86400, explanationUrl: 'https://example.com/why' };
        const action = raProfilesActions.requestRaProfileEarlyRenewal({ authorityUuid: 'auth-1', raProfileUuid: 'ra-1', request });

        async function run(requestRaProfileEarlyRenewal: (args: any) => any) {
            const calls: any[] = [];
            const deps = {
                apiClients: {
                    raProfiles: {
                        requestRaProfileEarlyRenewal: (args: any) => {
                            calls.push(args);
                            return requestRaProfileEarlyRenewal(args);
                        },
                    },
                },
            };
            const output$ = selectEpic('requestRaProfileEarlyRenewal')(of(action), of({}) as any, deps as any);
            return { emitted: await firstValueFrom(output$.pipe(take(4), toArray())), calls };
        }

        test('sends the request and alerts with the number of certificates', async () => {
            const { emitted, calls } = await run(() => of({ certificatesAffected: 4 }));

            expect(calls[0]).toEqual({ authorityUuid: 'auth-1', raProfileUuid: 'ra-1', earlyRenewalRequestDto: request });
            expect(emitted.map((a) => a.type)).toEqual([
                raProfilesActions.requestRaProfileEarlyRenewalSuccess.type,
                alertActions.success.type,
            ]);
            expect((emitted[0] as any).payload).toEqual({ certificatesAffected: 4 });
            expect((emitted[1] as any).payload).toBe('Early renewal requested for 4 certificates');
        });

        test('uses the singular for one certificate', async () => {
            const { emitted } = await run(() => of({ certificatesAffected: 1 }));
            expect((emitted[1] as any).payload).toBe('Early renewal requested for 1 certificate');
        });

        test('emits Failure and an error alert on API error', async () => {
            const { emitted } = await run(() => throwError(() => ({ status: 422, response: { message: 'bad' } })));

            expect(emitted.map((a) => a.type)).toEqual([
                raProfilesActions.requestRaProfileEarlyRenewalFailure.type,
                alertActions.error.type,
            ]);
        });
    });

    test('createRaProfile emits Success AND a redirect when deferRedirect is not set', async () => {
        const action = raProfilesActions.createRaProfile({
            authorityInstanceUuid: 'auth-1',
            raProfileAddRequest: { name: 'p', attributes: [] } as any,
        });
        const emitted = await runCreateEpic(action, () => of({ uuid: 'ra-9' }));
        const types = emitted.map((a) => a.type);
        expect(types).toContain(raProfilesActions.createRaProfileSuccess.type);
        expect(types.some((t) => t.startsWith('appRedirect/'))).toBe(true);
    });

    test('createRaProfile with deferRedirect emits Success only (no redirect)', async () => {
        const action = raProfilesActions.createRaProfile({
            authorityInstanceUuid: 'auth-1',
            raProfileAddRequest: { name: 'p', attributes: [] } as any,
            deferRedirect: true,
        });
        const emitted = await runCreateEpic(action, () => of({ uuid: 'ra-9' }));
        const types = emitted.map((a) => a.type);
        expect(types).toContain(raProfilesActions.createRaProfileSuccess.type);
        expect(types.some((t) => t.startsWith('appRedirect/'))).toBe(false);
    });

    test('updateRaProfile emits Failure and an error alert on API error, so the form can retry', async () => {
        const action = raProfilesActions.updateRaProfile({
            profileUuid: 'ra-1',
            authorityInstanceUuid: 'auth-1',
            raProfileEditRequest: { attributes: [] } as any,
        });
        const emitted = await runUpdateEpic(action, () => throwError(() => ({ status: 500, response: { message: 'boom' } })));

        expect(emitted.map((a) => a.type)).toEqual([raProfilesActions.updateRaProfileFailure.type, alertActions.error.type]);
    });

    test('updateRaProfileCertificateValidation emits Failure and an error alert on API error, so the form can retry', async () => {
        const action = raProfilesActions.updateRaProfileCertificateValidation({
            profileUuid: 'ra-1',
            authorityInstanceUuid: 'auth-1',
            validation: { usePlatformSettings: true } as any,
        });
        const emitted = await runUpdateValidationEpic(action, () => throwError(() => ({ status: 500, response: { message: 'boom' } })));

        expect(emitted.map((a) => a.type)).toEqual([
            raProfilesActions.updateRaProfileCertificateValidationFailure.type,
            alertActions.error.type,
        ]);
    });
});

describe('ra-profiles EST epics', () => {
    async function run(name: string, action: UnknownAction, client: Record<string, unknown>, count = 2) {
        const output$ = selectEpic(name)(of(action), of({}) as any, { apiClients: { raProfiles: client } } as any);
        return firstValueFrom(output$.pipe(take(count), toArray()));
    }

    const apiError = () => ({ status: 500, response: { message: 'boom' } });
    const detailDto = { uuid: 'ra-1', name: 'RA', estAvailable: true, estUrl: 'https://est.example.com', issueCertificateAttributes: [] };

    test('activateEst sends the transformed request and emits Success with the transformed details', async () => {
        const activateEstForRaProfile = vi.fn(() => of(detailDto));
        const emitted = await run(
            'activateEst',
            raProfilesActions.activateEst({
                authorityUuid: 'auth-1',
                uuid: 'ra-1',
                estProfileUuid: 'est-1',
                raProfileActivateEstRequest: { issueCertificateAttributes: [] },
            }),
            { activateEstForRaProfile },
            1,
        );
        expect(activateEstForRaProfile).toHaveBeenCalledWith({
            authorityUuid: 'auth-1',
            raProfileUuid: 'ra-1',
            estProfileUuid: 'est-1',
            activateEstForRaProfileRequestDto: { issueCertificateAttributes: [] },
        });
        expect(emitted[0].type).toBe(raProfilesActions.activateEstSuccess.type);
        expect((emitted[0] as any).payload.raProfileEstDetailResponse.estUrl).toBe('https://est.example.com');
    });

    test('activateEst emits Failure and an error redirect', async () => {
        const emitted = await run(
            'activateEst',
            raProfilesActions.activateEst({
                authorityUuid: 'auth-1',
                uuid: 'ra-1',
                estProfileUuid: 'est-1',
                raProfileActivateEstRequest: { issueCertificateAttributes: [] },
            }),
            { activateEstForRaProfile: () => throwError(apiError) },
        );
        expect(emitted[0].type).toBe(raProfilesActions.activateEstFailure.type);
        expect(emitted[1].type).toBe(appRedirectActions.fetchError.type);
        expect((emitted[0] as any).payload.error).toContain('Failed to activate EST');
    });

    test('deactivateEst emits Success', async () => {
        const deactivateEstForRaProfile = vi.fn(() => of(undefined));
        const emitted = await run(
            'deactivateEst',
            raProfilesActions.deactivateEst({ authorityUuid: 'auth-1', uuid: 'ra-1' }),
            { deactivateEstForRaProfile },
            1,
        );
        expect(deactivateEstForRaProfile).toHaveBeenCalledWith({ authorityUuid: 'auth-1', raProfileUuid: 'ra-1' });
        expect(emitted).toEqual([raProfilesActions.deactivateEstSuccess({ uuid: 'ra-1' })]);
    });

    test('deactivateEst emits Failure and an error redirect', async () => {
        const emitted = await run('deactivateEst', raProfilesActions.deactivateEst({ authorityUuid: 'auth-1', uuid: 'ra-1' }), {
            deactivateEstForRaProfile: () => throwError(apiError),
        });
        expect(emitted[0].type).toBe(raProfilesActions.deactivateEstFailure.type);
        expect(emitted[1].type).toBe(appRedirectActions.fetchError.type);
        expect((emitted[0] as any).payload.error).toContain('Failed to deactivate EST');
    });

    test('getEstDetails emits Success with the transformed details', async () => {
        const getEstForRaProfile = vi.fn(() => of(detailDto));
        const emitted = await run(
            'getEstDetails',
            raProfilesActions.getEstDetails({ authorityUuid: 'auth-1', uuid: 'ra-1' }),
            { getEstForRaProfile },
            1,
        );
        expect(getEstForRaProfile).toHaveBeenCalledWith({ authorityUuid: 'auth-1', raProfileUuid: 'ra-1' });
        expect(emitted[0].type).toBe(raProfilesActions.getEstDetailsSuccess.type);
        expect((emitted[0] as any).payload.raEstLink.estUrl).toBe('https://est.example.com');
    });

    test('getEstDetails emits Failure and an error redirect', async () => {
        const emitted = await run('getEstDetails', raProfilesActions.getEstDetails({ authorityUuid: 'auth-1', uuid: 'ra-1' }), {
            getEstForRaProfile: () => throwError(apiError),
        });
        expect(emitted[0].type).toBe(raProfilesActions.getEstDetailsFailure.type);
        expect(emitted[1].type).toBe(appRedirectActions.fetchError.type);
        expect((emitted[0] as any).payload.error).toContain('Failed to get EST details');
    });
});

const coreError = (status: number) => new AjaxError('failed', { status, response: {} } as never, {} as never);

describe('ra-profiles certificate types epic', () => {
    const lookup = raProfilesActions.listCertificateTypes({ authorityUuid: 'auth-1', uuid: 'ra-1' });

    async function run(client: Record<string, unknown>, count: number) {
        const output$ = selectEpic('listCertificateTypes')(of(lookup), of({}) as any, { apiClients: { raProfiles: client } } as any);
        return firstValueFrom(output$.pipe(take(count), toArray()));
    }

    test('reads the types through the RA profile management lookup, which accepts a disabled RA profile', async () => {
        const listRaProfileSupportedCertificateTypes = vi.fn(() => of([{ certificateType: 'CVC' }]));

        const emitted = await run({ listRaProfileSupportedCertificateTypes }, 1);

        expect(listRaProfileSupportedCertificateTypes).toHaveBeenCalledWith({ authorityUuid: 'auth-1', raProfileUuid: 'ra-1' });
        expect(emitted[0]).toEqual(
            raProfilesActions.listCertificateTypesSuccess({ authorityUuid: 'auth-1', uuid: 'ra-1', certificateTypes: ['CVC' as any] }),
        );
    });

    test('emits only Failure for the RA profile, without an error alert, when the connector fails the lookup', async () => {
        const emitted = await run({ listRaProfileSupportedCertificateTypes: () => throwError(() => coreError(502)) }, 2);

        expect(emitted.map((action) => action.type)).toEqual([raProfilesActions.listCertificateTypesFailure.type]);
        expect((emitted[0] as any).payload.uuid).toBe('ra-1');
    });

    test('emits Failure and then the login redirect when the session has expired', async () => {
        const emitted = await run({ listRaProfileSupportedCertificateTypes: () => throwError(() => coreError(401)) }, 2);

        expect(emitted.map((action) => action.type)).toEqual([
            raProfilesActions.listCertificateTypesFailure.type,
            appRedirectActions.setUnAuthorized.type,
        ]);
    });

    test('drops the answer of a lookup that was cancelled, with its outcome', () => {
        const action$ = new Subject<UnknownAction>();
        const answer$ = new Subject<any>();
        const emitted: UnknownAction[] = [];
        selectEpic('listCertificateTypes')(
            action$,
            of({}) as any,
            {
                apiClients: { raProfiles: { listRaProfileSupportedCertificateTypes: () => answer$ } },
            } as any,
        ).subscribe((action) => emitted.push(action));
        action$.next(lookup);
        action$.next(raProfilesActions.cancelListCertificateTypes());

        answer$.error(coreError(502));

        expect(emitted).toEqual([]);
    });
});

describe('attribute descriptor lookups', () => {
    test.each([
        {
            epic: 'listIssuanceAttributeDescriptors',
            client: 'listRaProfileIssueCertificateAttributes',
            lookup: raProfilesActions.listIssuanceAttributeDescriptors({ authorityUuid: 'auth-1', uuid: 'ra-1' }),
            clear: raProfilesActions.clearIssuanceAttributesDescriptors(),
        },
        {
            epic: 'listRevocationAttributeDescriptors',
            client: 'listRaProfileRevokeCertificateAttributes',
            lookup: raProfilesActions.listRevocationAttributeDescriptors({ authorityUuid: 'auth-1', uuid: 'ra-1' }),
            clear: raProfilesActions.clearRevocationAttributesDescriptors(),
        },
    ])('$epic drops an answer that arrives after its descriptors were cleared', ({ epic, client, lookup, clear }) => {
        const action$ = new Subject<UnknownAction>();
        const answer$ = new Subject<any>();
        const emitted: UnknownAction[] = [];
        selectEpic(epic)(action$, of({}) as any, { apiClients: { raProfiles: { [client]: () => answer$ } } } as any).subscribe((action) =>
            emitted.push(action),
        );
        action$.next(lookup);

        action$.next(clear);
        answer$.next([]);

        expect(emitted).toEqual([]);
    });
});
