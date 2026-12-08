import type { AttributeDescriptorModel } from 'types/attributes';
import type { BaseAttributeDto } from 'types/openapi';

const groupOf = (descriptor: BaseAttributeDto): string | undefined =>
    ('properties' in descriptor && descriptor.properties?.group) || undefined;

const isGrouped = (descriptor: BaseAttributeDto) => groupOf(descriptor) !== undefined;

/** Label a signing request attribute shows, or its name when it has none. */
export const labelOf = (descriptor: BaseAttributeDto): string =>
    ('properties' in descriptor && descriptor.properties?.label) || descriptor.name;

/** The name a profile allows a signing request attribute by: its group, or its own name when it has none. */
const permissionName = (descriptor: BaseAttributeDto): string => groupOf(descriptor) ?? descriptor.name;

/** The signing request attributes a profile allows, by their group or, without one, by their own name. */
export function allowedSigningRequestAttributeDescriptorsOf<T extends BaseAttributeDto>(
    signingRequestAttributeDescriptors: T[],
    allowedNames: string[],
): T[] {
    const allowed = new Set(allowedNames);
    return signingRequestAttributeDescriptors.filter((descriptor) => allowed.has(permissionName(descriptor)));
}

/** Names a profile can allow, one per signing request attribute group and per ungrouped signing request attribute. */
export function permissionNamesOf(signingRequestAttributeDescriptors: BaseAttributeDto[]): Set<string> {
    return new Set(signingRequestAttributeDescriptors.map(permissionName));
}

/** Group codes of the signing request attributes, each allowing its whole group. */
export function requestGroupCodesOf(signingRequestAttributeDescriptors: BaseAttributeDto[]): Set<string> {
    return new Set(signingRequestAttributeDescriptors.filter(isGrouped).map(permissionName));
}

/** Names of the signing request attributes without a group, each allowed on its own. */
export function ungroupedSigningRequestAttributeNamesOf(signingRequestAttributeDescriptors: BaseAttributeDto[]): Set<string> {
    return new Set(signingRequestAttributeDescriptors.filter((descriptor) => !isGrouped(descriptor)).map((descriptor) => descriptor.name));
}

/** The allowed names with `name` added once or removed. The other names keep their order. */
export function withPermission(allowedNames: string[], name: string, allowed: boolean): string[] {
    if (!allowed) return allowedNames.filter((allowedName) => allowedName !== name);
    return allowedNames.includes(name) ? allowedNames : [...allowedNames, name];
}

/** A connector's snake_case group code as a section title, so `visible_signature_placement` reads "Visible signature placement". */
export function readableGroupTitle(group: string): string {
    const words = group.replaceAll('_', ' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Name the form shows for an allowed entry: a group's title or an ungrouped attribute's label, or the entry itself once undeclared. */
export function permissionTitleOf(permissionName: string, signingRequestAttributeDescriptors: BaseAttributeDto[]): string {
    if (requestGroupCodesOf(signingRequestAttributeDescriptors).has(permissionName)) return readableGroupTitle(permissionName);
    const attribute = signingRequestAttributeDescriptors.find((descriptor) => !isGrouped(descriptor) && descriptor.name === permissionName);
    return attribute ? labelOf(attribute) : permissionName;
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
