import { test, expect } from 'playwright/ct-test';
import {
    RECIPIENT_TYPE_USER_DESCRIPTION as USER_DESCRIPTION,
    recipientTypeEnumWithUserDescription as enumsWithDescription,
} from '../notificationProfileTestFixtures';
import { NotificationProfileFormTestWrapper } from './NotificationProfileFormTestWrapper';

test.describe('NotificationProfileForm - Object recipient type', () => {
    test('Object option appears in the Recipient Type dropdown', async ({ mount, page }) => {
        await mount(<NotificationProfileFormTestWrapper />);
        await page.getByTestId('select-recipientType-trigger').click();
        await expect(page.getByRole('option', { name: 'Object', exact: true })).toBeVisible();
    });

    test('selecting Object hides Recipients field', async ({ mount, page }) => {
        await mount(<NotificationProfileFormTestWrapper />);

        // Pick User first to make sure Recipients shows up
        await page.getByTestId('select-recipientType-trigger').click();
        await page.getByRole('option', { name: 'User', exact: true }).click();
        await expect(page.getByText('Notification Recipients')).toBeVisible();

        // Switch to Object — recipients should disappear
        await page.getByTestId('select-recipientType-trigger').click();
        await page.getByRole('option', { name: 'Object', exact: true }).click();
        await expect(page.getByText('Notification Recipients')).not.toBeVisible();
    });

    test('selecting Object disables internal notifications switch', async ({ mount, page }) => {
        await mount(<NotificationProfileFormTestWrapper />);

        await page.getByTestId('select-recipientType-trigger').click();
        await page.getByRole('option', { name: 'Object', exact: true }).click();

        const switchEl = page.locator('#internalNotification');
        await expect(switchEl).toBeDisabled();
    });

    test('Object resets internal notifications to off', async ({ mount, page }) => {
        await mount(<NotificationProfileFormTestWrapper />);

        // Enable internal notifications through the visible switch track: the input itself is
        // visually hidden (sr-only), and force-clicking it does not toggle on Firefox and WebKit.
        await page.getByTestId('select-recipientType-trigger').click();
        await page.getByRole('option', { name: 'User', exact: true }).click();
        const switchEl = page.locator('#internalNotification');
        await page.locator('label:has(#internalNotification)').click();
        await expect(switchEl).toBeChecked();

        // Switch to Object — must be off and disabled
        await page.getByTestId('select-recipientType-trigger').click();
        await page.getByRole('option', { name: 'Object', exact: true }).click();
        await expect(switchEl).not.toBeChecked();
        await expect(switchEl).toBeDisabled();
    });
});

test.describe('NotificationProfileForm - recipient type description', () => {
    const helpField = (page: import('@playwright/test').Page) => page.getByTestId('select-recipientType-selected-description');

    test('no inline help when the selected recipient type has no description', async ({ mount, page }) => {
        // The form defaults to the "None" recipient type, which has no description.
        await mount(<NotificationProfileFormTestWrapper platformEnumsOverride={enumsWithDescription} />);
        await expect(helpField(page)).toHaveCount(0);
    });

    test('dropdown options show the description teaser', async ({ mount, page }) => {
        await mount(<NotificationProfileFormTestWrapper platformEnumsOverride={enumsWithDescription} />);

        await page.getByTestId('select-recipientType-trigger').click();
        await expect(page.getByText(USER_DESCRIPTION)).toBeVisible();
    });

    test('selected value shows its full description as inline help beneath the field', async ({ mount, page }) => {
        await mount(<NotificationProfileFormTestWrapper platformEnumsOverride={enumsWithDescription} />);

        await page.getByTestId('select-recipientType-trigger').click();
        // The option's accessible name now includes the description teaser, so match by substring.
        await page.getByRole('option', { name: 'User' }).click();

        await expect(helpField(page)).toBeVisible();
        await expect(helpField(page)).toHaveText(USER_DESCRIPTION);
    });

    test('inline help disappears when switching to a type without a description', async ({ mount, page }) => {
        await mount(<NotificationProfileFormTestWrapper platformEnumsOverride={enumsWithDescription} />);

        await page.getByTestId('select-recipientType-trigger').click();
        await page.getByRole('option', { name: 'User' }).click();
        await expect(helpField(page)).toBeVisible();

        await page.getByTestId('select-recipientType-trigger').click();
        await page.getByRole('option', { name: 'Owner', exact: true }).click();
        await expect(helpField(page)).toHaveCount(0);
    });
});

/**
 * Toggles a category through its visible switch track: the input itself is visually hidden
 * (sr-only), and force-clicking it does not toggle on Firefox and WebKit.
 */
const toggleCategory = (page: import('@playwright/test').Page, category: string) =>
    page.locator(`label:has(#eventDataCategory-${category})`).click();

test.describe('NotificationProfileForm - Event data categories', () => {
    test('renders all four category switches unchecked with help texts', async ({ mount, page }) => {
        await mount(<NotificationProfileFormTestWrapper />);

        for (const category of ['customAttributes', 'metadata', 'associations', 'objectContent']) {
            await expect(page.getByTestId(`eventDataCategory-${category}`)).toBeVisible();
            await expect(page.locator(`#eventDataCategory-${category}`)).not.toBeChecked();
        }
        await expect(page.getByText('Custom attributes', { exact: true })).toBeVisible();
        await expect(page.getByText("Include the event object's custom attribute values")).toBeVisible();
        await expect(page.getByText('Include owner, groups, and RA profile references')).toBeVisible();
    });

    test('toggling a category checks and unchecks it', async ({ mount, page }) => {
        await mount(<NotificationProfileFormTestWrapper />);

        const categorySwitch = page.locator('#eventDataCategory-metadata');
        await toggleCategory(page, 'metadata');
        await expect(categorySwitch).toBeChecked();
        await toggleCategory(page, 'metadata');
        await expect(categorySwitch).not.toBeChecked();
    });
});

