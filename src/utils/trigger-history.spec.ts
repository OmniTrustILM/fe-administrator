import { describe, expect, it } from 'vitest';
import {
    type ConditionItemDto,
    FilterConditionOperator,
    FilterFieldSource,
    NotificationDeliveryStatus,
    type TriggerHistoryNotificationDto,
    type TriggerHistoryRecordDto,
} from 'types/openapi';
import { actionsOutcome, failedExecutionResultLabel, findUnmetConditionItem, notificationsSentSummary } from './trigger-history';

const fieldSourceEnum = { [FilterFieldSource.Property]: { code: FilterFieldSource.Property, label: 'Property' } };
const operatorEnum = {
    [FilterConditionOperator.Greater]: { code: FilterConditionOperator.Greater, label: 'greater than' },
    [FilterConditionOperator.Equals]: { code: FilterConditionOperator.Equals, label: 'equals' },
    [FilterConditionOperator.Empty]: { code: FilterConditionOperator.Empty, label: 'empty' },
};

const item = (fieldIdentifier: string, operator: FilterConditionOperator, value?: unknown): ConditionItemDto => ({
    fieldSource: FilterFieldSource.Property,
    fieldIdentifier,
    operator,
    value,
});

const record = (message: string, items: ConditionItemDto[]) =>
    ({ message, condition: { uuid: 'c-1', name: 'condition', items } }) as TriggerHistoryRecordDto;

const find = (message: string, items: ConditionItemDto[]) => findUnmetConditionItem(record(message, items), fieldSourceEnum, operatorEnum);

describe('findUnmetConditionItem', () => {
    const expiresAt = item('NOT_AFTER', FilterConditionOperator.Greater, '2026-08-31T22:00:00.000Z');
    const status = item('STATUS', FilterConditionOperator.Equals, ['valid', 'expiring']);

    it.each([
        ['a single value', "Condition item 'Property NOT_AFTER greater than 2026-08-31T22:00:00.000Z' is false.", expiresAt],
        ['a list of values', "Condition item 'Property STATUS equals [valid, expiring]' is false.", status],
        [
            'an object value',
            "Condition item 'Property GROUP_NAME equals {uuid=g-1, name=Team}' is false.",
            item('GROUP_NAME', FilterConditionOperator.Equals, { uuid: 'g-1', name: 'Team' }),
        ],
        ['no value', "Condition item 'Property COMMON_NAME empty ' is false.", item('COMMON_NAME', FilterConditionOperator.Empty)],
    ])('finds the item behind a reason with %s', (_, message, expected) => {
        expect(find(message, [item('SERIAL_NUMBER', FilterConditionOperator.Equals, '01'), expected])).toBe(expected);
    });

    it.each([
        ['the item changed since the evaluation', "Condition item 'Property NOT_AFTER greater than 2026-01-01T00:00:00.000Z' is false."],
        ['the reason is not about a condition item', 'Condition could not be evaluated: IllegalStateException'],
    ])('finds nothing when %s', (_, message) => {
        expect(find(message, [expiresAt, status])).toBeUndefined();
    });

    it('finds nothing when the record carries no condition items', () => {
        const message = "Condition item 'Property NOT_AFTER greater than 2026-08-31T22:00:00.000Z' is false.";

        expect(findUnmetConditionItem({ message }, fieldSourceEnum, operatorEnum)).toBeUndefined();
        expect(
            findUnmetConditionItem(
                { message, condition: { uuid: 'c-1', name: 'condition' } } as TriggerHistoryRecordDto,
                fieldSourceEnum,
                operatorEnum,
            ),
        ).toBeUndefined();
    });
});

describe('notificationsSentSummary', () => {
    it('reads as delivered of total when one of three notifications failed', () => {
        expect(notificationsSentSummary({ notificationsDelivered: 2, notificationsTotal: 3 })).toBe('2 of 3');
    });

    it('names the suppressed notifications the total leaves out', () => {
        const notifications: TriggerHistoryNotificationDto[] = [
            { status: NotificationDeliveryStatus.Delivered },
            { status: NotificationDeliveryStatus.Delivered },
            { status: NotificationDeliveryStatus.Suppressed },
        ];
        expect(notificationsSentSummary({ notificationsDelivered: 2, notificationsTotal: 2 }, notifications)).toBe('2 of 2 (1 suppressed)');
    });

    it('is absent for a run recorded without counts', () => {
        expect(notificationsSentSummary({})).toBeUndefined();
    });
});

