import { AttributeContentType, AttributeType } from 'types/openapi';
import type { AttributeDescriptorModel, AttributeResponseModel } from 'types/attributes';
import { describe, expect, test } from 'vitest';
import {
    canDrawPlacement,
    placementAttributeNames,
    placementFieldValues,
    placementInForm,
    seededPlacementFields,
    withoutPlacementNames,
} from './stampPlacement';

const descriptor = (name: string, contentType: AttributeContentType) =>
    ({
        type: AttributeType.Data,
        name,
        uuid: `u-${name}`,
        contentType,
        content: [],
        properties: { required: false, label: name, readOnly: false, visible: true, list: false },
    }) as unknown as AttributeDescriptorModel;

const placementDescriptors = [
    descriptor('placementPage', AttributeContentType.Integer),
    descriptor('placementOriginX', AttributeContentType.Float),
    descriptor('placementOriginY', AttributeContentType.Float),
    descriptor('placementWidth', AttributeContentType.Float),
    descriptor('placementHeight', AttributeContentType.Float),
];

const editorId = 'editor';

describe('canDrawPlacement', () => {
    test('offers drawing when requests may set the whole placement', () => {
        expect(canDrawPlacement([descriptor('reason', AttributeContentType.String), ...placementDescriptors])).toBe(true);
    });

    test('withholds drawing when one placement attribute is not allowed', () => {
        expect(canDrawPlacement(placementDescriptors.slice(1))).toBe(false);
    });

    test('withholds drawing when a placement attribute does not hold a number', () => {
        expect(canDrawPlacement([...placementDescriptors.slice(1), descriptor('placementPage', AttributeContentType.String)])).toBe(false);
    });
});

describe('placementFieldValues', () => {
    test('fills each placement attribute field of the editor', () => {
        expect(placementFieldValues(editorId, { page: 2, originX: 20, originY: 30.5, width: 180, height: 60 })).toEqual([
            ['__attributes__editor__.placementPage', 2],
            ['__attributes__editor__.placementOriginX', 20],
            ['__attributes__editor__.placementOriginY', 30.5],
            ['__attributes__editor__.placementWidth', 180],
            ['__attributes__editor__.placementHeight', 60],
        ]);
    });
});

describe('seededPlacementFields', () => {
    test("puts back each placement field the way the editor seeds it, with the connector's default or nothing", () => {
        const withDefault = { ...placementDescriptors[2], content: [{ data: 0 }] } as unknown as AttributeDescriptorModel;

        expect(seededPlacementFields(editorId, [placementDescriptors[0], placementDescriptors[1], withDefault])).toEqual([
            ['__attributes__editor__.placementPage', undefined],
            ['__attributes__editor__.placementOriginX', undefined],
            ['__attributes__editor__.placementOriginY', 0],
            ['__attributes__editor__.placementWidth', undefined],
            ['__attributes__editor__.placementHeight', undefined],
        ]);
    });

    test("prefers the profile's value over the connector's default", () => {
        const withDefault = { ...placementDescriptors[2], content: [{ data: 0 }] } as unknown as AttributeDescriptorModel;
        const profileValue = { name: 'placementOriginY', content: [{ data: 120 }] } as unknown as AttributeResponseModel;

        expect(seededPlacementFields(editorId, [placementDescriptors[0], placementDescriptors[1], withDefault], [profileValue])).toEqual([
            ['__attributes__editor__.placementPage', undefined],
            ['__attributes__editor__.placementOriginX', undefined],
            ['__attributes__editor__.placementOriginY', 120],
            ['__attributes__editor__.placementWidth', undefined],
            ['__attributes__editor__.placementHeight', undefined],
        ]);
    });
});

describe('withoutPlacementNames', () => {
    test('keeps the attribute names outside the placement', () => {
        expect(withoutPlacementNames(new Set(['reason', ...Object.values(placementAttributeNames)]))).toEqual(new Set(['reason']));
    });
});

describe('placementInForm', () => {
    const form = (fields: Record<string, unknown>) => ({ [`__attributes__${editorId}__`]: fields });

    test('reads the placement the fields hold, typed in as text or set as numbers', () => {
        expect(
            placementInForm(
                editorId,
                form({ placementPage: '1', placementOriginX: 20, placementOriginY: '30.5', placementWidth: 180, placementHeight: 60 }),
            ),
        ).toEqual({ page: 1, originX: 20, originY: 30.5, width: 180, height: 60 });
    });

    test('reads nothing while a field is empty', () => {
        expect(
            placementInForm(
                editorId,
                form({ placementPage: 1, placementOriginX: 20, placementOriginY: '', placementWidth: 180, placementHeight: 60 }),
            ),
        ).toBeUndefined();
    });

    test('reads nothing before the editor holds any field', () => {
        expect(placementInForm(editorId, {})).toBeUndefined();
    });

    test('names the five coordinate attributes of the PAdES connector', () => {
        expect(Object.values(placementAttributeNames)).toEqual([
            'placementPage',
            'placementOriginX',
            'placementOriginY',
            'placementWidth',
            'placementHeight',
        ]);
    });
});
