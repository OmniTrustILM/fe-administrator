import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';

import type { CertificateDetailResponseModel } from 'types/certificate';
import { CertificateRequestFormat, CertificateType, PlatformEnum } from 'types/openapi';
import { useRecordingStore } from 'utils/test-helpers';

import CertificateRequestContent from './CertificateRequestContent';

const certificate = {
    uuid: 'certificate-uuid',
    displayName: 'app.example',
    commonName: 'app.example',
    serialNumber: '01',
    certificateRequest: {
        displayName: 'app.example',
        commonName: 'app.example',
        certificateType: CertificateType.X509,
        content: 'TUlJQ1NyZXF1ZXN0',
    },
} as unknown as CertificateDetailResponseModel;

const requestFormatLabels = {
    enums: {
        platformEnums: {
            [PlatformEnum.CertificateRequestFormat]: {
                [CertificateRequestFormat.Pkcs10]: { code: CertificateRequestFormat.Pkcs10, label: 'PKCS#10' },
                [CertificateRequestFormat.Cvc]: { code: CertificateRequestFormat.Cvc, label: 'CV request' },
            },
        },
    },
} as never;

export type CertificateRequestContentTestWrapperProps = Readonly<{
    /** Type of the request; X.509 when omitted. */
    requestType?: CertificateType;
    /** Fields the certificate has in place of the fixture's; a field set to `undefined` is absent. */
    certificateFields?: Record<string, unknown>;
    /** Fields the request has in place of the fixture's; a field set to `undefined` is absent. */
    requestFields?: Record<string, unknown>;
    /** Supplies the platform enum that labels the request formats, which the store has none of when omitted. */
    withRequestFormatLabels?: boolean;
}>;

export function CertificateRequestContentTestWrapper({
    requestType,
    certificateFields,
    requestFields,
    withRequestFormatLabels,
}: CertificateRequestContentTestWrapperProps) {
    const shown = {
        ...certificate,
        ...certificateFields,
        certificateRequest: {
            ...certificate.certificateRequest,
            ...(requestType && { certificateType: requestType }),
            ...requestFields,
        },
    } as CertificateDetailResponseModel;
    const { store } = useRecordingStore(withRequestFormatLabels ? requestFormatLabels : undefined, 'alerts/');

    return (
        <Provider store={store}>
            <MemoryRouter>
                <div className="p-16">
                    <CertificateRequestContent
                        certificate={shown}
                        isBusy={false}
                        getFreshCertificateDetail={() => {}}
                        setSelectedAttributesInfo={() => {}}
                    />
                </div>
            </MemoryRouter>
        </Provider>
    );
}

export default CertificateRequestContentTestWrapper;
