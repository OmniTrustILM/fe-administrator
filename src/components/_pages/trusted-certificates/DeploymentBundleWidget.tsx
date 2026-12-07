import { useMemo } from 'react';
import { Link } from 'react-router';

import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import Widget from 'components/Widget';
import { type PlatformBundleCertificateDto, TrustedCertificatePurpose } from 'types/openapi';
import { dateFormatter } from 'utils/dateUtil';
import { expiryWarning, formatTrustedCertificateValue } from 'utils/trusted-certificate';

import PurposeChips from './PurposeChips';
import SerialNumberCell from './SerialNumberCell';

type Props = {
    certificates: PlatformBundleCertificateDto[];
};

const SUBJECT_MAX_WIDTH = 300;
const ISSUER_MAX_WIDTH = 220;

const headers: TableHeader[] = [
    // Cells do not wrap, so a long DN is cut short with its full value on hover, leaving room for the other columns.
    { id: 'subject', content: 'Subject DN', sortable: true, sort: 'asc', maxWidth: SUBJECT_MAX_WIDTH },
    { id: 'issuer', content: 'Issuer DN', sortable: true, maxWidth: ISSUER_MAX_WIDTH },
    { id: 'serialNumber', content: 'Serial number' },
    { id: 'purposes', content: 'Trusted for' },
    { id: 'notAfter', content: 'Expires', sortable: true },
];

// A Core without this field sends no purposes; a bundle entry is always trusted for the platform.
const purposesOf = (certificate: PlatformBundleCertificateDto) => certificate.purposes ?? [TrustedCertificatePurpose.Platform];

// The cell keeps the subject as its text, which the table sorts by.
function subjectCell(certificate: PlatformBundleCertificateDto) {
    if (!certificate.certificateUuid) {
        return (
            <span key="subject" title={certificate.subject}>
                {formatTrustedCertificateValue(certificate.subject)}
            </span>
        );
    }

    return (
        <Link
            key="subject"
            to={`/certificates/detail/${certificate.certificateUuid}`}
            title={certificate.subject}
            data-testid={`trusted-certificates-bundle-link-${certificate.fingerprint}`}
        >
            {formatTrustedCertificateValue(certificate.subject, true)}
        </Link>
    );
}

export default function DeploymentBundleWidget({ certificates }: Readonly<Props>) {
    const data: TableDataRow[] = useMemo(
        () =>
            certificates.map((certificate) => {
                const warning = expiryWarning(new Date(certificate.notAfter), certificate.expiring);
                return {
                    id: certificate.fingerprint,
                    columns: [
                        subjectCell(certificate),
                        <span
                            key="issuer"
                            title={certificate.issuer}
                            data-testid={`trusted-certificates-bundle-issuer-${certificate.fingerprint}`}
                        >
                            {formatTrustedCertificateValue(certificate.issuer)}
                        </span>,
                        <SerialNumberCell key="serial" id={`bundle-${certificate.fingerprint}`} serialNumber={certificate.serialNumber} />,
                        <PurposeChips key="purposes" purposes={purposesOf(certificate)} />,
                        <span key="expires">
                            {dateFormatter(certificate.notAfter)}
                            {warning && <span className="ml-2 text-warning">{warning}</span>}
                        </span>,
                    ],
                };
            }),
        [certificates],
    );

    return (
        <Widget title="Trusted by the platform (deployment bundle)" titleSize="large" dataTestId="trusted-certificates-bundle">
            <p className="text-sm text-content-subtle mb-3">Read-only. Change the bundle in your Helm values or the Platform resource.</p>
            <CustomTable headers={headers} data={data} hasPagination={false} />
            <p className="text-sm text-content-subtle mt-3">
                Certificates issued under these CAs are also accepted for certificate sign-in.
            </p>
        </Widget>
    );
}
