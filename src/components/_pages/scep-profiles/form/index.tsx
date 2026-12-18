import AttributeEditor from 'components/Attributes/AttributeEditor';
import TabLayout from 'components/Layout/TabLayout';
import ProgressButton from 'components/ProgressButton';

import Widget from 'components/Widget';

import { actions as connectorActions } from 'ducks/connectors';
import { actions as customAttributesActions, selectors as customAttributesSelectors } from 'ducks/customAttributes';
import { actions as raProfileActions, selectors as raProfileSelectors } from 'ducks/ra-profiles';
import { actions as scepProfileActions, selectors as scepProfileSelectors } from 'ducks/scep-profiles';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRunOnSuccessfulFinish } from 'utils/common-hooks';
import { Controller, FormProvider, useForm, useWatch } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import { useParams } from 'react-router';
import Select from 'components/Select';
import Button from 'components/Button';
import Container from 'components/Container';
import Switch from 'components/Switch';
import type { AttributeDescriptorModel } from 'types/attributes';
import type { RaProfileSimplifiedModel } from 'types/ra-profiles';
import type { ScepProfileAddRequestModel, ScepProfileEditRequestModel, ScepProfileResponseModel } from 'types/scep-profiles';

import { collectFormAttributes, mapProfileAttribute, transformAttributes } from 'utils/attributes/attributes';

import { validateAlphaNumericWithoutAccents, validateInteger, validateLength, validateRequired } from 'utils/validators';
import { buildValidationRules, getFieldErrorMessage } from 'utils/validators-helper';
import { PlatformEnum, ProtocolChallengeSource, Resource } from 'types/openapi';
import { selectors as enumSelectors, getEnumAsSelectOptions, getEnumLabel } from 'ducks/enums';
import CertificateField from '../CertificateField';
import useAttributeEditor, { buildGroups, withStoredOptions } from 'utils/widget';
import CertificateAssociationsFormWidget from 'components/CertificateAssociationsFormWidget/CertificateAssociationsFormWidget';
import { deepEqual } from 'utils/deep-equal';
import TextInput from 'components/TextInput';

type ScepProfileFormProps = Readonly<{
    scepProfileId?: string;
    onCancel?: () => void;
    onSuccess?: () => void;
}>;

type FormValues = {
    name: string;
    description: string;
    renewalThreshold: string;
    includeCaCertificate: boolean;
    includeCaCertificateChain: boolean;
    challengeSource: ProtocolChallengeSource;
    enableChallengePassword: boolean;
    challengePassword: string;
    enableIntune: boolean;
    intuneTenant: string;
    intuneApplicationId: string;
    intuneApplicationKey: string;
    raProfile: string;
    certificate: string;
    owner: string;
    groups: { value: string; label: string }[];
    deletedAttributes: string[];
} & Record<`__attributes__${string}`, unknown>;

