import { AttributeContentType, AttributeType } from 'types/openapi';
import type { AttributeDescriptorModel, AttributeResponseModel } from 'types/attributes';
import { describe, expect, test } from 'vitest';
import {
    anchorAttributeNames,
    canChooseField,
    canDrawPlacement,
    chosenFieldValues,
    coordinateAttributeNames,
    coordinatePlacementInForm,
    drawnPlacementValues,
    drawsVisibleSignature,
    fieldIdAttributeName,
    fieldNameInForm,
    seededPlacementFields,
    withoutAnchorNames,
    withoutPagePlacementNames,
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

describe('drawnPlacementValues', () => {
    test('fills each coordinate field of the editor and empties the signature field and the anchor fields', () => {
        expect(drawnPlacementValues(editorId, { page: 2, originX: 20, originY: 30.5, width: 180, height: 60 })).toEqual([
            ['__attributes__editor__.placementPage', 2],
            ['__attributes__editor__.placementOriginX', 20],
            ['__attributes__editor__.placementOriginY', 30.5],
            ['__attributes__editor__.placementWidth', 180],
            ['__attributes__editor__.placementHeight', 60],
            ['__attributes__editor__.placementFieldId', ''],
            ['__attributes__editor__.placementAlignmentHorizontal', ''],
            ['__attributes__editor__.placementAlignmentVertical', ''],
            ['__attributes__editor__.placementZoom', ''],
        ]);
    });
});

describe('canChooseField', () => {
    test('offers choosing a field when requests may name it', () => {
        expect(canChooseField([descriptor('placementFieldId', AttributeContentType.String)])).toBe(true);
    });

    test('withholds choosing a field when requests may not name it', () => {
        expect(canChooseField(placementDescriptors)).toBe(false);
    });
});

describe('chosenFieldValues', () => {
    test('names the field and empties the coordinate fields and the anchor fields', () => {
        expect(chosenFieldValues(editorId, 'Parties.Witness')).toEqual([
            ['__attributes__editor__.placementFieldId', 'Parties.Witness'],
            ['__attributes__editor__.placementPage', ''],
            ['__attributes__editor__.placementOriginX', ''],
            ['__attributes__editor__.placementOriginY', ''],
            ['__attributes__editor__.placementWidth', ''],
            ['__attributes__editor__.placementHeight', ''],
            ['__attributes__editor__.placementAlignmentHorizontal', ''],
            ['__attributes__editor__.placementAlignmentVertical', ''],
            ['__attributes__editor__.placementZoom', ''],
        ]);
    });
});

describe('fieldNameInForm', () => {
    test('reads the field the form names', () => {
        expect(fieldNameInForm(editorId, { [`__attributes__${editorId}__`]: { placementFieldId: 'Provider' } })).toBe('Provider');
    });

    test('reads nothing while the field is empty or absent', () => {
        expect(fieldNameInForm(editorId, { [`__attributes__${editorId}__`]: { placementFieldId: '' } })).toBeUndefined();
        expect(fieldNameInForm(editorId, {})).toBeUndefined();
    });

    test('names the field attribute of the PAdES connector', () => {
        expect(fieldIdAttributeName).toBe('placementFieldId');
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
            ['__attributes__editor__.placementFieldId', undefined],
            ['__attributes__editor__.placementAlignmentHorizontal', undefined],
            ['__attributes__editor__.placementAlignmentVertical', undefined],
            ['__attributes__editor__.placementZoom', undefined],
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
            ['__attributes__editor__.placementFieldId', undefined],
            ['__attributes__editor__.placementAlignmentHorizontal', undefined],
            ['__attributes__editor__.placementAlignmentVertical', undefined],
            ['__attributes__editor__.placementZoom', undefined],
        ]);
    });

    test("puts back the profile's anchor, with an alignment as the option its select holds", () => {
        const alignment = {
            ...descriptor('placementAlignmentHorizontal', AttributeContentType.String),
            content: [{ data: 'LEFT' }, { data: 'RIGHT' }],
            properties: { required: false, label: 'Horizontal anchor', readOnly: false, visible: true, list: true },
        } as unknown as AttributeDescriptorModel;
        const profileValues = [
            { name: 'placementAlignmentHorizontal', content: [{ data: 'RIGHT' }] },
            { name: 'placementZoom', content: [{ data: 150 }] },
        ] as unknown as AttributeResponseModel[];

        expect(seededPlacementFields(editorId, [alignment], profileValues)).toEqual(
            expect.arrayContaining([
                ['__attributes__editor__.placementAlignmentHorizontal', { label: 'RIGHT', value: { data: 'RIGHT' } }],
                ['__attributes__editor__.placementZoom', 150],
            ]),
        );
    });

    test("leaves a select empty without a profile value, since its descriptor's content lists the options", () => {
        const alignment = {
            ...descriptor('placementAlignmentVertical', AttributeContentType.String),
            content: [{ data: 'TOP' }, { data: 'BOTTOM' }],
            properties: { required: false, label: 'Vertical anchor', readOnly: false, visible: true, list: true },
        } as unknown as AttributeDescriptorModel;

        expect(seededPlacementFields(editorId, [alignment])).toContainEqual([
            '__attributes__editor__.placementAlignmentVertical',
            undefined,
        ]);
    });

    test("puts back the profile's signature field", () => {
        const profileValue = { name: 'placementFieldId', content: [{ data: 'Provider' }] } as unknown as AttributeResponseModel;

        expect(seededPlacementFields(editorId, [], [profileValue])).toContainEqual(['__attributes__editor__.placementFieldId', 'Provider']);
    });
});

