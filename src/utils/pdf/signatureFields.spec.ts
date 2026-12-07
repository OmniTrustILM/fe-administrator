import { AnnotationType } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, test } from 'vitest';
import { readSignatureWidgets } from './signatureFields';

const widget = (fieldName: string, rect: number[], extra: Record<string, unknown> = {}) => ({
    id: `${fieldName}-widget`,
    annotationType: AnnotationType.WIDGET,
    fieldType: 'Sig',
    fieldName,
    rect,
    hidden: false,
    ...extra,
});

const pageWith = (annotations: unknown[]) => ({ getAnnotations: async () => annotations as never });

describe('readSignatureWidgets', () => {
    test('reads each signature widget by its id, field name and box', async () => {
        const page = pageWith([widget('ProviderSignature', [50, 60, 250, 120]), widget('Parties.Client', [300, 60, 500, 120])]);
        expect(await readSignatureWidgets(page)).toEqual([
            { id: 'ProviderSignature-widget', fieldName: 'ProviderSignature', box: [50, 60, 250, 120] },
            { id: 'Parties.Client-widget', fieldName: 'Parties.Client', box: [300, 60, 500, 120] },
        ]);
    });

    test('leaves out widgets of other field types and annotations that are not widgets', async () => {
        const page = pageWith([
            widget('Name', [0, 0, 100, 20], { fieldType: 'Tx' }),
            { annotationType: AnnotationType.LINK, rect: [0, 0, 100, 20] },
            widget('Signature', [0, 30, 100, 60]),
        ]);
        expect((await readSignatureWidgets(page)).map((widget) => widget.fieldName)).toEqual(['Signature']);
    });

    test('leaves out hidden widgets and widgets without area', async () => {
        const page = pageWith([
            widget('Hidden', [0, 0, 100, 20], { hidden: true }),
            widget('Invisible', [0, 0, 0, 0]),
            widget('Line', [0, 0, 100, 0]),
            widget('Shown', [0, 30, 100, 60]),
        ]);
        expect((await readSignatureWidgets(page)).map((widget) => widget.fieldName)).toEqual(['Shown']);
    });

    test('leaves out widgets without a field name, which no request can name', async () => {
        const page = pageWith([widget('', [0, 0, 100, 20]), widget('Named', [0, 30, 100, 60])]);
        expect((await readSignatureWidgets(page)).map((widget) => widget.fieldName)).toEqual(['Named']);
    });

    test('leaves out widgets on a layer the page hides', async () => {
        const hiddenLayer = { type: 'OCG', id: 'hidden' };
        const shownLayer = { type: 'OCG', id: 'shown' };
        const page = pageWith([
            widget('OnHiddenLayer', [0, 0, 100, 20], { oc: hiddenLayer }),
            widget('OnShownLayer', [0, 30, 100, 60], { oc: shownLayer }),
            widget('OnNoLayer', [0, 70, 100, 100]),
        ]);
        const layers = { isVisible: (layer: unknown) => layer !== hiddenLayer };
        expect((await readSignatureWidgets(page, layers)).map((widget) => widget.fieldName)).toEqual(['OnShownLayer', 'OnNoLayer']);
    });
});
