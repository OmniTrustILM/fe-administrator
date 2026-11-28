export const MISSING_TRUSTED_CERTIFICATE_FIELD_NORMAL = '-';
export const MISSING_TRUSTED_CERTIFICATE_FIELD_CLICKABLE = '<empty>';

export const formatTrustedCertificateValue = (value?: string | null, clickable?: boolean): string => {
    if (value == null || value.trim() === '') {
        return clickable ? MISSING_TRUSTED_CERTIFICATE_FIELD_CLICKABLE : MISSING_TRUSTED_CERTIFICATE_FIELD_NORMAL;
    }
    return value;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** The expiry warning of a trusted certificate. Core decides what counts as expiring, so the UI holds no threshold. */
export const expiryWarning = (notAfter: Date | undefined, expiring: boolean, now: Date = new Date()): string | undefined => {
    if (!notAfter) return undefined;
    const left = notAfter.getTime() - now.getTime();
    if (left <= 0) return 'expired';
    if (!expiring) return undefined;
    const days = Math.ceil(left / DAY_MS);
    return `expires in ${days} day${days === 1 ? '' : 's'}`;
};
