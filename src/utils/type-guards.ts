import {
    type CodeSigningWorkflowDto,
    type CustomSigningWorkflowDto,
    type DocumentSigningWorkflowDto,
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
import { type ContentSigningWorkflowType, isContentSigningWorkflowType } from './signing-workflow-type';

export type ContentSigningWorkflowDto = (DocumentSigningWorkflowDto | CodeSigningWorkflowDto | CustomSigningWorkflowDto) & {
    type: ContentSigningWorkflowType;
};

// ─── Workflow Type Guards ──────────────────────────────────────────────────

export function isTimestampingWorkflow(wf: WorkflowInterface): wf is TimestampingWorkflowDto {
    return wf.type === SigningWorkflowType.Timestamping;
}

export function isContentSigningWorkflow(wf: WorkflowInterface): wf is ContentSigningWorkflowDto {
    return isContentSigningWorkflowType(wf.type);
}

export function isRawSigningWorkflow(wf: WorkflowInterface): wf is RawSigningWorkflowDto {
    return wf.type === SigningWorkflowType.RawSigning;
}

/** Whether the workflow type filters its signing certificate by purpose. Timestamping filters by the qualified-timestamp floor instead. */
export const isCertificatePurposeWorkflowType = (workflowType: SigningWorkflowType) =>
    isContentSigningWorkflowType(workflowType) || workflowType === SigningWorkflowType.RawSigning;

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