const capturedPayload = async (page: import('@playwright/test').Page, actionType: string) =>
    page.evaluate((type) => {
        const actions =
            (globalThis as unknown as { __dispatchedActions?: { type: string; payload?: unknown }[] }).__dispatchedActions ?? [];
        return (actions.findLast((action) => action.type === type)?.payload ?? null) as Record<string, unknown> | null;
    }, actionType);

const editProfile = {
    uuid: 'np-1',
    name: 'Edited Profile',
    version: 1,
    recipientType: 'none' as const,
    internalNotification: false,
    notificationInstance: { uuid: 'ni-1', name: 'Email Instance' },
    eventDataCategories: ['metadata' as const],
};

test.describe('NotificationProfileForm - event data category payloads', () => {
    test('create sends the selection in canonical order', async ({ mount, page }) => {
        await mount(<NotificationProfileFormTestWrapper />);

        // TextInput is readOnly until focused (autofill guard); focus first.
        await page.locator('#name').click();
        await page.locator('#name').fill('payload-profile');
        await page.getByTestId('select-notificationInstance-trigger').click();
        await page.getByRole('option', { name: 'Email Instance', exact: true }).click();
        // Toggle in reverse canonical order; the payload must come out canonical.
        await toggleCategory(page, 'objectContent');
        await toggleCategory(page, 'customAttributes');
        await expect(page.locator('#eventDataCategory-objectContent')).toBeChecked();
        await expect(page.locator('#eventDataCategory-customAttributes')).toBeChecked();
        await page.getByRole('button', { name: 'Create' }).click();

        await expect
            .poll(async () => {
                const payload = await capturedPayload(page, 'notificationProfiles/createNotificationProfile');
                return (payload?.notificationProfileAddRequest as Record<string, unknown> | undefined)?.eventDataCategories ?? null;
            })
            .toEqual(['customAttributes', 'objectContent']);
    });

    test('an untouched selection is omitted from the update request', async ({ mount, page }) => {
        await mount(<NotificationProfileFormTestWrapper notificationProfile={editProfile} />);

        await page.locator('#description').click();
        await page.locator('#description').fill('only the description changes');
        await expect(page.locator('#eventDataCategory-metadata')).toBeChecked();
        await page.getByRole('button', { name: 'Save' }).click();

        await expect
            .poll(async () => {
                const payload = await capturedPayload(page, 'notificationProfiles/updateNotificationProfile');
                const request = payload?.notificationProfileEditRequest as Record<string, unknown> | undefined;
                return request ? Object.hasOwn(request, 'eventDataCategories') : null;
            })
            .toBe(false);
    });

    test('clearing every category sends an empty list', async ({ mount, page }) => {
        await mount(<NotificationProfileFormTestWrapper notificationProfile={editProfile} />);

        await expect(page.locator('#eventDataCategory-metadata')).toBeChecked();
        await toggleCategory(page, 'metadata');
        await page.getByRole('button', { name: 'Save' }).click();

        await expect
            .poll(async () => {
                const payload = await capturedPayload(page, 'notificationProfiles/updateNotificationProfile');
                return (payload?.notificationProfileEditRequest as Record<string, unknown> | undefined)?.eventDataCategories ?? null;
            })
            .toEqual([]);
    });

    test('a refetch landing after mount does not manufacture a stale category change', async ({ mount, page }) => {
        await mount(<NotificationProfileFormTestWrapper notificationProfile={{ ...editProfile, eventDataCategories: [] }} />);

        // The user edits an unrelated field, then the detail refetch lands with categories a
        // concurrent operator enabled meanwhile.
        await page.locator('#description').click();
        await page.locator('#description').fill('concurrent edit survivor');
        await page.evaluate((profile) => {
            (globalThis as unknown as { __setTestProfile: (p: unknown) => void }).__setTestProfile(profile);
        }, editProfile);

        // The pristine switch re-baselines to the refreshed profile; the dirty edit survives.
        await expect(page.locator('#eventDataCategory-metadata')).toBeChecked();
        await expect(page.locator('#description')).toHaveValue('concurrent edit survivor');

        await page.getByRole('button', { name: 'Save' }).click();
        await expect
            .poll(async () => {
                const payload = await capturedPayload(page, 'notificationProfiles/updateNotificationProfile');
                const request = payload?.notificationProfileEditRequest as Record<string, unknown> | undefined;
                return request ? Object.hasOwn(request, 'eventDataCategories') : null;
            })
            .toBe(false);
    });
});

test.describe('NotificationProfileForm - frequency', () => {
    const fillFrequency = async (page: import('@playwright/test').Page, value: string) => {
        await page.locator('#frequency').click();
        await page.locator('#frequency').fill(value);
        await page.locator('#frequency').blur();
    };

    for (const value of ['0h', '0d', '0d 0h']) {
        test(`a zero frequency (${value}) is refused at the field`, async ({ mount, page }) => {
            await mount(<NotificationProfileFormTestWrapper />);
            await fillFrequency(page, value);
            await expect(page.getByText('Frequency must be positive')).toBeVisible();
        });
    }

    test('a frequency in hours or days is accepted', async ({ mount, page }) => {
        await mount(<NotificationProfileFormTestWrapper />);
        await fillFrequency(page, '0d 4h');
        await expect(page.getByText('Frequency must be positive')).toHaveCount(0);
        await expect(page.getByText('Enter duration in format: 0d 0h')).toBeVisible();
    });
});
