import { Lock } from 'lucide-react';
import { useSelector } from 'react-redux';

import Badge from 'components/Badge';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { PlatformEnum, TrustedCertificatePurpose } from 'types/openapi';

const FROM_DEPLOYMENT = 'From the deployment configuration';

type Props = {
    purposes: TrustedCertificatePurpose[];
    /** Marks the Platform chip as set in the deployment configuration, which cannot be changed here. */
    platformFromDeployment?: boolean;
    /** The row the chips belong to, named in the marker's test id. */
    rowId?: string;
};

export default function PurposeChips({ purposes, platformFromDeployment = false, rowId }: Readonly<Props>) {
    const purposeEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.TrustedCertificatePurpose));

    if (purposes.length === 0) return null;

    return (
        <span className="inline-flex flex-wrap gap-1">
            {purposes.map((purpose) => {
                const label = getEnumLabel(purposeEnum, purpose);
                if (platformFromDeployment && purpose === TrustedCertificatePurpose.Platform) {
                    return (
                        <Badge
                            key={purpose}
                            color="info"
                            size="small"
                            title={FROM_DEPLOYMENT}
                            dataTestId={rowId ? `trusted-certificates-purpose-deployment-${rowId}` : undefined}
                        >
                            {label}
                            <Lock aria-hidden className="ml-1 inline size-3" />
                            <span className="sr-only">{` (${FROM_DEPLOYMENT.toLowerCase()})`}</span>
                        </Badge>
                    );
                }
                return (
                    <Badge key={purpose} color={purpose === TrustedCertificatePurpose.Validation ? 'primary' : 'info'} size="small">
                        {label}
                    </Badge>
                );
            })}
        </span>
    );
}
