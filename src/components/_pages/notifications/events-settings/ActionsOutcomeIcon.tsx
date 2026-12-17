import { Check, Clock, TriangleAlert, X } from 'lucide-react';
import type { TriggerHistoryNotificationDto, TriggerHistoryRecordDto } from 'types/openapi';
import { actionsOutcome, countPendingNotifications, notificationsSentSummary } from 'utils/trigger-history';

type Props = {
    actionsPerformed: boolean;
    notificationsDelivered?: number;
    notificationsTotal?: number;
    notifications?: TriggerHistoryNotificationDto[];
    records?: TriggerHistoryRecordDto[];
};

export default function ActionsOutcomeIcon({
    actionsPerformed,
    notificationsDelivered,
    notificationsTotal,
    notifications,
    records,
}: Readonly<Props>) {
    const counts = { notificationsDelivered, notificationsTotal };
    const outcome = actionsOutcome(actionsPerformed, counts, notifications, records);
    if (outcome === 'performed') return <Check size={16} className="text-success" />;
    if (outcome === 'failed') return <X size={16} className="text-danger" />;
    const sent = `${notificationsSentSummary(counts)} notifications sent`;
    if (outcome === 'pending') {
        const title = `${sent}, ${countPendingNotifications(notifications)} pending`;
        return (
            <span title={title} data-testid="actions-pending">
                <Clock size={16} className="text-content-muted" aria-label={title} />
            </span>
        );
    }
    return (
        <span title={sent} data-testid="actions-partially-performed">
            <TriangleAlert size={16} className="text-warning" aria-label={sent} />
        </span>
    );
}
