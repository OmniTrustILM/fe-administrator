import Badge, { type BadgeColor } from 'components/Badge';
import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import Widget from 'components/Widget';
import type { CbomDetailDto, CbomScanCoverageDto, CbomScanCoverageGroupDto, CbomScanCoverageOccurrenceLinkDto } from 'types/openapi';

type CoverageDetail = Pick<
    CbomDetailDto,
    'content' | 'scanCoverage' | 'scanCoverageGroups' | 'scanCoverageOccurrenceLinks' | 'scanCoverageOccurrenceLinksTruncated'
>;

type CoverageComponent = {
    'bom-ref'?: unknown;
    components?: unknown;
    evidence?: { occurrences?: unknown };
};

type LinkedOccurrence = Pick<CbomScanCoverageOccurrenceLinkDto, 'componentRef' | 'occurrenceIndex'> & { location?: string };

const headers: TableHeader[] = [
    { id: 'kind', content: 'Source' },
    { id: 'scope', content: 'Scope' },
    { id: 'outcome', content: 'Outcome' },
    { id: 'reason', content: 'Reason' },
];
const linkedHeaders: TableHeader[] = [...headers, { id: 'occurrences', content: 'Linked occurrences' }];

const outcomeColors: Partial<Record<string, BadgeColor>> = {
    complete: 'success',
    failed: 'danger',
    partial: 'warning',
};

function formatLabel(value: string) {
    return value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ');
}

function coverageRow({ kind, scope, outcome, reasons }: CbomScanCoverageDto, index: number): TableDataRow {
    return {
        id: index,
        columns: [
            kind ? formatLabel(kind) : '—',
            scope && kind !== 'location' ? formatLabel(scope) : (scope ?? '—'),
            <Badge key="outcome" color={outcomeColors[outcome ?? ''] ?? 'secondary'}>
                {formatLabel(outcome || 'unknown')}
            </Badge>,
            reasons?.length ? reasons.map(formatLabel).join(', ') : '—',
        ],
    };
}

function indexCoverageComponents(content: CoverageDetail['content'] | undefined) {
    // Duplicate document refs cannot identify an occurrence. Coverage source IDs are local to a scan.
    const components = new Map<string, CoverageComponent | null>();
    const pending: unknown[] = Array.isArray(content?.components) ? [...content.components] : [];
    pending.push(content?.metadata?.component);
    while (pending.length) {
        const node = pending.pop();
        if (!node || typeof node !== 'object') continue;
        const component = node as CoverageComponent;
        const ref = component['bom-ref'];
        if (typeof ref === 'string') components.set(ref, components.has(ref) ? null : component);
        if (Array.isArray(component.components)) {
            for (const child of component.components) pending.push(child);
        }
    }
    return components;
}

function resolveOccurrenceLinks(
    content: CoverageDetail['content'] | undefined,
    groups: CbomScanCoverageGroupDto[],
    links: CbomScanCoverageOccurrenceLinkDto[],
) {
    const linksByScope = new Map<string, LinkedOccurrence[]>();
    let unresolved = false;
    if (!links.length) return { linksByScope, unresolved };

    const components = indexCoverageComponents(content);
    for (const { componentRef, occurrenceIndex, groupIndex, scopeIndex } of links) {
        const occurrences = components.get(componentRef)?.evidence?.occurrences;
        const occurrence: unknown = Array.isArray(occurrences) ? occurrences[occurrenceIndex] : undefined;
        if (!groups[groupIndex]?.scopes[scopeIndex] || !occurrence || typeof occurrence !== 'object' || Array.isArray(occurrence)) {
            unresolved = true;
            continue;
        }

        const key = `${groupIndex}:${scopeIndex}`;
        const scopeLinks = linksByScope.get(key) ?? [];
        const location = 'location' in occurrence && typeof occurrence.location === 'string' ? occurrence.location : undefined;
        scopeLinks.push({ componentRef, occurrenceIndex, location });
        linksByScope.set(key, scopeLinks);
    }
    return { linksByScope, unresolved };
}

