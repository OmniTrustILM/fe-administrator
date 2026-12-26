import { getAttributeEditorErrorKey } from 'components/Attributes/AttributeEditor/attributeEditorKeys';
import type { AttributeDescriptorModel } from 'types/attributes';
import { SigningWorkflowType } from 'types/openapi';
import { isContentSigningWorkflowType } from 'utils/signing-workflow-type';
import { contentSigningAttributesEditorId } from './ContentSigningWorkflowFields';
import { customAttributesEditorId, timestampingAttributesEditorId } from './signingProfileFormValues';

export interface RefusableField {
    formFieldPath: string;
    tabKey: string;
}

type NamedField = [name: string, field: RefusableField | undefined];

const allowedSigningRequestAttributesPath = 'workflow.allowedSigningRequestAttributes';

function editorFields(editorId: string, tabKey: string, descriptors: AttributeDescriptorModel[]): NamedField[] {
    return descriptors.map((descriptor) => {
        const formFieldPath = getAttributeEditorErrorKey(editorId, descriptor);
        return [descriptor.name, formFieldPath === undefined ? undefined : { formFieldPath, tabKey }];
    });
}

/**
 * The fields of the chosen workflow and the custom attributes, by the name a cause of Core's refusal gives. A name that a workflow
 * attribute and a custom attribute share, or that a hidden attribute carries, stays out, so the alert lists its cause.
 */
export function refusableFieldsOf(
    workflowType: SigningWorkflowType,
    descriptors: {
        contentSigning: AttributeDescriptorModel[];
        allowsSigningRequestAttributes: boolean;
        timestamping: AttributeDescriptorModel[];
        custom: AttributeDescriptorModel[];
    },
): Map<string, RefusableField> {
    const workflowFields: NamedField[] = [];
    if (isContentSigningWorkflowType(workflowType)) {
        workflowFields.push(...editorFields(contentSigningAttributesEditorId, 'workflow', descriptors.contentSigning));
        if (descriptors.allowsSigningRequestAttributes) {
            workflowFields.push([
                allowedSigningRequestAttributesPath,
                { formFieldPath: 'allowedSigningRequestAttributes', tabKey: 'workflow' },
            ]);
        }
    }
    if (workflowType === SigningWorkflowType.Timestamping) {
        workflowFields.push(...editorFields(timestampingAttributesEditorId, 'workflow', descriptors.timestamping));
    }
    const customFields = editorFields(customAttributesEditorId, 'custom-attributes', descriptors.custom);
    const customNames = new Set(customFields.map(([name]) => name));
    const sharedNames = new Set(workflowFields.map(([name]) => name).filter((name) => customNames.has(name)));
    const fields = new Map<string, RefusableField>();
    for (const [name, field] of [...customFields, ...workflowFields]) {
        if (field && !sharedNames.has(name)) fields.set(name, field);
    }
    return fields;
}
