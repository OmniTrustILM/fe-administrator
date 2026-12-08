import {
    type ContentSigningWorkflowDto,
    type ManagedSigningSchemeInterface,
    ManagedSigningType,
    type RawSigningWorkflowDto,
    SigningScheme,
    type SigningSchemeInterface,
    SigningWorkflowType,
    type StaticKeyManagedSigningDto,
    type TimestampingWorkflowDto,
    type WorkflowInterface,
} from 'types/openapi';

// ─── Workflow Type Guards ──────────────────────────────────────────────────

export function isTimestampingWorkflow(wf: WorkflowInterface): wf is TimestampingWorkflowDto {
    return wf.type === SigningWorkflowType.Timestamping;
}

export function isContentSigningWorkflow(wf: WorkflowInterface): wf is ContentSigningWorkflowDto {
    return wf.type === SigningWorkflowType.ContentSigning;
}

export function isRawSigningWorkflow(wf: WorkflowInterface): wf is RawSigningWorkflowDto {
    return wf.type === SigningWorkflowType.RawSigning;
}

/** Whether the workflow type filters its signing certificate by purpose. Timestamping filters by the qualified-timestamp floor instead. */
export const isCertificatePurposeWorkflowType = (workflowType: SigningWorkflowType) =>
    workflowType === SigningWorkflowType.ContentSigning || workflowType === SigningWorkflowType.RawSigning;

export function isCertificatePurposeWorkflow(wf: WorkflowInterface): wf is ContentSigningWorkflowDto | RawSigningWorkflowDto {
    return isCertificatePurposeWorkflowType(wf.type);
}

// ─── Signing Scheme Type Guards ──────────────────────────────────────────────

export function isStaticKeyManagedSigning(sc: SigningSchemeInterface): sc is StaticKeyManagedSigningDto {
    return (
        sc.signingScheme === SigningScheme.Managed &&
        (sc as ManagedSigningSchemeInterface).managedSigningType === ManagedSigningType.StaticKey
    );
}
