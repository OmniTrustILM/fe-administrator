import { describe, expect, test } from 'vitest';

import reducer, { actions, initialState, selectors } from './approval-profiles';
import { Resource } from 'types/openapi';

describe('approval-profiles slice', () => {
    test('initial state keeps success flags disabled', () => {
        expect(initialState.createApprovalProfileSucceeded).toBe(false);
        expect(initialState.updateApprovalProfileSucceeded).toBe(false);
    });

    test('resetState resets modified values to initial state', () => {
        const dirtyState = {
            ...initialState,
            isCreating: true,
            isUpdating: true,
            createApprovalProfileSucceeded: true,
            updateApprovalProfileSucceeded: true,
            deleteErrorMessage: 'err',
            totalItems: 10,
        } as any;

        const next = reducer(dirtyState, actions.resetState());
        expect(next).toEqual(initialState);
    });

    test('createApprovalProfile lifecycle', () => {
        let next = reducer(initialState, actions.createApprovalProfile({} as any));
        expect(next.profileApprovalDetail).toBeUndefined();
        expect(next.isCreating).toBe(true);
        expect(next.createApprovalProfileSucceeded).toBe(false);

        next = reducer(next, actions.createApprovalProfileSuccess({ uuid: 'ap-1' } as any));
        expect(next.isCreating).toBe(false);
        expect(next.createApprovalProfileSucceeded).toBe(true);

        next = reducer({ ...next, isCreating: true }, actions.createApprovalProfileFailure({ error: 'err' }));
        expect(next.profileApprovalDetail).toBeUndefined();
        expect(next.isCreating).toBe(false);
        expect(next.createApprovalProfileSucceeded).toBe(false);
    });

    test('getApprovalProfile lifecycle', () => {
        let next = reducer(initialState, actions.getApprovalProfile({ uuid: 'ap-1' }));
        expect(next.profileApprovalDetail).toBeUndefined();
        expect(next.isFetchingDetail).toBe(true);

        next = reducer(next, actions.getApprovalProfileSuccess({ uuid: 'ap-1' } as any));
        expect(next.profileApprovalDetail?.uuid).toBe('ap-1');
        expect(next.isFetchingDetail).toBe(false);

        next = reducer(next, actions.getApprovalProfileFailure({ error: 'err' }));
        expect(next.profileApprovalDetail).toBeUndefined();
        expect(next.isFetchingDetail).toBe(false);
    });

    test('getApprovalProfile keeps detail when refetching the same uuid+version', () => {
        const loaded = { ...initialState, profileApprovalDetail: { uuid: 'ap-1', version: 3 } as any };

        const sameUuid = reducer(loaded, actions.getApprovalProfile({ uuid: 'ap-1' }));
        expect(sameUuid.profileApprovalDetail?.uuid).toBe('ap-1');
        expect(sameUuid.isFetchingDetail).toBe(true);

        const sameVersion = reducer(loaded, actions.getApprovalProfile({ uuid: 'ap-1', version: 3 }));
        expect(sameVersion.profileApprovalDetail?.uuid).toBe('ap-1');
    });

    test('getApprovalProfile clears detail when uuid or version differs', () => {
        const loaded = { ...initialState, profileApprovalDetail: { uuid: 'ap-1', version: 3 } as any };

        const differentUuid = reducer(loaded, actions.getApprovalProfile({ uuid: 'ap-2' }));
        expect(differentUuid.profileApprovalDetail).toBeUndefined();

        const differentVersion = reducer(loaded, actions.getApprovalProfile({ uuid: 'ap-1', version: 4 }));
        expect(differentVersion.profileApprovalDetail).toBeUndefined();
    });

    test('listApprovalProfiles lifecycle', () => {
        let next = reducer(
            { ...initialState, profileApprovalList: [{ uuid: 'old' } as any], totalItems: 7 },
            actions.listApprovalProfiles({ pageNumber: 1, itemsPerPage: 10 }),
        );
        expect(next.profileApprovalList).toEqual([]);
        expect(next.isFetchingList).toBe(true);

        next = reducer(next, actions.listApprovalProfilesSuccess({ approvalProfiles: [{ uuid: 'ap-1' } as any], totalItems: 1 } as any));
        expect(next.profileApprovalList).toHaveLength(1);
        expect(next.totalItems).toBe(1);
        expect(next.isFetchingList).toBe(false);

        next = reducer(next, actions.listApprovalProfilesFailure({ error: 'err' }));
        expect(next.profileApprovalList).toEqual([]);
        expect(next.isFetchingList).toBe(false);
    });

    test('associated approval profiles lifecycle', () => {
        let next = reducer(
            { ...initialState, associatedApprovalProfiles: [{ uuid: 'old' } as any] },
            actions.getAssociatedApprovalProfilesForResource({ resource: Resource.Secrets, associationObjectUuid: 'sec-1' }),
        );

        expect(next.associatedApprovalProfiles).toEqual([]);
        expect(next.isFetchingAssociatedApprovalProfiles).toBe(true);

        next = reducer(next, actions.getAssociatedApprovalProfilesForResourceSuccess({ approvalProfiles: [{ uuid: 'ap-1' } as any] }));
        expect(next.associatedApprovalProfiles).toHaveLength(1);
        expect(next.isFetchingAssociatedApprovalProfiles).toBe(false);

        next = reducer(next, actions.getAssociatedApprovalProfilesForResourceFailure({ error: 'err' }));
        expect(next.associatedApprovalProfiles).toEqual([]);
        expect(next.isFetchingAssociatedApprovalProfiles).toBe(false);
    });

    test('associate and dissociate flags are toggled', () => {
        const payload = { uuid: 'ap-1', resource: Resource.Secrets, associationObjectUuid: 'sec-1' };

        let next = reducer(initialState, actions.associateApprovalProfileToResource(payload));
        expect(next.isAssociatingApprovalProfile).toBe(true);

        next = reducer(next, actions.associateApprovalProfileToResourceSuccess(payload));
        expect(next.isAssociatingApprovalProfile).toBe(false);

        next = reducer(
            { ...next, isAssociatingApprovalProfile: true },
            actions.associateApprovalProfileToResourceFailure({ error: 'err' }),
        );
        expect(next.isAssociatingApprovalProfile).toBe(false);

        next = reducer(
            { ...next, associatedApprovalProfiles: [{ uuid: 'ap-1' } as any] },
            actions.dissociateApprovalProfileFromResource(payload),
        );
        expect(next.isDissociatingApprovalProfile).toBe(true);

        next = reducer(next, actions.dissociateApprovalProfileFromResourceSuccess(payload));
        expect(next.isDissociatingApprovalProfile).toBe(false);
        expect(next.associatedApprovalProfiles).toEqual([]);

        next = reducer(
            { ...next, isDissociatingApprovalProfile: true },
            actions.dissociateApprovalProfileFromResourceFailure({ error: 'err' }),
        );
        expect(next.isDissociatingApprovalProfile).toBe(false);
    });

    test('delete lifecycle updates list and detail, failure sets error', () => {
        const current = {
            ...initialState,
            isDeleting: false,
            profileApprovalList: [{ uuid: 'ap-1' } as any, { uuid: 'ap-2' } as any],
            profileApprovalDetail: { uuid: 'ap-1' } as any,
        };

        let next = reducer(current, actions.deleteApprovalProfile({ uuid: 'ap-1' }));
        expect(next.isDeleting).toBe(true);

        next = reducer(next, actions.deleteApprovalProfileSuccess({ uuid: 'ap-1' }));
        expect(next.isDeleting).toBe(false);
        expect(next.profileApprovalList.map((p) => p.uuid)).toEqual(['ap-2']);
        expect(next.profileApprovalDetail).toBeUndefined();

        next = reducer(next, actions.deleteApprovalProfileFailure({ error: 'custom err' }));
        expect(next.isDeleting).toBe(false);
        expect(next.deleteErrorMessage).toBe('custom err');

        next = reducer(next, actions.clearDeleteErrorMessages());
        expect(next.deleteErrorMessage).toBe('');
    });

    test('editApprovalProfile lifecycle', () => {
        let next = reducer(initialState, actions.editApprovalProfile({ uuid: 'ap-1', editProfileApproval: {} as any }));
        expect(next.profileApprovalDetail).toBeUndefined();
        expect(next.isUpdating).toBe(true);
        expect(next.updateApprovalProfileSucceeded).toBe(false);

        next = reducer(next, actions.editApprovalProfileSuccess({ uuid: 'ap-1' }));
        expect(next.isUpdating).toBe(false);
        expect(next.updateApprovalProfileSucceeded).toBe(true);

        next = reducer(next, actions.editApprovalProfileFailure({ error: 'err' }));
        expect(next.isUpdating).toBe(false);
        expect(next.updateApprovalProfileSucceeded).toBe(false);
    });
});

