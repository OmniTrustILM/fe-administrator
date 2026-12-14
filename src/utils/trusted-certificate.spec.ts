import { describe, expect, test } from 'vitest';
import { FilterConditionOperator, FilterFieldSource } from 'types/openapi';
import {
    expiryBadge,
    fingerprintFilter,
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

    describe('fingerprintFilter', () => {
        // Core offers the fingerprint as a text field, and the filter editor writes a text value back as a plain string.
        test('matches one certificate by its fingerprint as a plain string', () => {
            expect(fingerprintFilter('ab12cd')).toEqual([
                {
                    fieldSource: FilterFieldSource.Property,
                    fieldIdentifier: 'TRUSTED_CERTIFICATE_FINGERPRINT',
                    condition: FilterConditionOperator.Equals,
                    value: 'ab12cd',
                },
            ]);
        });
    });
});
