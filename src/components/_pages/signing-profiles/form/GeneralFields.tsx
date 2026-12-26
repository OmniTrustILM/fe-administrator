import { type ReactElement, useEffect } from 'react';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import TextInput from 'components/TextInput';
import { actions as signingProfileActions, selectors as signingProfileSelectors } from 'ducks/signing-profiles';
import { SigningProtocol, SigningWorkflowType } from 'types/openapi';
import { contentSigningWorkflowTypes, workflowTypeLabels } from 'utils/signing-workflow-type';
import { validateAlphaNumericWithoutAccents, validateLength, validateRequired } from 'utils/validators';
import { buildValidationRules, getFieldErrorMessage } from 'utils/validators-helper';
import OptionCards from './OptionCards';
import { type SigningProfileFormValues, workflowSpecificDefaults } from './signingProfileFormValues';

const offeredWorkflowTypes = [SigningWorkflowType.Timestamping, ...contentSigningWorkflowTypes, SigningWorkflowType.RawSigning];

/** Why code signing cannot be chosen yet, or nothing once a connector declares a family of it. */
function useCodeSigningUnavailableReason(): string | undefined {
    const declaredWorkflowTypes = useSelector(signingProfileSelectors.declaredWorkflowTypes);
    const isFetching = useSelector(signingProfileSelectors.isFetchingDeclaredWorkflowTypes);
    const hasUnknownTypes = useSelector(signingProfileSelectors.hasUnknownWorkflowTypes);
    if (declaredWorkflowTypes.includes(SigningWorkflowType.CodeSigning)) return undefined;
    if (isFetching) return 'Checking whether a connector declares a code signing family.';
    if (hasUnknownTypes) return 'Not every connector could be read. Reload the page to check for code signing again.';
    return 'Unavailable until a connector declares a code signing family.';
}

interface Props {
    /** Core authorizes the declaration lookup against the profile being edited. */
    signingProfileUuid?: string;
    /** Protocols the edited profile has active. Core turns off each one the chosen workflow cannot carry when the profile is saved. */
    enabledProtocols: SigningProtocol[];
}

export default function GeneralFields({ signingProfileUuid, enabledProtocols }: Readonly<Props>): ReactElement {
    const dispatch = useDispatch();
    const codeSigningUnavailableReason = useCodeSigningUnavailableReason();
    const { control, setValue } = useFormContext<SigningProfileFormValues>();
    const workflowType = useWatch({ control, name: 'workflowType' });

    useEffect(() => {
        dispatch(signingProfileActions.listDeclaredWorkflowTypes({ signingProfileUuid }));
    }, [dispatch, signingProfileUuid]);

    const workflowTypeOptions = offeredWorkflowTypes.map((offered) => ({
        value: offered,
        label: workflowTypeLabels[offered],
        unavailableReason: offered === SigningWorkflowType.CodeSigning ? codeSigningUnavailableReason : undefined,
    }));

    const switchWorkflow = (next: SigningWorkflowType) => {
        setValue('workflowType', next, { shouldDirty: true });
        for (const [name, value] of Object.entries(workflowSpecificDefaults)) {
            setValue(name, value, { shouldDirty: true });
        }
    };

    return (
        <div className="space-y-4">
            <Controller
                name="name"
                control={control}
                rules={buildValidationRules([validateRequired(), validateAlphaNumericWithoutAccents(), validateLength(1, 255)])}
                render={({ field, fieldState }) => (
                    <TextInput
                        {...field}
                        id="signingProfileName"
                        type="text"
                        label="Signing Profile Name"
                        required
                        invalid={fieldState.error && fieldState.isTouched}
                        error={getFieldErrorMessage(fieldState)}
                    />
                )}
            />
            <Controller
                name="description"
                control={control}
                rules={buildValidationRules([validateLength(0, 300)])}
                render={({ field, fieldState }) => (
                    <TextInput
                        {...field}
                        id="description"
                        type="text"
                        label="Description"
                        invalid={fieldState.error && fieldState.isTouched}
                        error={getFieldErrorMessage(fieldState)}
                    />
                )}
            />
            <OptionCards
                name="workflowType"
                label="Signing Workflow Type"
                options={workflowTypeOptions}
                selected={workflowType}
                onSelect={switchWorkflow}
            />
            <div aria-live="polite" data-testid="protocol-warnings">
                {enabledProtocols.includes(SigningProtocol.IlmNative) && workflowType === SigningWorkflowType.Timestamping && (
                    <p className="text-xs text-warning">Saving under the Timestamping workflow deactivates ILM Native on this profile.</p>
                )}
                {enabledProtocols.includes(SigningProtocol.Tsp) && workflowType !== SigningWorkflowType.Timestamping && (
                    <p className="text-xs text-warning">Saving under this workflow deactivates TSP on this profile.</p>
                )}
            </div>
        </div>
    );
}
