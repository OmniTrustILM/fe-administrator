import type { TableDataRow } from 'components/CustomTable';
import StatusBadge from 'components/StatusBadge';
import { absent, chips } from './detailCells';

interface CertificatePurpose {
    requireNonRepudiation?: boolean;
    requiredExtendedKeyUsageOids?: string[];
}

/** The purpose filters the certificates a profile admits. */
export function certificatePurposeRows(purpose: CertificatePurpose): TableDataRow[] {
    const extendedKeyUsages = purpose.requiredExtendedKeyUsageOids ?? [];
    return [
        {
            id: 'requireNonRepudiation',
            columns: ['Require Non-Repudiation', <StatusBadge key="value" enabled={purpose.requireNonRepudiation ?? false} />],
        },
        {
            id: 'requiredExtendedKeyUsages',
            columns: ['Required Extended Key Usages', extendedKeyUsages.length > 0 ? chips(extendedKeyUsages) : absent('None required')],
        },
    ];
}
