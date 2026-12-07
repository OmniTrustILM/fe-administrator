import type { Resource, ResourceAction } from 'types/openapi';
import type { Availability } from 'utils/availability';
import type { ActionAvailability } from 'utils/useActionAvailability';

type CheckOptions = Parameters<ActionAvailability>[1];

/**
 * Stands in for `useActionAvailability`: an action is available exactly when `granted` holds it, on `grantedOn` alone
 * when that is set, and every hook call and check is recorded, so a page spec can assert which object a page asks about
 * and how. Reset it in `beforeEach`.
 */
export const actionAvailabilityFake = {
    granted: new Set<ResourceAction>(),
    grantedOn: undefined as Resource | undefined,
    requests: [] as { resource: Resource; objects: string | readonly string[] | undefined }[],
    checks: [] as { resource: Resource; action: ResourceAction; options: CheckOptions }[],
    reset(granted: Iterable<ResourceAction> = [], grantedOn?: Resource) {
        this.granted = new Set(granted);
        this.grantedOn = grantedOn;
        this.requests = [];
        this.checks = [];
    },
};

// One function per grant set and resource, like the real hook, which returns a new function only when an answer changes.
const resolvers = new WeakMap<Set<ResourceAction>, Map<Resource, ActionAvailability>>();

const resolverFor = (granted: Set<ResourceAction>, resource: Resource) => {
    const byResource = resolvers.get(granted) ?? new Map<Resource, ActionAvailability>();
    resolvers.set(granted, byResource);
    let resolver = byResource.get(resource);
    if (!resolver) {
        resolver = (action, options): Availability => {
            actionAvailabilityFake.checks.push({ resource, action, options });
            const { grantedOn } = actionAvailabilityFake;
            return granted.has(action) && (grantedOn === undefined || grantedOn === resource)
                ? { available: true, hidden: false, loading: false }
                : { available: false, hidden: false, loading: false, reason: `You need the ${action} permission.` };
        };
        byResource.set(resource, resolver);
    }
    return resolver;
};

export const actionAvailabilityFakeModule = () => ({
    useActionAvailability: (resource: Resource, objects?: string | readonly string[]) => {
        actionAvailabilityFake.requests.push({ resource, objects });
        return resolverFor(actionAvailabilityFake.granted, resource);
    },
});
