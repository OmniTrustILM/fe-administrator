import { describe, it, vi } from 'vitest';

import AssociateApprovalProfileDialogBody from './AssociateApprovalProfileDialogBody';
import { elevenApprovalProfiles, setupApprovalProfilePicker } from '../test-utils/approvalProfilePickerCases';

vi.mock('react-redux', async () => await import('../test-utils/reactReduxMockModule'));
vi.mock('components/Select', async () => await import('../test-utils/selectMockModule'));

describe('RA profile AssociateApprovalProfileDialogBody', () => {
    const picker = setupApprovalProfilePicker(
        {
            approvalProfiles: { profileApprovalList: elevenApprovalProfiles },
            raprofiles: { isAssociatingApprovalProfile: false },
        },
        () => (
            <AssociateApprovalProfileDialogBody
                visible
                onClose={() => {}}
                raProfile={{ uuid: 'ra-1', name: 'RA 1' } as any}
                authorityUuid="auth-1"
                availableApprovalProfileUuids={['ap-1']}
            />
        ),
    );

    it('requests all approval profiles when visible', picker.expectsAllApprovalProfilesRequested);
    it('offers the eleventh approval profile', picker.expectsEleventhApprovalProfileOffered);
    it('renders a searchable select', picker.expectsSearchableSelect);
});
