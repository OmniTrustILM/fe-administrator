import { useSelector } from 'react-redux';

import Checkbox from 'components/Checkbox';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { PlatformEnum, TrustedCertificatePurpose } from 'types/openapi';

import { DEPLOYMENT_PLATFORM_HINT } from './deploymentTrust';

/** Which of the rows the deployment configuration trusts for the platform. */
export type DeploymentPlatform = 'all' | 'none' | 'some';

type Props = {
    value: TrustedCertificatePurpose[];
    onChange: (value: TrustedCertificatePurpose[]) => void;
    /** Whether ILM manages platform trust; without it there is no purpose to choose, unless the deployment sets it. */
    managed: boolean;
    /**
     * Set where the deployment configuration sets platform trust: the Platform checkbox shows the rows' value and cannot
     * change, so only Validation can.
     */
    deploymentPlatform?: DeploymentPlatform;
};

const PLATFORM_EFFECT =
    'ILM services and connectors trust it when they connect to other systems. Certificates it issued are accepted for certificate sign-in.';

const CONSEQUENCES: Record<TrustedCertificatePurpose, string> = {
    [TrustedCertificatePurpose.Validation]:
        'Accepted as a trust anchor when validating inventory certificates. Certificates chaining to it are revalidated.',
    [TrustedCertificatePurpose.Platform]: `${PLATFORM_EFFECT} The platform applies the change as one deployment; the list shows when it is in effect.`,
};

const DEPLOYMENT_HINT_ID = 'trusted-certificates-purpose-platform-deployment-hint';

export const PURPOSES = [TrustedCertificatePurpose.Validation, TrustedCertificatePurpose.Platform];

export default function PurposeFields({ value, onChange, managed, deploymentPlatform }: Readonly<Props>) {
    const purposeEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.TrustedCertificatePurpose));

    if (!managed && !deploymentPlatform) return null;

    const toggle = (purpose: TrustedCertificatePurpose, checked: boolean) =>
        onChange(PURPOSES.filter((candidate) => (candidate === purpose ? checked : value.includes(candidate))));

    return (
        <fieldset className="space-y-3" data-testid="trusted-certificates-purposes">
            <legend className="text-sm font-medium text-content mb-2">Trusted for</legend>
            {PURPOSES.map((purpose) => {
                const setByDeployment = deploymentPlatform !== undefined && purpose === TrustedCertificatePurpose.Platform;
                const consequenceId = `trusted-certificates-purpose-${purpose}-consequence`;
                return (
                    <div key={purpose}>
                        <Checkbox
                            id={`trusted-certificates-purpose-${purpose}`}
                            dataTestId={`trusted-certificates-purpose-${purpose}`}
                            label={getEnumLabel(purposeEnum, purpose)}
                            checked={setByDeployment ? deploymentPlatform === 'all' : value.includes(purpose)}
                            indeterminate={setByDeployment && deploymentPlatform === 'some'}
                            disabled={setByDeployment}
                            onChange={(checked) => toggle(purpose, checked)}
                            ariaDescribedBy={setByDeployment ? `${consequenceId} ${DEPLOYMENT_HINT_ID}` : consequenceId}
                        />
                        <p id={consequenceId} className="ml-6 mt-1 text-xs text-content-subtle">
                            {setByDeployment ? PLATFORM_EFFECT : CONSEQUENCES[purpose]}
                        </p>
                        {setByDeployment && (
                            <p id={DEPLOYMENT_HINT_ID} data-testid={DEPLOYMENT_HINT_ID} className="ml-6 mt-1 text-xs text-content-subtle">
                                {DEPLOYMENT_PLATFORM_HINT}
                            </p>
                        )}
                    </div>
                );
            })}
        </fieldset>
    );
}
