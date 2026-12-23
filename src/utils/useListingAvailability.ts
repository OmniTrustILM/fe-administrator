import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import type { AppState } from 'ducks';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { PlatformEnum, Resource, ResourceAction } from 'types/openapi';
import { type Availability, missingPermissionReason } from 'utils/availability';
import { hasResourceAction, mayListAll } from 'utils/permissions';

export type ListingAvailability = (...resources: Resource[]) => Availability;

/**
 * Answers whether the user may read the lists a control offers its options from: every one of the given resources, or
 * else the reason names the first that is missing. Users follow the granted action, because the profile reports them as
 * listable to every group member while Core still refuses the list without the grant.
 */
export function useListingAvailability(): ListingAvailability {
    const profile = useSelector((state: AppState) => state.auth?.profile);
    const resourceEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.Resource));
    const actionEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.ResourceAction));

    return useCallback(
        (...resources) => {
            if (!profile) return { available: false, hidden: false, loading: true };
            const missing = resources.find((resource) =>
                resource === Resource.Users ? !hasResourceAction(profile, resource, ResourceAction.List) : !mayListAll(profile, resource),
            );
            if (!missing) return { available: true, hidden: false, loading: false };
            return {
                available: false,
                hidden: false,
                loading: false,
                reason: missingPermissionReason({
                    resource: getEnumLabel(resourceEnum, missing),
                    action: getEnumLabel(actionEnum, ResourceAction.List),
                }),
            };
        },
        [profile, resourceEnum, actionEnum],
    );
}
