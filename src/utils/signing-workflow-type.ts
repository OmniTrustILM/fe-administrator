import { SigningWorkflowType } from 'types/openapi';

export const workflowTypeLabels: Record<SigningWorkflowType, string> = {
    [SigningWorkflowType.Timestamping]: 'Timestamping',
    [SigningWorkflowType.DocumentSigning]: 'Document Signing',
    [SigningWorkflowType.CodeSigning]: 'Code Signing',
    [SigningWorkflowType.CustomSigning]: 'Custom Signing',
    [SigningWorkflowType.RawSigning]: 'Raw Signing',
};

/** Workflow types that sign content through a signature formatting connector. */
export const contentSigningWorkflowTypes = [
    SigningWorkflowType.DocumentSigning,
    SigningWorkflowType.CodeSigning,
    SigningWorkflowType.CustomSigning,
] as const;

export type ContentSigningWorkflowType = (typeof contentSigningWorkflowTypes)[number];

export const isContentSigningWorkflowType = (workflowType: SigningWorkflowType | undefined): workflowType is ContentSigningWorkflowType => {
    const contentSigningTypes: readonly (SigningWorkflowType | undefined)[] = contentSigningWorkflowTypes;
    return contentSigningTypes.includes(workflowType);
};
