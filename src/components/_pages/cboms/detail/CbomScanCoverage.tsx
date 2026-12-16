import Badge, { type BadgeColor } from 'components/Badge';
import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import Widget from 'components/Widget';
import type { CbomScanCoverageDto } from 'types/openapi';

const headers: TableHeader[] = [
    { id: 'kind', content: 'Source' },
    { id: 'scope', content: 'Scope' },
    { id: 'outcome', content: 'Outcome' },
    { id: 'reason', content: 'Reason' },
];

const outcomeColors: Partial<Record<string, BadgeColor>> = {
    complete: 'success',
    failed: 'danger',
    partial: 'warning',
};

function formatLabel(value: string) {
    return value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ');
}

export default function CbomScanCoverage({ coverage = [] }: Readonly<{ coverage?: CbomScanCoverageDto[] }>) {
    if (!coverage.length) return null;

    const rows: TableDataRow[] = coverage.map(({ kind, scope, outcome, reasons }, index) => ({
        id: index,
        columns: [
            kind ? formatLabel(kind) : '—',
            scope && kind !== 'location' ? formatLabel(scope) : (scope ?? '—'),
            <Badge key="outcome" color={outcomeColors[outcome ?? ''] ?? 'secondary'}>
                {formatLabel(outcome || 'unknown')}
            </Badge>,
            reasons?.length ? reasons.map(formatLabel).join(', ') : '—',
        ],
    }));

    return (
        <Widget title="Scan coverage" titleSize="large" dataTestId="cbom-scan-coverage">
            <CustomTable headers={headers} data={rows} />
        </Widget>
    );
}
