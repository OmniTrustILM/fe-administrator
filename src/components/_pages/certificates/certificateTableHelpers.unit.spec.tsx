import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';

import { setupReactActEnvironment } from '../test-utils/reactActEnvironment';
import { AutoRenewalMode, CertificateState, CertificateType, CertificateValidationStatus, RenewalWindowSource } from 'types/openapi';
import type { EnumItemModel } from 'types/enums';
import type { CertificateDetailResponseModel } from 'types/certificate';
import { dateFormatter } from 'utils/dateUtil';

setupReactActEnvironment();

vi.mock('./CertificateStatus', () => ({
    default: ({ status }: { status: string }) => <span data-testid="certificate-status">{status}</span>,
}));

vi.mock('./PendingActionButtons', () => ({
    default: () => <span>pending-actions</span>,
}));

vi.mock('components/EnumDescription', () => ({
    EnumValueDescription: () => <span>enum-description</span>,
    EnumColumnDescription: () => <span>enum-column-description</span>,
}));

vi.mock('react-router', () => ({
    Link: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
}));

const { buildCertificateDetailBaseRows } = await import('./certificateTableHelpers');

function buildRows(state: CertificateState, resultStatus?: CertificateValidationStatus) {
    return buildCertificateDetailBaseRows(
        {
            uuid: 'cert-1',
            displayName: 'cert.example.com',
            commonName: 'cert.example.com',
            subjectDn: 'CN=cert',
            state,
        } as CertificateDetailResponseModel,
        resultStatus ? { resultStatus } : undefined,
        false,
        { certificateKeyUsage: {}, qcType: {} },
        (d: Date) => d.toISOString(),
        (_enumMap, key: string) => key,
        { onAction: () => undefined },
    );
}

describe('buildCertificateDetailBaseRows - validation status', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => {
            root.unmount();
        });
        container.remove();
    });

    async function renderValidationStatusValue(state: CertificateState, resultStatus?: CertificateValidationStatus) {
        const row = buildRows(state, resultStatus).find((r) => r.id === 'validationStatus');
        await act(async () => {
            root.render(<>{row?.columns[1]}</>);
        });
    }

    it('explains that validation waits for issuance while the certificate is only requested', async () => {
        await renderValidationStatusValue(CertificateState.Requested);

        expect(container.textContent).toContain('Validation will run once the certificate is issued.');
        expect(container.querySelector('[data-testid="certificate-status"]')?.textContent).toBe(CertificateValidationStatus.NotChecked);
    });

    it('does not explain issuance for an issued certificate that has simply not been validated', async () => {
        await renderValidationStatusValue(CertificateState.Issued);

        expect(container.textContent).not.toContain('Validation will run once the certificate is issued.');
        expect(container.querySelector('[data-testid="certificate-status"]')?.textContent).toBe(CertificateValidationStatus.NotChecked);
    });

    it('shows the validation result status when one is available', async () => {
        await renderValidationStatusValue(CertificateState.Issued, CertificateValidationStatus.Valid);

        expect(container.querySelector('[data-testid="certificate-status"]')?.textContent).toBe(CertificateValidationStatus.Valid);
    });
});

