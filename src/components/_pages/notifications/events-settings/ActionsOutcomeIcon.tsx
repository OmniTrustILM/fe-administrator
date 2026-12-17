import { Check, TriangleAlert, X } from 'lucide-react';
import { actionsOutcome, notificationsSentSummary } from 'utils/trigger-history';

type Props = {
    actionsPerformed: boolean;
    notificationsDelivered?: number;
    notificationsTotal?: number;
};

export default function ActionsOutcomeIcon({ actionsPerformed, notificationsDelivered, notificationsTotal }: Readonly<Props>) {
    const counts = { notificationsDelivered, notificationsTotal };
    const outcome = actionsOutcome(actionsPerformed, counts);
    if (outcome === 'performed') return <Check size={16} className="text-success" />;
    if (outcome === 'failed') return <X size={16} className="text-danger" />;
    const title = `${notificationsSentSummary(counts)} notifications sent`;
    return (
        <span title={title} data-testid="actions-partially-performed">
            <TriangleAlert size={16} className="text-warning" aria-label={title} />
        </span>
    );
}
