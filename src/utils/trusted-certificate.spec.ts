import { describe, expect, test } from 'vitest';
import {
    expiryBadge,
    expiryWarning,
    formatTrustedCertificateValue,
    MISSING_TRUSTED_CERTIFICATE_FIELD_CLICKABLE,
    MISSING_TRUSTED_CERTIFICATE_FIELD_NORMAL,
} from './trusted-certificate';

describe('trusted-certificate helpers', () => {
    describe('formatTrustedCertificateValue', () => {
        test('returns the placeholder for missing values', () => {
            expect(formatTrustedCertificateValue()).toBe(MISSING_TRUSTED_CERTIFICATE_FIELD_NORMAL);
            expect(formatTrustedCertificateValue(null)).toBe(MISSING_TRUSTED_CERTIFICATE_FIELD_NORMAL);
            expect(formatTrustedCertificateValue('')).toBe(MISSING_TRUSTED_CERTIFICATE_FIELD_NORMAL);
            expect(formatTrustedCertificateValue('   ')).toBe(MISSING_TRUSTED_CERTIFICATE_FIELD_NORMAL);
        });

        test('returns the placeholder for missing values (clickable)', () => {
            expect(formatTrustedCertificateValue(undefined, true)).toBe(MISSING_TRUSTED_CERTIFICATE_FIELD_CLICKABLE);
            expect(formatTrustedCertificateValue(null, true)).toBe(MISSING_TRUSTED_CERTIFICATE_FIELD_CLICKABLE);
            expect(formatTrustedCertificateValue('', true)).toBe(MISSING_TRUSTED_CERTIFICATE_FIELD_CLICKABLE);
            expect(formatTrustedCertificateValue('   ', true)).toBe(MISSING_TRUSTED_CERTIFICATE_FIELD_CLICKABLE);
        });

        test('returns the original value when present', () => {
            expect(formatTrustedCertificateValue('CN=example')).toBe('CN=example');
        });
    });

    describe('expiryWarning', () => {
        const now = new Date('2026-11-28T12:00:00Z');

        test('warns of nothing when Core does not mark the certificate as expiring', () => {
            expect(expiryWarning(new Date('2026-12-17T12:00:00Z'), false, now)).toBeUndefined();
        });

        test('counts the days left when Core marks the certificate as expiring', () => {
            expect(expiryWarning(new Date('2026-12-17T12:00:00Z'), true, now)).toBe('expires in 19 days');
        });

        test('says expired once the expiry has passed, whatever Core marks', () => {
            expect(expiryWarning(new Date('2026-11-27T12:00:00Z'), true, now)).toBe('expired');
            expect(expiryWarning(new Date('2026-11-27T12:00:00Z'), false, now)).toBe('expired');
        });

        test('warns of nothing without an expiry', () => {
            expect(expiryWarning(undefined, true, now)).toBeUndefined();
        });
    });

    describe('expiryBadge', () => {
        const now = new Date('2026-11-28T12:00:00Z');

        test('marks a passed expiry as expired, whatever Core marks', () => {
            const expired = { color: 'danger', label: 'Expired' };
            expect(expiryBadge(new Date('2026-11-27T12:00:00Z'), true, now)).toEqual(expired);
            expect(expiryBadge(new Date('2026-11-27T12:00:00Z'), false, now)).toEqual(expired);
        });

        test('counts the days left when Core marks the certificate as expiring', () => {
            expect(expiryBadge(new Date('2026-12-17T12:00:00Z'), true, now)).toEqual({ color: 'warning', label: 'Expires in 19 days' });
            expect(expiryBadge(new Date('2026-11-29T00:00:00Z'), true, now)).toEqual({ color: 'warning', label: 'Expires in 1 day' });
        });

        test('marks nothing when Core does not mark the certificate as expiring, or without an expiry', () => {
            expect(expiryBadge(new Date('2026-12-17T12:00:00Z'), false, now)).toBeUndefined();
            expect(expiryBadge(undefined, true, now)).toBeUndefined();
        });
    });
});
