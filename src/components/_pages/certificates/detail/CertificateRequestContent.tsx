import { useMemo, useRef } from 'react';
import { useSelector } from 'react-redux';
import { Buffer } from 'buffer';
import CustomTable, { type TableDataRow, type TableHeader } from 'components/CustomTable';
import Widget from 'components/Widget';
import Container from 'components/Container';
import AttributeViewer, { ATTRIBUTE_VIEWER_TYPE } from 'components/Attributes/AttributeViewer';
import ComplianceCheckResultWidget from 'components/_pages/certificates/ComplianceCheckResultWidget/ComplianceCheckResultWidget';
import type { WidgetButtonProps } from 'components/WidgetButtons';
import { LockWidgetNameEnum } from 'types/user-interface';
import { createWidgetDetailHeaders } from 'utils/widget';
import { formatPEM, downloadFile, isX509Certificate } from 'utils/certificate';
import { certificateFileBaseName } from 'utils/download';
import { useCopyToClipboard } from 'utils/common-hooks';
import type { CertificateDetailResponseModel } from 'types/certificate';
import { CertificateType, PlatformEnum, Resource } from 'types/openapi';
import { selectors as enumSelectors, getEnumLabel } from 'ducks/enums';
import Asn1Dialog from '../Asn1Dialog/Asn1Dialog';
import type { AttributeResponseModel } from 'types/attributes';
import { Download } from 'lucide-react';
import Dropdown from 'components/Dropdown';
import { EnumValueDescription } from 'components/EnumDescription';

type Props = Readonly<{
    certificate: CertificateDetailResponseModel | undefined;
    isBusy: boolean;
    getFreshCertificateDetail: () => void;
    setSelectedAttributesInfo: (attributes: AttributeResponseModel[] | null) => void;
}>;

/**
 * The rows of a CVC request that an X.509 request has no counterpart of: the holder and authority reference it asks for and,
 * when it is authenticated, the reference of the key that authenticated it. A row shows only when the request has its value.
 */
function cvcRequestRows(request: NonNullable<CertificateDetailResponseModel['certificateRequest']>): TableDataRow[] {
    const row = (id: string, label: string, value: string | undefined): TableDataRow[] => (value ? [{ id, columns: [label, value] }] : []);
    return [
        ...row('holderReference', 'Holder Reference', request.holderReference),
        ...row('authorityReference', 'Authority Reference', request.authorityReference),
        ...row('authenticatedBy', 'Authenticated By', request.authenticatedBy),
    ];
}

