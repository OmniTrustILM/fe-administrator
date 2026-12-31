import { getEnumLabel } from 'ducks/enums';
import type { PlatformEnumMap } from 'types/enums';
import {
    type ConditionItemDto,
    NotificationDeliveryStatus,
    type TriggerHistoryNotificationDto,
    type TriggerHistoryRecordDto,
} from 'types/openapi';

const toCoreString = (value: unknown): string => {
    if (Array.isArray(value)) return `[${value.map(toCoreString).join(', ')}]`;
    if (typeof value === 'object' && value !== null) {
        return `{${Object.entries(value)
            .map(([key, entry]) => `${key}=${toCoreString(entry)}`)
            .join(', ')}}`;
    }
    return String(value);
};

// Core names the unmet item only in the record message, so the item is the one that message was built from.
export const findUnmetConditionItem = (
    record: TriggerHistoryRecordDto,
    fieldSourceEnum: PlatformEnumMap,
    operatorEnum: PlatformEnumMap,
): ConditionItemDto | undefined =>
    record.condition?.items?.find((item) => {
        const fieldSource = getEnumLabel(fieldSourceEnum, item.fieldSource);
        const operator = getEnumLabel(operatorEnum, item.operator);
        return (
            record.message ===
            `Condition item '${fieldSource} ${item.fieldIdentifier} ${operator} ${toCoreString(item.value ?? '')}' is false.`
        );
    });

type NotificationCounts = { notificationsDelivered?: number; notificationsTotal?: number };

export type ActionsOutcome = 'performed' | 'pending' | 'partial' | 'failed';

// Runs recorded before Core counted deliveries carry no counts. Suppressed notifications are not part of the total.
export const notificationsSentSummary = (
    { notificationsDelivered, notificationsTotal }: NotificationCounts,
    notifications: TriggerHistoryNotificationDto[] = [],
): string | undefined => {
    if (notificationsDelivered === undefined || notificationsTotal === undefined) return undefined;
    const suppressed = notifications.filter((notification) => notification.status === NotificationDeliveryStatus.Suppressed).length;
    const summary = `${notificationsDelivered} of ${notificationsTotal}`;
    return suppressed > 0 ? `${summary} (${suppressed} suppressed)` : summary;
};

export const countPendingNotifications = (notifications: TriggerHistoryNotificationDto[] = []): number =>
    notifications.filter((notification) => notification.status === NotificationDeliveryStatus.Pending).length;

// A step other than a notification failed when a failure record names an execution that sent no notification.
const hasFailureOutsideNotifications = (records: TriggerHistoryRecordDto[], notifications: TriggerHistoryNotificationDto[]): boolean =>
    records.some(
        (record) => !record.condition && !notifications.some((notification) => notification.execution?.uuid === record.execution?.uuid),
    );

// Core reports the actions as performed while notifications it dispatched are still waiting for their outcome.
export const actionsOutcome = (
    actionsPerformed: boolean,
    { notificationsDelivered }: NotificationCounts,
    notifications: TriggerHistoryNotificationDto[] = [],
    records: TriggerHistoryRecordDto[] = [],
): ActionsOutcome => {
    if (actionsPerformed) return countPendingNotifications(notifications) > 0 ? 'pending' : 'performed';
    if (hasFailureOutsideNotifications(records, notifications)) return 'failed';
    return (notificationsDelivered ?? 0) > 0 ? 'partial' : 'failed';
};

// A failure record of an execution whose notifications all went out reports a problem short of a failed delivery.
export const failedExecutionResultLabel = (notifications: TriggerHistoryNotificationDto[], executionUuid: string): string => {
    const attempted = notifications.filter(
        (notification) => notification.execution?.uuid === executionUuid && notification.status !== NotificationDeliveryStatus.Suppressed,
    );
    const delivered = attempted.filter((notification) => notification.status === NotificationDeliveryStatus.Delivered).length;
    if (delivered === 0) return 'Failed';
    return delivered === attempted.length ? 'Delivered with warnings' : 'Partially failed';
};

export const notificationStatusLabels: Record<NotificationDeliveryStatus, string> = {
    [NotificationDeliveryStatus.Pending]: 'Pending',
    [NotificationDeliveryStatus.Delivered]: 'Delivered',
    [NotificationDeliveryStatus.Failed]: 'Failed',
    [NotificationDeliveryStatus.Suppressed]: 'Suppressed',
};
