import { vi } from 'vitest';

import AssociateApprovalProfileDialogBody from './AssociateApprovalProfileDialogBody';
import { describeApprovalProfilePicker, elevenApprovalProfiles } from '../test-utils/approvalProfilePickerCases';

vi.mock('react-redux', async () => await import('../test-utils/reactReduxMockModule'));
vi.mock('components/Select', async () => await import('../test-utils/selectMockModule'));

describeApprovalProfilePicker(
    'RA profile AssociateApprovalProfileDialogBody',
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
