import { getAttributeEditorAttributeKey, getAttributeEditorAttributesKey } from 'components/Attributes/AttributeEditor/attributeEditorKeys';
import type { FieldValues } from 'react-hook-form';
import type { AttributeDescriptorModel, AttributeResponseModel } from 'types/attributes';
import { mapAttributeContentToOptionValue } from 'utils/attributes/attributes';
import { AttributeContentType } from 'types/openapi';
import type { CoordinatePlacement } from 'utils/pdf/pdfPlacement';

/** The PAdES connector's signing request attributes that place a visible stamp by coordinates, which drawing fills. */
export const coordinateAttributeNames = {
    page: 'placementPage',
    originX: 'placementOriginX',
    originY: 'placementOriginY',
    width: 'placementWidth',
    height: 'placementHeight',
} as const satisfies Record<keyof CoordinatePlacement, string>;

const coordinateFields = Object.entries(coordinateAttributeNames) as Array<[keyof CoordinatePlacement, string]>;

/** The PAdES connector's signing request attribute naming an existing signature field, which carries its own page and rectangle. */
export const fieldIdAttributeName = 'placementFieldId';

/** The PAdES connector's signing request attributes that anchor a visible stamp to the page. A chosen field or a drawn box empties them. */
export const anchorAttributeNames: ReadonlySet<string> = new Set([
    'placementAlignmentHorizontal',
    'placementAlignmentVertical',
    'placementZoom',
]);

/** The PAdES connector's signing request attribute that draws the signature on the page. Without it, the connector ignores the placement. */
const visibleSignatureAttributeName = 'visibleSignature';

const numericContentTypes = new Set<AttributeContentType>([AttributeContentType.Integer, AttributeContentType.Float]);

/** Tells whether requests under the profile may set the whole placement as numbers, so a box drawn on the page can fill it. */
export function canDrawPlacement(allowedDescriptors: AttributeDescriptorModel[]): boolean {
    const numericNames = new Set(
        allowedDescriptors
            .filter((descriptor) => 'contentType' in descriptor && numericContentTypes.has(descriptor.contentType))
            .map((descriptor) => descriptor.name),
    );
    return coordinateFields.every(([, name]) => numericNames.has(name));
}

/** Tells whether requests under the profile may name the signature field, so a click on a field can fill it. */
export function canChooseField(allowedDescriptors: AttributeDescriptorModel[]): boolean {
    return allowedDescriptors.some(
        (descriptor) =>
            descriptor.name === fieldIdAttributeName &&
            'contentType' in descriptor &&
            descriptor.contentType === AttributeContentType.String,
    );
}

/** The value an emptied form field holds, which the request leaves out. */
const emptied = '';

/**
 * The form values that choose a signature field: its name, with the coordinate and anchor fields emptied. The connector takes one
 * placement mode only.
 */
export function chosenFieldValues(editorId: string, fieldName: string): Array<[string, string]> {
    return [
        [getAttributeEditorAttributeKey(editorId, fieldIdAttributeName), fieldName],
        ...emptiedFields(editorId, [...coordinateFields.map(([, name]) => name), ...anchorAttributeNames]),
    ];
}

const emptiedFields = (editorId: string, names: string[]) =>
    names.map((name): [string, string] => [getAttributeEditorAttributeKey(editorId, name), emptied]);

/** The signature field the form names, once it holds a name. */
export function fieldNameInForm(editorId: string, values: FieldValues): string | undefined {
    const fieldName = attributeFieldsIn(editorId, values)[fieldIdAttributeName];
    return typeof fieldName === 'string' && fieldName !== emptied ? fieldName : undefined;
}

const attributeFieldsIn = (editorId: string, values: FieldValues) =>
    (values[getAttributeEditorAttributesKey(editorId)] ?? {}) as Record<string, unknown>;

/**
 * The form fields a drawn placement sets, as pairs of the editor's field name and its value, with the signature field and the anchor
 * fields emptied. The connector takes one placement mode only.
 */