describe('actionsOutcome', () => {
    it.each([
        ['performed when every action ran', true, { notificationsDelivered: 3, notificationsTotal: 3 }, 'performed'],
        ['partial when some notifications were delivered', false, { notificationsDelivered: 2, notificationsTotal: 3 }, 'partial'],
        ['failed when no notification was delivered', false, { notificationsDelivered: 0, notificationsTotal: 3 }, 'failed'],
        ['failed for a run recorded without counts', false, {}, 'failed'],
    ])('is %s', (_case, actionsPerformed, counts, outcome) => {
        expect(actionsOutcome(actionsPerformed, counts)).toBe(outcome);
    });

    it('is pending when the actions ran and a notification still waits for its outcome', () => {
        const notifications: TriggerHistoryNotificationDto[] = [
            { status: NotificationDeliveryStatus.Delivered },
            { status: NotificationDeliveryStatus.Pending },
        ];
        expect(actionsOutcome(true, { notificationsDelivered: 1, notificationsTotal: 2 }, notifications)).toBe('pending');
    });

    it('is failed when a step other than a notification failed, even though notifications were delivered', () => {
        const notifications: TriggerHistoryNotificationDto[] = [
            { execution: { uuid: 'send-notification', name: 'send-notification' }, status: NotificationDeliveryStatus.Delivered },
        ];
        const records = [{ message: 'Renewal failed', execution: { uuid: 'renew', name: 'renew' } }] as TriggerHistoryRecordDto[];
        expect(actionsOutcome(false, { notificationsDelivered: 1, notificationsTotal: 1 }, notifications, records)).toBe('failed');
    });

    it('is partial when the only failure record belongs to an execution that sent notifications', () => {
        const execution = { uuid: 'send-notification', name: 'send-notification' };
        const notifications: TriggerHistoryNotificationDto[] = [
            { execution, status: NotificationDeliveryStatus.Delivered },
            { execution, status: NotificationDeliveryStatus.Failed },
        ];
        const records = [{ message: 'Connector did not answer', execution }] as TriggerHistoryRecordDto[];
        expect(actionsOutcome(false, { notificationsDelivered: 1, notificationsTotal: 2 }, notifications, records)).toBe('partial');
    });

    it('is partial, not pending, when the actions did not all run', () => {
        const notifications: TriggerHistoryNotificationDto[] = [
            { status: NotificationDeliveryStatus.Delivered },
            { status: NotificationDeliveryStatus.Pending },
        ];
        expect(actionsOutcome(false, { notificationsDelivered: 1, notificationsTotal: 2 }, notifications)).toBe('partial');
    });
});

describe('failedExecutionResultLabel', () => {
    const outcomesOf = (executionUuid: string, ...statuses: NotificationDeliveryStatus[]): TriggerHistoryNotificationDto[] =>
        statuses.map((status) => ({ execution: { uuid: executionUuid, name: executionUuid }, status }));

    const notifications = [
        ...outcomesOf('some-failed', NotificationDeliveryStatus.Delivered, NotificationDeliveryStatus.Failed),
        ...outcomesOf('all-failed', NotificationDeliveryStatus.Failed),
        ...outcomesOf('one-suppressed', NotificationDeliveryStatus.Delivered, NotificationDeliveryStatus.Suppressed),
        ...outcomesOf('one-pending', NotificationDeliveryStatus.Delivered, NotificationDeliveryStatus.Pending),
    ];

    it.each([
        ['Partially failed for an execution that delivered some of its notifications', 'some-failed', 'Partially failed'],
        ['Failed for an execution that delivered nothing', 'all-failed', 'Failed'],
        ['Failed for an execution without recorded notifications', 'not-recorded', 'Failed'],
        [
            'Delivered with warnings for an execution that delivered every notification it attempted',
            'one-suppressed',
            'Delivered with warnings',
        ],
        ['Partially failed while a notification of the execution is still pending', 'one-pending', 'Partially failed'],
    ])('is %s', (_case, executionUuid, label) => {
        expect(failedExecutionResultLabel(notifications, executionUuid)).toBe(label);
    });
});
