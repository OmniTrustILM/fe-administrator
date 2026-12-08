import { vi } from 'vitest';

import AssociateApprovalProfileDialogBody from './AssociateApprovalProfileDialogBody';
import { describeApprovalProfilePicker, elevenApprovalProfiles } from '../test-utils/approvalProfilePickerCases';
import { Resource } from 'types/openapi';

vi.mock('react-redux', async () => await import('../test-utils/reactReduxMockModule'));
vi.mock('components/Select', async () => await import('../test-utils/selectMockModule'));

describeApprovalProfilePicker(
    'Vault profile AssociateApprovalProfileDialogBody',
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
