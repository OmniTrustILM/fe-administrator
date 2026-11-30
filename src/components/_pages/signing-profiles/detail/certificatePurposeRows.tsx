import type { TableDataRow } from 'components/CustomTable';
import StatusBadge from 'components/StatusBadge';

/** A value the profile leaves unset, shown as a muted word. */
export const absent = (text: string) => (
    <span key="value" className="text-content-subtle text-sm">
        {text}
    </span>
);

/** One chip per value, named by `nameOf`, with the raw value as tooltip when the name differs. */
export const chips = (values: string[], nameOf: (value: string) => string = (value) => value) => (
    <div key="value" className="flex flex-wrap gap-1">
        {values.map((value) => (
            <span
                key={value}
                title={nameOf(value) === value ? undefined : value}
                className="inline-flex items-center rounded-full bg-surface-sunken px-2.5 py-0.5 text-xs font-medium text-content-muted"
            >
                {nameOf(value)}
            </span>
        ))}
    </div>
);

interface CertificatePurpose {
    requireNonRepudiation?: boolean;
    requiredExtendedKeyUsageOids?: string[];
}

/** The certificate-purpose rows of both signing workflows' detail pages, so raw and content signing show them alike. */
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
