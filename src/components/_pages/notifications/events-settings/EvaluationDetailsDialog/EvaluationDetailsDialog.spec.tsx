import {
    ConditionType,
    FilterConditionOperator,
    FilterFieldSource,
    NotificationDeliveryStatus,
    Resource,
    type TriggerHistoryObjectTriggerSummaryDto,
} from 'types/openapi';
import { withProviders } from 'utils/test-helpers';
import { test, expect } from '../../../../../../playwright/ct-test';
import EvaluationDetailsDialogRecordingWrapper from './EvaluationDetailsDialogRecordingWrapper';
import EvaluationDetailsDialogWithStore from './EvaluationDetailsDialogWithStore';
import EvaluationDetailsDialog from './index';

const baseTrigger: TriggerHistoryObjectTriggerSummaryDto = {
    triggerUuid: 't-1',
    triggerName: 'cert_status_trigger',
    triggeredAt: '2026-05-14T10:24:13Z',
    message: 'Action failed',
    notifications: [],
    records: [
        {
            message: 'Reason message A',
            condition: { uuid: 'c-1', name: 'common_name ends with ".cz"' } as any,
        },
        {
            message: 'Reason message B',
            execution: { uuid: 'e-1', name: 'set custom attribute "department"' } as any,
        },
    ],
};

const partiallyDeliveredTrigger: TriggerHistoryObjectTriggerSummaryDto = {
    ...baseTrigger,
    notificationsSent: false,
    notificationsDelivered: 2,
    notificationsTotal: 3,
    records: [
        {
            message: 'Error in external notification of broken_email',
            execution: { uuid: 'e-9', name: 'notify everyone' } as any,
        },
    ],
    notifications: [
        {
            notificationProfile: { uuid: 'p-1', name: 'working_email' },
            execution: { uuid: 'e-9', name: 'notify everyone' },
            status: NotificationDeliveryStatus.Delivered,
        },
        {
            notificationProfile: { uuid: 'p-2', name: 'working_webhook' },
            execution: { uuid: 'e-9', name: 'notify everyone' },
            status: NotificationDeliveryStatus.Delivered,
        },
        {
            notificationProfile: { uuid: 'p-3', name: 'broken_email' },
            execution: { uuid: 'e-9', name: 'notify everyone' },
            status: NotificationDeliveryStatus.Failed,
            message: 'template variable is missing',
        },
    ],
};

const expiresAt = new Date(2026, 8, 1).toISOString();
const expiresAtReason = (value: string) => `Condition item 'Property NOT_AFTER greater than ${value}' is false.`;

const unmetDateTrigger = (message: string, resource = Resource.Certificates): TriggerHistoryObjectTriggerSummaryDto => ({
    ...baseTrigger,
    records: [
        {
            message,
            condition: {
                uuid: 'c-2',
                name: 'expires after September',
                type: ConditionType.CheckField,
                resource,
                items: [
                    {
                        fieldSource: FilterFieldSource.Property,
                        fieldIdentifier: 'NOT_AFTER',
                        operator: FilterConditionOperator.Greater,
                        value: expiresAt,
                    },
                ],
            },
        },
    ],
});

