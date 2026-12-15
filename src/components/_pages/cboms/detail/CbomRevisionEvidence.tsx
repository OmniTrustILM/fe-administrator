import Badge, { type BadgeColor } from 'components/Badge';
import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import Widget from 'components/Widget';
import { Link } from 'react-router';
import { type CbomRevisionEvidenceDto, CbomRevisionEvidenceDtoStatusEnum, type CryptographicAssetEvidenceDto } from 'types/openapi';

const headers: TableHeader[] = [
    { id: 'asset', content: 'Asset type' },
    { id: 'location', content: 'Location' },
    { id: 'status', content: 'Status' },
    { id: 'observed', content: 'Observed in' },
    { id: 'assessed', content: 'Assessed in' },
];

const statuses: Record<CbomRevisionEvidenceDtoStatusEnum, { color: BadgeColor; label: string }> = {
    [CbomRevisionEvidenceDtoStatusEnum.Historical]: { color: 'secondary', label: 'Historical' },
    [CbomRevisionEvidenceDtoStatusEnum.Unverified]: { color: 'warning', label: 'Unverified' },
    [CbomRevisionEvidenceDtoStatusEnum.ConfirmedRemoved]: { color: 'info', label: 'Confirmed removal' },
};

function RevisionLink({ uuid, version }: Readonly<{ uuid?: string; version?: number }>) {
    const label = version == null ? undefined : `Revision ${version}`;
    return uuid ? <Link to={`/cboms/detail/${uuid}`}>{label ?? 'CBOM revision'}</Link> : (label ?? '—');
}

function EvidenceLocation({ evidence }: Readonly<{ evidence?: CryptographicAssetEvidenceDto }>) {
    return (
        <div className="min-w-0 space-y-1">
            <div className="break-all font-mono text-xs">{evidence?.location || 'No location recorded'}</div>
            <div className="flex flex-wrap gap-x-2 text-xs text-content-muted">
                {evidence?.line != null && <span>Line {evidence.line}</span>}
                {evidence?.offset != null && <span>Offset {evidence.offset}</span>}
                {evidence?.symbol && <span className="break-all font-mono">{evidence.symbol}</span>}
            </div>
        </div>
    );
}

export default function CbomRevisionEvidence({
    evidence = [],
    truncated = false,
}: Readonly<{ evidence?: CbomRevisionEvidenceDto[]; truncated?: boolean }>) {
    if (!evidence.length && !truncated) return null;

    const rows: TableDataRow[] = evidence.map((item, index) => {
        const status = item.status ? statuses[item.status] : undefined;
        return {
            id: index,
            columns: [
                item.assetName?.replaceAll('_', ' ') ?? '—',
                <EvidenceLocation key="location" evidence={item.evidence} />,
                <Badge key="status" color={status?.color ?? 'secondary'}>
                    {status?.label ?? 'Unknown'}
                </Badge>,
                <RevisionLink key="observed" uuid={item.observedCbomUuid} version={item.observedVersion} />,
                <RevisionLink key="assessed" uuid={item.assessedCbomUuid} version={item.assessedVersion} />,
            ],
        };
    });

    return (
        <Widget title="Revision evidence" titleSize="large" dataTestId="cbom-revision-evidence">
            <CustomTable headers={headers} data={rows} />
            {truncated && <p className="mt-2 text-sm text-content-muted">More revision evidence exists than is shown here.</p>}
        </Widget>
    );
}