export default function CertificateRequestContent({ certificate, isBusy, getFreshCertificateDetail, setSelectedAttributesInfo }: Props) {
    const copyToClipboard = useCopyToClipboard();
    const csrDropdownTrigger = useRef<HTMLButtonElement>(null);

    const certificateRequestFormatEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.CertificateFormat));
    const certificateTypeEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.CertificateType));

    const detailHeaders: TableHeader[] = useMemo(() => createWidgetDetailHeaders(), []);

    const fileNameToDownload = certificateFileBaseName(certificate);
    const isX509Request = isX509Certificate(certificate?.certificateRequest);
    const requestName = (() => {
        if (isX509Request) return 'CSR';
        return certificate?.certificateRequest?.certificateType === CertificateType.Cvc ? 'CV request' : 'request';
    })();

    const downloadCSRDropDown = useMemo(
        () => (
            <Dropdown
                buttonRef={csrDropdownTrigger}
                title={
                    <>
                        <Download size={16} aria-hidden="true" />
                        <span className="sr-only">Download</span>
                    </>
                }
                items={[
                    ...(isX509Request
                        ? [
                              {
                                  title: 'PEM (.pem)',
                                  onClick: () =>
                                      downloadFile(
                                          formatPEM(certificate?.certificateRequest?.content ?? '', true),
                                          fileNameToDownload + '_CSR' + '.pem',
                                      ),
                              },
                              {
                                  title: (
                                      <div className="flex items-center gap-x-2">
                                          <span>Copy PEM to clipboard</span>
                                      </div>
                                  ),
                                  onClick: () => {
                                      if (!certificate?.certificateRequest?.content) return;
                                      copyToClipboard(
                                          formatPEM(certificate?.certificateRequest?.content ?? '', true),
                                          csrDropdownTrigger.current,
                                          'Failed to copy certificate request content to clipboard',
                                      );
                                  },
                              },
                          ]
                        : []),
                    {
                        title: 'REQ (.req)',
                        onClick: () =>
                            downloadFile(
                                Buffer.from(certificate?.certificateRequest?.content ?? '', 'base64'),
                                fileNameToDownload + '_' + requestName.replace(' ', '_') + '.req',
                            ),
                    },
                ]}
            />
        ),
        [certificate, fileNameToDownload, copyToClipboard, isX509Request, requestName],
    );

    const buttonsCSR: WidgetButtonProps[] = useMemo(
        () => [
            {
                icon: 'download',
                disabled: false,
                tooltip: `Download ${requestName}`,
                custom: downloadCSRDropDown,
                onClick: () => {},
            },
        ],
        [downloadCSRDropDown, requestName],
    );

    const csrPropertiesData: TableDataRow[] = useMemo(() => {
        const shown = (value: unknown) => isX509Request || (value !== undefined && value !== null);
        return certificate?.certificateRequest
            ? ([
                  shown(certificate.certificateRequest.commonName)
                      ? {
                            id: 'commonName',
                            columns: ['Common Name', certificate?.certificateRequest?.commonName ?? ''],
                        }
                      : null,
                  {
                      id: 'certificateType',
                      columns: [
                          'Certificate Type',
                          certificate?.certificateRequest?.certificateType
                              ? getEnumLabel(certificateTypeEnum, certificate?.certificateRequest?.certificateType)
                              : '',
                      ],
                  },
                  {
                      id: 'certificateRequestFormat',
                      columns: [
                          'Certificate Request Format',
                          certificate?.certificateRequest?.certificateRequestFormat ? (
                              <span key="certificateRequestFormat" className="inline-flex items-center gap-1">
                                  {getEnumLabel(certificateRequestFormatEnum, certificate?.certificateRequest?.certificateRequestFormat)}
                                  <EnumValueDescription
                                      platformEnum={PlatformEnum.CertificateRequestFormat}
                                      value={certificate?.certificateRequest?.certificateRequestFormat}
                                  />
                              </span>
                          ) : (
                              ''
                          ),
                      ],
                  },
                  ...cvcRequestRows(certificate.certificateRequest),
                  shown(certificate.certificateRequest.publicKeyAlgorithm)
                      ? {
                            id: 'publicKeyAlgorithm',
                            columns: ['Public Key Algorithm', certificate?.certificateRequest?.publicKeyAlgorithm ?? ''],
                        }
                      : null,
                  {
                      id: 'signatureAlgorithm',
                      columns: ['Signature Algorithm', certificate?.certificateRequest?.signatureAlgorithm ?? ''],
                  },
                  isX509Request && certificate.hybridCertificate
                      ? {
                            id: 'altSignatureAlgorithm',
                            columns: ['Alternative Signature Algorithm', certificate?.certificateRequest?.altSignatureAlgorithm ?? ''],
                        }
                      : null,
                  shown(certificate.certificateRequest.subjectDn)
                      ? {
                            id: 'subjectDn',
                            columns: ['Subject DN', certificate?.certificateRequest?.subjectDn ?? ''],
                        }
                      : null,
                  isX509Request
                      ? {
                            id: 'asn1RequestStructure',
                            columns: [
                                'ASN.1 Structure',
                                certificate?.certificateRequest?.content ? (
                                    <Asn1Dialog content={certificate?.certificateRequest?.content} isCSR={true} />
                                ) : (
                                    <>n/a</>
                                ),
                            ],
                        }
                      : null,
              ].filter((el) => el !== null) as NonNullable<TableDataRow>[])
            : [];
    }, [certificate, certificateRequestFormatEnum, certificateTypeEnum, isX509Request]);

    return (
        <>
            <Container className="md:grid grid-cols-2 items-start">
                <Widget
                    widgetButtons={buttonsCSR}
                    title="Properties"
                    busy={isBusy}
                    titleSize="large"
                    lockSize="large"
                    refreshAction={getFreshCertificateDetail}
                >
                    <CustomTable headers={detailHeaders} data={csrPropertiesData} />
                </Widget>
                <Container>
                    <Widget title="Request Attributes" busy={isBusy} titleSize="large">
                        <AttributeViewer
                            viewerType={ATTRIBUTE_VIEWER_TYPE.ATTRIBUTE}
                            attributes={certificate?.certificateRequest?.attributes}
                        />
                    </Widget>

                    <Widget title="Signature Attributes" titleSize="large">
                        <AttributeViewer
                            viewerType={ATTRIBUTE_VIEWER_TYPE.ATTRIBUTE}
                            attributes={certificate?.certificateRequest?.signatureAttributes}
                        />
                    </Widget>
                </Container>
            </Container>
            <Container marginTop>
                {certificate?.hybridCertificate && (
                    <Widget title="Alternative Signature Attributes" titleSize="large">
                        <br />
                        <AttributeViewer
                            viewerType={ATTRIBUTE_VIEWER_TYPE.ATTRIBUTE}
                            attributes={certificate?.certificateRequest?.altSignatureAttributes}
                        />
                    </Widget>
                )}
                <ComplianceCheckResultWidget
                    resource={Resource.CertificateRequests}
                    widgetLockName={LockWidgetNameEnum.CertificateDetailsWidget}
                    objectUuid={certificate?.certificateRequest?.uuid ?? ''}
                    setSelectedAttributesInfo={setSelectedAttributesInfo}
                />
            </Container>
        </>
    );
}