test.describe('EvaluationDetailsDialog', () => {
    test('does not render when closed', async ({ mount }) => {
        const component = await mount(
            withProviders(<EvaluationDetailsDialog isOpen={false} onClose={() => {}} objectLabel="yahoo.com" trigger={baseTrigger} />),
        );
        await expect(component.getByText('Evaluation details')).not.toBeVisible();
    });

    test('renders header rows with object and trigger', async ({ mount, page }) => {
        await mount(
            withProviders(<EvaluationDetailsDialog isOpen={true} onClose={() => {}} objectLabel="yahoo.com" trigger={baseTrigger} />),
        );
        await expect(page.getByText('Evaluation details')).toBeVisible();
        await expect(page.getByText('yahoo.com')).toBeVisible();
        await expect(page.getByText('cert_status_trigger')).toBeVisible();
    });

    test('renders condition record with Not met result', async ({ mount, page }) => {
        await mount(
            withProviders(<EvaluationDetailsDialog isOpen={true} onClose={() => {}} objectLabel="yahoo.com" trigger={baseTrigger} />),
        );
        await expect(page.getByText('common_name ends with ".cz"')).toBeVisible();
        await expect(page.getByText('Not met', { exact: true })).toBeVisible();
        await expect(page.getByText('Reason message A')).toBeVisible();
    });

    test('renders execution record with Failed result and reason', async ({ mount, page }) => {
        await mount(
            withProviders(<EvaluationDetailsDialog isOpen={true} onClose={() => {}} objectLabel="yahoo.com" trigger={baseTrigger} />),
        );
        await expect(page.getByText('set custom attribute "department"')).toBeVisible();
        await expect(page.getByText('Failed', { exact: true })).toBeVisible();
        await expect(page.getByText('Reason message B')).toBeVisible();
    });

    test('Close button triggers onClose', async ({ mount, page }) => {
        let closed = false;
        await mount(
            withProviders(
                <EvaluationDetailsDialog
                    isOpen={true}
                    onClose={() => {
                        closed = true;
                    }}
                    objectLabel="yahoo.com"
                    trigger={baseTrigger}
                />,
            ),
        );
        await page.getByRole('button', { name: 'Close', exact: true }).last().click();
        expect(closed).toBe(true);
    });

    test('shows the unmet condition item the way the rule shows it', async ({ mount, page }) => {
        await mount(<EvaluationDetailsDialogWithStore trigger={unmetDateTrigger(expiresAtReason(expiresAt))} />);

        await expect(page.getByTitle("Property Expires At greater than '2026-09-01 00:00:00'")).toBeVisible();
        await expect(page.getByText('Condition item')).toContainText('is false.');
        await expect(page.getByText(expiresAt)).toHaveCount(0);
    });

    test('keeps the reason as recorded when the condition item changed since the evaluation', async ({ mount, page }) => {
        const recorded = expiresAtReason('2026-01-01T00:00:00.000Z');
        await mount(<EvaluationDetailsDialogWithStore trigger={unmetDateTrigger(recorded)} />);

        await expect(page.getByText(recorded)).toBeVisible();
    });

    test('keeps the reason as recorded while the field of the item is not known', async ({ mount, page }) => {
        const recorded = expiresAtReason(expiresAt);
        await mount(<EvaluationDetailsDialogWithStore trigger={unmetDateTrigger(recorded)} hasFilterFields={false} />);

        await expect(page.getByText(recorded)).toBeVisible();
    });

    test('keeps the reason as recorded when only the fields of another resource are loaded', async ({ mount, page }) => {
        const recorded = expiresAtReason(expiresAt);
        await mount(<EvaluationDetailsDialogWithStore trigger={unmetDateTrigger(recorded, Resource.Keys)} />);

        await expect(page.getByText(recorded)).toBeVisible();
    });

    test('asks for the fields once per opening, not again after the read failed', async ({ mount, page }) => {
        await mount(<EvaluationDetailsDialogRecordingWrapper />);
        await expect(page.getByTestId('field-read-failures')).toHaveText('1');
        // A frame and a task let any re-read the failure's commit would trigger reach the counter.
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve))));
        await expect(page.getByTestId('field-reads')).toHaveText('1');

        await page.getByRole('button', { name: 'Close', exact: true }).last().click();
        await page.getByRole('button', { name: 'Open again' }).click();
        await expect(page.getByTestId('field-reads')).toHaveText('2');
    });

    test('shows delivered of total and Partially failed when one of three notifications failed', async ({ mount, page }) => {
        await mount(
            withProviders(
                <EvaluationDetailsDialog isOpen={true} onClose={() => {}} objectLabel="yahoo.com" trigger={partiallyDeliveredTrigger} />,
            ),
        );
        await expect(page.getByText('2 of 3', { exact: true })).toBeVisible();
        await expect(page.getByText('Partially failed', { exact: true })).toBeVisible();
    });

    test('lists the outcome of each notification profile with the failure reason', async ({ mount, page }) => {
        await mount(
            withProviders(
                <EvaluationDetailsDialog isOpen={true} onClose={() => {}} objectLabel="yahoo.com" trigger={partiallyDeliveredTrigger} />,
            ),
        );
        await expect(page.getByText('working_email', { exact: true })).toBeVisible();
        await expect(page.getByText('working_webhook', { exact: true })).toBeVisible();
        await expect(page.getByText('broken_email', { exact: true })).toBeVisible();
        await expect(page.getByText('Delivered', { exact: true })).toHaveCount(2);
        await expect(page.getByText('template variable is missing')).toBeVisible();
    });

    test('shows Delivered with warnings when every notification went out but one reported a problem', async ({ mount, page }) => {
        const trigger: TriggerHistoryObjectTriggerSummaryDto = {
            ...partiallyDeliveredTrigger,
            notificationsDelivered: 3,
            notifications: partiallyDeliveredTrigger.notifications.map((notification) => ({
                ...notification,
                status: NotificationDeliveryStatus.Delivered,
            })),
        };
        await mount(withProviders(<EvaluationDetailsDialog isOpen={true} onClose={() => {}} objectLabel="yahoo.com" trigger={trigger} />));
        await expect(page.getByText('Delivered with warnings', { exact: true })).toBeVisible();
    });

    test('names the action of each outcome when two actions send by the same notification profile', async ({ mount, page }) => {
        const profile = { uuid: 'p-1', name: 'working_email' };
        const trigger: TriggerHistoryObjectTriggerSummaryDto = {
            ...baseTrigger,
            records: [],
            notificationsSent: false,
            notificationsDelivered: 1,
            notificationsTotal: 3,
            notifications: [
                {
                    notificationProfile: profile,
                    execution: { uuid: 'e-1', name: 'notify owners' },
                    status: NotificationDeliveryStatus.Delivered,
                },
                {
                    notificationProfile: profile,
                    execution: { uuid: 'e-2', name: 'notify admins' },
                    status: NotificationDeliveryStatus.Failed,
                },
                { notificationProfile: profile, status: NotificationDeliveryStatus.Failed },
            ],
        };
        await mount(withProviders(<EvaluationDetailsDialog isOpen={true} onClose={() => {}} objectLabel="yahoo.com" trigger={trigger} />));
        await expect(page.getByText('notify owners', { exact: true })).toBeVisible();
        await expect(page.getByText('notify admins', { exact: true })).toBeVisible();
        await expect(page.getByText('Deleted action', { exact: true })).toBeVisible();
    });

    test('names suppressed notifications next to the delivered count', async ({ mount, page }) => {
        const trigger: TriggerHistoryObjectTriggerSummaryDto = {
            ...baseTrigger,
            records: [],
            notificationsSent: true,
            notificationsDelivered: 2,
            notificationsTotal: 2,
            notifications: [
                { notificationProfile: { uuid: 'p-1', name: 'working_email' }, status: NotificationDeliveryStatus.Delivered },
                { notificationProfile: { uuid: 'p-2', name: 'working_webhook' }, status: NotificationDeliveryStatus.Delivered },
                { notificationProfile: { uuid: 'p-3', name: 'weekly_reminder' }, status: NotificationDeliveryStatus.Suppressed },
            ],
        };
        await mount(withProviders(<EvaluationDetailsDialog isOpen={true} onClose={() => {}} objectLabel="yahoo.com" trigger={trigger} />));
        await expect(page.getByText('2 of 2 (1 suppressed)', { exact: true })).toBeVisible();
    });

    test('falls back to Yes or No for a run recorded without counts', async ({ mount, page }) => {
        await mount(
            withProviders(
                <EvaluationDetailsDialog
                    isOpen={true}
                    onClose={() => {}}
                    objectLabel="yahoo.com"
                    trigger={{ ...baseTrigger, notificationsSent: false }}
                />,
            ),
        );
        await expect(page.getByText('Notification sent')).toBeVisible();
        await expect(page.getByText('No', { exact: true })).toBeVisible();
    });
});
