import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../../../playwright/ct-test';
import { expectMenuItemOffered, expectOffered } from 'components/_pages/test-utils/permissionScenarioAssertions';
import {
    administrator,
    createOnly,
    groupMember,
    owner,
    type OfferedControls,
    offeredTitle,
    type PermissionScenario,
    readOnly,
} from 'components/_pages/test-utils/permissionScenarios';
import CertificateDetailScenarioWithStore from './CertificateDetailScenarioWithStore';

const menuControls = ['Delete', 'Renew', 'Rekey', 'Revoke', 'Check compliance', 'Archive'] as const;
const buttonControls = ['Update Owner', 'Update Group', 'Update RA Profile'] as const;

type Control = (typeof menuControls)[number] | (typeof buttonControls)[number];
const allControls: Control[] = [...menuControls, ...buttonControls];

const menuItem = (page: Page, label: string) => page.getByRole('menuitem', { name: label, exact: true });
const openActionsMenu = (component: Locator) => component.getByRole('button', { name: 'More actions' }).click();

// An owner holds update and archive on the certificate it owns, but deleting, renewing, revoking and the compliance check
// still need a grant.
const expectations: OfferedControls<Control>[] = [
    { scenario: administrator, offered: allControls },
    { scenario: readOnly, offered: [] },
    { scenario: owner, offered: ['Archive', 'Update Owner', 'Update Group', 'Update RA Profile'] },
    { scenario: createOnly, offered: [] },
    { scenario: groupMember, offered: [] },
];

test.describe('CertificateDetail actions by permission scenario', () => {
    for (const { scenario, offered } of expectations) {
        test(offeredTitle({ scenario, offered }), async ({ mount, page }) => {
            const component = await mount(<CertificateDetailScenarioWithStore scenario={scenario.name} />);

            // Hovering for each denial reason must not overlap, so the buttons are checked one after another.
            for (const control of buttonControls) {
                await expectOffered(component.getByRole('button', { name: control, exact: true }), offered.includes(control));
            }
            await openActionsMenu(component);
            for (const control of menuControls) {
                await expectMenuItemOffered(menuItem(page, control), offered.includes(control));
            }
        });
    }
});

// An owner holds archive but not issue, so it may unarchive its certificate but neither issue nor complete it.
const stateGated = [
    { variant: 'requested', control: 'Issue', permitted: [administrator] },
    { variant: 'registered', control: 'Complete', permitted: [administrator] },
    { variant: 'archived', control: 'Unarchive', permitted: [administrator, owner] },
] as const;

test.describe('CertificateDetail state-gated actions by permission scenario', () => {
    for (const { variant, control, permitted } of stateGated) {
        for (const scenario of [administrator, readOnly, owner]) {
            const offered = (permitted as readonly PermissionScenario[]).includes(scenario);
            test(`${offered ? 'offers' : 'withholds'} ${control} on a ${variant} certificate to a ${scenario.name}`, async ({
                mount,
                page,
            }) => {
                const component = await mount(<CertificateDetailScenarioWithStore scenario={scenario.name} variant={variant} />);

                await openActionsMenu(component);
                await expectMenuItemOffered(menuItem(page, control), offered);
            });
        }
    }
});

test.describe('CertificateDetail page header across tabs', () => {
    test('keeps the actions on another tab, where Renew still opens its dialog', async ({ mount, page }) => {
        const component = await mount(<CertificateDetailScenarioWithStore scenario={administrator.name} />);

        await component.getByRole('tab', { name: 'Attributes', exact: true }).click();
        await openActionsMenu(component);
        await menuItem(page, 'Renew').click();

        await expect(page.getByRole('dialog', { name: 'Renew Certificate' })).toBeVisible();
    });
});
