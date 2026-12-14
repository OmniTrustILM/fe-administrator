import type { AttributeDescriptorModel } from 'types/attributes';
import type { BaseAttributeDto } from 'types/openapi';

export const groupOf = (descriptor: BaseAttributeDto): string | undefined =>
    ('properties' in descriptor && descriptor.properties?.group) || undefined;

/** Label a signing request attribute shows, or its name when it has none. */
export const labelOf = (descriptor: BaseAttributeDto): string =>
    ('properties' in descriptor && descriptor.properties?.label) || descriptor.name;

/** The names that allow a signing request attribute: its own, and its group's when it has one. */
export const permissionNamesFor = (descriptor: BaseAttributeDto): string[] => {
    const group = groupOf(descriptor);
    return group === undefined ? [descriptor.name] : [descriptor.name, group];
};

/** The signing request attributes a profile allows, by their own name or by their group. */
export function allowedSigningRequestAttributeDescriptorsOf<T extends BaseAttributeDto>(
    signingRequestAttributeDescriptors: T[],
    allowedNames: string[],
): T[] {
    const allowed = new Set(allowedNames);
    return signingRequestAttributeDescriptors.filter((descriptor) => permissionNamesFor(descriptor).some((name) => allowed.has(name)));
}

/** Names a profile can allow: every signing request attribute group and every signing request attribute. */
export function declaredPermissionNamesOf(signingRequestAttributeDescriptors: BaseAttributeDto[]): Set<string> {
    return new Set(signingRequestAttributeDescriptors.flatMap(permissionNamesFor));
}

/** Group codes of the signing request attributes, each allowing its whole group. */
export function requestGroupCodesOf(signingRequestAttributeDescriptors: BaseAttributeDto[]): Set<string> {
    return new Set(signingRequestAttributeDescriptors.map(groupOf).filter((group) => group !== undefined));
}

/** Names of the signing request attributes in `group`. Allowing the group allows each of them. */
export function requestGroupMemberNamesOf(group: string, signingRequestAttributeDescriptors: BaseAttributeDto[]): string[] {
    return signingRequestAttributeDescriptors.filter((descriptor) => groupOf(descriptor) === group).map((descriptor) => descriptor.name);
}

/** The allowed names with `name` added once or removed. The other names keep their order. */
export function withPermission(allowedNames: string[], name: string, allowed: boolean): string[] {
    if (!allowed) return allowedNames.filter((allowedName) => allowedName !== name);
    return allowedNames.includes(name) ? allowedNames : [...allowedNames, name];
}

/** The allowed names with `group` added once or removed. A group turned on replaces the `memberNames` it now allows. */
export function withGroupPermission(allowedNames: string[], group: string, memberNames: string[], allowed: boolean): string[] {
    if (!allowed) return withPermission(allowedNames, group, false);
    const withoutMembers = allowedNames.filter((allowedName) => !memberNames.includes(allowedName));
    return withPermission(withoutMembers, group, true);
}

/** A connector's snake_case group code as a section title, so `visible_signature_placement` reads "Visible signature placement". */
export function readableGroupTitle(group: string): string {
    const words = group.replaceAll('_', ' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
}

export function permissionTitleOf(permissionName: string, signingRequestAttributeDescriptors: BaseAttributeDto[]): string {
    if (requestGroupCodesOf(signingRequestAttributeDescriptors).has(permissionName)) return readableGroupTitle(permissionName);
    const attribute = signingRequestAttributeDescriptors.find((descriptor) => descriptor.name === permissionName);
    if (!attribute) return permissionName;
    const group = groupOf(attribute);
    return group === undefined ? labelOf(attribute) : `${readableGroupTitle(group)}: ${labelOf(attribute)}`;
}

/** Group code of the pane holding the signing profile attributes that have no connector group. */
export const profileOnlyGroup = '__profile__';

/** Group code of the pane holding the signing request attributes that have no connector group. */
export const ungroupedRequestGroup = '__request__';

/** Group code of the pane holding a request group's signing profile attributes, which a request cannot set. */
const profileHalfOf = (group: string) => `${profileOnlyGroup}:${group}`;

/** The request group whose signing profile attributes the pane holds. */
export function splitRequestGroupOf(pane: string): string | undefined {
    const prefix = profileHalfOf('');
    return pane.startsWith(prefix) ? pane.slice(prefix.length) : undefined;
}

const paneOf = (descriptor: AttributeDescriptorModel): string | undefined => groupOf(descriptor as BaseAttributeDto);

/**
 * The descriptors regrouped so each pane holds one kind of attribute under a title, listed pane by pane. An attribute without a group
 * moves to the pane of its kind, and a request group's signing profile attributes move to a pane right after the group, so the group's
 * switch covers only what it allows.
 */
export function withPanesByKind(
    descriptors: AttributeDescriptorModel[],
    signingRequestAttributeDescriptors: BaseAttributeDto[],
): AttributeDescriptorModel[] {
    const signingRequestAttributeNames = new Set(signingRequestAttributeDescriptors.map((descriptor) => descriptor.name));
    const requestGroups = new Set(descriptors.filter((descriptor) => signingRequestAttributeNames.has(descriptor.name)).map(paneOf));
    const paneFor = (descriptor: AttributeDescriptorModel): string | undefined => {
        const group = paneOf(descriptor);
        const isSigningRequestAttribute = signingRequestAttributeNames.has(descriptor.name);
        if (group === undefined) return isSigningRequestAttribute ? ungroupedRequestGroup : profileOnlyGroup;
        return requestGroups.has(group) && !isSigningRequestAttribute ? profileHalfOf(group) : undefined;
    };
    const regrouped = descriptors.map((descriptor) => {
        if (!('properties' in descriptor)) return descriptor;
        const pane = paneFor(descriptor);
        return pane ? ({ ...descriptor, properties: { ...descriptor.properties, group: pane } } as AttributeDescriptorModel) : descriptor;
    });
    const isProfileHalf = (descriptor: AttributeDescriptorModel) => splitRequestGroupOf(paneOf(descriptor) ?? '') !== undefined;
    const panes = new Map<string | undefined, AttributeDescriptorModel[]>();
    for (const descriptor of regrouped.filter((descriptor) => !isProfileHalf(descriptor))) {
        panes.set(paneOf(descriptor), [...(panes.get(paneOf(descriptor)) ?? []), descriptor]);
    }
    const profileHalfFor = (pane: string | undefined) =>
        pane === undefined ? [] : regrouped.filter((descriptor) => paneOf(descriptor) === profileHalfOf(pane));
    return [...panes].flatMap(([pane, members]) => [...members, ...profileHalfFor(pane)]);
}
