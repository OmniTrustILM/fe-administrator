import { describe, it, vi } from 'vitest';

import AssociateApprovalProfileDialogBody from './AssociateApprovalProfileDialogBody';
import { elevenApprovalProfiles, setupApprovalProfilePicker } from '../test-utils/approvalProfilePickerCases';
import { Resource } from 'types/openapi';

vi.mock('react-redux', async () => await import('../test-utils/reactReduxMockModule'));
vi.mock('components/Select', async () => await import('../test-utils/selectMockModule'));

describe('Vault profile AssociateApprovalProfileDialogBody', () => {
    const picker = setupApprovalProfilePicker(
        {
            approvalProfiles: { profileApprovalList: elevenApprovalProfiles, isFetchingList: false, isAssociatingApprovalProfile: false },
        },
        () => (
            <AssociateApprovalProfileDialogBody
                visible
                onClose={() => {}}
                resource={Resource.VaultProfiles}
                resourceObject={{ uuid: 'vp-1', name: 'Vault Profile 1' }}
                availableApprovalProfileUuids={['ap-1']}
            />
        ),
    );

    it('requests all approval profiles when visible', picker.expectsAllApprovalProfilesRequested);
    it('offers the eleventh approval profile', picker.expectsEleventhApprovalProfileOffered);
    it('renders a searchable select', picker.expectsSearchableSelect);
});
