import { useCallback, useMemo } from 'react';
import { Controller, FormProvider, useForm, useWatch } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';

import Button from 'components/Button';
import Container from 'components/Container';
import Dialog from 'components/Dialog';
import Select from 'components/Select';

import { actions as approvalProfileActions } from 'ducks/approval-profiles';
import { selectors as enumSelectors, getEnumLabel } from 'ducks/enums';
import { selectors as raProfileSelectors } from 'ducks/ra-profiles';
import { selectors as vaultProfileSelectors } from 'ducks/vault-profiles';

import { PlatformEnum, Resource, type ResourceObjectDto } from 'types/openapi';
import { buildValidationRules } from 'utils/validators-helper';
import { validateRequired } from 'utils/validators';

type Props = Readonly<{
    isOpen: boolean;
    onClose: () => void;
    approvalProfileUuid: string;
    associations: ResourceObjectDto[];
}>;

type FormValues = {
    resource: Resource | undefined;
    objectUuid: string | undefined;
};

const ASSOCIABLE_RESOURCES = [Resource.RaProfiles, Resource.VaultProfiles];

function FieldError({ message }: Readonly<{ message?: string }>) {
    return <p className="mt-1 text-sm text-danger">{message || 'Required Field'}</p>;
}

export default function ApprovalProfileAssociationsDialog({ isOpen, onClose, approvalProfileUuid, associations }: Props) {
    const dispatch = useDispatch();
    const resourceEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.Resource));
    const raProfiles = useSelector(raProfileSelectors.raProfiles);
    const vaultProfiles = useSelector(vaultProfileSelectors.vaultProfiles);

    const methods = useForm<FormValues>({ mode: 'onTouched', defaultValues: { resource: undefined, objectUuid: undefined } });
    const { control, handleSubmit, setValue, reset, formState } = methods;
    const resource = useWatch({ control, name: 'resource' });

    const resourceOptions = useMemo(
        () => ASSOCIABLE_RESOURCES.map((value) => ({ value, label: getEnumLabel(resourceEnum, value) })),
        [resourceEnum],
    );

    const objectOptions = useMemo(() => {
        const objectsByResource: Partial<Record<Resource, { uuid: string; name: string }[]>> = {
            [Resource.RaProfiles]: raProfiles,
            [Resource.VaultProfiles]: vaultProfiles,
        };
        const objects = (resource && objectsByResource[resource]) || [];
        const associatedUuids = new Set(associations.filter((a) => a.resource === resource).map((a) => a.objectUuid));
        return objects.filter((object) => !associatedUuids.has(object.uuid)).map((object) => ({ value: object.uuid, label: object.name }));
    }, [resource, raProfiles, vaultProfiles, associations]);

    const onCancel = useCallback(() => {
        reset();
        onClose();
    }, [reset, onClose]);

    const onSubmit = useCallback(
        (values: FormValues) => {
            const selected = objectOptions.find((option) => option.value === values.objectUuid);
            if (!values.resource || !selected) return;
            dispatch(
                approvalProfileActions.associateApprovalProfileToResource({
                    uuid: approvalProfileUuid,
                    resource: values.resource,
                    associationObjectUuid: selected.value,
                    associationObjectName: selected.label,
                }),
            );
            onCancel();
        },
        [dispatch, approvalProfileUuid, objectOptions, onCancel],
    );

    const body = (
        <FormProvider {...methods}>
            <form onSubmit={handleSubmit(onSubmit)}>
                <Controller
                    name="resource"
                    control={control}
                    rules={buildValidationRules([validateRequired()])}
                    render={({ field, fieldState }) => (
                        <div className="mb-4">
                            <label htmlFor="association-resource-select" className="block text-sm font-medium mb-2 text-content">
                                Select the resource of association
                            </label>
                            <Select
                                id="association-resource-select"
                                options={resourceOptions}
                                value={field.value ?? ''}
                                onBlur={field.onBlur}
                                onChange={(value) => {
                                    field.onChange(value as Resource | undefined);
                                    setValue('objectUuid', undefined);
                                }}
                                placeholder="Select the resource to be associated"
                            />
                            {fieldState.error && fieldState.isTouched && <FieldError message={fieldState.error.message} />}
                        </div>
                    )}
                />
                {resource && (
                    <Controller
                        name="objectUuid"
                        control={control}
                        rules={buildValidationRules([validateRequired()])}
                        render={({ field, fieldState }) => (
                            <div className="mb-4">
                                <label htmlFor="association-object-select" className="block text-sm font-medium mb-2 text-content">
                                    Select {getEnumLabel(resourceEnum, resource)}
                                </label>
                                <Select
                                    id="association-object-select"
                                    options={objectOptions}
                                    isSearchable
                                    value={field.value ?? ''}
                                    onBlur={field.onBlur}
                                    onChange={(value) => field.onChange(value as string | undefined)}
                                    placeholder={`Select ${getEnumLabel(resourceEnum, resource)} to be associated`}
                                />
                                {fieldState.error && fieldState.isTouched && <FieldError message={fieldState.error.message} />}
                            </div>
                        )}
                    />
                )}
                <Container className="flex-row justify-end modal-footer" gap={4}>
                    <Button type="button" variant="outline" color="secondary" disabled={formState.isSubmitting} onClick={onCancel}>
                        Cancel
                    </Button>
                    <Button type="submit" color="primary" disabled={formState.isSubmitting || !formState.isValid}>
                        Associate
                    </Button>
                </Container>
            </form>
        </FormProvider>
    );

    return <Dialog isOpen={isOpen} caption="Associate Profile" body={body} toggle={onCancel} buttons={[]} />;
}
