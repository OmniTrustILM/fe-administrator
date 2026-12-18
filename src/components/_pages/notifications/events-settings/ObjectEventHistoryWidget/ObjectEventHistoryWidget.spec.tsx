import { NotificationDeliveryStatus, type ObjectEventHistoryDto, Resource, ResourceEvent } from 'types/openapi';
import { createMockStore, withProviders } from 'utils/test-helpers';
import { test, expect } from '../../../../../../playwright/ct-test';
import ObjectEventHistoryWidget from './index';
import ObjectEventHistoryWidgetWithStore from './ObjectEventHistoryWidgetWithStore';

const buildStore = () =>
    createMockStore({
        eventHistory: {
            isFetchingEventHistory: false,
            isFetchingObjectEventHistory: false,
            eventHistory: undefined,
            objectEventHistory: undefined,
        },
    } as any);

const profile = (name: string) => ({ uuid: name, name });
const sendNotification = { uuid: 'execution-1', name: 'send-notification' };

const partialRun: ObjectEventHistoryDto = {
    event: ResourceEvent.CertificateStatusChanged,
    trigger: { uuid: 'trigger-1', name: 'status_trigger' },
    conditionsMatched: true,
    actionsPerformed: false,
    triggeredAt: '2026-05-14T10:24:13Z',
    notificationsDelivered: 2,
    notificationsTotal: 3,
    notifications: [
        { notificationProfile: profile('working-email'), execution: sendNotification, status: NotificationDeliveryStatus.Delivered },
        { notificationProfile: profile('working-webhook'), execution: sendNotification, status: NotificationDeliveryStatus.Delivered },
        {
            notificationProfile: profile('broken-webhook'),
            execution: sendNotification,
            status: NotificationDeliveryStatus.Failed,
            message: 'Notification instance was not found.',
        },
    ],
    records: [{ message: 'Notification instance was not found.', execution: sendNotification as never }],
};

const pendingRun: ObjectEventHistoryDto = {
    ...partialRun,
    actionsPerformed: true,
    notificationsDelivered: 1,
    notifications: [
        { notificationProfile: profile('working-email'), execution: sendNotification, status: NotificationDeliveryStatus.Delivered },
        { notificationProfile: profile('working-webhook'), execution: sendNotification, status: NotificationDeliveryStatus.Pending },
        { notificationProfile: profile('broken-webhook'), execution: sendNotification, status: NotificationDeliveryStatus.Pending },
    ],
    records: [],
};

test.describe('ObjectEventHistoryWidget', () => {
    test('renders title and table headers', async ({ mount, page }) => {
        await mount(withProviders(<ObjectEventHistoryWidget resource={Resource.Discoveries} uuid="obj-uuid" />, { store: buildStore() }));
        await expect(page.getByText('Event History')).toBeVisible();
        await expect(page.getByText('Event', { exact: true })).toBeVisible();
        await expect(page.getByText('Trigger', { exact: true })).toBeVisible();
        await expect(page.getByText('Conditions', { exact: true })).toBeVisible();
        await expect(page.getByText('Actions', { exact: true })).toBeVisible();
        await expect(page.getByText('Triggered at')).toBeVisible();
        await expect(page.getByText('Message')).toBeVisible();
        await expect(page.getByText('Details')).toBeVisible();
    });

    test('renders paged-custom-table container', async ({ mount, page }) => {
        await mount(withProviders(<ObjectEventHistoryWidget resource={Resource.Discoveries} uuid="obj-uuid" />, { store: buildStore() }));
        await expect(page.getByTestId('paged-custom-table')).toBeVisible();
    });

    test('marks a run that delivered some of its notifications as partial', async ({ mount, page }) => {
        await mount(<ObjectEventHistoryWidgetWithStore entries={[partialRun]} />);
        await expect(page.getByTestId('actions-partially-performed')).toHaveAttribute('title', '2 of 3 notifications sent');
    });

    test('marks a run whose notifications still wait for their outcome as pending', async ({ mount, page }) => {
        await mount(<ObjectEventHistoryWidgetWithStore entries={[pendingRun]} />);
        await expect(page.getByTestId('actions-pending')).toHaveAttribute('title', '1 of 3 notifications sent, 2 pending');
    });

    test('shows how many notifications were sent in Details', async ({ mount, page }) => {
        await mount(<ObjectEventHistoryWidgetWithStore entries={[partialRun]} />);
        await page.getByRole('button', { name: 'Details' }).click();
        await expect(page.getByText('2 of 3', { exact: true })).toBeVisible();
    });
});
