import Badge, { type BadgeColor } from 'components/Badge';
import Toggletip from 'components/Toggletip';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { explanationOf } from 'ducks/transform/token-keys';
import { useSelector } from 'react-redux';
import { PlatformEnum, TokenKeyStatus } from 'types/openapi';

const statusColors: Readonly<Record<TokenKeyStatus, BadgeColor>> = {
    [TokenKeyStatus.Onboardable]: 'success',
    [TokenKeyStatus.OnboardableIntoKey]: 'success',
    [TokenKeyStatus.InInventory]: 'gray',
    [TokenKeyStatus.InInventoryWithoutToken]: 'warning',
    [TokenKeyStatus.ImportInProgress]: 'gray',
    [TokenKeyStatus.Unaddressable]: 'danger',
    [TokenKeyStatus.Refused]: 'danger',
    [TokenKeyStatus.UnsupportedKeyType]: 'danger',
    [TokenKeyStatus.Unreadable]: 'danger',
    [TokenKeyStatus.Gone]: 'gray',
};

/** The explanation opens below the badge, so the key it explains stays in view on a narrow dialog. */
export default function TokenKeyStatusBadge({
    status,
    reason,
    diagnostic,
}: Readonly<{ status: TokenKeyStatus; reason?: string; diagnostic?: string }>) {
    const statusEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.TokenKeyStatus));
    const label = getEnumLabel(statusEnum, status);
    const badge = <Badge color={statusColors[status]}>{label}</Badge>;
    const explanation = explanationOf({ reason, diagnostic });
    if (explanation.length === 0) return badge;
    return (
        <Toggletip
            ariaLabel={[label, ...explanation].join(' ')}
            triggerContent={badge}
            triggerClassName="cursor-help"
            content={explanation.map((line) => (
                <span key={line} className="block">
                    {line}
                </span>
            ))}
        />
    );
}
