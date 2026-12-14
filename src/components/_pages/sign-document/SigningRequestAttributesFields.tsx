import AttributeEditor from 'components/Attributes/AttributeEditor';
import { readableGroupTitle } from 'components/_pages/signing-profiles/form/signingRequestAttributePermissions';
import type { AttributeDescriptorModel, AttributeResponseModel } from 'types/attributes';
import { signDocumentAttributesEditorId } from './signDocumentRequest';

type Props = {
    failedFetch?: { reason?: string };
    /** Whether the store holds a successful listing for the selected profile's connector, family and level. */
    descriptorsMatchWorkflow: boolean;
    allowedDescriptors: AttributeDescriptorModel[];
    /** The profile's own values, which the form shows until the tester overrides them. */
    profileValues?: AttributeResponseModel[];
};

/** The signing request attributes the profile lets a request set, as editable overrides of its own values. */
export default function SigningRequestAttributesFields({
    failedFetch,
    descriptorsMatchWorkflow,
    allowedDescriptors,
    profileValues,
}: Readonly<Props>) {
    if (failedFetch) {
        return (
            <p role="alert" className="text-xs text-danger">
                Failed to list the signing request attributes{failedFetch.reason ? `: ${failedFetch.reason}` : ''}
            </p>
        );
    }
    if (!descriptorsMatchWorkflow) return null;
    if (allowedDescriptors.length === 0) {
        return <p className="text-xs text-content-subtle">No signing request attributes allowed on this signing profile.</p>;
    }
    return (
        <AttributeEditor
            id={signDocumentAttributesEditorId}
            attributeDescriptors={allowedDescriptors}
            attributes={profileValues}
            groupTitle={readableGroupTitle}
            collapsibleGroups
        />
    );
}
