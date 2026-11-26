import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import RetryCallout from 'components/RetryCallout';
import WizardSection from 'components/_pages/certificates/ImportWizard/WizardSection';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { handleOf } from 'ducks/transform/token-keys';
import type { ReactNode } from 'react';
import { useSelector } from 'react-redux';
import { type KeyAlgorithm, PlatformEnum, type TokenKeyDto } from 'types/openapi';
import { formatKeyCount } from 'utils/keyCount';
import { keyLabel } from 'utils/keyLabel';
import InventoryKeyLink from './InventoryKeyLink';
import KeyItemsIcon from './KeyItemsIcon';
import { type AddressableKey, captionOf, isAddressable, isSelectable, type SelectionsByHandle } from './selection';
import TokenKeyStatusBadge from './TokenKeyStatusBadge';

type Pagination = Readonly<{ page: number; pageSize: number; totalItems: number; totalPages: number }>;

type Props = Readonly<{
    keys: readonly TokenKeyDto[];
    selections: SelectionsByHandle;
    onToggle: (key: AddressableKey) => void;
    onSetPageSelection: (keys: readonly AddressableKey[], checked: boolean) => void;
    onClear: () => void;
    isListing: boolean;
    listingError?: string;
    onRetryListing: () => void;
    pagination: Pagination;
    focusTitle: boolean;
    onPageChanged: (page: number) => void;
    onPageSizeChanged: (pageSize: number) => void;
}>;

/** Table cells keep their text on one line. A long name or fingerprint would then run past the table's edge. */
const WRAPPING_CELL_TEXT = 'whitespace-normal break-all';

/** The fingerprint is muted to set it apart from a storage name. */
function storageNameCell(key: TokenKeyDto): ReactNode {
    const showsFingerprint = !key.storageName && !!key.fingerprint;
    return (
        <span key="storageName" className={showsFingerprint ? `${WRAPPING_CELL_TEXT} text-content-muted` : WRAPPING_CELL_TEXT}>
            {captionOf(key)}
        </span>
    );
}

/** The inventory key named beside the status already holds this key or its public key. */
function statusCell(key: TokenKeyDto): ReactNode {
    const holdingKeyName = key.inventoryKeyName;
    return (
        <span key="status" className="flex flex-wrap items-center gap-2">
            <TokenKeyStatusBadge status={key.status} reason={key.reason} diagnostic={key.diagnostic} />
            {holdingKeyName && (
                <span className={`${WRAPPING_CELL_TEXT} text-sm text-content-muted`}>
                    <InventoryKeyLink uuid={key.inventoryKeyUuid} name={holdingKeyName} />
                </span>
            )}
        </span>
    );
}

/** The prefixes keep the id of a key without metadata apart from every handle. */
function rowIdOf(key: TokenKeyDto, index: number): string {
    return isAddressable(key) ? `handle-${handleOf(key.keyPairMeta)}` : `unidentified-${index}`;
}

/** One page of the key storage, with every entry on it. A blocked entry stays visible so pages keep their length. */
export default function SelectKeysStep({
    keys,
    selections,
    onToggle,
    onSetPageSelection,
    onClear,
    isListing,
    listingError,
    onRetryListing,
    pagination,
    focusTitle,
    onPageChanged,
    onPageSizeChanged,
}: Props) {
    const algorithmEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.KeyAlgorithm));
    const algorithmLabel = (algorithm: KeyAlgorithm) => getEnumLabel(algorithmEnum, algorithm);
    const selectableKeys = keys.filter(isSelectable);
    const isChecked = (key: AddressableKey) => selections.has(handleOf(key.keyPairMeta));
    const pageChecked = selectableKeys.length > 0 && selectableKeys.every(isChecked);
    const pagePartlyChecked = !pageChecked && selectableKeys.some(isChecked);

    const headers: TableHeader[] = [
        {
            id: 'select',
            width: '5%',
            content: (
                <input
                    type="checkbox"
                    aria-label="Select all onboardable keys on this page"
                    checked={pageChecked}
                    ref={(checkbox) => {
                        if (checkbox) checkbox.indeterminate = pagePartlyChecked;
                    }}
                    disabled={isListing || selectableKeys.length === 0}
                    onChange={() => onSetPageSelection(selectableKeys, !pageChecked)}
                />
            ),
        },
        { id: 'storageName', content: 'Storage name' },
        { id: 'algorithm', content: 'Algorithm' },
        { id: 'items', content: 'Items' },
        { id: 'status', content: 'Status' },
    ];

    const rows: TableDataRow[] = keys.map((key, index) => {
        return {
            id: rowIdOf(key, index),
            columns: [
                isSelectable(key) ? (
                    <input
                        key="select"
                        type="checkbox"
                        aria-label={`Select ${captionOf(key)}`}
                        checked={isChecked(key)}
                        onChange={() => onToggle(key)}
                    />
                ) : (
                    ''
                ),
                storageNameCell(key),
                keyLabel({ algorithm: key.keyAlgorithm, parameterSet: key.parameterSet, length: key.length }, algorithmLabel),
                <KeyItemsIcon key="items" privateOnly={key.privateOnly} />,
                statusCell(key),
            ],
        };
    });

    return (
        <WizardSection id="onboardKeys" title="Keys in the key storage" focusTitle={focusTitle}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <p className="text-content-muted">A selection stays while you move between pages.</p>
                <p className="flex items-center gap-3">
                    <span aria-live="polite" className="font-medium text-content">{`${formatKeyCount(selections.size)} selected`}</span>
                    {selections.size > 0 && (
                        <button type="button" className="font-medium text-brand hover:text-brand-hover" onClick={onClear}>
                            Clear selection
                        </button>
                    )}
                </p>
            </div>
            {listingError ? (
                <RetryCallout message={listingError} onRetry={onRetryListing} />
            ) : (
                <CustomTable
                    headers={headers}
                    data={rows}
                    hasPagination
                    isLoading={isListing}
                    paginationData={{ ...pagination, loadedPageSize: pagination.pageSize }}
                    onPageChanged={onPageChanged}
                    onPageSizeChanged={onPageSizeChanged}
                    emptyStateDescription="The key storage holds no keys."
                />
            )}
        </WizardSection>
    );
}
