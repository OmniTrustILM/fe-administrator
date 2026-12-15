import AttributeEditor from 'components/Attributes/AttributeEditor';
import ProgressButton from 'components/ProgressButton';
import FixedRequestAttributesNote from 'components/RequestAttributes/FixedRequestAttributesNote';
import RequestAttributeAuthoringEditor from 'components/RequestAttributes/RequestAttributeAuthoringEditor';
import { useKeyUsageOptions } from 'components/RequestAttributes/useKeyUsageOptions';
import { useOidMappingOptions } from 'components/RequestAttributes/useOidMappingOptions';

import Widget from 'components/Widget';
import { actions as authoritiesActions, selectors as authoritiesSelectors } from 'ducks/authorities';
import { actions as connectorActions } from 'ducks/connectors';

import { actions as appRedirectActions } from 'ducks/app-redirect';
import {
    actions as raProfilesActions,
    raProfileCertificateTypesPending,
    raProfileIssuesOnlyCvc,
    selectors as raProfilesSelectors,
} from 'ducks/ra-profiles';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Controller, FormProvider, useForm, useWatch } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import { useParams } from 'react-router';
import Select from 'components/Select';
import Button from 'components/Button';
import Container from 'components/Container';
import type { AttributeDescriptorModel } from 'types/attributes';
import type { RaProfileResponseModel } from 'types/ra-profiles';

import { collectFormAttributes } from 'utils/attributes/attributes';
import { actions as requestAttributesActions, selectors as requestAttributesSelectors } from 'ducks/raProfileRequestAttributes';
import { useRunOnFailedFinish, useRunOnFinish, useRunOnSuccessfulFinish } from 'utils/common-hooks';
import {
    buildRaProfileRequestAttributesUpdateDto,
    emptyAuthoringForm,
    hasAuthoredRequestAttributes,
    parseRaProfileRequestAttributesDto,
    type RequestAttributeAuthoringFormValues,
} from 'utils/requestAttributeAuthoring';

import { validateAlphaNumericWithSpecialChars, validateLength, validateRequired } from 'utils/validators';
import { buildValidationRules, getFieldErrorMessage } from 'utils/validators-helper';
import { actions as customAttributesActions, selectors as customAttributesSelectors } from '../../../../ducks/customAttributes';
import { Resource } from '../../../../types/openapi';
import TabLayout from '../../../Layout/TabLayout';
import TextInput from 'components/TextInput';
import TextArea from 'components/TextArea';

type RaProfileFormProps = Readonly<{
    raProfileId?: string;
    authorityId?: string;
    onCancel?: () => void;
    onSuccess?: () => void;
    onInFlightChange?: (inFlight: boolean) => void;
}>;

interface FormValues {
    name: string;
    description: string;
    authority: string;
    // Attribute fields are registered dynamically by AttributeEditor.
    [attributeField: `__attributes__${string}`]: unknown;
}

