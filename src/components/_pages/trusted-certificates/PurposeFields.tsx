import { useSelector } from 'react-redux';

import Checkbox from 'components/Checkbox';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { PlatformEnum, TrustedCertificatePurpose } from 'types/openapi';

type Props = {
    value: TrustedCertificatePurpose[];
    onChange: (value: TrustedCertificatePurpose[]) => void;
    /** Whether ILM manages platform trust; without it there is no purpose to choose. */
    managed: boolean;
};

const CONSEQUENCES: Record<TrustedCertificatePurpose, string> = {
    [TrustedCertificatePurpose.Validation]:
        'Accepted as a trust anchor when validating inventory certificates. Certificates chaining to it are revalidated.',
    [TrustedCertificatePurpose.Platform]:
        'ILM services and connectors trust it when they connect to other systems. Certificates it issued are accepted for certificate sign-in. The platform applies the change as one deployment; the list shows when it is in effect.',
};

export const PURPOSES = [TrustedCertificatePurpose.Validation, TrustedCertificatePurpose.Platform];

export default function PurposeFields({ value, onChange, managed }: Readonly<Props>) {
    const purposeEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.TrustedCertificatePurpose));

    if (!managed) return null;

    const toggle = (purpose: TrustedCertificatePurpose, checked: boolean) =>
        onChange(PURPOSES.filter((candidate) => (candidate === purpose ? checked : value.includes(candidate))));

    return (
        <fieldset className="space-y-3" data-testid="trusted-certificates-purposes">
            <legend className="text-sm font-medium text-content mb-2">Trusted for</legend>
            {PURPOSES.map((purpose) => (
                <div key={purpose}>
                    <Checkbox
                        id={`trusted-certificates-purpose-${purpose}`}
                        dataTestId={`trusted-certificates-purpose-${purpose}`}
                        label={getEnumLabel(purposeEnum, purpose)}
                        checked={value.includes(purpose)}
                        onChange={(checked) => toggle(purpose, checked)}
                        ariaDescribedBy={`trusted-certificates-purpose-${purpose}-consequence`}
                    />
                    <p id={`trusted-certificates-purpose-${purpose}-consequence`} className="ml-6 mt-1 text-xs text-content-subtle">
                        {CONSEQUENCES[purpose]}
                    </p>
                </div>
            ))}
        </fieldset>
    );
}
