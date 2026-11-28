import { useSelector } from 'react-redux';

import Badge from 'components/Badge';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { PlatformEnum, TrustedCertificatePurpose } from 'types/openapi';

type Props = {
    purposes: TrustedCertificatePurpose[];
};

export default function PurposeChips({ purposes }: Readonly<Props>) {
    const purposeEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.TrustedCertificatePurpose));

    if (purposes.length === 0) return null;

    return (
        <span className="inline-flex flex-wrap gap-1">
            {purposes.map((purpose) => (
                <Badge key={purpose} color={purpose === TrustedCertificatePurpose.Validation ? 'primary' : 'info'} size="small">
                    {getEnumLabel(purposeEnum, purpose)}
                </Badge>
            ))}
        </span>
    );
}
