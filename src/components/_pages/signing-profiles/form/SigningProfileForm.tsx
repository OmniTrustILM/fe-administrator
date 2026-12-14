import { type ReactNode, useEffect, useRef, useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useParams } from 'react-router';

import AttributeEditor from 'components/Attributes/AttributeEditor';
import Breadcrumb from 'components/Breadcrumb';
import Button from 'components/Button';
import Container from 'components/Container';
import TabLayout from 'components/Layout/TabLayout';
import ProgressButton from 'components/ProgressButton';
import Widget from 'components/Widget';

import { actions as customAttributesActions, selectors as customAttributesSelectors } from 'ducks/customAttributes';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { isListedFor, actions as signingProfileActions, selectors as signingProfileSelectors } from 'ducks/signing-profiles';
import { PlatformEnum, Resource, SigningWorkflowType } from 'types/openapi';
import { isContentSigningWorkflow, isStaticKeyManagedSigning, isTimestampingWorkflow } from 'utils/type-guards';

import ContentSigningWorkflowFields, { embedsTimestamp } from './ContentSigningWorkflowFields';
import GeneralFields, { workflowTypeLabels } from './GeneralFields';
import RecordPolicyFields from './RecordPolicyFields';
import SigningSchemeFields from './SigningSchemeFields';
import {
    customAttributeFormValues,
    customAttributesEditorId,
    formValuesOf,
    newFormValues,
    type SigningProfileFormValues,
} from './signingProfileFormValues';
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
        formState: { isSubmitting, isValid, isDirty },
        reset,
    } = methods;
    const [workflowType, connectorUuid, familyCode, level] = useWatch({
        control,
        name: ['workflowType', 'signatureFormattingConnectorUuid', 'signatureFamilyCode', 'signatureLevel'],
    });
    const buildRequest = useSigningProfileRequest();
    const [activeTabKey, setActiveTabKey] = useState('general');

    useEffect(() => {
        dispatch(
            customAttributesActions.loadMultipleResourceCustomAttributes([{ resource: Resource.SigningProfiles, customAttributes: [] }]),
        );
    }, [dispatch]);

    useEffect(() => {
        if (id) dispatch(signingProfileActions.getSigningProfile({ uuid: id }));
    }, [dispatch, id]);

    // The form takes the profile's values once per profile, so a later reload keeps the operator's edits.
    const resetForIdRef = useRef<string | undefined>(undefined);
    useEffect(() => {
        if (!id || isFetchingDetail || loadedProfile?.uuid !== id || resetForIdRef.current === id) return;
        reset(formValuesOf(loadedProfile, customAttributeFormValues(loadedProfile, customAttributeDescriptors)));
        resetForIdRef.current = id;
    }, [id, isFetchingDetail, loadedProfile, customAttributeDescriptors, reset]);

    // Core replaces every saved formatting value with those collected from the listing, so saving waits for it.
    const formattingAttributesListed =
        workflowType !== SigningWorkflowType.ContentSigning ||
        isListedFor(contentSigningAttributesListedFor, { connectorUuid, family: familyCode, level });

    const awaitsTimestampSources =
        workflowType === SigningWorkflowType.ContentSigning && embedsTimestamp(level) && isFetchingTimestampSources;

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
        if (id) dispatch(signingProfileActions.updateSigningProfile({ uuid: id, signingProfileRequestDto }));
        else dispatch(signingProfileActions.createSigningProfile({ signingProfileRequestDto }));
    };

    const workflowFields = {
        [SigningWorkflowType.Timestamping]: (
            <TimestampingWorkflowFields signingProfileUuid={id} savedWorkflow={savedTimestampingWorkflow} />
        ),
        [SigningWorkflowType.ContentSigning]: (
            // Keyed by profile, so each profile's edit page starts from that profile's saved values.
            <ContentSigningWorkflowFields key={id} signingProfileUuid={id} savedWorkflow={savedContentSigningWorkflow} />
        ),
        // Raw signing's only setting, the certificate purpose, sits on the Signing Scheme tab.
        [SigningWorkflowType.RawSigning]: undefined,
    }[workflowType];
    const workflowTab: FormTab | undefined = workflowFields && {
        tabKey: 'workflow',
        title: `${workflowTypeLabels[workflowType]} Properties`,
        content: workflowFields,
    };

    const tabs = numberedTabs([
        {
            tabKey: 'general',
            title: 'General',
            content: <GeneralFields enabledProtocols={savedProfile?.enabledProtocols ?? []} />,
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
