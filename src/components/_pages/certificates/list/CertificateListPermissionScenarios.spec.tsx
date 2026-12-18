import { test } from '../../../../../playwright/ct-test';
import { expectMenuItemOffered, expectOffered } from 'components/_pages/test-utils/permissionScenarioAssertions';
import {
    administrator,
    createOnly,
    groupMember,
    owner,
    type OfferedControls,
    offeredTitle,
    readOnly,
} from 'components/_pages/test-utils/permissionScenarios';
import CertificateListWithStore from './CertificateListWithStore';

const menuControls = [
    'Import certificates and keys',
    'Override groups',
    'Override owner',
    'Override RA profile',
    'Request early renewal',
    'Archive',
    'Unarchive',
    'Delete',
] as const;
type Control = 'Create' | (typeof menuControls)[number];
const controls: Control[] = ['Create', ...menuControls];
const onSelection: Control[] = [
    'Override groups',
    'Override owner',
    'Override RA profile',
    'Request early renewal',
    'Archive',
    'Unarchive',
    'Delete',
];

// Certificates have owners and the bulk endpoints filter by what each caller may touch, so the server decides every
// action on the selection and only creating and importing follow the profile.
const expectations: OfferedControls<Control>[] = [
    { scenario: administrator, offered: controls },
    { scenario: readOnly, offered: onSelection },
    { scenario: owner, offered: onSelection },
    { scenario: createOnly, offered: controls },
    { scenario: groupMember, offered: onSelection },
];

test.describe('CertificateList actions by permission scenario', () => {
    for (const { scenario, offered } of expectations) {
        test(offeredTitle({ scenario, offered }), async ({ mount, page }) => {
            const component = await mount(<CertificateListWithStore scenario={scenario.name} />);
            await component
                .getByRole('row', { name: /Certificate one/ })
                .getByRole('checkbox')
                .check();

            const header = component.getByTestId('page-header-actions');
            await expectOffered(header.getByRole('button', { name: 'Create', exact: true }), offered.includes('Create'));
            await header.getByRole('button', { name: 'More actions' }).click();
            for (const control of menuControls) {
                await expectMenuItemOffered(page.getByRole('menuitem', { name: control, exact: true }), offered.includes(control));
            }
        });
    }
});
