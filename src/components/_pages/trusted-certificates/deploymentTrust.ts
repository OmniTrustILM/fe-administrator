import { TrustedCertificatePurpose } from 'types/openapi';
import type { TrustedCertificateModel } from 'types/trusted-certificates';

export const DEPLOYMENT_PLATFORM_CHANGE_HINT =
    'Change it in your Helm values, the Platform resource or the appliance menu (then run Install ILM); it applies at the next start.';

export const DEPLOYMENT_PLATFORM_HINT = `Platform trust is set in the deployment configuration. ${DEPLOYMENT_PLATFORM_CHANGE_HINT}`;

export const hasPlatformPurpose = (row: TrustedCertificateModel) => row.purposes.includes(TrustedCertificatePurpose.Platform);
