import type { BadgeColor } from 'components/Badge';

export const MISSING_TRUSTED_CERTIFICATE_FIELD_NORMAL = '-';
export const MISSING_TRUSTED_CERTIFICATE_FIELD_CLICKABLE = '<empty>';

export const formatTrustedCertificateValue = (value?: string | null, clickable?: boolean): string => {
    if (value == null || value.trim() === '') {
        return clickable ? MISSING_TRUSTED_CERTIFICATE_FIELD_CLICKABLE : MISSING_TRUSTED_CERTIFICATE_FIELD_NORMAL;
    }
    return value;
};

const DAY_MS = 24 * 60 * 60 * 1000;

type Expiry = { expired: true } | { expired: false; daysLeft: number };

// Core decides what counts as expiring, so the UI holds no threshold. The date alone decides expiry, because Core also marks an
// expired certificate as expiring.
const expiryOf = (notAfter: Date | undefined, expiring: boolean, now: Date): Expiry | undefined => {
    if (!notAfter) return undefined;
    const left = notAfter.getTime() - now.getTime();
    if (left <= 0) return { expired: true };
    if (!expiring) return undefined;
    return { expired: false, daysLeft: Math.ceil(left / DAY_MS) };
};

const inDays = (days: number) => `in ${days} day${days === 1 ? '' : 's'}`;

/** The expiry warning of a trusted certificate, written to follow its expiry date. */
export const expiryWarning = (notAfter: Date | undefined, expiring: boolean, now: Date = new Date()): string | undefined => {
    const expiry = expiryOf(notAfter, expiring, now);
    if (!expiry) return undefined;
    return expiry.expired ? 'expired' : `expires ${inDays(expiry.daysLeft)}`;
};

/** The expiry badge of a trusted certificate, for its Status column. */
export const expiryBadge = (
    notAfter: Date | undefined,
    expiring: boolean,
    now: Date = new Date(),
): { color: Extract<BadgeColor, 'danger' | 'warning'>; label: string } | undefined => {
    const expiry = expiryOf(notAfter, expiring, now);
    if (!expiry) return undefined;
    return expiry.expired ? { color: 'danger', label: 'Expired' } : { color: 'warning', label: `Expires ${inDays(expiry.daysLeft)}` };
};