function LinkedOccurrences({ occurrences }: Readonly<{ occurrences: LinkedOccurrence[] }>) {
    return (
        <details className="max-w-72 whitespace-normal [overflow-wrap:anywhere]">
            <summary className="cursor-pointer">{occurrences.length} linked</summary>
            <ul className="mt-2 space-y-2 text-xs">
                {occurrences.map(({ componentRef, occurrenceIndex, location }) => (
                    <li key={JSON.stringify([componentRef, occurrenceIndex])}>
                        <span className="block font-mono">{componentRef}</span>
                        <span className="text-content-muted">Occurrence {occurrenceIndex + 1}</span>
                        {location && <span className="block">{location}</span>}
                    </li>
                ))}
            </ul>
        </details>
    );
}

export default function CbomScanCoverage({ detail }: Readonly<{ detail?: CoverageDetail }>) {
    const {
        content,
        scanCoverage: coverage = [],
        scanCoverageGroups: groups = [],
        scanCoverageOccurrenceLinks: links = [],
        scanCoverageOccurrenceLinksTruncated: truncated,
    } = detail ?? {};

    if (!groups.length && !coverage.length && !truncated && !links.length) return null;
    const { linksByScope, unresolved } = resolveOccurrenceLinks(content, groups, links);
    const groupIdentityCounts = new Map<string, number>();
    const missingLinkLabel = truncated ? 'Not shown' : '—';

    return (
        <Widget title="Scan coverage" titleSize="large" dataTestId="cbom-scan-coverage">
            <div className="space-y-4">
                {groups.length === 0 && coverage.length > 0 && (
                    <CustomTable headers={headers} data={coverage.map((entry, index) => coverageRow(entry, index))} />
                )}
                {groups.map(({ direct, serialNumber, version, timestamp, sourceId, scopes }, groupIndex) => {
                    const identity = JSON.stringify([direct, serialNumber, version, timestamp, sourceId]);
                    const ordinal = groupIdentityCounts.get(identity) ?? 0;
                    groupIdentityCounts.set(identity, ordinal + 1);

                    const scopeLinks = scopes.map((_, scopeIndex) => linksByScope.get(`${groupIndex}:${scopeIndex}`));
                    const hasLinks = scopeLinks.some(Boolean);
                    const rows = scopes.map(({ coverage: declaration }, scopeIndex) => {
                        const row = coverageRow(declaration, scopeIndex);
                        const occurrences = scopeLinks[scopeIndex];
                        if (hasLinks) row.columns.push(occurrences ? <LinkedOccurrences occurrences={occurrences} /> : missingLinkLabel);
                        return row;
                    });

                    return (
                        <section
                            key={`${identity}:${ordinal}`}
                            className="min-w-0 space-y-2 rounded-md border border-divider p-3"
                            data-testid="cbom-scan-group"
                        >
                            <h6 className="font-semibold">{direct ? 'Direct scan' : 'Incoming scan'}</h6>
                            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm [overflow-wrap:anywhere]">
                                {serialNumber && (
                                    <>
                                        <dt className="text-content-muted">Serial number</dt>
                                        <dd className="font-mono">{serialNumber}</dd>
                                    </>
                                )}
                                {version != null && (
                                    <>
                                        <dt className="text-content-muted">Revision</dt>
                                        <dd>{version}</dd>
                                    </>
                                )}
                                {timestamp && (
                                    <>
                                        <dt className="text-content-muted">Timestamp</dt>
                                        <dd>
                                            <time dateTime={timestamp}>{timestamp}</time>
                                        </dd>
                                    </>
                                )}
                                {sourceId && (
                                    <>
                                        <dt className="text-content-muted">Source ID</dt>
                                        <dd className="font-mono">{sourceId}</dd>
                                    </>
                                )}
                            </dl>
                            {rows.length ? (
                                <CustomTable headers={hasLinks ? linkedHeaders : headers} data={rows} />
                            ) : (
                                <p className="text-sm text-content-muted">No scopes declared.</p>
                            )}
                        </section>
                    );
                })}
                {truncated && <p className="text-sm text-content-muted">More occurrence links exist than are shown here.</p>}
                {unresolved && <p className="text-sm text-content-muted">Some occurrence links could not be resolved in this revision.</p>}
            </div>
        </Widget>
    );
}
