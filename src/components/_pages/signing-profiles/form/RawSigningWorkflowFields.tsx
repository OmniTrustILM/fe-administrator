import type { ReactElement } from 'react';
import CertificatePurposeFields from './CertificatePurposeFields';

/** The raw-signing workflow tab. Raw signing has no formatting, so the tab holds only the certificate purpose. */
export default function RawSigningWorkflowFields(): ReactElement {
    return (
        <div className="space-y-4">
            <p className="text-sm text-content-muted">
                Integrators sign through the ILM Native API. The certificate's key and the Signing Operation Attributes on the Signing
                Scheme tab set the signature algorithm, and each request must name the digest algorithm that goes with it.
            </p>
            <CertificatePurposeFields />
        </div>
    );
}
