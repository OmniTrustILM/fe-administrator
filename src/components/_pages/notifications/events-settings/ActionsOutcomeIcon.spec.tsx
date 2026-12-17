import { test, expect } from '../../../../../playwright/ct-test';
import { NotificationDeliveryStatus } from 'types/openapi';
import ActionsOutcomeIcon from './ActionsOutcomeIcon';

test.describe('ActionsOutcomeIcon', () => {
    test('marks actions as partially performed when some notifications were delivered', async ({ mount }) => {
        const component = await mount(<ActionsOutcomeIcon actionsPerformed={false} notificationsDelivered={2} notificationsTotal={3} />);
        await expect(component).toHaveAttribute('data-testid', 'actions-partially-performed');
        await expect(component).toHaveAttribute('title', '2 of 3 notifications sent');
    });

    test('marks actions as pending when a notification still waits for its outcome', async ({ mount }) => {
        const component = await mount(
            <ActionsOutcomeIcon
                actionsPerformed={true}
                notificationsDelivered={1}
                notificationsTotal={3}
                notifications={[
                    { status: NotificationDeliveryStatus.Delivered },
                    { status: NotificationDeliveryStatus.Pending },
                    { status: NotificationDeliveryStatus.Pending },
                ]}
            />,
        );
        await expect(component).toHaveAttribute('data-testid', 'actions-pending');
        await expect(component).toHaveAttribute('title', '1 of 3 notifications sent, 2 pending');
    });

    test('does not mark a failure as partial when no notification was delivered', async ({ mount, page }) => {
        await mount(<ActionsOutcomeIcon actionsPerformed={false} notificationsDelivered={0} notificationsTotal={3} />);
        await expect(page.getByTestId('actions-partially-performed')).toHaveCount(0);
    });

    test('does not mark performed actions as partial', async ({ mount, page }) => {
        await mount(<ActionsOutcomeIcon actionsPerformed={true} notificationsDelivered={3} notificationsTotal={3} />);
        await expect(page.getByTestId('actions-partially-performed')).toHaveCount(0);
    });
});
