import { TrustedCertificatePurpose } from 'types/openapi';
import type { TrustedCertificateModel } from 'types/trusted-certificates';

/** Where platform trust from the deployment configuration is changed instead. */
export const DEPLOYMENT_CHANGE_HINT = 'Change it in your Helm values or the Platform resource; it applies at the next start.';

export const DEPLOYMENT_PLATFORM_HINT = `Platform trust is set in the deployment configuration. ${DEPLOYMENT_CHANGE_HINT}`;

export const hasPlatformPurpose = (row: TrustedCertificateModel) => row.purposes.includes(TrustedCertificatePurpose.Platform);