describe('buildCertificateCellRegistry', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => {
            root.unmount();
        });
        container.remove();
    });

    const opts = {
        isLinkDisabled: true,
        selectCertsOnly: false,
        dateFormatter: (d: Date) => d.toISOString(),
        certificateTypeEnum: {},
        getEnumLabel: (_enumMap: unknown, key: string) => key,
        onPendingAction: () => undefined,
    };

    it('registers every catalogued certificate property field whose value the list DTO carries', async () => {
        const { buildCertificateCellRegistry } = await import('./certificateTableHelpers');

        expect(Object.keys(buildCertificateCellRegistry(opts)).sort()).toEqual(
            [
                'property:ALT_KEY_SIZE',
                'property:ALT_PUBLIC_KEY_ALGORITHM',
                'property:ALT_SIGNATURE_ALGORITHM',
                'property:ARCHIVED',
                'property:CERTIFICATE_STATE',
                'property:CERTIFICATE_TYPE',
                'property:CERTIFICATE_VALIDATION_STATUS',
                'property:COMMON_NAME',
                'property:COMPLIANCE_STATUS',
                'property:FINGERPRINT',
                'property:GROUP_NAME',
                'property:HYBRID_CERTIFICATE',
                'property:ISSUERDN',
                'property:ISSUER_COMMON_NAME',
                'property:ISSUER_SERIAL_NUMBER',
                'property:KEY_SIZE',
                'property:NOT_AFTER',
                'property:NOT_BEFORE',
                'property:OWNER',
                'property:PRIVATE_KEY',
                'property:PUBLIC_KEY_ALGORITHM',
                'property:RA_PROFILE_NAME',
                'property:RENEWAL_WINDOW_START',
                'property:SERIAL_NUMBER',
                'property:SIGNATURE_ALGORITHM',
                'property:SUBJECTDN',
                'property:TRUSTED_CA',
            ].sort(),
        );
    });

    describe('validity of a CVC', () => {
        const cvc = { certificateType: CertificateType.Cvc, notBefore: '2025-03-01T00:00:00Z', notAfter: '2028-03-01T00:00:00Z' };
        const x509 = { certificateType: CertificateType.X509, notBefore: '2025-03-01T00:00:00Z', notAfter: '2028-03-01T00:00:00Z' };

        async function renderedCell(
            identifier: 'NOT_BEFORE' | 'NOT_AFTER',
            certificate: object,
            formatDate: (d: Date) => string = opts.dateFormatter,
        ) {
            const { buildCertificateCellRegistry } = await import('./certificateTableHelpers');
            const cell = buildCertificateCellRegistry({ ...opts, dateFormatter: formatDate })[`property:${identifier}`];
            await act(async () => {
                root.render(<>{cell(certificate as any)}</>);
            });
            return container.textContent;
        }

        const originalTimeZone = process.env.TZ;

        afterEach(() => {
            if (originalTimeZone === undefined) delete process.env.TZ;
            else process.env.TZ = originalTimeZone;
        });

        it.each(['Europe/Prague', 'America/Los_Angeles'])(
            'shows the effective and expiration dates of a CVC without time, in %s',
            async (timeZone) => {
                process.env.TZ = timeZone;

                expect(await renderedCell('NOT_BEFORE', cvc)).toBe('2025-03-01');
                expect(await renderedCell('NOT_AFTER', cvc)).toBe('2028-02-29');
            },
        );

        it.each([
            ['Europe/Prague', '2025-03-01 01:00:00', '2028-03-01 01:00:00'],
            ['America/Los_Angeles', '2025-02-28 16:00:00', '2028-02-29 16:00:00'],
        ])('keeps the local timestamps of an X.509 certificate, in %s', async (timeZone, notBefore, notAfter) => {
            process.env.TZ = timeZone;

            expect(await renderedCell('NOT_BEFORE', x509, dateFormatter)).toBe(notBefore);
            expect(await renderedCell('NOT_AFTER', x509, dateFormatter)).toBe(notAfter);
        });
    });

    it('renders the renewal window start as a date, and nothing without one', async () => {
        const { buildCertificateCellRegistry } = await import('./certificateTableHelpers');
        const render = buildCertificateCellRegistry(opts)['property:RENEWAL_WINDOW_START'];

        await act(async () => {
            root.render(<>{render({ renewalWindowStart: '2026-05-01T00:00:00.000Z' } as any)}</>);
        });
        expect(container.textContent).toBe('2026-05-01T00:00:00.000Z');

        expect(render({} as any)).toBeNull();
    });

    it.each([
        'CERT_LOCATION_NAME',
        'KEY_USAGE',
        'SUBJECT_TYPE',
        'SUBJECT_ALTERNATIVE_NAMES',
        'OCSP_VALIDATION',
        'CRL_VALIDATION',
        'SIGNATURE_VALIDATION',
        'CERTIFICATE_PROTOCOL',
        'SUCCEEDING_CERTIFICATES',
        'PRECEDING_CERTIFICATES',
        'ACME_PROFILE',
        'SCEP_PROFILE',
        'CMP_PROFILE',
        'ACME_ACCOUNT',
    ])('registers no renderer for %s, whose value the list DTO does not carry', async (identifier) => {
        const { buildCertificateCellRegistry } = await import('./certificateTableHelpers');

        expect(buildCertificateCellRegistry(opts)[`property:${identifier}`]).toBeUndefined();
    });

    it('covers every column of the platform default set', async () => {
        const { buildCertificateCellRegistry, CERTIFICATE_COLUMNS } = await import('./certificateTableHelpers');
        const registry = buildCertificateCellRegistry(opts);

        for (const column of CERTIFICATE_COLUMNS) {
            expect(registry[`${column.fieldSource}:${column.fieldIdentifier}`], column.fieldIdentifier).toBeDefined();
        }
    });
});

