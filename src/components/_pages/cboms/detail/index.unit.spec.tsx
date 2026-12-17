import { act } from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import ThemeProvider from 'components/ThemeProvider';
import type { ComponentAssetLink } from 'utils/cbom-asset-links';
import { actions as customAttributeActions } from 'ducks/customAttributes';
import { actions as cbomActions, selectors as cbomSelectors } from 'ducks/cbom';
import { reducers } from 'ducks/reducers';
import type { AttributeResponseModel, CustomAttributeModel } from 'types/attributes';
import {
    AttributeContentType,
    AttributeType,
    AttributeVersion,
    type CbomDetailDto,
    CbomRevisionEvidenceStatus,
    CbomScanCoverageDtoKindEnum,
    CbomScanCoverageDtoOutcomeEnum,
    Resource,
} from 'types/openapi';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { setupReactActEnvironment } from '../../test-utils/reactActEnvironment';
import CbomDetail, { buildComponentRows } from './index';

setupReactActEnvironment();

const components = [
    { name: 'RSA-2048', 'bom-ref': 'rsa', cryptoProperties: { assetType: 'algorithm', algorithmProperties: { primitive: 'pke' } } },
    {
        name: 'AES-256',
        'bom-ref': 'aes',
        cryptoProperties: { assetType: 'algorithm' },
        evidence: { occurrences: [{ location: 'src/a.c' }] },
    },
    { name: { text: 'odd name' }, 'bom-ref': 'odd', cryptoProperties: { assetType: 'protocol' } },
];

const links: Record<string, ComponentAssetLink> = {
    rsa: { assetUuid: 'asset-rsa' },
    aes: { unlinked: 'noInventoryAsset' },
};
const resolveLink = (component: { 'bom-ref'?: string }) => links[component['bom-ref'] ?? ''];

// Both tables have five cells a row; only the middle three change places between them.
const CELLS = ['name', 'second', 'third', 'fourth', 'action'] as const;