export default function RaProfileForm({
    raProfileId,
    authorityId: propAuthorityId,
    onCancel,
    onSuccess,
    onInFlightChange,
}: RaProfileFormProps) {
    const dispatch = useDispatch();

    const {
        rdnOptions,
        extensionOptions,
        extendedKeyUsageOptions,
        rdnOptionsError,
        extensionOptionsError,
        extendedKeyUsageOptionsError,
        rdnOptionsLoaded,
        extensionOptionsLoaded,
        extendedKeyUsageOptionsLoaded,
    } = useOidMappingOptions();
    const keyUsageOptions = useKeyUsageOptions();

    const { id: routeId, authorityId: routeAuthorityId } = useParams();
    const id = raProfileId || routeId;
    const authorityId = propAuthorityId || routeAuthorityId;

    const editMode = !!id;

    const raProfileSelector = useSelector(raProfilesSelectors.raProfile);

    const authorities = useSelector(authoritiesSelectors.authorities);
    const raProfileAttributeDescriptors = useSelector(authoritiesSelectors.raProfileAttributeDescriptors);
    const resourceCustomAttributes = useSelector(customAttributesSelectors.resourceCustomAttributes);
    const isFetchingResourceCustomAttributes = useSelector(customAttributesSelectors.isFetchingResourceCustomAttributes);

    const isFetchingAuthorityRAProfileAttributes = useSelector(authoritiesSelectors.isFetchingRAProfilesAttributesDescriptors);

    const isFetchingDetail = useSelector(raProfilesSelectors.isFetchingDetail);
    const isCreating = useSelector(raProfilesSelectors.isCreating);
    const isUpdating = useSelector(raProfilesSelectors.isUpdating);
    const createRaProfileSucceeded = useSelector(raProfilesSelectors.createRaProfileSucceeded);

    const [groupAttributesCallbackAttributes, setGroupAttributesCallbackAttributes] = useState<AttributeDescriptorModel[]>([]);

    const [localProfileModifications, setLocalProfileModifications] = useState<Partial<RaProfileResponseModel>>({});

    const isUpdatingRequestAttributes = useSelector(requestAttributesSelectors.isUpdatingRaProfileSet);
    const updateRequestAttributesSucceeded = useSelector(requestAttributesSelectors.updateRaProfileSetSucceeded);
    const pendingEditUpdateRef = useRef<ReturnType<typeof raProfilesActions.updateRaProfile> | undefined>(undefined);
    const [requestAttributesForm, setRequestAttributesForm] = useState<RequestAttributeAuthoringFormValues>(emptyAuthoringForm());
    const [requestAttributesDirty, setRequestAttributesDirty] = useState(false);
    const createdRaProfileUuid = useSelector(raProfilesSelectors.createdRaProfileUuid);
    const [pendingCreateAttributes, setPendingCreateAttributes] = useState(false);
    const pendingCreateAuthorityRef = useRef<string | undefined>(undefined);

    const isBusy = useMemo(
        () => isFetchingDetail || isCreating || isUpdating || isFetchingAuthorityRAProfileAttributes || isFetchingResourceCustomAttributes,
        [isCreating, isFetchingDetail, isUpdating, isFetchingAuthorityRAProfileAttributes, isFetchingResourceCustomAttributes],
    );
    // The custom attribute editor resets its fields when it mounts, so it hides only while its own inputs load.
    const customAttributesLoading = isFetchingDetail || isFetchingResourceCustomAttributes;

    useEffect(() => {
        dispatch(authoritiesActions.listAuthorities());
        dispatch(authoritiesActions.clearRAProfilesAttributesDescriptors());
        dispatch(connectorActions.clearCallbackData());
        dispatch(customAttributesActions.listResourceCustomAttributes(Resource.RaProfiles));
    }, [dispatch]);

    useEffect(() => {
        if (authorityId) {
            dispatch(authoritiesActions.getRAProfilesAttributesDescriptors({ authorityUuid: authorityId }));
        }
    }, [dispatch, authorityId]);

    // An RA profile that issues only CVC certificates takes no request attributes, so its editor is replaced by a note.
    const certificateTypesByRaProfile = useSelector(raProfilesSelectors.certificateTypes);
    const certificateTypesFailed = useSelector(raProfilesSelectors.certificateTypesFailed);
    useEffect(() => {
        if (!editMode || !id || !authorityId) return;
        dispatch(raProfilesActions.listCertificateTypes({ authorityUuid: authorityId, uuid: id }));
    }, [dispatch, editMode, id, authorityId]);
    const requestAttributesFixed = editMode && raProfileIssuesOnlyCvc(certificateTypesByRaProfile, id, authorityId);

    // A draft is not saved before the types are known, since the profile may turn out to take no request attributes.
    const certificateTypesPending =
        editMode && raProfileCertificateTypesPending(certificateTypesByRaProfile, certificateTypesFailed, id, authorityId);

    // A draft made before the types arrived is dropped once they say the profile takes no request attributes.
    useEffect(() => {
        if (!requestAttributesFixed) return;
        setRequestAttributesForm(emptyAuthoringForm());
        setRequestAttributesDirty(false);
    }, [requestAttributesFixed]);

    const previousIdRef = useRef<string | undefined>(undefined);

    useEffect(() => {
        if (editMode && id && authorityId) {
            // Fetch if id changed or if we don't have the correct profile loaded
            if (previousIdRef.current !== id || raProfileSelector?.uuid !== id) {
                dispatch(raProfilesActions.getRaProfileDetail({ authorityUuid: authorityId, uuid: id }));
                previousIdRef.current = id;
                setLocalProfileModifications({}); // Reset local modifications when fetching new profile
            }
        } else {
            previousIdRef.current = undefined;
            setLocalProfileModifications({});
        }
    }, [dispatch, editMode, id, authorityId, raProfileSelector]);

    // Derive raProfile from raProfileSelector and merge with local modifications
    const raProfile = useMemo(() => {
        if (editMode && raProfileSelector?.uuid === id) {
            return { ...raProfileSelector, ...localProfileModifications };
        }
        return undefined;
    }, [editMode, id, raProfileSelector, localProfileModifications]);

    const optionsForAuthorities = useMemo(
        () =>
            authorities.map((authority) => ({
                value: authority.uuid,
                label: authority.name,
            })),
        [authorities],
    );

    const defaultValues: FormValues = useMemo(
        () => ({
            name: editMode ? raProfile?.name || '' : '',
            description: editMode ? raProfile?.description || '' : '',
            authority: editMode
                ? (optionsForAuthorities.find((option) => option.value === raProfile?.authorityInstanceUuid)?.value ?? '')
                : '',
        }),
        [editMode, optionsForAuthorities, raProfile],
    );

    const methods = useForm<FormValues>({
        defaultValues,
        mode: 'onChange',
    });

    const {
        handleSubmit,
        control,
        formState: { isDirty, isSubmitting, isValid },
        setValue,
        getValues,
        reset,
    } = methods;

    const isSaving = isSubmitting || isCreating || isUpdating || isUpdatingRequestAttributes;

    const watchedAuthority = useWatch({
        control,
        name: 'authority',
    });

    // Reset form values once per loaded raProfile in edit mode. The profile changes identity mid-save too
    // (a saved request-attribute set is patched into it), and a reset then would wipe the attribute values.
    // A detail fetch clears the marker, so a cached profile is replaced by the fresh one.
    const resetForProfileRef = useRef<string | undefined>(undefined);
    useEffect(() => {
        if (isFetchingDetail) {
            resetForProfileRef.current = undefined;
            return;
        }
        if (editMode && id && raProfile?.uuid === id) {
            if (resetForProfileRef.current === raProfile.uuid) return;
            resetForProfileRef.current = raProfile.uuid;
            const newDefaultValues: FormValues = {
                name: raProfile.name || '',
                description: raProfile.description || '',
                authority: raProfile.authorityInstanceUuid || authorityId || '',
            };
            reset(newDefaultValues, { keepDefaultValues: false });
        } else if (!editMode) {
            // Reset form when switching to create mode
            reset({
                name: '',
                description: '',
                authority: authorityId || '',
            });
        }
    }, [editMode, raProfile, id, reset, isFetchingDetail, authorityId]);

    // Seed the request-attribute authoring form from the loaded profile (edit mode only).
    useEffect(() => {
        if (editMode && raProfileSelector?.uuid === id) {
            setRequestAttributesForm(parseRaProfileRequestAttributesDto(raProfileSelector.certificateRequestAttributes));
            setRequestAttributesDirty(false);
        } else if (!editMode) {
            setRequestAttributesForm(emptyAuthoringForm());
            setRequestAttributesDirty(false);
        }
    }, [editMode, id, raProfileSelector]);

    const dispatchCreateRequestAttributes = useCallback(() => {
        if (!pendingCreateAttributes || !createdRaProfileUuid) return;
        const authorityUuid = pendingCreateAuthorityRef.current;
        if (!authorityUuid) return;
        dispatch(
            requestAttributesActions.updateRaProfileRequestAttributes({
                authorityUuid,
                raProfileUuid: createdRaProfileUuid,
                data: buildRaProfileRequestAttributesUpdateDto(requestAttributesForm),
            }),
        );
    }, [dispatch, pendingCreateAttributes, createdRaProfileUuid, requestAttributesForm]);

    useRunOnSuccessfulFinish(isCreating, createRaProfileSucceeded, dispatchCreateRequestAttributes);

    // If the create call itself fails, release the create lock so the user can retry from the open modal.
    const releaseCreateLock = useCallback(() => setPendingCreateAttributes(false), []);
    useRunOnFailedFinish(isCreating, createRaProfileSucceeded, releaseCreateLock);

    // Both the PATCH success and failure paths land on the created profile's detail page. Fire on the
    // PATCH's own finish transition so a failure flag left over from an earlier operation can't redirect
    // before the create-triggered PATCH has run.
    const redirectAfterCreateRequestAttributes = useCallback(() => {
        if (!pendingCreateAttributes || !createdRaProfileUuid) return;
        setPendingCreateAttributes(false);
        dispatch(appRedirectActions.redirect({ url: `../raprofiles/detail/${pendingCreateAuthorityRef.current}/${createdRaProfileUuid}` }));
    }, [dispatch, pendingCreateAttributes, createdRaProfileUuid]);

    useRunOnFinish(isUpdatingRequestAttributes, redirectAfterCreateRequestAttributes);

    // A rejected PATCH keeps the modal open with the edits, so the PUT only follows a saved set.
    const dispatchPendingEditUpdate = useCallback(() => {
        const updateProfile = pendingEditUpdateRef.current;
        if (!updateProfile) return;
        pendingEditUpdateRef.current = undefined;
        if (updateRequestAttributesSucceeded) {
            dispatch(updateProfile);
        }
    }, [dispatch, updateRequestAttributesSucceeded]);

    useRunOnFinish(isUpdatingRequestAttributes, dispatchPendingEditUpdate);

    // The create → request-attributes PATCH → redirect chain runs here in the component. Report the
    // in-flight window up so the host (the create modal) can block dismissal until it settles —
    // unmounting mid-chain would drop the PATCH dispatch, creating the profile without its attributes.
    // An edit chains the other way (PATCH → PUT), and unmounting mid-PATCH would drop the PUT.
    const createInFlight = useMemo(() => {
        if (editMode) return isUpdatingRequestAttributes || isUpdating;
        return isCreating || pendingCreateAttributes || isUpdatingRequestAttributes;
    }, [editMode, isCreating, isUpdating, pendingCreateAttributes, isUpdatingRequestAttributes]);

    useEffect(() => {
        onInFlightChange?.(createInFlight);
    }, [onInFlightChange, createInFlight]);

    // The authoring form is only trustworthy once it has been seeded from the loaded profile
    // (see the seed effect above). Until then it holds emptyAuthoringForm(); saving that would
    // PATCH requestAttributes: [] and wipe the profile's configured set (the epic does no
    // server-side read-merge).
    const requestAttributesSeeded = editMode && raProfileSelector?.uuid === id && !isFetchingDetail;

    const onChangeRequestAttributes = useCallback((next: RequestAttributeAuthoringFormValues) => {
        setRequestAttributesForm(next);
        setRequestAttributesDirty(true);
    }, []);

    const onAuthorityChange = useCallback(
        (authorityUuid: string) => {
            dispatch(connectorActions.clearCallbackData());
            setGroupAttributesCallbackAttributes([]);
            const formValues = getValues();
            Object.keys(formValues).forEach((key) => {
                if (key.startsWith('__attributes__ra-profile__')) {
                    setValue(key as `__attributes__${string}`, undefined);
                }
            });
            setLocalProfileModifications({ attributes: [] });
            dispatch(authoritiesActions.clearRAProfilesAttributesDescriptors());
            dispatch(authoritiesActions.getRAProfilesAttributesDescriptors({ authorityUuid }));
        },
        [dispatch, getValues, setValue],
    );

    const onSubmit = useCallback(
        (values: FormValues) => {
            if (editMode) {
                if (!id) return;
                const updateProfile = raProfilesActions.updateRaProfile({
                    profileUuid: id,
                    authorityInstanceUuid: values.authority,
                    redirect: `../../../raprofiles/detail/${values.authority}/${id}`,
                    raProfileEditRequest: {
                        enabled: raProfile!.enabled,
                        description: values.description,
                        attributes: collectFormAttributes(
                            'ra-profile',
                            [...(raProfileAttributeDescriptors ?? []), ...groupAttributesCallbackAttributes],
                            values,
                        ),
                        customAttributes: collectFormAttributes('customRaProfile', resourceCustomAttributes, values),
                    },
                });
                const authorityUuid = raProfile?.authorityInstanceUuid || authorityId;
                if (requestAttributesDirty && requestAttributesSeeded && authorityUuid) {
                    // The PUT waits for the PATCH: the detail page refetches on PUT success and must read the saved set.
                    pendingEditUpdateRef.current = updateProfile;
                    dispatch(
                        requestAttributesActions.updateRaProfileRequestAttributes({
                            authorityUuid,
                            raProfileUuid: id,
                            data: buildRaProfileRequestAttributesUpdateDto(requestAttributesForm),
                        }),
                    );
                } else {
                    dispatch(updateProfile);
                }
            } else {
                const withRequestAttributes = hasAuthoredRequestAttributes(requestAttributesForm);
                pendingCreateAuthorityRef.current = values.authority;
                setPendingCreateAttributes(withRequestAttributes);
                dispatch(
                    raProfilesActions.createRaProfile({
                        authorityInstanceUuid: values.authority,
                        deferRedirect: withRequestAttributes,
                        raProfileAddRequest: {
                            name: values.name,
                            description: values.description,
                            attributes: collectFormAttributes(
                                'ra-profile',
                                [...(raProfileAttributeDescriptors ?? []), ...groupAttributesCallbackAttributes],
                                values,
                            ),
                            customAttributes: collectFormAttributes('customRaProfile', resourceCustomAttributes, values),
                        },
                    }),
                );
            }
        },
        [
            dispatch,
            editMode,
            id,
            raProfile,
            raProfileAttributeDescriptors,
            groupAttributesCallbackAttributes,
            resourceCustomAttributes,
            requestAttributesDirty,
            requestAttributesSeeded,
            requestAttributesForm,
            authorityId,
        ],
    );

    const renderCustomAttributesEditor = useMemo(() => {
        if (customAttributesLoading) return <></>;
        return (
            <AttributeEditor
                id="customRaProfile"
                attributeDescriptors={resourceCustomAttributes}
                attributes={raProfile?.customAttributes}
            />
        );
    }, [customAttributesLoading, raProfile, resourceCustomAttributes]);

    return (
        <FormProvider {...methods}>
            <form onSubmit={handleSubmit(onSubmit)}>
                <Widget noBorder busy={isBusy}>
                    <div className="space-y-4">
                        <Controller
                            name="name"
                            control={control}
                            rules={buildValidationRules([validateRequired(), validateAlphaNumericWithSpecialChars()])}
                            render={({ field, fieldState }) => (
                                <TextInput
                                    {...field}
                                    id="name"
                                    type="text"
                                    label="RA Profile Name"
                                    required
                                    placeholder="Enter RA Profile Name"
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
                                <TextArea
                                    {...field}
                                    id="description"
                                    label="Description"
                                    rows={3}
                                    placeholder="Enter Description / Comment"
                                    invalid={fieldState.error && fieldState.isTouched}
                                    error={getFieldErrorMessage(fieldState)}
                                />
                            )}
                        />

                        <div>
                            <Controller
                                name="authority"
                                control={control}
                                rules={buildValidationRules([validateRequired()])}
                                render={({ field, fieldState }) => (
                                    <>
                                        <Select
                                            id="authoritySelect"
                                            label="Select Authority"
                                            required
                                            value={field.value || ''}
                                            onChange={(value) => {
                                                field.onChange(value);
                                                const next = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
                                                onAuthorityChange(next);
                                            }}
                                            options={optionsForAuthorities}
                                            placeholder="Select to change RA Profile if needed"
                                            placement="bottom"
                                        />
                                        {fieldState.error && fieldState.isTouched && (
                                            <p className="mt-1 text-sm text-danger">
                                                {typeof fieldState.error === 'string'
                                                    ? fieldState.error
                                                    : fieldState.error?.message || 'Invalid value'}
                                            </p>
                                        )}
                                    </>
                                )}
                            />
                        </div>

                        <TabLayout
                            noBorder
                            onlyActiveTabContent={false}
                            tabs={[
                                {
                                    title: 'Connector Attributes',
                                    disabled: !watchedAuthority,
                                    content: raProfileAttributeDescriptors ? (
                                        <AttributeEditor
                                            id="ra-profile"
                                            callbackParentUuid={raProfile?.authorityInstanceUuid || watchedAuthority || ''}
                                            callbackResource={Resource.RaProfiles}
                                            attributeDescriptors={raProfileAttributeDescriptors}
                                            attributes={raProfile?.attributes}
                                            groupAttributesCallbackAttributes={groupAttributesCallbackAttributes}
                                            setGroupAttributesCallbackAttributes={setGroupAttributesCallbackAttributes}
                                        />
                                    ) : (
                                        <>Group Attr</>
                                    ),
                                },
                                {
                                    title: 'Custom Attributes',
                                    disabled: !watchedAuthority,
                                    content: renderCustomAttributesEditor,
                                },
                                {
                                    title: 'Request Attributes',
                                    disabled: !watchedAuthority,
                                    content: requestAttributesFixed ? (
                                        <FixedRequestAttributesNote />
                                    ) : editMode ? (
                                        <div className="space-y-4">
                                            <p className="text-sm text-content-subtle">Changes are saved when you click Update.</p>
                                            <RequestAttributeAuthoringEditor
                                                value={requestAttributesForm}
                                                onChange={onChangeRequestAttributes}
                                                showMergeMode
                                                showBindings={false}
                                                rdnOptions={rdnOptions}
                                                extensionOptions={extensionOptions}
                                                extendedKeyUsageOptions={extendedKeyUsageOptions}
                                                keyUsageOptions={keyUsageOptions}
                                                rdnOptionsError={rdnOptionsError}
                                                extensionOptionsError={extensionOptionsError}
                                                extendedKeyUsageOptionsError={extendedKeyUsageOptionsError}
                                                rdnOptionsLoaded={rdnOptionsLoaded}
                                                extensionOptionsLoaded={extensionOptionsLoaded}
                                                extendedKeyUsageOptionsLoaded={extendedKeyUsageOptionsLoaded}
                                                disabled={isUpdatingRequestAttributes || !requestAttributesSeeded}
                                            />
                                        </div>
                                    ) : (
                                        <div className="space-y-4">
                                            {!watchedAuthority && (
                                                <p className="text-sm text-content-subtle">
                                                    Select an authority to configure request attributes.
                                                </p>
                                            )}
                                            <RequestAttributeAuthoringEditor
                                                value={requestAttributesForm}
                                                onChange={setRequestAttributesForm}
                                                showMergeMode
                                                showBindings={false}
                                                rdnOptions={rdnOptions}
                                                extensionOptions={extensionOptions}
                                                extendedKeyUsageOptions={extendedKeyUsageOptions}
                                                keyUsageOptions={keyUsageOptions}
                                                rdnOptionsError={rdnOptionsError}
                                                extensionOptionsError={extensionOptionsError}
                                                extendedKeyUsageOptionsError={extendedKeyUsageOptionsError}
                                                rdnOptionsLoaded={rdnOptionsLoaded}
                                                extensionOptionsLoaded={extensionOptionsLoaded}
                                                extendedKeyUsageOptionsLoaded={extendedKeyUsageOptionsLoaded}
                                                disabled={!watchedAuthority || isCreating || isUpdatingRequestAttributes}
                                            />
                                        </div>
                                    ),
                                },
                            ]}
                        />

                        <Container className="flex-row justify-end modal-footer" gap={4}>
                            <Button variant="outline" onClick={onCancel} disabled={isSaving || createInFlight} type="button">
                                Cancel
                            </Button>
                            <ProgressButton
                                title={editMode ? 'Update' : 'Create'}
                                inProgressTitle={editMode ? 'Updating...' : 'Creating...'}
                                inProgress={isSaving || createInFlight}
                                disabled={
                                    (!isDirty && !requestAttributesDirty) ||
                                    isSaving ||
                                    !isValid ||
                                    createInFlight ||
                                    (requestAttributesDirty && certificateTypesPending)
                                }
                                type="submit"
                            />
                        </Container>
                    </div>
                </Widget>
            </form>
        </FormProvider>
    );
}