describe('buildCertificateDetailBaseRows - renewal rows', () => {
    const renewalIds = ['renewalWindow', 'renewalWindowSource', 'renewalExplanation', 'renewalWindowUpdatedAt', 'renewalDue'];
    const baseCertificate = { uuid: 'cert-1', displayName: 'cert.example.com', commonName: 'cert.example.com', subjectDn: 'CN=cert' };
    const renewalInfo = {
        windowStart: '2026-05-01T00:00:00.000Z',
        windowEnd: '2026-05-10T00:00:00.000Z',
        explanationUrl: 'https://ca.example.com/why',
        source: RenewalWindowSource.Authority,
        updatedAt: '2026-04-01T00:00:00.000Z',
        due: true,
    };
    const sourceEnum: Record<string, EnumItemModel> = { authority: { label: 'Authority' } as EnumItemModel };

    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => {
            root.unmount();
        });
        container.remove();
    });

    function buildRows(certificate: object) {
        return buildCertificateDetailBaseRows(
            certificate as CertificateDetailResponseModel,
            undefined,
            false,
            { certificateKeyUsage: {}, qcType: {}, renewalWindowSource: sourceEnum },
            (d: Date) => d.toISOString(),
            (enumMap, key: string) => enumMap?.[key]?.label ?? key,
            { onAction: () => undefined },
        );
    }

    async function renderValue(rows: ReturnType<typeof buildRows>, id: string) {
        await act(async () => {
            root.render(<>{rows.find((r) => r.id === id)?.columns[1]}</>);
        });
    }

    it('adds no renewal rows without renewalInfo', () => {
        const rowIds = buildRows(baseCertificate).map((r) => r.id);

        for (const id of renewalIds) expect(rowIds).not.toContain(id);
    });

    it('adds the renewal rows right after Expires At when renewalInfo is present', async () => {
        const rows = buildRows({ ...baseCertificate, renewalInfo });
        const rowIds = rows.map((r) => r.id);
        const expiresAt = rowIds.indexOf('expiresAt');

        expect(rowIds.slice(expiresAt + 1, expiresAt + 1 + renewalIds.length)).toEqual(renewalIds);

        await renderValue(rows, 'renewalWindow');
        expect(container.textContent).toBe('2026-05-01T00:00:00.000Z - 2026-05-10T00:00:00.000Z');
        await renderValue(rows, 'renewalWindowSource');
        expect(container.textContent).toBe('Authority');
        await renderValue(rows, 'renewalExplanation');
        expect(container.querySelector('a')?.getAttribute('href')).toBe('https://ca.example.com/why');
        await renderValue(rows, 'renewalDue');
        expect(container.textContent).toBe('Renewal due');
    });

    it('shows no badge and no explanation when the window is not due and has no explanation url', async () => {
        const rows = buildRows({ ...baseCertificate, renewalInfo: { ...renewalInfo, due: false, explanationUrl: undefined } });

        await renderValue(rows, 'renewalDue');
        expect(container.textContent).toBe('');
        expect(rows.find((r) => r.id === 'renewalExplanation')?.columns[1]).toBe('');
    });

    it.each(['javascript:alert(1)', 'not a url'])('shows the explanation %s as plain text, not as a link', async (explanationUrl) => {
        const rows = buildRows({ ...baseCertificate, renewalInfo: { ...renewalInfo, explanationUrl } });

        await renderValue(rows, 'renewalExplanation');
        expect(container.querySelector('a')).toBeNull();
        expect(container.textContent).toBe(explanationUrl);
    });

    it('adds no automatic renewal row when renewalInfo carries no automatic renewal', () => {
        const rowIds = buildRows({ ...baseCertificate, renewalInfo }).map((r) => r.id);

        expect(rowIds).not.toContain('autoRenewal');
    });

    it.each([
        [AutoRenewalMode.Location, 'Per location'],
        [AutoRenewalMode.IlmKey, 'With the key held by ILM'],
    ])('shows the %s automatic renewal mode as "%s"', async (mode, label) => {
        const rows = buildRows({ ...baseCertificate, renewalInfo: { ...renewalInfo, autoRenewal: { mode } } });
        const rowIds = rows.map((r) => r.id);

        expect(rowIds.indexOf('autoRenewal')).toBe(rowIds.indexOf('renewalDue') + 1);
        expect(rows.find((r) => r.id === 'autoRenewal')?.columns[0]).toBe('Automatic Renewal');
        await renderValue(rows, 'autoRenewal');
        expect(container.textContent).toBe(label);
    });

    it('shows the blocked reason when automatic renewal is not possible', async () => {
        const autoRenewal = { mode: AutoRenewalMode.None, blockedReason: 'No location generates the key and ILM does not hold it' };
        const rows = buildRows({ ...baseCertificate, renewalInfo: { ...renewalInfo, autoRenewal } });

        await renderValue(rows, 'autoRenewal');
        expect(container.textContent).toBe(autoRenewal.blockedReason);
    });

    it('shows the raw mode when the backend sends an unknown automatic renewal mode', async () => {
        const rows = buildRows({
            ...baseCertificate,
            renewalInfo: { ...renewalInfo, autoRenewal: { mode: 'FUTURE_MODE' as AutoRenewalMode } },
        });

        await renderValue(rows, 'autoRenewal');
        expect(container.textContent).toBe('FUTURE_MODE');
    });

    it('falls back to the mode label when automatic renewal is not possible and no reason is given', async () => {
        const rows = buildRows({ ...baseCertificate, renewalInfo: { ...renewalInfo, autoRenewal: { mode: AutoRenewalMode.None } } });

        await renderValue(rows, 'autoRenewal');
        expect(container.textContent).toBe('Not possible');
    });
});

