import { useEffect, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { actions, selectors } from 'ducks/compliance-profiles';
import { Resource, ResourceAction } from 'types/openapi';
import type { Availability } from 'utils/availability';
import { useActionAvailability } from 'utils/useActionAvailability';

const LOADING: Availability = { available: false, hidden: false, loading: true };

export type ComplianceProfileAssociation = {
    canAssociate: Availability;
    canDissociate: (complianceProfileUuid: string) => Availability;
    associableComplianceProfileUuids: string[];
};

/**
 * Core checks Update on the compliance profile itself to associate or dissociate it, so each one is decided by its own
 * object answer. Associating is offered when at least one profile not yet associated allows it, and only those are
 * offered. When every listed profile is already associated, or none is listed, the resource-level grants in the profile decide.
 */
export function useComplianceProfileAssociation(associatedComplianceProfileUuids: readonly string[]): ComplianceProfileAssociation {
    const dispatch = useDispatch();
    const complianceProfiles = useSelector(selectors.complianceProfiles);
    const isFetchingList = useSelector(selectors.isFetchingList);

    useEffect(() => {
        dispatch(actions.getListComplianceProfiles());
    }, [dispatch]);

    const associatedKey = associatedComplianceProfileUuids.join('\n');
    const candidateUuids = useMemo(() => {
        const associated = new Set(associatedKey ? associatedKey.split('\n') : []);
        return complianceProfiles.map((profile) => profile.uuid).filter((uuid) => !associated.has(uuid));
    }, [complianceProfiles, associatedKey]);

    // Independent of which profiles are associated, so associating one does not re-request every answer.
    const requestedUuids = useMemo(
        () => [...new Set([...complianceProfiles.map((profile) => profile.uuid), ...(associatedKey ? associatedKey.split('\n') : [])])],
        [complianceProfiles, associatedKey],
    );
    const can = useActionAvailability(Resource.ComplianceProfiles, requestedUuids);

    return useMemo(() => {
        const canUpdate = (uuid: string) => can(ResourceAction.Update, { onObjects: true, objects: [uuid] });
        const perCandidate = candidateUuids.map(canUpdate);
        let canAssociate: Availability;
        if (perCandidate.length > 0) {
            canAssociate = perCandidate.find((availability) => availability.available) ??
                perCandidate.find((availability) => availability.loading) ?? {
                    ...perCandidate[0],
                    reason: 'Your permissions do not allow Update on any compliance profile that is not yet associated.',
                };
        } else if (isFetchingList) canAssociate = LOADING;
        else canAssociate = can(ResourceAction.Update, { objects: [] });

        return {
            canAssociate,
            canDissociate: canUpdate,
            associableComplianceProfileUuids: candidateUuids.filter((uuid) => canUpdate(uuid).available),
        };
    }, [can, candidateUuids, isFetchingList]);
}
