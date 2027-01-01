import { describe, expect, test } from 'vitest';
import { SigningWorkflowType } from 'types/openapi';
import { newFormValues, recordPolicyRequest } from './signingProfileFormValues';

describe('recordPolicyRequest', () => {
    test.each([
        { workflowType: SigningWorkflowType.Timestamping, recorded: true },
        { workflowType: SigningWorkflowType.DocumentSigning, recorded: true },
        { workflowType: SigningWorkflowType.CodeSigning, recorded: true },
        { workflowType: SigningWorkflowType.CustomSigning, recorded: true },
        { workflowType: SigningWorkflowType.RawSigning, recorded: false },
    ])('sends recordSignedDocument $recorded for $workflowType when recording is chosen', ({ workflowType, recorded }) => {
        const values = { ...newFormValues({}), workflowType, recordingEnabled: true, recordSignedDocument: true };

        expect(recordPolicyRequest(values).recordSignedDocument).toBe(recorded);
    });
});
