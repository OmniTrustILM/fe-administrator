import { getAttributeEditorAttributeKey, getAttributeEditorAttributesKey } from 'components/Attributes/AttributeEditor/attributeEditorKeys';
import type { FieldValues } from 'react-hook-form';
import type { AttributeDescriptorModel, AttributeResponseModel } from 'types/attributes';
import { AttributeContentType } from 'types/openapi';
import type { CoordinatePlacement } from 'utils/pdf/pdfPlacement';

/**
 * The PAdES connector's request attributes that place a visible stamp by coordinates. They are the only connector-specific names the page
 * knows, and drawing fills them.
 */
export const placementAttributeNames = {
    page: 'placementPage',
    originX: 'placementOriginX',
    originY: 'placementOriginY',
    width: 'placementWidth',
    height: 'placementHeight',
} as const satisfies Record<keyof CoordinatePlacement, string>;

const placementFields = Object.entries(placementAttributeNames) as Array<[keyof CoordinatePlacement, string]>;

const numericContentTypes = new Set<AttributeContentType>([AttributeContentType.Integer, AttributeContentType.Float]);

/** Tells whether requests under the profile may set the whole placement as numbers, so a box drawn on the page can fill it. */
export function canDrawPlacement(allowedDescriptors: AttributeDescriptorModel[]): boolean {
    const numericNames = new Set(
        allowedDescriptors
            .filter((descriptor) => 'contentType' in descriptor && numericContentTypes.has(descriptor.contentType))
            .map((descriptor) => descriptor.name),
    );
    return placementFields.every(([, name]) => numericNames.has(name));
}

/** The form fields a drawn placement sets, as pairs of the editor's field name and its value. */
export function placementFieldValues(editorId: string, placement: CoordinatePlacement): Array<[string, number]> {
    return placementFields.map(([key, name]) => [getAttributeEditorAttributeKey(editorId, name), placement[key]]);
}

/** The placement fields as the editor seeds them: each with the profile's value, else the connector's default, else nothing. */
export function seededPlacementFields(
    editorId: string,
    allowedDescriptors: AttributeDescriptorModel[],
    profileAttributes: AttributeResponseModel[] = [],
): Array<[string, unknown]> {
    return placementFields.map(([, name]) => {
        const saved = profileAttributes.find((attribute) => attribute.name === name)?.content?.[0] as { data?: unknown } | undefined;
        const descriptor = allowedDescriptors.find((candidate) => candidate.name === name);
        const defaultContent =
            descriptor && 'content' in descriptor ? (descriptor.content?.[0] as { data?: unknown } | undefined) : undefined;
        return [getAttributeEditorAttributeKey(editorId, name), saved?.data ?? defaultContent?.data];
    });
}

const placementNames = new Set<string>(Object.values(placementAttributeNames));

export function withoutPlacementNames(names: ReadonlySet<string>): Set<string> {
    return new Set([...names].filter((name) => !placementNames.has(name)));
}

/** The placement the form holds, once all of its fields hold a number. */
export function placementInForm(editorId: string, values: FieldValues): CoordinatePlacement | undefined {
    const fields = (values[getAttributeEditorAttributesKey(editorId)] ?? {}) as Record<string, unknown>;
    const placement: Partial<CoordinatePlacement> = {};
    for (const [key, name] of placementFields) {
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
