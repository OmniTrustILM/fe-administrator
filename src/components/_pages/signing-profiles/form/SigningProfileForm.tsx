import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useParams } from 'react-router';

import AttributeEditor from 'components/Attributes/AttributeEditor';
import Breadcrumb from 'components/Breadcrumb';
import Button from 'components/Button';
import Callout from 'components/Callout';
import Container from 'components/Container';
import TabLayout from 'components/Layout/TabLayout';
import ProgressButton from 'components/ProgressButton';
import RefusalCauses from 'components/RefusalCauses';
import Widget from 'components/Widget';

import { actions as customAttributesActions, selectors as customAttributesSelectors } from 'ducks/customAttributes';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { isListedFor, actions as signingProfileActions, selectors as signingProfileSelectors } from 'ducks/signing-profiles';
import { type BaseAttributeDto, PlatformEnum, Resource, SigningWorkflowType } from 'types/openapi';
import { joinSentences, placeCauses, type Refusal } from 'utils/refusal';
import { type ContentSigningWorkflowType, isContentSigningWorkflowType, workflowTypeLabels } from 'utils/signing-workflow-type';
import { isContentSigningWorkflow, isStaticKeyManagedSigning, isTimestampingWorkflow } from 'utils/type-guards';
import { useRefusedFieldErrors } from 'utils/useRefusedFieldErrors';

import ContentSigningWorkflowFields, { embedsTimestamp } from './ContentSigningWorkflowFields';
import GeneralFields from './GeneralFields';
import RecordPolicyFields from './RecordPolicyFields';
import { type RefusableField, refusableFieldsOf } from './refusedFields';
import SigningSchemeFields from './SigningSchemeFields';
import {
    customAttributeFormValues,
    customAttributesEditorId,
    formValuesOf,
    newFormValues,
    type SigningProfileFormValues,
} from './signingProfileFormValues';
import { permissionTitleOf } from './signingRequestAttributePermissions';
import TimestampingWorkflowFields, { timestampingConnectorList } from './TimestampingWorkflowFields';
import { signingProfileCustomAttributes, useSigningProfileRequest } from './useSigningProfileRequest';

interface FormTab {
    tabKey: string;
    title: string;
    content: ReactNode;
}

function numberedTabs(tabs: (FormTab | undefined)[]): FormTab[] {
    return tabs.filter((tab): tab is FormTab => tab !== undefined).map((tab, index) => ({ ...tab, title: `${index + 1} · ${tab.title}` }));
}

function placeRefusal(refusal: Refusal | undefined, fields: Map<string, RefusableField>, signingRequestAttributes: BaseAttributeDto[]) {
    const fillHintOf = (fillableBy: string) =>
        `Set a value in ${permissionTitleOf(fillableBy, signingRequestAttributes)}, or allow requests to set it.`;
    return placeCauses(refusal?.causes ?? [], {
        fieldOf: (name) => fields.get(name)?.formFieldPath,
        labelOf: (name) => name,
        formatCause: (cause) => joinSentences(cause.reason, cause.fillableBy && fillHintOf(cause.fillableBy)),
    });
}

/** A save this form sent, by the request id its refusal carries and the profile it saved. */
type SentSave = { requestId: string; profileUuid: string | undefined };