export function drawnPlacementValues(editorId: string, placement: CoordinatePlacement): Array<[string, number | string]> {
    return [
        ...coordinateFields.map(([key, name]): [string, number] => [getAttributeEditorAttributeKey(editorId, name), placement[key]]),
        ...emptiedFields(editorId, [fieldIdAttributeName, ...anchorAttributeNames]),
    ];
}

/** Every placement attribute the page fills, whether by drawing a box or by choosing a field. */
export const placementNames: ReadonlySet<string> = new Set([...Object.values(coordinateAttributeNames), fieldIdAttributeName]);

/** Every placement attribute the page sets: the ones a box or a field fills, and the anchors they empty. */
const pagePlacementNames: ReadonlySet<string> = new Set([...placementNames, ...anchorAttributeNames]);

/** The placement and anchor fields as the editor seeds them: each with the profile's value, else the connector's default, else nothing. */
export function seededPlacementFields(
    editorId: string,
    allowedDescriptors: AttributeDescriptorModel[],
    profileValues: AttributeResponseModel[] = [],
): Array<[string, unknown]> {
    return [...pagePlacementNames].map((name) => {
        const descriptor = allowedDescriptors.find((candidate) => candidate.name === name);
        return [getAttributeEditorAttributeKey(editorId, name), seededValue(descriptor, profileContentOf(profileValues, name))];
    });
}

/** A select holds the option for the profile's value and has no default, since its descriptor's content lists the options. */
function seededValue(descriptor: AttributeDescriptorModel | undefined, profileContent: AttributeContent | undefined): unknown {
    if (descriptor && 'properties' in descriptor && 'list' in descriptor.properties && descriptor.properties.list) {
        return (
            profileContent &&
            mapAttributeContentToOptionValue(profileContent, descriptor as Parameters<typeof mapAttributeContentToOptionValue>[1])
        );
    }
    const defaultContent = descriptor && 'content' in descriptor ? (descriptor.content?.[0] as AttributeContent | undefined) : undefined;
    return profileContent?.data ?? defaultContent?.data;
}

type AttributeContent = Parameters<typeof mapAttributeContentToOptionValue>[0];

const profileContentOf = (profileValues: AttributeResponseModel[], name: string) =>
    profileValues.find((attribute) => attribute.name === name)?.content?.[0] as AttributeContent | undefined;

const profileValueOf = (profileValues: AttributeResponseModel[], name: string) => profileContentOf(profileValues, name)?.data;

export function withoutPagePlacementNames(names: ReadonlySet<string>): Set<string> {
    return new Set([...names].filter((name) => !pagePlacementNames.has(name)));
}

export function withoutAnchorNames(names: ReadonlySet<string>): Set<string> {
    return new Set([...names].filter((name) => !anchorAttributeNames.has(name)));
}

/** Tells whether the request draws the signature on the page: the tester's override once edited, else the profile's value. */
export function drawsVisibleSignature(
    editorId: string,
    values: FieldValues,
    editedNames: ReadonlySet<string>,
    profileValues: AttributeResponseModel[] = [],
): boolean {
    const value = editedNames.has(visibleSignatureAttributeName)
        ? attributeFieldsIn(editorId, values)[visibleSignatureAttributeName]
        : profileValueOf(profileValues, visibleSignatureAttributeName);
    return value === true;
}

/** The placement the form holds, once all of its fields hold a number. */
export function coordinatePlacementInForm(editorId: string, values: FieldValues): CoordinatePlacement | undefined {
    const fields = attributeFieldsIn(editorId, values);
    const placement: Partial<CoordinatePlacement> = {};
    for (const [key, name] of coordinateFields) {
        const value = numberIn(fields[name]);
        if (value === undefined) return undefined;
        placement[key] = value;
    }
    return placement as CoordinatePlacement;
}

/** The number a field holds, typed in as text or set as a number. */
function numberIn(value: unknown): number | undefined {
    if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
    if (typeof value !== 'string' || value.trim() === '') return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
}
