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

export type ActionsOutcome = 'performed' | 'partial' | 'failed';

// Runs recorded before Core counted deliveries carry no counts.
export const notificationsSentSummary = ({ notificationsDelivered, notificationsTotal }: NotificationCounts): string | undefined =>
    notificationsDelivered === undefined || notificationsTotal === undefined
        ? undefined
        : `${notificationsDelivered} of ${notificationsTotal}`;

export const actionsOutcome = (actionsPerformed: boolean, { notificationsDelivered }: NotificationCounts): ActionsOutcome => {
    if (actionsPerformed) return 'performed';
    return (notificationsDelivered ?? 0) > 0 ? 'partial' : 'failed';
};

export const isPartiallyDelivered = (notifications: TriggerHistoryNotificationDto[], executionUuid: string): boolean =>
    notifications.some(
        (notification) => notification.execution?.uuid === executionUuid && notification.status === NotificationDeliveryStatus.Delivered,
    );

export const notificationStatusLabels: Record<NotificationDeliveryStatus, string> = {
    [NotificationDeliveryStatus.Pending]: 'Pending',
    [NotificationDeliveryStatus.Delivered]: 'Delivered',
    [NotificationDeliveryStatus.Failed]: 'Failed',
    [NotificationDeliveryStatus.Suppressed]: 'Suppressed',
};