describe('approval-profiles associations', () => {
    const raAssociation = { resource: Resource.RaProfiles, objectUuid: 'ra-1', name: 'RA 1' };
    const vaultAssociation = { resource: Resource.VaultProfiles, objectUuid: 'ra-1', name: 'Vault 1' };

    const ofApprovalProfile = (uuid: string) => reducer(initialState, actions.getApprovalProfileAssociations({ uuid }));

    test('getApprovalProfileAssociations keeps the rows when refreshing the same approval profile', () => {
        const next = reducer(
            { ...initialState, approvalProfileAssociationsUuid: 'ap-1', approvalProfileAssociations: [raAssociation] },
            actions.getApprovalProfileAssociations({ uuid: 'ap-1' }),
        );
        expect(next.approvalProfileAssociations).toEqual([raAssociation]);
        expect(next.isFetchingAssociations).toBe(true);
    });

    test('clearApprovalProfileAssociations forgets the shown approval profile', () => {
        const next = reducer(
            {
                ...initialState,
                approvalProfileAssociationsUuid: 'ap-1',
                approvalProfileAssociations: [raAssociation],
                isFetchingAssociations: true,
            },
            actions.clearApprovalProfileAssociations(),
        );
        expect(next.approvalProfileAssociationsUuid).toBeUndefined();
        expect(next.approvalProfileAssociations).toEqual([]);
        expect(next.isFetchingAssociations).toBe(false);
    });

    test('getApprovalProfileAssociations clears list and sets fetching', () => {
        const next = reducer(
            { ...initialState, approvalProfileAssociations: [raAssociation] },
            actions.getApprovalProfileAssociations({ uuid: 'ap-1' }),
        );
        expect(next.approvalProfileAssociations).toEqual([]);
        expect(next.isFetchingAssociations).toBe(true);
        expect(next.approvalProfileAssociationsUuid).toBe('ap-1');
    });

    test('getApprovalProfileAssociationsSuccess stores associations', () => {
        const next = reducer(
            { ...initialState, isFetchingAssociations: true },
            actions.getApprovalProfileAssociationsSuccess({ associations: [raAssociation] }),
        );
        expect(next.approvalProfileAssociations).toEqual([raAssociation]);
        expect(next.isFetchingAssociations).toBe(false);
    });

    test('getApprovalProfileAssociationsFailure stops fetching', () => {
        const next = reducer(
            { ...initialState, isFetchingAssociations: true },
            actions.getApprovalProfileAssociationsFailure({ error: 'err' }),
        );
        expect(next.isFetchingAssociations).toBe(false);
    });

    test('associate success with name appends association', () => {
        const next = reducer(
            ofApprovalProfile('ap-1'),
            actions.associateApprovalProfileToResourceSuccess({
                uuid: 'ap-1',
                resource: Resource.RaProfiles,
                associationObjectUuid: 'ra-1',
                associationObjectName: 'RA 1',
            }),
        );
        expect(next.approvalProfileAssociations).toEqual([raAssociation]);
    });

    test('associate success for another approval profile leaves associations unchanged', () => {
        const next = reducer(
            ofApprovalProfile('ap-2'),
            actions.associateApprovalProfileToResourceSuccess({
                uuid: 'ap-1',
                resource: Resource.RaProfiles,
                associationObjectUuid: 'ra-1',
                associationObjectName: 'RA 1',
            }),
        );
        expect(next.approvalProfileAssociations).toEqual([]);
    });

    test('associate success without name leaves associations unchanged', () => {
        const next = reducer(
            ofApprovalProfile('ap-1'),
            actions.associateApprovalProfileToResourceSuccess({
                uuid: 'ap-1',
                resource: Resource.RaProfiles,
                associationObjectUuid: 'ra-1',
            }),
        );
        expect(next.approvalProfileAssociations).toEqual([]);
    });

    test('does not add a row when association fails', () => {
        const next = reducer(
            { ...initialState, approvalProfileAssociations: [raAssociation], isAssociatingApprovalProfile: true },
            actions.associateApprovalProfileToResourceFailure({ error: 'already associated' }),
        );
        expect(next.approvalProfileAssociations).toEqual([raAssociation]);
    });

    test('dissociate success for another approval profile leaves associations unchanged', () => {
        const next = reducer(
            { ...initialState, approvalProfileAssociationsUuid: 'ap-2', approvalProfileAssociations: [raAssociation] },
            actions.dissociateApprovalProfileFromResourceSuccess({
                uuid: 'ap-1',
                resource: Resource.RaProfiles,
                associationObjectUuid: 'ra-1',
            }),
        );
        expect(next.approvalProfileAssociations).toEqual([raAssociation]);
    });

    test('dissociate success removes matching association', () => {
        const next = reducer(
            { ...initialState, approvalProfileAssociationsUuid: 'ap-1', approvalProfileAssociations: [raAssociation, vaultAssociation] },
            actions.dissociateApprovalProfileFromResourceSuccess({
                uuid: 'ap-1',
                resource: Resource.RaProfiles,
                associationObjectUuid: 'ra-1',
            }),
        );
        expect(next.approvalProfileAssociations).toEqual([vaultAssociation]);
    });

    const associateRa1 = actions.associateApprovalProfileToResourceSuccess({
        uuid: 'ap-1',
        resource: Resource.RaProfiles,
        associationObjectUuid: 'ra-1',
        associationObjectName: 'RA 1',
    });

    const shownWithCount = (associations: (typeof raAssociation)[], count: number) => ({
        ...initialState,
        profileApprovalDetail: { uuid: 'ap-1', associations: count } as any,
        approvalProfileAssociationsUuid: 'ap-1',
        approvalProfileAssociations: associations,
    });

    test('associate success does not duplicate an association already listed', () => {
        const next = reducer(shownWithCount([raAssociation], 1), associateRa1);
        expect(next.approvalProfileAssociations).toEqual([raAssociation]);
    });

    test('associate success updates the shown association count', () => {
        const next = reducer(shownWithCount([], 0), associateRa1);
        expect(next.profileApprovalDetail?.associations).toBe(1);
    });

    test('dissociate success updates the shown association count', () => {
        const next = reducer(
            shownWithCount([raAssociation, vaultAssociation], 2),
            actions.dissociateApprovalProfileFromResourceSuccess({
                uuid: 'ap-1',
                resource: Resource.RaProfiles,
                associationObjectUuid: 'ra-1',
            }),
        );
        expect(next.profileApprovalDetail?.associations).toBe(1);
    });

    test('associations success updates the shown association count', () => {
        const next = reducer(shownWithCount([], 0), actions.getApprovalProfileAssociationsSuccess({ associations: [raAssociation] }));
        expect(next.profileApprovalDetail?.associations).toBe(1);
    });

    test('associations of another approval profile leave the shown count unchanged', () => {
        const next = reducer(
            { ...shownWithCount([], 3), approvalProfileAssociationsUuid: 'ap-2' },
            actions.getApprovalProfileAssociationsSuccess({ associations: [raAssociation] }),
        );
        expect(next.profileApprovalDetail?.associations).toBe(3);
    });
});

