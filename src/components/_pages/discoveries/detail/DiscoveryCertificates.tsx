import type { TableDataRow, TableHeader } from 'components/CustomTable';

import Widget from 'components/Widget';
import Dialog from 'components/Dialog';

import { actions, selectors } from 'ducks/discoveries';
import { selectors as enumSelectors, getEnumLabel } from 'ducks/enums';
import { useCallback, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useLocation, useSearchParams } from 'react-router';
import Badge from 'components/Badge';
import Button from 'components/Button';

import { CertificateType, PlatformEnum } from 'types/openapi';
import type { TriggerHistorySummaryModel } from 'types/rules';
import { dateFormatter } from 'utils/dateUtil';
import PagedCustomTable from '../../../CustomTable/PagedCustomTable';
import TabLayout from '../../../Layout/TabLayout';
import TriggerHistorySummaryViewer from './TriggerHistorySummaryViewer';
import { Info } from 'lucide-react';

type Props = Readonly<{
    id: string;
    triggerHistorySummary?: TriggerHistorySummaryModel;
}>;

const TAB_URL_PARAM = 'discoveredCerts';

const TABS: ReadonlyArray<{ tabKey: string; title: string; newlyDiscovered?: boolean }> = [
    { tabKey: 'all', title: 'All', newlyDiscovered: undefined },
    { tabKey: 'new', title: 'New', newlyDiscovered: true },
    { tabKey: 'existing', title: 'Existing', newlyDiscovered: false },
];

function cvcValidityDate(timestamp: string, daysToSubtract = 0): string {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '';

    date.setUTCDate(date.getUTCDate() - daysToSubtract);
    return date.toISOString().slice(0, 10);
}

export default function DiscoveryCertificates({ id, triggerHistorySummary }: Props) {
    const dispatch = useDispatch();

    const discoveryCertificates = useSelector(selectors.discoveryCertificates);
    const isFetchingDiscoveryCertificates = useSelector(selectors.isFetchingDiscoveryCertificates);
    const certificateTypeEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.CertificateType));

    const { pathname } = useLocation();
    const [searchParams] = useSearchParams();
    const activeTab = TABS.find((tab) => tab.tabKey === searchParams.get(TAB_URL_PARAM)) ?? TABS[0];
    const newlyDiscovered = activeTab.newlyDiscovered;

    const [showMessage, setShowMessage] = useState<boolean>(false);
    const [message, setMessage] = useState<string>();

    const onReloadData = useCallback(
        (pageSize: number, pageNumber: number) => {
            dispatch(
                actions.getDiscoveryCertificates({
                    uuid: id,
                    itemsPerPage: pageSize,
                    pageNumber: pageNumber,
                    newlyDiscovered: newlyDiscovered,
                }),
            );
        },
        [dispatch, id, newlyDiscovered],
    );

    const discoveryCertificatesHeaders: TableHeader[] = useMemo(() => {
        const discoveryHeaders = [
            { id: 'commonName', content: 'Name' },
            { id: 'certificateType', content: 'Type' },
            { id: 'serialNumber', content: 'Identifier' },
            { id: 'issuerCommonName', content: 'Issuer' },
            { id: 'notBefore', content: 'Valid from' },
            { id: 'notAfter', content: 'Valid until' },
            { id: 'fingerprint', content: 'Fingerprint' },
        ];

        if (newlyDiscovered === true) {
            discoveryHeaders.push(
                {
                    id: 'triggers',
                    content: 'Triggers',
                },
                {
                    id: 'errorInfo',
                    content: '',
                },
            );
        }

        return discoveryHeaders;
    }, [newlyDiscovered]);

    const discoveryCertificatesData: TableDataRow[] = useMemo(
        () =>
            discoveryCertificates?.certificates.map((r) => {
                const { certificateType = CertificateType.X509 } = r;
                const isCvc = certificateType === CertificateType.Cvc;
                const identity = isCvc ? r.serialNumber : r.commonName;
                const inventoryLink = r.inventoryUuid ? (
                    <Link key="identity" to={`../../certificates/detail/${r.inventoryUuid}`}>
                        {identity}
                    </Link>
                ) : (
                    identity
                );

                const certificateColumns = [
                    inventoryLink,
                    <Badge key="certificateType" color={certificateType === CertificateType.X509 ? 'primary' : 'gray'} size="small">
                        {getEnumLabel(certificateTypeEnum, certificateType)}
                    </Badge>,
                    r.serialNumber,
                    r.issuerCommonName,
                    isCvc ? cvcValidityDate(r.notBefore) : dateFormatter(r.notBefore),
                    // Core stores CVC expiry at UTC midnight immediately after the inclusive expiration date.
                    isCvc ? cvcValidityDate(r.notAfter, 1) : dateFormatter(r.notAfter),
                    r.fingerprint,
                ];

                if (newlyDiscovered === true) {
                    const triggerHistoryObjectSummary = triggerHistorySummary?.objects?.find(
                        (summary) => summary.referenceObjectUuid === r.uuid,
                    );
                    certificateColumns.push(
                        triggerHistoryObjectSummary ? (
                            <TriggerHistorySummaryViewer triggerHistoryObjectSummary={triggerHistoryObjectSummary} />
                        ) : (
                            ''
                        ),
                        r.processedError ? (
                            <Button
                                variant="transparent"
                                title="Show error"
                                className="p-1"
                                onClick={() => {
                                    setMessage(r.processedError ?? '');
                                    setShowMessage(true);
                                }}
                            >
                                <Info size={16} />
                            </Button>
                        ) : (
                            ''
                        ),
                    );
                }
                return {
                    id: r.serialNumber + r.fingerprint,
                    columns: certificateColumns,
                };
            }) ?? [],
        [discoveryCertificates, triggerHistorySummary?.objects, newlyDiscovered, certificateTypeEnum],
    );

    const pagedTable = (
        <PagedCustomTable
            // The tab lives in the query string, so the default pathname-only pagination key would be
            // shared by all three tabs and a tab switch would restore the previous tab's page number.
            // A change of this key is also what reloads the table with the new newlyDiscovered value.
            stateKey={`${pathname}:${activeTab.tabKey}`}
            headers={discoveryCertificatesHeaders}
            data={discoveryCertificatesData}
            totalItems={discoveryCertificates?.totalItems}
            onReloadData={onReloadData}
        />
    );

    return (
        <Widget title="Discovered Certificates" titleSize="large" busy={isFetchingDiscoveryCertificates}>
            <TabLayout
                tabUrlParam={TAB_URL_PARAM}
                tabs={TABS.map((tab) => ({ tabKey: tab.tabKey, title: tab.title, content: pagedTable }))}
                onlyActiveTabContent
                noBorder
            />
            <Dialog
                isOpen={showMessage}
                size={'lg'}
                caption="Processing error"
                body={message}
                toggle={() => setShowMessage(false)}
                buttons={[{ color: 'primary', onClick: () => setShowMessage(false), body: 'Close' }]}
            />
        </Widget>
    );
}