describe('CBOM detail component rows', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => {
            root.unmount();
        });
        container.remove();
    });

    const renderRows = async (view: 'assets' | 'overview', onDetail = vi.fn(), resolve: typeof resolveLink = resolveLink) => {
        const rows = buildComponentRows(components as never, onDetail, resolve as never, view);
        await act(async () => {
            root.render(
                <MemoryRouter>
                    <table>
                        <tbody>
                            {rows.map((row) => (
                                <tr key={String(row.id)} data-testid={`row-${row.id}`}>
                                    {CELLS.map((cell, position) => (
                                        <td key={cell}>{row.columns[position]}</td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </MemoryRouter>,
            );
        });
        return rows;
    };

    const cells = (rowId: string) => Array.from(container.querySelectorAll(`[data-testid="row-${rowId}"] td`));

    test.each(['assets', 'overview'] as const)('the %s table links a resolved row and states why another is not linked', async (view) => {
        await renderRows(view);

        const linked = cells('rsa')[0];
        expect(linked.querySelector('a')?.getAttribute('href')).toBe('/cryptoassets/detail/asset-rsa');
        expect(linked.querySelector('a')?.textContent).toBe('RSA-2048');

        const unlinked = cells('aes')[0];
        expect(unlinked.querySelector('a')).toBeNull();
        expect(unlinked.textContent).toContain('AES-256');
        expect(unlinked.querySelector('[data-testid="cbom-asset-unlinked-reason"]')?.textContent).toContain('Not linked');
    });

    test('a row the record has no link state for shows its name alone', async () => {
        await renderRows('assets');

        const plain = cells('odd')[0];
        expect(plain.querySelector('a')).toBeNull();
        expect(plain.querySelector('[data-testid="cbom-asset-unlinked-reason"]')).toBeNull();
    });

    test('a name that is not text is rendered as a cell value rather than handed to React as an object', async () => {
        await renderRows('assets');

        expect(cells('odd')[0].textContent).toBe('{"text":"odd name"}');
    });

    test('keeps each table in its own column order', async () => {
        await renderRows('assets');
        expect(cells('aes').map((cell) => cell.textContent)).toEqual([expect.stringContaining('AES-256'), 'src/a.c', 'algorithm', '-', '']);

        await renderRows('overview');
        expect(cells('aes').map((cell) => cell.textContent)).toEqual([expect.stringContaining('AES-256'), 'algorithm', '-', 'src/a.c', '']);
    });

    test('the document JSON dialog stays one click away from a linked row', async () => {
        const onDetail = vi.fn();
        await renderRows('assets', onDetail);

        await act(async () => {
            cells('rsa')[4].querySelector('button')?.click();
        });

        expect(onDetail).toHaveBeenCalledWith('RSA-2048', components[0]);
    });
});

describe('CBOM detail attributes', () => {
    const ownerAttribute: AttributeResponseModel = {
        uuid: 'owner-attribute',
        name: 'owner',
        label: 'Owner',
        type: AttributeType.Custom,
        contentType: AttributeContentType.String,
        version: AttributeVersion.V3,
        content: [{ data: 'Inventory team' }],
    };
    const ownerDescriptor: CustomAttributeModel = {
        ...ownerAttribute,
        version: 3,
        properties: {
            label: 'Owner',
            visible: true,
            readOnly: false,
            required: false,
            list: false,
            multiSelect: false,
            extensibleList: false,
        },
    };
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const render = async (customAttributes: AttributeResponseModel[], tab = 'attributes', detail: Partial<CbomDetailDto> = {}) => {
        const store = configureStore({ reducer: reducers });
        const dispatch = vi.spyOn(store, 'dispatch');
        await act(async () => {
            root.render(
                <Provider store={store}>
                    <ThemeProvider>
                        <MemoryRouter initialEntries={[`/cboms/detail/cbom-v2?tab=${tab}`]}>
                            <Routes>
                                <Route path="/cboms/detail/:id" element={<CbomDetail />} />
                            </Routes>
                        </MemoryRouter>
                    </ThemeProvider>
                </Provider>,
            );
        });
        await act(async () => {
            store.dispatch(
                cbomActions.getCbomDetailSuccess({
                    detail: {
                        uuid: 'cbom-v2',
                        createdAt: '2026-10-09T00:00:00Z',
                        serialNumber: 'urn:cbom:example',
                        version: 2,
                        specVersion: '1.7',
                        timestamp: '2026-10-09T00:00:00Z',
                        source: 'inventory-service',
                        algorithms: 0,
                        certificates: 0,
                        protocols: 0,
                        cryptoMaterial: 0,
                        totalAssets: 0,
                        content: { components: [] },
                        customAttributes,
                        ...detail,
                    },
                }),
            );
        });
        await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
        await act(async () => {
            store.dispatch(customAttributeActions.listResourceCustomAttributesSuccess([ownerDescriptor]));
        });
        return { store, dispatch };
    };

    const selectTab = async (title: string) => {
        const tab = Array.from(container.querySelectorAll('[role="tab"]')).find((element) => element.textContent === title);
        expect(tab).toBeDefined();
        await act(async () => (tab as HTMLElement).click());
        await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    };

    test('the overview shows failed coverage and prior listener observations by revision and assessment', async () => {
        await render([], 'overview', {
            scanCoverage: [
                {
                    kind: CbomScanCoverageDtoKindEnum.Network,
                    scope: 'loopback',
                    outcome: CbomScanCoverageDtoOutcomeEnum.Failed,
                    reasons: ['cancelled'],
                },
                {
                    kind: CbomScanCoverageDtoKindEnum.Location,
                    scope: 'tcp://192.0.2.1:8443',
                    outcome: CbomScanCoverageDtoOutcomeEnum.Complete,
                    reasons: [],
                },
                { kind: CbomScanCoverageDtoKindEnum.Filesystem, scope: null, outcome: CbomScanCoverageDtoOutcomeEnum.Unknown, reasons: [] },
            ],
            revisionEvidence: [
                {
                    assetUuid: 'certificate-a',
                    assetName: 'certificate',
                    observedCbomUuid: 'cbom-original',
                    observedVersion: 1,
                    assessedCbomUuid: 'cbom-v2',
                    assessedVersion: 2,
                    status: CbomRevisionEvidenceStatus.Unverified,
                    evidence: { location: 'tcp://127.0.0.1:443' },
                },
                {
                    assetUuid: 'certificate-b',
                    assetName: 'certificate',
                    observedCbomUuid: 'cbom-replacement',
                    observedVersion: 2,
                    assessedCbomUuid: 'cbom-v3',
                    assessedVersion: 3,
                    status: CbomRevisionEvidenceStatus.ConfirmedRemoved,
                    evidence: { location: 'tcp://192.0.2.1:8443' },
                },
            ],
            revisionEvidenceTruncated: true,
        });

        const coverage = container.querySelector('[data-testid="cbom-scan-coverage"]');
        expect(coverage?.textContent).toContain('Loopback');
        expect(coverage?.textContent).toContain('Failed');
        expect(coverage?.textContent).toContain('Cancelled');
        expect(coverage?.textContent).toContain('tcp://192.0.2.1:8443');
        expect(coverage?.textContent).toContain('Complete');
        expect(coverage?.textContent).toContain('Unknown');

        const evidence = container.querySelector('[data-testid="cbom-revision-evidence"]');
        const rows = [...(evidence?.querySelectorAll('tbody tr') ?? [])];
        const unverified = rows.find((row) => row.textContent?.includes('tcp://127.0.0.1:443'));
        expect(unverified?.textContent).toContain('Unverified');
        expect(unverified?.querySelector('a')?.getAttribute('href')).toBe('/cboms/detail/cbom-original');
        const confirmed = rows.find((row) => row.textContent?.includes('tcp://192.0.2.1:8443'));
        expect(confirmed?.textContent).toContain('Confirmed removal');
        expect([...(confirmed?.querySelectorAll('a') ?? [])].map((link) => link.getAttribute('href'))).toEqual([
            '/cboms/detail/cbom-replacement',
            '/cboms/detail/cbom-v3',
        ]);
        expect(evidence?.textContent).toContain('More revision evidence exists');
    });

    test.each([
        {
            specVersion: '1.6',
            direct: 'urn:uuid:1d353e75-e5a5-5a2f-b71e-d1c6617701ef',
            interrupted: 'urn:uuid:2eb00fa2-7d11-4e92-b9b4-dce26c48b38a',
            appliance: 'urn:uuid:5c9aa2e5-8bf6-4665-82eb-2847a63423c0',
            directTimestamp: '2026-12-14T19:29:36Z',
        },
        {
            specVersion: '1.7',
            direct: 'urn:uuid:e20d3cba-fbd2-55fb-9435-097c383b5e4f',
            interrupted: 'urn:uuid:40623242-d897-4ba8-9c2d-67c8a02855b3',
            appliance: 'urn:uuid:a4663f08-443d-4051-8223-49d92290732a',
            directTimestamp: '2026-12-14T19:29:49Z',
        },
    ])(
        'shows both incoming scan groups in CycloneDX $specVersion',
        async ({ specVersion, direct, interrupted, appliance, directTimestamp }) => {
            const network = {
                kind: CbomScanCoverageDtoKindEnum.Network,
                scope: 'loopback',
                outcome: CbomScanCoverageDtoOutcomeEnum.Unknown,
                reasons: [],
            };
            const filesystem = {
                kind: CbomScanCoverageDtoKindEnum.Filesystem,
                scope: 'filesystem_root',
                outcome: CbomScanCoverageDtoOutcomeEnum.Complete,
                reasons: [],
            };
            const detail = {
                specVersion,
                serialNumber: direct,
                version: 3,
                scanCoverage: [network, filesystem],
                scanCoverageGroups: [
                    {
                        direct: true,
                        serialNumber: direct,
                        version: 3,
                        timestamp: directTimestamp,
                        sourceId: 'journey-host.test',
                        scopes: [
                            { localSourceId: 'source-1', coverage: network },
                            { localSourceId: 'source-2', coverage: filesystem },
                        ],
                    },
                    {
                        direct: false,
                        serialNumber: interrupted,
                        version: 1,
                        timestamp: '2026-12-14T19:30:40Z',
                        sourceId: 'journey-host.test',
                        scopes: [
                            {
                                localSourceId: 'source-1',
                                coverage: { ...network, outcome: CbomScanCoverageDtoOutcomeEnum.Failed, reasons: ['cancelled'] },
                            },
                            { localSourceId: 'source-2', coverage: filesystem },
                        ],
                    },
                    {
                        direct: false,
                        serialNumber: appliance,
                        version: 1,
                        timestamp: '2026-12-15T21:10:36Z',
                        sourceId: 'phase-d-f5',
                        scopes: [],
                    },
                ],
                scanCoverageOccurrenceLinks: [],
                scanCoverageOccurrenceLinksTruncated: false,
            };
            const { store } = await render([], 'overview', detail);

            const expectCoverage = () => {
                const coverage = container.querySelector('[data-testid="cbom-scan-coverage"]');
                const groups = [...(coverage?.querySelectorAll('[data-testid="cbom-scan-group"]') ?? [])];
                expect(groups).toHaveLength(3);
                expect(groups[0].textContent).toContain('Direct scan');
                expect(groups[0].querySelector('time')?.dateTime).toBe(directTimestamp);
                expect(groups[0].querySelectorAll('tbody tr')).toHaveLength(2);
                expect(groups[1].textContent).toContain(interrupted);
                expect(groups[1].textContent).toContain('Revision1');
                expect(groups[1].querySelector('time')?.dateTime).toBe('2026-12-14T19:30:40Z');
                expect(groups[1].textContent).toMatch(/cancelled/i);
                expect(groups[2].textContent).toContain(appliance);
                expect(groups[2].textContent).toContain('phase-d-f5');
                expect(groups[2].textContent).toContain('No scopes declared.');
                expect(groups[2].querySelector('table')).toBeNull();
                expect(coverage?.textContent?.split(direct)).toHaveLength(2);
                expect(coverage?.querySelectorAll('details')).toHaveLength(0);
            };
            expectCoverage();

            const loaded = cbomSelectors.selectCbomDetail(store.getState());
            expect(loaded).toBeDefined();
            if (!loaded) throw new Error('Expected the current revision');
            await act(async () => {
                store.dispatch(cbomActions.getCbomDetailSuccess({ detail: structuredClone(loaded) }));
            });
            expectCoverage();
        },
    );

    test('omits the coverage section when no declarations are available', async () => {
        await render([], 'overview', { scanCoverage: [], scanCoverageGroups: [] });
        expect(container.querySelector('[data-testid="cbom-scan-coverage"]')).toBeNull();
    });

    test('keeps partial read-error coverage on a single direct scan', async () => {
        const partial = {
            kind: CbomScanCoverageDtoKindEnum.Filesystem,
            scope: 'filesystem_root',
            outcome: CbomScanCoverageDtoOutcomeEnum.Partial,
            reasons: ['read_error'],
        };
        await render([], 'overview', {
            scanCoverage: [partial],
            scanCoverageGroups: [{ direct: true, scopes: [{ coverage: partial }] }],
        });
        const coverage = container.querySelector('[data-testid="cbom-scan-coverage"]');
        expect(coverage?.querySelectorAll('[data-testid="cbom-scan-group"]')).toHaveLength(1);
        expect(coverage?.querySelectorAll('tbody tr')).toHaveLength(1);
        expect(coverage?.textContent).toContain('Partial');
        expect(coverage?.textContent).toContain('Read error');
    });

    test('uses the exact occurrence and scope indices despite colliding local IDs', async () => {
        const scope = {
            localSourceId: 'source-1',
            coverage: {
                kind: CbomScanCoverageDtoKindEnum.Filesystem,
                scope: 'filesystem_root',
                outcome: CbomScanCoverageDtoOutcomeEnum.Complete,
                reasons: [],
            },
        };
        const target = { componentRef: 'unique', groupIndex: 1, scopeIndex: 1, occurrenceIndex: 1 };
        await render([], 'overview', {
            content: {
                metadata: { component: { 'bom-ref': 'unique', evidence: { occurrences: [{ location: '/metadata' }] } } },
                components: [
                    {
                        components: [
                            { 'bom-ref': 'unique', evidence: { occurrences: [{ location: '/direct' }, { location: '/incoming' }] } },
                            { 'bom-ref': 'duplicate', evidence: { occurrences: [{ location: '/ambiguous-1' }] } },
                        ],
                    },
                    { 'bom-ref': 'duplicate', evidence: { occurrences: [{ location: '/ambiguous-2' }] } },
                ],
            },
            scanCoverageGroups: [
                { direct: true, scopes: [scope] },
                { direct: false, scopes: [{ ...scope, localSourceId: 'source-2' }, scope] },
            ],
            scanCoverageOccurrenceLinks: [
                { ...target, groupIndex: 0, scopeIndex: 0, occurrenceIndex: 0 },
                target,
                { ...target, componentRef: 'duplicate', occurrenceIndex: 0 },
                { ...target, componentRef: 'missing' },
                { ...target, occurrenceIndex: 2 },
                { ...target, scopeIndex: 2 },
            ],
            scanCoverageOccurrenceLinksTruncated: true,
        });

        const coverage = container.querySelector('[data-testid="cbom-scan-coverage"]');
        const groups = [...(coverage?.querySelectorAll('[data-testid="cbom-scan-group"]') ?? [])];
        const directLinks = groups[0].querySelector('details');
        const incomingRows = groups[1].querySelectorAll('tbody tr');
        expect(directLinks?.textContent).toContain('/direct');
        expect(directLinks?.textContent).not.toContain('/incoming');
        expect(incomingRows[0].querySelector('details')).toBeNull();
        expect(incomingRows[0].lastElementChild?.textContent).toBe('Not shown');
        expect(incomingRows[1].querySelector('details')?.textContent).toContain('/incoming');
        expect(incomingRows[1].querySelector('details')?.textContent).toContain('Occurrence 2');
        expect(coverage?.querySelectorAll('details li')).toHaveLength(2);
        expect(coverage?.textContent).toContain('More occurrence links exist');
        expect(coverage?.textContent).toContain('Some occurrence links could not be resolved');
    });

    test('the attributes tab shows saved content and loads the editor for this CBOM version', async () => {
        const customAttributes = [ownerAttribute];
        const { dispatch } = await render(customAttributes);

        expect(container.textContent).toContain('Custom Attributes');
        expect(container.textContent).toContain('Inventory team');
        expect(dispatch).toHaveBeenCalledWith(customAttributeActions.listResourceCustomAttributes(Resource.Cboms));
        expect(dispatch).toHaveBeenCalledWith(
            customAttributeActions.loadCustomAttributeContent({
                resource: Resource.Cboms,
                resourceUuid: 'cbom-v2',
                customAttributes,
            }),
        );
    });

    test.each([
        { operation: 'add', before: [], after: [ownerAttribute] },
        { operation: 'edit', before: [ownerAttribute], after: [{ ...ownerAttribute, content: [{ data: 'Updated team' }] }] },
        { operation: 'remove', before: [ownerAttribute], after: [] },
    ])('keeps a successful attribute $operation after leaving and reopening the tab', async ({ operation, before, after }) => {
        const { store } = await render(before);
        if (before.length > 0) expect(container.textContent).toContain('Inventory team');
        await act(async () => {
            store.dispatch(
                (operation === 'remove'
                    ? customAttributeActions.removeCustomAttributeContentSuccess
                    : customAttributeActions.updateCustomAttributeContentSuccess)({
                    resource: Resource.Cboms,
                    resourceUuid: 'cbom-v2',
                    customAttributes: after,
                }),
            );
        });
        const expectSavedContent = () => {
            if (operation === 'remove') {
                expect(container.textContent).not.toContain('Inventory team');
            } else {
                expect(container.textContent).toContain(operation === 'edit' ? 'Updated team' : 'Inventory team');
            }
        };
        expectSavedContent();

        await selectTab('Raw JSON');
        expect(container.textContent).not.toContain('Custom Attributes');
        await selectTab('Attributes');
        await act(async () => {
            store.dispatch(customAttributeActions.listResourceCustomAttributesSuccess([ownerDescriptor]));
        });
        expect(container.textContent).toContain('Custom Attributes');
        expectSavedContent();
    });
});