describe('approval-profiles selectors', () => {
    test('selectors return values from feature slice', () => {
        const featureState = {
            ...initialState,
            profileApprovalDetail: { uuid: 'ap-1' },
            profileApprovalList: [{ uuid: 'ap-1' }],
            associatedApprovalProfiles: [{ uuid: 'ap-2' }],
            isCreating: true,
            createApprovalProfileSucceeded: true,
            isFetchingDetail: true,
            isFetchingList: true,
            isFetchingAssociatedApprovalProfiles: true,
            deleteErrorMessage: 'err',
            totalItems: 2,
            isUpdating: true,
            updateApprovalProfileSucceeded: true,
            isDeleting: true,
            isAssociatingApprovalProfile: true,
            isDissociatingApprovalProfile: true,
        } as any;

        const reduxState = { approvalProfiles: featureState } as any;

        expect(selectors.state(reduxState)).toEqual(featureState);
        expect(selectors.profileApprovalDetail(reduxState)).toEqual(featureState.profileApprovalDetail);
        expect(selectors.profileApprovalList(reduxState)).toEqual(featureState.profileApprovalList);
        expect(selectors.associatedApprovalProfiles(reduxState)).toEqual(featureState.associatedApprovalProfiles);
        expect(selectors.isCreating(reduxState)).toBe(true);
        expect(selectors.createApprovalProfileSucceeded(reduxState)).toBe(true);
        expect(selectors.isFetchingDetail(reduxState)).toBe(true);
        expect(selectors.isFetchingList(reduxState)).toBe(true);
        expect(selectors.isFetchingAssociatedApprovalProfiles(reduxState)).toBe(true);
        expect(selectors.deleteErrorMessage(reduxState)).toBe('err');
        expect(selectors.totalItems(reduxState)).toBe(2);
        expect(selectors.isUpdating(reduxState)).toBe(true);
        expect(selectors.updateApprovalProfileSucceeded(reduxState)).toBe(true);
        expect(selectors.isDeleting(reduxState)).toBe(true);
        expect(selectors.isAssociatingApprovalProfile(reduxState)).toBe(true);
        expect(selectors.isDissociatingApprovalProfile(reduxState)).toBe(true);
    });
});