export default function ScepProfileForm({ scepProfileId, onCancel, onSuccess }: ScepProfileFormProps) {
    const dispatch = useDispatch();

    const { id: routeId } = useParams();
    const id = scepProfileId || routeId;

    const editMode = useMemo(() => !!id, [id]);

    const scepProfileSelector = useSelector(scepProfileSelectors.scepProfile);

    const raProfiles = useSelector(raProfileSelectors.raProfiles);
    const raProfileIssuanceAttrDescs = useSelector(raProfileSelectors.issuanceAttributes);
    const certificates = useSelector(scepProfileSelectors.caCertificates);

    const isFetchingDetail = useSelector(scepProfileSelectors.isFetchingDetail);
    const isCreating = useSelector(scepProfileSelectors.isCreating);
    const isUpdating = useSelector(scepProfileSelectors.isUpdating);
    const createScepProfileSucceeded = useSelector(scepProfileSelectors.createScepProfileSucceeded);
    const updateScepProfileSucceeded = useSelector(scepProfileSelectors.updateScepProfileSucceeded);

    const isFetchingRaProfilesList = useSelector(raProfileSelectors.isFetchingList);
    const isFetchingIssuanceAttributes = useSelector(raProfileSelectors.isFetchingIssuanceAttributes);
    const isFetchingResourceCustomAttributes = useSelector(customAttributesSelectors.isFetchingResourceCustomAttributes);

    const multipleResourceCustomAttributes = useSelector(
        customAttributesSelectors.multipleResourceCustomAttributes([Resource.ScepProfiles, Resource.Certificates]),
    );
    const challengeSourceEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.ProtocolChallengeSource));
    const [userOptions, setUserOptions] = useState<{ value: string; label: string }[]>([]);
    const [groupOptions, setGroupOptions] = useState<{ value: string; label: string }[]>([]);
    const storedAssociations = editMode ? scepProfileSelector?.certificateAssociations : undefined;
    const storedOwnerUuid = storedAssociations?.ownerUuid;
    const storedGroupUuids = storedAssociations?.groupUuids;
    const ownerOptions = useMemo(
        () => withStoredOptions(userOptions, storedOwnerUuid ? [storedOwnerUuid] : []),
        [userOptions, storedOwnerUuid],
    );
    const groupSelectOptions = useMemo(() => withStoredOptions(groupOptions, storedGroupUuids ?? []), [groupOptions, storedGroupUuids]);
    const [issueGroupAttributesCallbackAttributes, setIssueGroupAttributesCallbackAttributes] = useState<AttributeDescriptorModel[]>([]);

    const [scepProfile, setScepProfile] = useState<ScepProfileResponseModel>();
    const [raProfile, setRaProfile] = useState<RaProfileSimplifiedModel>();
    const [intune, setIntune] = useState(false);

    const isBusy = useMemo(() => isFetchingDetail || isCreating || isUpdating, [isFetchingDetail, isCreating, isUpdating]);

    const previousIdRef = useRef<string | undefined>(undefined);

    useEffect(() => {
        if (editMode && id) {
            // Fetch if id changed or if we don't have the correct profile loaded
            if (previousIdRef.current !== id || scepProfileSelector?.uuid !== id) {
                dispatch(scepProfileActions.getScepProfile({ uuid: id }));
                previousIdRef.current = id;
            }
        } else {
            previousIdRef.current = undefined;
        }

        if (editMode && scepProfileSelector && scepProfileSelector.uuid === id) {
            setIntune(scepProfileSelector.enableIntune ?? false);
            setScepProfile(scepProfileSelector);
            setRaProfile(scepProfileSelector.raProfile);
        }
    }, [dispatch, id, editMode, scepProfileSelector]);

    useEffect(() => {
        dispatch(
            customAttributesActions.loadMultipleResourceCustomAttributes([
                { resource: Resource.ScepProfiles, customAttributes: [] },
                { resource: Resource.Certificates, customAttributes: [] },
            ]),
        );
    }, [dispatch]);

    useEffect(() => {
        dispatch(raProfileActions.listRaProfiles());
    }, [dispatch]);

    useEffect(() => {
        dispatch(scepProfileActions.listScepCaCertificates(intune));
    }, [dispatch, intune]);

    useEffect(() => {
        // Descriptors left from another RA profile must not stand in for these, least of all when this RA profile has no
        // authority to list them from.
        dispatch(raProfileActions.clearIssuanceAttributesDescriptors());
        if (raProfile?.authorityInstanceUuid) {
            dispatch(
                raProfileActions.listIssuanceAttributeDescriptors({ authorityUuid: raProfile.authorityInstanceUuid, uuid: raProfile.uuid }),
            );
        }
    }, [dispatch, raProfile]);

    // The profile's own RA profile stays an option while the list is loading, has failed or does not contain it.
    const optionsForRaProfiles = useMemo(() => {
        const options = raProfiles.map((raProfile) => ({
            value: raProfile.uuid,
            label: raProfile.name,
        }));
        const stored = editMode ? scepProfileSelector?.raProfile : undefined;
        if (stored && !options.some((option) => option.value === stored.uuid)) {
            options.push({ value: stored.uuid, label: stored.name });
        }
        return options;
    }, [raProfiles, editMode, scepProfileSelector?.raProfile]);

    const defaultValues = useMemo(() => {
        const initialAssociatedAttributes = mapProfileAttribute(
            scepProfile,
            multipleResourceCustomAttributes,
            Resource.Certificates,
            'certificateAssociations.customAttributes',
            '__attributes__certificateAssociatedAttributes__',
        );
        const initialCustomAttributes = mapProfileAttribute(
            scepProfile,
            multipleResourceCustomAttributes,
            Resource.ScepProfiles,
            'customAttributes',
            '__attributes__customScepProfile__',
        );

        const transformedInitialAssociatedAttributes = transformAttributes(initialAssociatedAttributes ?? []);
        const transformedInitialCustomAttributes = transformAttributes(initialCustomAttributes ?? []);

        return {
            name: editMode ? scepProfileSelector?.name || '' : '',
            description: editMode ? scepProfileSelector?.description || '' : '',
            renewalThreshold: editMode ? (scepProfileSelector?.renewThreshold || 0).toString() : '0',
            includeCaCertificate: editMode ? scepProfileSelector?.includeCaCertificate || false : false,
            includeCaCertificateChain: editMode ? scepProfileSelector?.includeCaCertificateChain || false : false,
            challengeSource: (editMode && scepProfileSelector?.challengeSource) || ProtocolChallengeSource.ProtocolDefault,
            enableChallengePassword: editMode ? (scepProfileSelector?.enableChallengePassword ?? false) : false,
            enableIntune: editMode ? (scepProfileSelector?.enableIntune ?? false) : false,
            intuneTenant: editMode ? (scepProfileSelector?.intuneTenant ?? '') : '',
            intuneApplicationId: editMode ? (scepProfileSelector?.intuneApplicationId ?? '') : '',
            intuneApplicationKey: '',
            challengePassword: '',
            raProfile: editMode ? (scepProfileSelector?.raProfile?.uuid ?? '') : '',
            certificate: editMode && scepProfileSelector?.caCertificate ? scepProfileSelector.caCertificate.uuid : '',
            owner: storedOwnerUuid ?? '',
            groups: buildGroups(groupSelectOptions, storedGroupUuids),
            deletedAttributes: [] as string[],
            ...transformedInitialAssociatedAttributes,
            ...transformedInitialCustomAttributes,
        };
    }, [
        editMode,
        scepProfileSelector,
        storedOwnerUuid,
        storedGroupUuids,
        groupSelectOptions,
        multipleResourceCustomAttributes,
        scepProfile,
    ]);

    const methods = useForm<FormValues>({
        defaultValues,
        mode: 'onChange',
    });

    const {
        handleSubmit,
        control,
        formState: { isSubmitting, isValid },
        setValue,
        getValues,
        reset,
    } = methods;

    const watchedEnableIntune = useWatch({
        control,
        name: 'enableIntune',
    });

    const watchedEnableChallengePassword = useWatch({
        control,
        name: 'enableChallengePassword',
    });

    const watchedChallengeSource = useWatch({
        control,
        name: 'challengeSource',
    });
    const isRegistrationChallengeSource = watchedChallengeSource === ProtocolChallengeSource.CertificateRegistration;

    const challengeSourceOptions = useMemo(() => {
        const fromPlatformEnum = getEnumAsSelectOptions(challengeSourceEnum);
        return fromPlatformEnum.length > 0
            ? fromPlatformEnum
            : Object.values(ProtocolChallengeSource).map((source) => ({
                  value: source,
                  label: getEnumLabel(challengeSourceEnum, source),
              }));
    }, [challengeSourceEnum]);

    const effectiveEnableChallengePassword = !isRegistrationChallengeSource && watchedEnableChallengePassword;
    const effectiveEnableIntune = !isRegistrationChallengeSource && watchedEnableIntune;

    const challengePasswordRequired =
        effectiveEnableChallengePassword && !(editMode && (scepProfileSelector?.enableChallengePassword ?? false));
    const intuneKeyRequired = effectiveEnableIntune && !(editMode && (scepProfileSelector?.enableIntune ?? false));

    useEffect(() => {
        setIntune(effectiveEnableIntune);
    }, [effectiveEnableIntune]);

    const onSubmit = useCallback(
        (values: FormValues) => {
            const commonFields = {
                description: values.description,
                renewalThreshold: Number.parseInt(values.renewalThreshold, 10),
                includeCaCertificate: values.includeCaCertificate,
                includeCaCertificateChain: values.includeCaCertificateChain,
                challengeSource: values.challengeSource,
                enableChallengePassword:
                    values.challengeSource !== ProtocolChallengeSource.CertificateRegistration && values.enableChallengePassword,
                challengePassword:
                    values.challengeSource !== ProtocolChallengeSource.CertificateRegistration && values.enableChallengePassword
                        ? values.challengePassword || undefined
                        : undefined,
                enableIntune: values.challengeSource !== ProtocolChallengeSource.CertificateRegistration && values.enableIntune,
                intuneTenant: values.intuneTenant,
                intuneApplicationId: values.intuneApplicationId,
                intuneApplicationKey: values.intuneApplicationKey,
                caCertificateUuid: values.certificate,
                issueCertificateAttributes: collectFormAttributes(
                    'issuanceAttributes',
                    [...(raProfileIssuanceAttrDescs ?? []), ...issueGroupAttributesCallbackAttributes],
                    values,
                ),
                customAttributes: collectFormAttributes(
                    'customScepProfile',
                    multipleResourceCustomAttributes[Resource.ScepProfiles],
                    values,
                ),
                certificateAssociations: {
                    ownerUuid: values.owner,
                    groupUuids: values.groups.map((group) => group.value),
                    customAttributes: collectFormAttributes(
                        'certificateAssociatedAttributes',
                        multipleResourceCustomAttributes[Resource.Certificates],
                        values,
                    ),
                },
                raProfileUuid: values.raProfile || undefined,
            };

            if (editMode) {
                if (!id) return;
                const editRequest: ScepProfileEditRequestModel = commonFields;
                dispatch(
                    scepProfileActions.updateScepProfile({
                        uuid: id,
                        updateScepRequest: editRequest,
                    }),
                );
            } else {
                const addRequest: ScepProfileAddRequestModel = {
                    name: values.name,
                    ...commonFields,
                };
                dispatch(scepProfileActions.createScepProfile(addRequest));
            }
        },
        [dispatch, editMode, id, raProfileIssuanceAttrDescs, issueGroupAttributesCallbackAttributes, multipleResourceCustomAttributes],
    );

    const onRaProfileChange = useCallback(
        (value: string) => {
            dispatch(connectorActions.clearCallbackData());
            setIssueGroupAttributesCallbackAttributes([]);

            if (!value) {
                setRaProfile(undefined);
                dispatch(raProfileActions.clearIssuanceAttributesDescriptors());
                const formValues = getValues();
                Object.keys(formValues).forEach((key) => {
                    if (key.startsWith('__attributes__issuanceAttributes__')) {
                        setValue(key as `__attributes__${string}`, undefined);
                    }
                });
                return;
            }

            const stored = scepProfileSelector?.raProfile;
            setRaProfile(raProfiles.find((p) => p.uuid === value) ?? (stored?.uuid === value ? stored : undefined));

            if (scepProfile) {
                setScepProfile({
                    ...scepProfile,
                    issueCertificateAttributes: [],
                });
            }
        },
        [dispatch, raProfiles, scepProfile, scepProfileSelector?.raProfile, getValues, setValue],
    );

    const renderCertificateAssociatedAttributesEditor = useAttributeEditor({
        isLoading: isFetchingDetail,
        id: 'certificateAssociatedAttributes',
        resourceKey: Resource.Certificates,
        attributes: scepProfileSelector?.certificateAssociations?.customAttributes,
        multipleResourceCustomAttributes,
        withRemoveAction: true,
    });

    const lastResetProfileIdRef = useRef<string | undefined>(undefined);
    const lastResetEditModeRef = useRef<boolean | undefined>(undefined);

    // Reset form values when scepProfile is loaded in edit mode
    useEffect(() => {
        if (editMode && id && scepProfileSelector?.uuid === id && !isFetchingDetail) {
            // Only reset if the profile ID changed or we haven't reset yet
            if (lastResetProfileIdRef.current !== id || lastResetEditModeRef.current !== editMode) {
                const initialAssociatedAttributes = mapProfileAttribute(
                    scepProfileSelector,
                    multipleResourceCustomAttributes,
                    Resource.Certificates,
                    'certificateAssociations.customAttributes',
                    '__attributes__certificateAssociatedAttributes__',
                );
                const initialCustomAttributes = mapProfileAttribute(
                    scepProfileSelector,
                    multipleResourceCustomAttributes,
                    Resource.ScepProfiles,
                    'customAttributes',
                    '__attributes__customScepProfile__',
                );

                const transformedInitialAssociatedAttributes = transformAttributes(initialAssociatedAttributes ?? []);
                const transformedInitialCustomAttributes = transformAttributes(initialCustomAttributes ?? []);

                const newDefaultValues: FormValues = {
                    name: scepProfileSelector.name || '',
                    description: scepProfileSelector.description || '',
                    renewalThreshold: (scepProfileSelector.renewThreshold || 0).toString(),
                    includeCaCertificate: scepProfileSelector.includeCaCertificate || false,
                    includeCaCertificateChain: scepProfileSelector.includeCaCertificateChain || false,
                    challengeSource: scepProfileSelector.challengeSource ?? ProtocolChallengeSource.ProtocolDefault,
                    enableChallengePassword: scepProfileSelector?.enableChallengePassword ?? false,
                    enableIntune: scepProfileSelector.enableIntune ?? false,
                    intuneTenant: scepProfileSelector.intuneTenant ?? '',
                    intuneApplicationId: scepProfileSelector.intuneApplicationId ?? '',
                    intuneApplicationKey: '',
                    challengePassword: '',
                    raProfile: scepProfileSelector.raProfile?.uuid ?? '',
                    certificate: scepProfileSelector.caCertificate ? scepProfileSelector.caCertificate.uuid : '',
                    owner: scepProfileSelector.certificateAssociations?.ownerUuid ?? '',
                    groups: buildGroups(groupSelectOptions, scepProfileSelector.certificateAssociations?.groupUuids),
                    deletedAttributes: [],
                    ...transformedInitialAssociatedAttributes,
                    ...transformedInitialCustomAttributes,
                };
                reset(newDefaultValues, { keepDefaultValues: false });
                lastResetProfileIdRef.current = id;
                lastResetEditModeRef.current = editMode;
            }
        } else if (!editMode) {
            // Reset form when switching to create mode (only if we were in edit mode before)
            if (lastResetEditModeRef.current === true) {
                reset({
                    name: '',
                    description: '',
                    renewalThreshold: '0',
                    includeCaCertificate: false,
                    includeCaCertificateChain: false,
                    challengeSource: ProtocolChallengeSource.ProtocolDefault,
                    enableChallengePassword: false,
                    enableIntune: false,
                    intuneTenant: '',
                    intuneApplicationId: '',
                    intuneApplicationKey: '',
                    challengePassword: '',
                    raProfile: '',
                    certificate: '',
                    owner: '',
                    groups: [],
                    deletedAttributes: [],
                });
                lastResetProfileIdRef.current = undefined;
                lastResetEditModeRef.current = editMode;
            }
        }
    }, [editMode, scepProfileSelector, id, reset, isFetchingDetail, multipleResourceCustomAttributes, groupSelectOptions]);

    // Selected groups carry their label, so they take the group names once the group list arrives.
    useEffect(() => {
        const current = getValues('groups') ?? [];
        const relabeled = current.map((group) => groupSelectOptions.find((option) => option.value === group.value) ?? group);
        if (relabeled.some((group, index) => group.label !== current[index].label)) {
            setValue('groups', relabeled);
        }
    }, [groupSelectOptions, getValues, setValue]);

    useRunOnSuccessfulFinish(isCreating, createScepProfileSucceeded, onSuccess);
    useRunOnSuccessfulFinish(isUpdating, updateScepProfileSucceeded, onSuccess);

    const allFormValues = useWatch({ control });
    const isEqual = useMemo(() => deepEqual(defaultValues, allFormValues), [defaultValues, allFormValues]);

    const isSaving = isSubmitting || isCreating || isUpdating;
    // An edit sends the issue attributes in full and the API clears an empty list, so it waits for their descriptors;
    // a failed lookup leaves them unset and must not pass for loaded.
    const raAttributeDescriptorsLoaded =
        !raProfile?.authorityInstanceUuid || (!isFetchingIssuanceAttributes && raProfileIssuanceAttrDescs !== undefined);

    return (
        <FormProvider {...methods}>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <Widget noBorder busy={isBusy}>
                    <div className="space-y-4">
                        <Controller
                            name="name"
                            control={control}
                            rules={buildValidationRules(editMode ? [] : [validateRequired(), validateAlphaNumericWithoutAccents()])}
                            render={({ field, fieldState }) => (
                                <TextInput
                                    {...field}
                                    id="name"
                                    type="text"
                                    label="SCEP Profile Name"
                                    required
                                    disabled={editMode}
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

                        <Controller
                            name="challengeSource"
                            control={control}
                            render={({ field }) => (
                                <Select
                                    id="challengeSource"
                                    label="Challenge Source"
                                    value={field.value}
                                    onChange={field.onChange}
                                    options={challengeSourceOptions}
                                    placement="bottom"
                                />
                            )}
                        />

                        <Controller
                            name="enableChallengePassword"
                            control={control}
                            render={({ field }) => (
                                <Switch
                                    id="enableChallengePassword"
                                    checked={effectiveEnableChallengePassword}
                                    onChange={field.onChange}
                                    disabled={isRegistrationChallengeSource}
                                    secondaryLabel="Enable Challenge Password"
                                />
                            )}
                        />

                        <Controller
                            name="challengePassword"
                            control={control}
                            rules={challengePasswordRequired ? buildValidationRules([validateRequired()]) : buildValidationRules([])}
                            render={({ field, fieldState }) => (
                                <TextInput
                                    {...field}
                                    id="challengePassword"
                                    type="password"
                                    label="Challenge Password"
                                    required={challengePasswordRequired}
                                    disabled={!effectiveEnableChallengePassword}
                                    placeholder={editMode ? 'Leave blank to keep current' : undefined}
                                    invalid={fieldState.error && fieldState.isTouched}
                                    error={getFieldErrorMessage(fieldState)}
                                />
                            )}
                        />

                        <div>
                            <p className="text-sm text-content-subtle mb-2">Minimum expiry days to allow renewal of certificate.</p>
                            <Controller
                                name="renewalThreshold"
                                control={control}
                                rules={buildValidationRules([validateInteger()])}
                                render={({ field, fieldState }) => (
                                    <TextInput
                                        {...field}
                                        id="renewalThreshold"
                                        type="number"
                                        label="Renewal Threshold"
                                        invalid={fieldState.error && fieldState.isTouched}
                                        error={getFieldErrorMessage(fieldState)}
                                    />
                                )}
                            />
                        </div>

                        <Controller
                            name="includeCaCertificate"
                            control={control}
                            render={({ field }) => (
                                <Switch
                                    id="includeCaCertificate"
                                    checked={field.value}
                                    onChange={field.onChange}
                                    secondaryLabel="Include CA Certificate"
                                />
                            )}
                        />

                        <Controller
                            name="includeCaCertificateChain"
                            control={control}
                            render={({ field }) => (
                                <Switch
                                    id="includeCaCertificateChain"
                                    checked={field.value}
                                    onChange={field.onChange}
                                    secondaryLabel="Include CA Certificate Chain"
                                />
                            )}
                        />

                        <Controller
                            name="enableIntune"
                            control={control}
                            render={({ field }) => (
                                <Switch
                                    id="enableIntune"
                                    checked={effectiveEnableIntune}
                                    onChange={field.onChange}
                                    disabled={isRegistrationChallengeSource}
                                    secondaryLabel="Enable Intune"
                                />
                            )}
                        />

                        <Controller
                            name="intuneTenant"
                            control={control}
                            rules={effectiveEnableIntune ? buildValidationRules([validateRequired()]) : buildValidationRules([])}
                            render={({ field, fieldState }) => (
                                <TextInput
                                    {...field}
                                    id="intuneTenant"
                                    type="text"
                                    label="Intune Tenant"
                                    required={effectiveEnableIntune}
                                    disabled={!effectiveEnableIntune}
                                    invalid={fieldState.error && fieldState.isTouched}
                                    error={getFieldErrorMessage(fieldState)}
                                />
                            )}
                        />

                        <Controller
                            name="intuneApplicationId"
                            control={control}
                            rules={effectiveEnableIntune ? buildValidationRules([validateRequired()]) : buildValidationRules([])}
                            render={({ field, fieldState }) => (
                                <TextInput
                                    {...field}
                                    id="intuneApplicationId"
                                    type="text"
                                    label="Intune Application ID"
                                    required={effectiveEnableIntune}
                                    disabled={!effectiveEnableIntune}
                                    invalid={fieldState.error && fieldState.isTouched}
                                    error={getFieldErrorMessage(fieldState)}
                                />
                            )}
                        />

                        <Controller
                            name="intuneApplicationKey"
                            control={control}
                            rules={intuneKeyRequired ? buildValidationRules([validateRequired()]) : buildValidationRules([])}
                            render={({ field, fieldState }) => (
                                <TextInput
                                    {...field}
                                    id="intuneApplicationKey"
                                    type="password"
                                    label="Intune Application Key"
                                    required={intuneKeyRequired}
                                    disabled={!watchedEnableIntune}
                                    placeholder={editMode ? 'Leave blank to keep current' : undefined}
                                    invalid={fieldState.error && fieldState.isTouched}
                                    error={getFieldErrorMessage(fieldState)}
                                />
                            )}
                        />

                        <CertificateField
                            certificates={certificates}
                            currentCertificate={
                                watchedEnableIntune === (scepProfile?.enableIntune ?? false) ? scepProfile?.caCertificate : undefined
                            }
                            rsaOnly={isRegistrationChallengeSource}
                        />

                        <Widget
                            title="RA Profile Configuration"
                            busy={isFetchingRaProfilesList || isFetchingIssuanceAttributes || isFetchingResourceCustomAttributes}
                        >
                            <div className="space-y-4">
                                <Controller
                                    name="raProfile"
                                    control={control}
                                    render={({ field }) => (
                                        <Select
                                            id="raProfileSelect"
                                            label="Default RA Profile"
                                            value={field.value || ''}
                                            onChange={(value) => {
                                                field.onChange(value);
                                                // Call onRaProfileChange directly when user changes the value
                                                const next = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
                                                onRaProfileChange(next);
                                            }}
                                            options={optionsForRaProfiles || []}
                                            placeholder="Select to change RA Profile if needed"
                                            isClearable
                                            placement="bottom"
                                        />
                                    )}
                                />

                                <TabLayout
                                    noBorder
                                    onlyActiveTabContent={false}
                                    tabs={[
                                        {
                                            title: 'Issue Attributes',
                                            content:
                                                !raProfile || !raProfileIssuanceAttrDescs || raProfileIssuanceAttrDescs.length === 0 ? (
                                                    <></>
                                                ) : (
                                                    <AttributeEditor
                                                        id="issuanceAttributes"
                                                        attributeDescriptors={raProfileIssuanceAttrDescs}
                                                        attributes={scepProfile?.issueCertificateAttributes}
                                                        groupAttributesCallbackAttributes={issueGroupAttributesCallbackAttributes}
                                                        setGroupAttributesCallbackAttributes={setIssueGroupAttributesCallbackAttributes}
                                                    />
                                                ),
                                        },
                                        {
                                            title: 'Custom Attributes',
                                            content: (
                                                <AttributeEditor
                                                    id="customScepProfile"
                                                    attributeDescriptors={multipleResourceCustomAttributes[Resource.ScepProfiles] || []}
                                                    attributes={scepProfile?.customAttributes}
                                                />
                                            ),
                                        },
                                    ]}
                                />
                            </div>
                        </Widget>

                        <CertificateAssociationsFormWidget
                            userOptions={ownerOptions}
                            groupOptions={groupSelectOptions}
                            setUserOptions={setUserOptions}
                            setGroupOptions={setGroupOptions}
                            renderCustomAttributes={renderCertificateAssociatedAttributesEditor}
                        />

                        <Container className="flex-row justify-end modal-footer" gap={4}>
                            <Button variant="outline" onClick={onCancel} disabled={isSaving} type="button">
                                Cancel
                            </Button>
                            <ProgressButton
                                title={editMode ? 'Update' : 'Create'}
                                inProgressTitle={editMode ? 'Updating...' : 'Creating...'}
                                inProgress={isSaving}
                                disabled={isEqual || isSaving || !isValid || (editMode && !raAttributeDescriptorsLoaded)}
                                type="submit"
                            />
                        </Container>
                    </div>
                </Widget>
            </form>
        </FormProvider>
    );
}
