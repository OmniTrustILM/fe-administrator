import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { selectors as customAttributesSelectors } from 'ducks/customAttributes';
import { selectors as signingProfileSelectors } from 'ducks/signing-profiles';
import { Resource, type SigningProfileRequestDto, SigningWorkflowType } from 'types/openapi';
import { collectFormAttributes, collectSignatureAttributes } from 'utils/attributes/attributes';
import { isContentSigningWorkflowType } from 'utils/signing-workflow-type';
import {
    type ContentSigningProfileFormValues,
    collectContentSigningAttributes,
    contentSigningWorkflowRequest,
} from './ContentSigningWorkflowFields';
import { declaredPermissionNamesOf } from './signingRequestAttributePermissions';
import {
    customAttributesEditorId,
    rawSigningWorkflowRequest,
    recordPolicyRequest,
    type SigningProfileFormValues,
    signingOperationAttributesEditorId,
    signingSchemeRequest,
    timestampingAttributesEditorId,
    timestampingWorkflowRequest,
} from './signingProfileFormValues';

export const signingProfileCustomAttributes = customAttributesSelectors.multipleResourceCustomAttributes([Resource.SigningProfiles]);

const isContentSigningProfile = (values: SigningProfileFormValues): values is SigningProfileFormValues & ContentSigningProfileFormValues =>
    isContentSigningWorkflowType(values.workflowType);

/** Builds the profile request from the form values. */
export function useSigningProfileRequest(): (values: SigningProfileFormValues) => SigningProfileRequestDto {
    const customAttributeDescriptors = useSelector(signingProfileCustomAttributes)[Resource.SigningProfiles];
    const signingOperationAttributeFields = useSelector(signingProfileSelectors.signingOperationAttributeFields);
    const timestampingDescriptors = useSelector(signingProfileSelectors.signatureFormattingConnectorAttributeModels);
    const contentSigningDescriptors = useSelector(signingProfileSelectors.contentSigningProfileAndSigningRequestAttributeModels);
    const signingRequestAttributeDescriptors = useSelector(signingProfileSelectors.contentSigningRequestAttributeDescriptors);

    const workflowRequest = useCallback(
        (values: SigningProfileFormValues): SigningProfileRequestDto['workflow'] => {
            if (isContentSigningProfile(values)) {
                return contentSigningWorkflowRequest(
                    values,
                    collectContentSigningAttributes(contentSigningDescriptors, values),
                    declaredPermissionNamesOf(signingRequestAttributeDescriptors),
                );
            }
            if (values.workflowType === SigningWorkflowType.RawSigning) return rawSigningWorkflowRequest(values);
            return timestampingWorkflowRequest(
                values,
                collectFormAttributes(timestampingAttributesEditorId, timestampingDescriptors, values),
            );
        },
        [contentSigningDescriptors, signingRequestAttributeDescriptors, timestampingDescriptors],
    );

    return useCallback(
        (values) => ({
            name: values.name,
            description: values.description || undefined,
            workflow: workflowRequest(values),
            signingScheme: signingSchemeRequest(
                values,
                collectSignatureAttributes(signingOperationAttributesEditorId, signingOperationAttributeFields, values),
            ),
            recordPolicy: recordPolicyRequest(values),
            customAttributes: collectFormAttributes(customAttributesEditorId, customAttributeDescriptors, values),
        }),
        [customAttributeDescriptors, signingOperationAttributeFields, workflowRequest],
    );
}