describe('buildCertificateDetailBaseRows - certificate type', () => {
    const x509Only = ['issuerDN', 'keyUsage', 'extendedKeyUsage', 'subjectType'];
    const sharedOptional = ['commonName', 'subjectDN', 'publicKeyAlgorithm', 'keySize'];

    function rowIdsOf(certificate: Partial<CertificateDetailResponseModel>) {
        return buildCertificateDetailBaseRows(
            { uuid: 'cert-1', displayName: 'cert-1', state: CertificateState.Issued, ...certificate } as CertificateDetailResponseModel,
            undefined,
            false,
            { certificateKeyUsage: {}, qcType: {}, renewalWindowSource: {} },
            (d: Date) => d.toISOString(),
            (_enumMap, key: string) => key,
            { onAction: () => undefined },
        ).map((row) => row.id);
    }

    it('shows every X.509 row for an X.509 certificate, also the ones without a value', () => {
        const ids = rowIdsOf({ certificateType: CertificateType.X509 });

        expect(ids).toEqual(expect.arrayContaining([...x509Only, ...sharedOptional]));
    });

    it('shows the qualified certificate statements of an X.509 certificate', () => {
        const withStatements = rowIdsOf({ certificateType: CertificateType.X509, qcStatements: { qcCompliance: true } });
        const withoutStatements = rowIdsOf({ certificateType: CertificateType.X509 });

        expect(withStatements.length).toBeGreaterThan(withoutStatements.length);
    });

    it.each([
        ['another known type', CertificateType.Ssh],
        ['a type this version does not know', 'FUTURE' as CertificateType],
    ])('shows no X.509 row for %s', (_name, certificateType) => {
        const ids = rowIdsOf({
            certificateType,
            keyUsage: [],
            extendedKeyUsage: ['1.3.6.1.5.5.7.3.1'],
            issuerDn: 'CN=Issuer',
            qcStatements: { qcCompliance: true },
        });

        for (const id of x509Only) {
            expect(ids).not.toContain(id);
        }
        expect(ids).toEqual(rowIdsOf({ certificateType }));
    });

    it('shows the alternative key rows of a hybrid certificate only for X.509', () => {
        const alternative = ['altKey', 'altKeySize'];

        const x509 = rowIdsOf({ certificateType: CertificateType.X509, hybridCertificate: true });
        const future = rowIdsOf({ certificateType: 'FUTURE' as CertificateType, hybridCertificate: true });

        expect(x509).toEqual(expect.arrayContaining(alternative));
        expect(future.filter((id) => id.startsWith('alt'))).toEqual([]);
    });

    it('shows a shared property of another type only when the certificate has it', () => {
        const without = rowIdsOf({ certificateType: CertificateType.Ssh });
        const withValues = rowIdsOf({
            certificateType: CertificateType.Ssh,
            commonName: 'host.example',
            subjectDn: 'CN=host.example',
            publicKeyAlgorithm: 'Ed25519',
            keySize: 256,
        });

        for (const id of sharedOptional) {
            expect(without).not.toContain(id);
            expect(withValues).toContain(id);
        }
        expect(without).toEqual(expect.arrayContaining(['serialNumber', 'certState', 'fingerprint', 'archivationStatus']));
    });

    describe('a CVC', () => {
        const INSPECTION_SYSTEM_OID = '0.4.0.127.0.7.3.1.2.1';
        const cvc: Partial<CertificateDetailResponseModel> = {
            certificateType: CertificateType.Cvc,
            holderReference: 'SEILMTERM00001',
            authorityReference: 'SEILMDV00001',
            role: 'terminal' as CertificateDetailResponseModel['role'],
            terminalType: INSPECTION_SYSTEM_OID,
            terminalTypeName: 'Inspection system (Core label)',
            accessRights: '03',
            accessRightNames: ['Read DG3 (fingerprint)', 'Read DG4 (iris)'],
            effectiveDate: '2026-10-30',
            expirationDate: '2027-01-28',
        };

        function rowsOf(certificate: Partial<CertificateDetailResponseModel>) {
            return buildCertificateDetailBaseRows(
                {
                    uuid: 'cert-1',
                    displayName: 'SEILMTERM00001',
                    state: CertificateState.Issued,
                    ...certificate,
                } as CertificateDetailResponseModel,
                undefined,
                false,
                { certificateKeyUsage: {}, qcType: {}, renewalWindowSource: {} },
                (d: Date) => d.toISOString(),
                (_enumMap, key: string) => key,
                { onAction: () => undefined },
            );
        }

        const idsOf = (certificate: Partial<CertificateDetailResponseModel>) => rowsOf(certificate).map((row) => row.id);

        it('shows its holder and authority reference, role, terminal type, access rights and dates', () => {
            const ids = idsOf(cvc);

            expect(ids).toEqual(
                expect.arrayContaining([
                    'holderReference',
                    'authorityReference',
                    'cvcRole',
                    'terminalType',
                    'accessRights',
                    'effectiveDate',
                    'expirationDate',
                ]),
            );
        });

        it('shows none of the X.509 rows or the instants of the validity', () => {
            const ids = idsOf({
                ...cvc,
                notBefore: '2026-10-30T00:00:00Z',
                notAfter: '2027-01-29T00:00:00Z',
                issuerCommonName: 'SEILMDV00001',
            });

            expect(ids).not.toEqual(expect.arrayContaining(['validFrom']));
            expect(ids).not.toContain('expiresAt');
            expect(ids).not.toContain('serialNumber');
            expect(ids).not.toContain('issuerCommonName');
            expect(ids).not.toContain('issuerDN');
            expect(ids).not.toContain('subjectDN');
        });

        it('leaves out a CVC row whose value the detail does not have', () => {
            const ids = idsOf({ certificateType: CertificateType.Cvc, holderReference: 'SEILMTERM00001' });

            expect(ids).toContain('holderReference');
            expect(ids).not.toContain('authorityReference');
            expect(ids).not.toContain('terminalType');
        });

        it('leaves out the date rows of a CVC whose detail has no dates', () => {
            const ids = idsOf({ certificateType: CertificateType.Cvc, holderReference: 'SEILMTERM00001' });

            expect(ids).not.toContain('effectiveDate');
            expect(ids).not.toContain('expirationDate');
        });

        it('shows the role by its label', () => {
            const role = rowsOf(cvc).find((row) => row.id === 'cvcRole');

            expect(role?.columns[1]).toBe('Terminal');
        });

        it('shows the terminal type by its name', () => {
            const terminalType = rowsOf(cvc).find((row) => row.id === 'terminalType');

            expect(terminalType?.columns[1]).toBe('Inspection system (Core label)');
        });

        it('shows a terminal type it has no name for by its object identifier', () => {
            const unknownOid = '0.4.0.127.0.7.3.1.2.9';

            const terminalType = rowsOf({ ...cvc, terminalType: unknownOid, terminalTypeName: undefined }).find(
                (row) => row.id === 'terminalType',
            );

            expect(terminalType?.columns[1]).toBe(unknownOid);
        });

        it('shows the holder reference and authority reference as they are', () => {
            const columnOf = (id: string) => rowsOf(cvc).find((row) => row.id === id)?.columns[1];

            expect(columnOf('holderReference')).toBe('SEILMTERM00001');
            expect(columnOf('authorityReference')).toBe('SEILMDV00001');
        });

        it('shows the access rights by the names of the rights they grant', () => {
            const accessRights = rowsOf(cvc).find((row) => row.id === 'accessRights');

            const cell = accessRights?.columns[1] as React.ReactElement<{ className: string; children: string }>;
            expect(cell.props.children).toBe('Read DG3 (fingerprint), Read DG4 (iris)');
            expect(cell.props.className).toBe('whitespace-normal break-words');
        });

        it('shows the access rights as they are, when no names come with them', () => {
            const withoutNames = { ...cvc, accessRightNames: undefined };

            const accessRights = rowsOf(withoutNames).find((row) => row.id === 'accessRights');

            expect(accessRights?.columns[1]).toBe('03');
        });

        it('shows the access rights as they are, when no right they hold has a name', () => {
            const noNamedRight = { ...cvc, accessRights: '30', accessRightNames: [] };

            const accessRights = rowsOf(noNamedRight).find((row) => row.id === 'accessRights');

            expect(accessRights?.columns[1]).toBe('30');
        });

        it('says the signature algorithm is unknown because the issuer was not found, when the issued CVC has none and no issuer is linked', () => {
            const signature = rowsOf({
                ...cvc,
                certificateContent: 'MIIB',
                signatureAlgorithm: undefined,
                issuerCertificateUuid: undefined,
            }).find((row) => row.id === 'signatureAlgorithm')?.columns[1] as React.ReactElement<{ children: string }>;

            expect(signature.props.children).toContain('issuer of this certificate has not been found in the inventory');
        });

        it('adds no note to a CVC that has not been issued, as it has no content yet', () => {
            const signature = rowsOf({
                ...cvc,
                certificateContent: undefined,
                signatureAlgorithm: undefined,
                issuerCertificateUuid: undefined,
            }).find((row) => row.id === 'signatureAlgorithm')?.columns[1];

            expect(signature).toBeUndefined();
        });

        it('shows the signature algorithm of a CVC as it is, with or without an issuer', () => {
            const columnOf = (issuerCertificateUuid: string | undefined) =>
                rowsOf({ ...cvc, certificateContent: 'MIIB', signatureAlgorithm: 'ECDSA-SHA256', issuerCertificateUuid }).find(
                    (row) => row.id === 'signatureAlgorithm',
                )?.columns[1];

            expect(columnOf(undefined)).toBe('ECDSA-SHA256');
            expect(columnOf('issuer-uuid')).toBe('ECDSA-SHA256');
        });

        it('adds no note when the issuer is linked but the CVC has no signature algorithm', () => {
            const signature = rowsOf({
                ...cvc,
                certificateContent: 'MIIB',
                signatureAlgorithm: undefined,
                issuerCertificateUuid: 'issuer-uuid',
            }).find((row) => row.id === 'signatureAlgorithm')?.columns[1];

            expect(signature).toBeUndefined();
        });

        it.each([
            ['an X.509 certificate', CertificateType.X509],
            ['an SSH certificate', CertificateType.Ssh],
        ])('adds no note to the signature algorithm of %s without an algorithm or an issuer', (_name, certificateType) => {
            const signature = rowsOf({
                certificateType,
                certificateContent: 'MIIB',
                signatureAlgorithm: undefined,
                issuerCertificateUuid: undefined,
            }).find((row) => row.id === 'signatureAlgorithm')?.columns[1];

            expect(signature).toBeUndefined();
        });

        it('links the authority reference to the issuer in the inventory, and shows it as plain text without one', () => {
            const linked = rowsOf({ ...cvc, issuerCertificateUuid: 'issuer-uuid' }).find((row) => row.id === 'authorityReference')
                ?.columns[1] as React.ReactElement<{ to: string; children: string }>;

            expect(linked.props.to).toBe('../certificates/detail/issuer-uuid');
            expect(linked.props.children).toBe('SEILMDV00001');
            expect(rowsOf({ ...cvc, issuerCertificateUuid: undefined }).find((row) => row.id === 'authorityReference')?.columns[1]).toBe(
                'SEILMDV00001',
            );
        });

        it.each(['UTC', 'Pacific/Kiritimati', 'America/Los_Angeles'])(
            'shows the effective and expiration date as the dates they name in %s',
            (timeZone) => {
                const original = process.env.TZ;
                process.env.TZ = timeZone;
                try {
                    const textOf = (id: string) => {
                        const value = rowsOf(cvc).find((row) => row.id === id)?.columns[1] as React.ReactElement<{
                            children: string;
                        }>;
                        return value.props.children;
                    };

                    expect(textOf('effectiveDate')).toBe('2026-10-30');
                    expect(textOf('expirationDate')).toBe('2027-01-28');
                } finally {
                    if (original === undefined) {
                        delete process.env.TZ;
                    } else {
                        process.env.TZ = original;
                    }
                }
            },
        );

        it('keeps the X.509 rows of an X.509 certificate', () => {
            const ids = idsOf({ certificateType: CertificateType.X509, serialNumber: '01' });

            expect(ids).toEqual(expect.arrayContaining(['serialNumber', 'validFrom', 'expiresAt']));
            expect(ids).not.toContain('holderReference');
        });
    });
});
