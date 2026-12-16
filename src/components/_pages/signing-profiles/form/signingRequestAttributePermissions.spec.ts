import type { AttributeDescriptorModel } from 'types/attributes';
import type { BaseAttributeDto } from 'types/openapi';
import { describe, expect, it } from 'vitest';
import {
    allowedSigningRequestAttributeDescriptorsOf,
    declaredPermissionNamesOf,
    permissionTitleOf,
    readableGroupTitle,
    withGroupPermission,
    withPanesByKind,
    withPermission,
} from './signingRequestAttributePermissions';

describe('readableGroupTitle', () => {
    it('reads a snake_case group code as a sentence', () => {
        expect(readableGroupTitle('visible_signature_placement')).toBe('Visible signature placement');
    });

    it('capitalizes a one-word group code', () => {
        expect(readableGroupTitle('scope')).toBe('Scope');
    });
});

describe('permissionTitleOf', () => {
    const declared = [
        { name: 'stamp-page', properties: { label: 'Stamp page', group: 'signature_appearance' } },
        { name: 'timestamp-policy', properties: { label: 'Timestamp policy' } },
    ] as BaseAttributeDto[];

    it('names a request group by its readable title', () => {
        expect(permissionTitleOf('signature_appearance', declared)).toBe('Signature appearance');
    });

    it('names an ungrouped signing request attribute by its label', () => {
        expect(permissionTitleOf('timestamp-policy', declared)).toBe('Timestamp policy');
    });

    it('names a signing request attribute inside a group by the group title and its label', () => {
        expect(permissionTitleOf('stamp-page', declared)).toBe('Signature appearance: Stamp page');
    });

    it('keeps a name the connector no longer declares', () => {
        expect(permissionTitleOf('retired-policy', declared)).toBe('retired-policy');
    });
});

describe('withPermission', () => {
    it('appends a name turned on', () => {
        expect(withPermission(['signer_identity'], 'signature_context', true)).toEqual(['signer_identity', 'signature_context']);
    });

    it('keeps a name turned on twice once', () => {
        expect(withPermission(['signer_identity'], 'signer_identity', true)).toEqual(['signer_identity']);
    });

    it('removes a name turned off and keeps the order of the rest', () => {
        expect(withPermission(['a', 'b', 'c'], 'b', false)).toEqual(['a', 'c']);
    });
});

describe('withGroupPermission', () => {
    it('drops the members a group turned on now allows', () => {
        expect(withGroupPermission(['reason', 'page', 'width'], 'placement', ['page', 'width'], true)).toEqual(['reason', 'placement']);
    });

    it('removes a group turned off without restoring its members', () => {
        expect(withGroupPermission(['reason', 'placement'], 'placement', ['page', 'width'], false)).toEqual(['reason']);
    });

    it('keeps a member saved beside its group when the group is turned off', () => {
        expect(withGroupPermission(['reason', 'placement', 'page'], 'placement', ['page', 'width'], false)).toEqual(['reason', 'page']);
    });
});

describe('declaredPermissionNamesOf', () => {
    it('holds every group and every signing request attribute name', () => {
        const declared = [
            { name: 'placementPage', properties: { group: 'placement' } },
            { name: 'location', properties: {} },
        ] as BaseAttributeDto[];
        expect(declaredPermissionNamesOf(declared)).toEqual(new Set(['placementPage', 'placement', 'location']));
    });
});

describe('withPanesByKind', () => {
    const descriptor = (name: string, group?: string) =>
        ({ name, properties: { label: name, group } }) as unknown as AttributeDescriptorModel;
    const panes = (descriptors: AttributeDescriptorModel[]) =>
        descriptors.map((model) => [
            model.name,
            (model as unknown as BaseAttributeDto & { properties: { group?: string } }).properties.group,
        ]);

    it('moves each attribute without a group into the pane of its kind', () => {
        const policy = descriptor('policy');

        const regrouped = withPanesByKind([descriptor('reason'), policy], [policy as unknown as BaseAttributeDto]);

        expect(panes(regrouped)).toEqual([
            ['reason', '__profile__'],
            ['policy', '__request__'],
        ]);
    });

    it("moves a request group's signing profile attributes into a pane of their own right after the group", () => {
        const page = descriptor('page', 'appearance');

        const regrouped = withPanesByKind(
            [descriptor('font', 'appearance'), descriptor('reason'), page],
            [page as unknown as BaseAttributeDto],
        );

        expect(panes(regrouped)).toEqual([
            ['reason', '__profile__'],
            ['page', 'appearance'],
            ['font', '__profile__:appearance'],
        ]);
    });

    it("keeps a request group's profile pane next to the group when another group interleaves with it", () => {
        const page = descriptor('page', 'appearance');
        const corner = descriptor('corner', 'placement');
        const image = descriptor('image', 'appearance');
        const signingRequestAttributes = [page, corner, image] as unknown as BaseAttributeDto[];

        const regrouped = withPanesByKind([descriptor('font', 'appearance'), page, corner, image], signingRequestAttributes);

        const paneOrder = [...new Set(panes(regrouped).map(([, group]) => group))];
        expect(paneOrder).toEqual(['appearance', '__profile__:appearance', 'placement']);
    });

    it('keeps a group that holds only signing profile attributes in one pane', () => {
        expect(panes(withPanesByKind([descriptor('font', 'appearance')], []))).toEqual([['font', 'appearance']]);
    });
});

describe('allowedSigningRequestAttributeDescriptorsOf', () => {
    const descriptor = (name: string, group?: string) => ({ name, properties: { label: name, group } }) as unknown as BaseAttributeDto;
    const names = (descriptors: BaseAttributeDto[]) => descriptors.map((allowed) => allowed.name);

    it('keeps every attribute of an allowed group', () => {
        const descriptors = [
            descriptor('placementPage', 'placement'),
            descriptor('placementWidth', 'placement'),
            descriptor('reason', 'context'),
        ];
        expect(names(allowedSigningRequestAttributeDescriptorsOf(descriptors, ['placement']))).toEqual(['placementPage', 'placementWidth']);
    });

    it('keeps an attribute without a group that is allowed by its own name', () => {
        const descriptors = [descriptor('visibleSignature'), descriptor('location')];
        expect(names(allowedSigningRequestAttributeDescriptorsOf(descriptors, ['location']))).toEqual(['location']);
    });

    it('keeps a grouped attribute allowed by its own name and drops the rest of its group', () => {
        const descriptors = [descriptor('placementPage', 'placement'), descriptor('placementWidth', 'placement')];
        expect(names(allowedSigningRequestAttributeDescriptorsOf(descriptors, ['placementPage']))).toEqual(['placementPage']);
    });
});