export default function SigningProfileForm() {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const { id } = useParams();
    const editMode = !!id;

    const resourceEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.Resource));
    const loadedProfile = useSelector(signingProfileSelectors.signingProfile);
    const isFetchingDetail = useSelector(signingProfileSelectors.isFetchingDetail);
    const isCreating = useSelector(signingProfileSelectors.isCreating);
    const isUpdating = useSelector(signingProfileSelectors.isUpdating);
    const isFetchingConnectors = useSelector(timestampingConnectorList).isFetching;
    const isFetchingSigningCertificates = useSelector(signingProfileSelectors.isFetchingSigningCertificates);
    const isFetchingTimestampSources = useSelector(signingProfileSelectors.isFetchingTimestampSourceCandidates);
    const isFetchingSignatureAttributes = useSelector(signingProfileSelectors.isFetchingSignatureAttributes);
    const isFetchingCustomAttributes = useSelector(customAttributesSelectors.isFetchingResourceCustomAttributes);
    const customAttributeDescriptors = useSelector(signingProfileCustomAttributes);
    const contentSigningAttributesListedFor = useSelector(signingProfileSelectors.contentSigningAttributesListedFor);
    const saveRefusal = useSelector(signingProfileSelectors.saveRefusal);
    const contentSigningAttributeModels = useSelector(signingProfileSelectors.contentSigningProfileAndSigningRequestAttributeModels);
    const signingRequestAttributeDescriptors = useSelector(signingProfileSelectors.contentSigningRequestAttributeDescriptors);
    const timestampingAttributeModels = useSelector(signingProfileSelectors.signatureFormattingConnectorAttributeModels);

    const savedProfile = editMode && loadedProfile?.uuid === id ? loadedProfile : undefined;
    const savedWorkflow = savedProfile?.workflow;
    const savedSigningScheme = savedProfile?.signingScheme;
    const savedContentSigningWorkflow = savedWorkflow && isContentSigningWorkflow(savedWorkflow) ? savedWorkflow : undefined;
    const savedTimestampingWorkflow = savedWorkflow && isTimestampingWorkflow(savedWorkflow) ? savedWorkflow : undefined;
    const savedSigningOperationAttributes =
        savedSigningScheme && isStaticKeyManagedSigning(savedSigningScheme) ? savedSigningScheme.signingOperationAttributes : undefined;

    const [initialValues] = useState(() => newFormValues(customAttributeFormValues(savedProfile, customAttributeDescriptors)));
    const methods = useForm<SigningProfileFormValues>({ defaultValues: initialValues, mode: 'onChange' });
    const {
        handleSubmit,
        control,
        formState: { isSubmitting, isSubmitted, isValid, isDirty },
        reset,
    } = methods;
    const [workflowType, connectorUuid, familyCode, level] = useWatch({
        control,
        name: ['workflowType', 'signatureFormattingConnectorUuid', 'signatureFamilyCode', 'signatureLevel'],
    });
    const buildRequest = useSigningProfileRequest();
    const [activeTabKey, setActiveTabKey] = useState('general');
    const [sentSave, setSentSave] = useState<SentSave>();
    const ownRefusal =
        saveRefusal && saveRefusal.requestId === sentSave?.requestId && sentSave.profileUuid === id ? saveRefusal.refusal : undefined;

    const refusableFields = useMemo(
        () =>
            refusableFieldsOf(workflowType, {
                contentSigning: contentSigningAttributeModels,
                allowsSigningRequestAttributes: signingRequestAttributeDescriptors.length > 0,
                timestamping: timestampingAttributeModels,
                custom: customAttributeDescriptors[Resource.SigningProfiles] ?? [],
            }),
        [
            workflowType,
            contentSigningAttributeModels,
            signingRequestAttributeDescriptors,
            timestampingAttributeModels,
            customAttributeDescriptors,
        ],
    );
    const refusal = useMemo(
        () => placeRefusal(ownRefusal, refusableFields, signingRequestAttributeDescriptors),
        [ownRefusal, refusableFields, signingRequestAttributeDescriptors],
    );
    useRefusedFieldErrors(methods, ownRefusal, refusal.byField);

    // Another connector, family or level brings fields the refused save never sent, so its refusal no longer applies. A submitted form
    // shows the error of every field, so the form returns to unsubmitted: a new field shows its error once edited or saved again.
    const formattingChoice = `${connectorUuid}|${familyCode}|${level}`;
    const formattingChoiceSeen = useRef(formattingChoice);
    useEffect(() => {
        if (formattingChoiceSeen.current === formattingChoice) return;
        formattingChoiceSeen.current = formattingChoice;
        setSentSave(undefined);
        if (isSubmitted)
            reset(undefined, { keepValues: true, keepDefaultValues: true, keepDirty: true, keepTouched: true, keepErrors: true });
    }, [formattingChoice, isSubmitted, reset]);

    // The first field a refusal marks may sit on a tab the operator is not looking at. The tab opens once per refusal, when the form first
    // shows a refused field, so a later reload of the fields leaves the tab alone.
    const refusalShownOnTab = useRef<Refusal>(undefined);
    useEffect(() => {
        if (!ownRefusal || refusalShownOnTab.current === ownRefusal) return;
        const refusedTab = ownRefusal.causes.map((cause) => cause.name && refusableFields.get(cause.name)?.tabKey).find(Boolean);
        if (!refusedTab) return;
        refusalShownOnTab.current = ownRefusal;
        setActiveTabKey(refusedTab);
    }, [ownRefusal, refusableFields]);

    useEffect(
        () => () => {
            dispatch(signingProfileActions.clearSaveRefusal());
        },
        [dispatch],
    );

    useEffect(() => {
        dispatch(
            customAttributesActions.loadMultipleResourceCustomAttributes([{ resource: Resource.SigningProfiles, customAttributes: [] }]),
        );
    }, [dispatch]);

    useEffect(() => {
        if (id) dispatch(signingProfileActions.getSigningProfile({ uuid: id }));
    }, [dispatch, id]);

    // Opening another profile abandons the sent save, so its refusal marks no form, even after the operator comes back.
    useEffect(() => setSentSave(undefined), [id]);

    // The form takes the profile's values once per profile, so a later reload keeps the operator's edits.
    const resetForIdRef = useRef<string | undefined>(undefined);
    useEffect(() => {
        if (!id || isFetchingDetail || loadedProfile?.uuid !== id || resetForIdRef.current === id) return;
        reset(formValuesOf(loadedProfile, customAttributeFormValues(loadedProfile, customAttributeDescriptors)));
        resetForIdRef.current = id;
    }, [id, isFetchingDetail, loadedProfile, customAttributeDescriptors, reset]);

    // Core replaces every saved formatting value with those collected from the listing, so saving waits for it.
    const formattingAttributesListed =
        !isContentSigningWorkflowType(workflowType) ||
        isListedFor(contentSigningAttributesListedFor, { connectorUuid, family: familyCode, level });

    const awaitsTimestampSources = isContentSigningWorkflowType(workflowType) && embedsTimestamp(level) && isFetchingTimestampSources;

    const isBusy =
        isFetchingDetail ||
        isCreating ||
        isUpdating ||
        isFetchingConnectors ||
        isFetchingSigningCertificates ||
        isFetchingSignatureAttributes ||
        isFetchingCustomAttributes;

    const onSubmit = (values: SigningProfileFormValues) => {
        const signingProfileRequestDto = buildRequest(values);
        const requestId = crypto.randomUUID();
        setSentSave({ requestId, profileUuid: id });
        if (id) dispatch(signingProfileActions.updateSigningProfile({ uuid: id, signingProfileRequestDto, requestId }));
        else dispatch(signingProfileActions.createSigningProfile({ signingProfileRequestDto, requestId }));
    };

    const contentSigningFieldsOf = (contentSigningType: ContentSigningWorkflowType) => (
        // Keyed by profile and type, so the fields of one profile or type never carry over to another.
        <ContentSigningWorkflowFields
            key={`${contentSigningType}:${id ?? ''}`}
            workflowType={contentSigningType}
            signingProfileUuid={id}
            savedWorkflow={savedContentSigningWorkflow?.type === contentSigningType ? savedContentSigningWorkflow : undefined}
        />
    );
    const workflowFieldsOf = (chosenType: SigningWorkflowType) => {
        if (isContentSigningWorkflowType(chosenType)) return contentSigningFieldsOf(chosenType);
        if (chosenType === SigningWorkflowType.Timestamping)
            return <TimestampingWorkflowFields signingProfileUuid={id} savedWorkflow={savedTimestampingWorkflow} />;
        // Raw signing's only setting, the certificate purpose, sits on the Signing Scheme tab.
        return undefined;
    };
    const workflowFields = workflowFieldsOf(workflowType);
    const workflowTab: FormTab | undefined = workflowFields && {
        tabKey: 'workflow',
        title: `${workflowTypeLabels[workflowType]} Properties`,
        content: workflowFields,
    };

    const tabs = numberedTabs([
        {
            tabKey: 'general',
            title: 'General',
            content: <GeneralFields signingProfileUuid={id} enabledProtocols={savedProfile?.enabledProtocols ?? []} />,
        },
        workflowTab,
        {
            tabKey: 'signing-scheme',
            title: 'Signing Scheme',
            content: <SigningSchemeFields savedSigningOperationAttributes={savedSigningOperationAttributes} />,
        },
        { tabKey: 'record-policy', title: 'Record Policy', content: <RecordPolicyFields /> },
        {
            tabKey: 'custom-attributes',
            title: 'Custom Attributes',
            content: (
                <Widget title="Custom Attributes" noBorder busy={isFetchingCustomAttributes}>
                    <AttributeEditor
                        id={customAttributesEditorId}
                        attributeDescriptors={customAttributeDescriptors[Resource.SigningProfiles] || []}
                        attributes={savedProfile?.customAttributes}
                    />
                </Widget>
            ),
        },
    ]);

    const formTitle = editMode ? 'Edit Signing Profile' : 'Create Signing Profile';

    return (
        <Container>
            <Breadcrumb
                items={[
                    {
                        label: `${getEnumLabel(resourceEnum, Resource.SigningProfiles)} Inventory`,
                        href: `/${Resource.SigningProfiles.toLowerCase()}`,
                    },
                    { label: savedProfile?.name || formTitle, href: '' },
                ]}
            />
            <FormProvider {...methods}>
                <form onSubmit={handleSubmit(onSubmit)}>
                    <Widget title={formTitle} busy={isBusy} titleSize="large">
                        <TabLayout
                            selectedTabKey={activeTabKey}
                            onTabKeyChange={setActiveTabKey}
                            onlyActiveTabContent={false}
                            tabs={tabs}
                        />
                        {ownRefusal && refusal.listed.length > 0 && (
                            <Callout severity="danger" role="alert" dataTestId="save-refused" className="mt-4">
                                <RefusalCauses causes={refusal.listed} />
                            </Callout>
                        )}
                        <Container className="flex-row justify-end mt-4" gap={4}>
                            <Button variant="outline" onClick={() => void navigate(-1)} disabled={isSubmitting} type="button">
                                Cancel
                            </Button>
                            <ProgressButton
                                title={editMode ? 'Update' : 'Create'}
                                inProgressTitle={editMode ? 'Updating...' : 'Creating...'}
                                inProgress={isSubmitting || isCreating || isUpdating}
                                disabled={
                                    !isDirty ||
                                    isSubmitting ||
                                    !isValid ||
                                    !formattingAttributesListed ||
                                    isFetchingSigningCertificates ||
                                    isFetchingSignatureAttributes ||
                                    awaitsTimestampSources
                                }
                                type="submit"
                            />
                        </Container>
                    </Widget>
                </form>
            </FormProvider>
        </Container>
    );
}
