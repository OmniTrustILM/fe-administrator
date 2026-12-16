import Badge from 'components/Badge';
import { type CellRegistry, TruncatedCell } from 'components/CustomTable/columns';
import PqcVerdictBadge from 'components/PqcVerdictBadge';
import { TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import type { PlatformEnumMap } from 'types/enums';
import { type CryptographicAssetDto, type CryptographicAssetSourceMatchDto, FilterFieldSource, FilterFieldType } from 'types/openapi';
import type { ColumnDefinition } from 'types/tableColumns';
import { toFiniteNumber } from 'utils/common-utils';
import { cryptoAssetDetailPath } from 'utils/crypto-assets';

export interface BuildCryptoAssetCellsOpts {
    typeEnum: PlatformEnumMap;
    pqcVerdictEnum: PlatformEnumMap;
    getEnumLabel: (enumMap: PlatformEnumMap, key: string) => string;
    getEnumDescription: (enumMap: PlatformEnumMap, key: string | undefined) => string | undefined;
}

/** What an asset reads as its type when its sources could not tell one. */
export const UNTYPED_ASSET_LABEL = 'Untyped';

export const QUARANTINE_TOOLTIP = 'Sources make contradicting claims about this asset; the record is quarantined pending reconciliation';

/**
 * The platform default column set for the crypto asset inventory.
 *
 * `CBOM_ASSET_OCCURRENCE_COUNT` is not in the filter-field catalogue, so it is display-only — shown here, not
 * sortable, and dropped on write by `toStorableColumns`. It keeps a natural identifier, so cataloguing it in Core
 * and removing its `displayOnly` flag is all a change needs.
 */
export const CRYPTO_ASSET_COLUMNS: ColumnDefinition[] = [
    { fieldSource: FilterFieldSource.Property, fieldIdentifier: 'CBOM_ASSET_NAME', catalogueLabel: 'Name', type: FilterFieldType.String },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'CBOM_ASSET_TYPE',
        catalogueLabel: 'Asset Type',
        label: 'Type',
        type: FilterFieldType.List,
    },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'CBOM_ASSET_PQC_VERDICT',
        catalogueLabel: 'PQC Readiness',
        label: 'PQC readiness',
        type: FilterFieldType.List,
    },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'CBOM_ASSET_SOURCE_COUNT',
        catalogueLabel: 'Source CBOMs',
        type: FilterFieldType.Number,
    },
    {
        fieldSource: FilterFieldSource.Property,
        fieldIdentifier: 'CBOM_ASSET_OCCURRENCE_COUNT',
        catalogueLabel: 'Occurrences',
        type: FilterFieldType.Number,
        displayOnly: true,
    },
];

function countCell(count: number | undefined) {
    return <span className="tabular-nums">{toFiniteNumber(count).toLocaleString()}</span>;
}

function MatchingSource({ match }: Readonly<{ match: CryptographicAssetSourceMatchDto }>) {
    const { observation } = match;
    const facts = [
        match.application && `Application ${match.application}`,
        observation?.producerHost && `Producer host ${observation.producerHost}`,
        observation?.service && `Observed service ${observation.service}`,
        observation?.port !== undefined && `Observed port ${observation.port}`,
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <span className="flex flex-col items-start gap-0.5 whitespace-normal break-words text-xs text-content-muted">
            <Link
                className="text-brand hover:underline"
                to={`/cboms/detail/${match.cbomUuid}`}
                aria-label={`Open matching CBOM ${match.serialNumber}, revision ${match.version}`}
            >
                CBOM v{match.version}
            </Link>
            {facts && <span>{facts}</span>}
            {observation?.location && <span className="font-mono">{observation.location}</span>}
            {observation && (
                <span>
                    Occurrence {observation.occurrenceIndex + 1}
                    {observation.componentRef && ` in ${observation.componentRef}`}
                </span>
            )}
        </span>
    );
}

export function buildCryptoAssetCellRegistry({
    typeEnum,
    pqcVerdictEnum,
    getEnumLabel,
    getEnumDescription,
}: BuildCryptoAssetCellsOpts): CellRegistry<CryptographicAssetDto> {
    return {
        'property:CBOM_ASSET_NAME': (asset) => (
            <span className="flex min-w-0 flex-col gap-1">
                <span className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0">
                        <TruncatedCell
                            value={asset.name ?? asset.uuid}
                            to={cryptoAssetDetailPath(asset.uuid)}
                            dataTestId="crypto-asset-name"
                        />
                    </span>
                    {asset.quarantined && (
                        <Badge className="shrink-0" color="warning" title={QUARANTINE_TOOLTIP} dataTestId="crypto-asset-quarantined-badge">
                            <TriangleAlert size={12} strokeWidth={2.2} aria-hidden="true" />
                            Quarantined
                        </Badge>
                    )}
                </span>
                {asset.matchingSource && <MatchingSource match={asset.matchingSource} />}
            </span>
        ),
        'property:CBOM_ASSET_TYPE': (asset) => (
            <Badge color="secondary">{asset.type ? getEnumLabel(typeEnum, asset.type) : UNTYPED_ASSET_LABEL}</Badge>
        ),
        'property:CBOM_ASSET_PQC_VERDICT': (asset) => (
            <PqcVerdictBadge
                verdict={asset.pqcVerdict}
                label={getEnumLabel(pqcVerdictEnum, asset.pqcVerdict)}
                title={getEnumDescription(pqcVerdictEnum, asset.pqcVerdict)}
            />
        ),
        'property:CBOM_ASSET_SOURCE_COUNT': (asset) => countCell(asset.sourceCbomCount),
        'property:CBOM_ASSET_OCCURRENCE_COUNT': (asset) => countCell(asset.occurrenceCount),
    };
}