describe('withoutPagePlacementNames', () => {
    test('keeps the attribute names outside the placement and the anchor', () => {
        expect(
            withoutPagePlacementNames(
                new Set(['reason', fieldIdAttributeName, ...Object.values(coordinateAttributeNames), ...anchorAttributeNames]),
            ),
        ).toEqual(new Set(['reason']));
    });
});

describe('anchors', () => {
    test('names the three anchor attributes of the PAdES connector', () => {
        expect([...anchorAttributeNames]).toEqual(['placementAlignmentHorizontal', 'placementAlignmentVertical', 'placementZoom']);
    });

    test('keeps the attribute names outside the anchor', () => {
        expect(withoutAnchorNames(new Set(['reason', fieldIdAttributeName, ...anchorAttributeNames]))).toEqual(
            new Set(['reason', fieldIdAttributeName]),
        );
    });
});

describe('drawsVisibleSignature', () => {
    const form = (fields: Record<string, unknown>) => ({ [`__attributes__${editorId}__`]: fields });
    const profileDrawing = [{ name: 'visibleSignature', content: [{ data: true }] }] as unknown as AttributeResponseModel[];

    test("follows the profile's value while the tester leaves the override alone", () => {
        expect(drawsVisibleSignature(editorId, form({ visibleSignature: false }), new Set(), profileDrawing)).toBe(true);
        expect(drawsVisibleSignature(editorId, form({}), new Set(), [])).toBe(false);
    });

    test("follows the tester's override once edited", () => {
        const edited = new Set(['visibleSignature']);
        expect(drawsVisibleSignature(editorId, form({ visibleSignature: false }), edited, profileDrawing)).toBe(false);
        expect(drawsVisibleSignature(editorId, form({ visibleSignature: true }), edited, [])).toBe(true);
    });
});

describe('coordinatePlacementInForm', () => {
    const form = (fields: Record<string, unknown>) => ({ [`__attributes__${editorId}__`]: fields });

    test('reads the placement the fields hold, typed in as text or set as numbers', () => {
        expect(
            coordinatePlacementInForm(
                editorId,
                form({ placementPage: '1', placementOriginX: 20, placementOriginY: '30.5', placementWidth: 180, placementHeight: 60 }),
            ),
        ).toEqual({ page: 1, originX: 20, originY: 30.5, width: 180, height: 60 });
    });

    test('reads nothing while a field is empty', () => {
        expect(
            coordinatePlacementInForm(
                editorId,
                form({ placementPage: 1, placementOriginX: 20, placementOriginY: '', placementWidth: 180, placementHeight: 60 }),
            ),
        ).toBeUndefined();
    });

    test('reads nothing before the editor holds any field', () => {
        expect(coordinatePlacementInForm(editorId, {})).toBeUndefined();
    });

    test('names the five coordinate attributes of the PAdES connector', () => {
        expect(Object.values(coordinateAttributeNames)).toEqual([
            'placementPage',
            'placementOriginX',
            'placementOriginY',
            'placementWidth',
            'placementHeight',
        ]);
    });
});
