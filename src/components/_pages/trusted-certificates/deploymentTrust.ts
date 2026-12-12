import { TrustedCertificatePurpose } from 'types/openapi';
import type { TrustedCertificateModel } from 'types/trusted-certificates';

/** Core's refusal of a change to platform trust that the deployment configuration sets. */
export const DEPLOYMENT_REFUSAL = 'Platform trust is set in the deployment configuration';

/** Where platform trust from the deployment configuration is changed instead. */
export const DEPLOYMENT_PLATFORM_HINT =
    'Platform trust is set in the deployment configuration. Change it in your Helm values or the Platform resource; it applies at the next start.';

export const hasPlatformPurpose = (row: TrustedCertificateModel) => row.purposes.includes(TrustedCertificatePurpose.Platform);
