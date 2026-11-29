import { useMemo } from 'react';

import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import Widget from 'components/Widget';
import type { PlatformBundleCertificateDto } from 'types/openapi';
import { dateFormatter } from 'utils/dateUtil';
import { expiryWarning } from 'utils/trusted-certificate';

type Props = {
    certificates: PlatformBundleCertificateDto[];
};

const headers: TableHeader[] = [
    { id: 'subject', content: 'Subject DN', sortable: true, sort: 'asc' },
    { id: 'issuer', content: 'Issuer DN', sortable: true },
    { id: 'notAfter', content: 'Expires', sortable: true },
];

export default function DeploymentBundleWidget({ certificates }: Readonly<Props>) {
    const data: TableDataRow[] = useMemo(
        () =>
            certificates.map((certificate) => {
                const warning = expiryWarning(new Date(certificate.notAfter), certificate.expiring);
                return {
                    id: certificate.fingerprint,
                    columns: [
                        certificate.subject,
                        certificate.issuer,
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
