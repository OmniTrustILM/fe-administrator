import { type ReactElement, useEffect, useMemo, useRef, useState } from 'react';
import { type FieldValues, useController, useFormContext, useFormState, useWatch } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import AttributeEditor from 'components/Attributes/AttributeEditor';
import Widget from 'components/Widget';
import { isListedFor, actions as signingProfileActions, selectors as signingProfileSelectors } from 'ducks/signing-profiles';
import {
    type CodeSigningWorkflowRequestDto,
    type CustomSigningWorkflowRequestDto,
    type DocumentSigningWorkflowRequestDto,
    type RequestAttribute,
    SignatureLevel,
    TimestampSourceType,
} from 'types/openapi';
import {
    type AttributeDescriptorModel,
    type AttributeRequestModel,
    type AttributeResponseModel,
    type CustomAttributeModel,
    type DataAttributeModel,
    isCustomAttributeModel,
    isDataAttributeModel,
} from 'types/attributes';
import { asEditorAttributes, collectFormAttributes, resolveAttributeVersion } from 'utils/attributes/attributes';
import { buildAttributeRequestModel } from 'utils/attributes/attributeRequest';
import type { ContentSigningWorkflowType } from 'utils/signing-workflow-type';
import type { ContentSigningWorkflowDto } from 'utils/type-guards';
import { validateRequired } from 'utils/validators';
import { buildValidationRules } from 'utils/validators-helper';
import ContentSigningFormattingFields, { type ContentSigningFormattingDraft } from './ContentSigningFormattingFields';
import AllowedSigningRequestAttributeSwitch from './AllowedSigningRequestAttributeSwitch';
import AllowedSigningRequestGroupSwitch from './AllowedSigningRequestGroupSwitch';
import type { CertificatePurposeFormValues } from './CertificatePurposeFields';
import {
    groupOf,
    labelOf,
    declaredPermissionNamesOf,
    profileOnlyGroup,
    readableGroupTitle,
    requestGroupMemberNamesOf,
    requestGroupCodesOf,
    splitRequestGroupOf,
    ungroupedRequestGroup,
    withPanesByKind,
} from './signingRequestAttributePermissions';
import TimestampSourceField from './TimestampSourceField';

/** Id of the formatting-attribute editor. It prefixes the form values the editor writes. */
export const contentSigningAttributesEditorId = 'contentSigningProfileAttrs';

/** The formatting editor's values, leaving out a field that was visited but left empty, such as a file never chosen. */
export function collectContentSigningAttributes(
    descriptors: AttributeDescriptorModel[] | undefined,
    values: FieldValues,
): AttributeRequestModel[] {
    return collectFormAttributes(contentSigningAttributesEditorId, descriptors, values, undefined, { omitEmptyContent: true });
}

/** The formatting editor's values with numbers as typed, so a reloaded editor shows a rejected value and its error again. */
function draftContentSigningAttributes(descriptors: AttributeDescriptorModel[], values: FieldValues): AttributeRequestModel[] {
    return collectFormAttributes(contentSigningAttributesEditorId, descriptors, values, undefined, {
        omitEmptyContent: true,
        keepNumbersAsTyped: true,
    });
}

/**
 * An empty entry for each listed attribute the collected values leave out. A remounted editor keeps such a field empty, where a missing
 * entry takes the connector default.
 */
function clearedAttributes(descriptors: AttributeDescriptorModel[], collected: AttributeRequestModel[]): AttributeRequestModel[] {
    const collectedNames = new Set(collected.map((attribute) => attribute.name));
    return descriptors
        .filter(
            (descriptor): descriptor is DataAttributeModel | CustomAttributeModel =>
                (isDataAttributeModel(descriptor) || isCustomAttributeModel(descriptor)) && !collectedNames.has(descriptor.name),
        )
        .map((descriptor) => buildAttributeRequestModel(descriptor.name, [], descriptor, resolveAttributeVersion(descriptor)));
}

/** Form values the content-signing workflow tab owns; the connector shares `signatureFormattingConnectorUuid` with timestamping. */
export interface ContentSigningFormValues {
    signatureFormattingConnectorUuid: string;
    signatureFamilyCode: string;
    signatureLevel: SignatureLevel | '';
    timestampSourceProfileUuid: string;
    /** Names of the permission groups and signing request attributes the profile allows. */
    allowedSigningRequestAttributes: string[];
}

export const emptyContentSigningFormValues: Omit<ContentSigningFormValues, 'signatureFormattingConnectorUuid'> = {
    signatureFamilyCode: '',
    signatureLevel: '',
    timestampSourceProfileUuid: '',
    allowedSigningRequestAttributes: [],
};

export function contentSigningFormValuesOf(workflow: ContentSigningWorkflowDto): ContentSigningFormValues {
    return {
        signatureFormattingConnectorUuid: workflow.signatureFormattingConnector?.uuid ?? '',
        signatureFamilyCode: workflow.family ?? '',
        signatureLevel: workflow.level ?? '',
        timestampSourceProfileUuid: workflow.timestampSource?.signingProfile.uuid ?? '',
        allowedSigningRequestAttributes: workflow.allowedSigningRequestAttributes ?? [],
    };
}

/** The saved workflow while the chosen connector and family match it. Its attribute values and allowed names belong to that family. */
function savedForFormatting(
    connectorUuid: string,
    familyCode: string,
    saved: ContentSigningWorkflowDto | undefined,
): ContentSigningWorkflowDto | undefined {
    return saved?.signatureFormattingConnector?.uuid === connectorUuid && saved.family === familyCode ? saved : undefined;
}

/** A level above SIGNED embeds a timestamp and so needs a timestamp source. */
export const embedsTimestamp = (level: SignatureLevel | ''): level is SignatureLevel => level !== '' && level !== SignatureLevel.Signed;

export type ContentSigningProfileFormValues = ContentSigningFormValues &
    CertificatePurposeFormValues & { workflowType: ContentSigningWorkflowType };

type ContentSigningWorkflowRequestDto = (
    | DocumentSigningWorkflowRequestDto
    | CodeSigningWorkflowRequestDto
    | CustomSigningWorkflowRequestDto
) & { type: ContentSigningWorkflowType };

/** Core rejects an allowed name the level does not declare. The request keeps only the names the current listing declares. */
export function contentSigningWorkflowRequest(
    values: ContentSigningProfileFormValues,
    formattingAttributeValues: RequestAttribute[],
    declaredPermissionNames: Set<string>,
): ContentSigningWorkflowRequestDto {
    const level = values.signatureLevel || undefined;
    return {
        type: values.workflowType,
        signatureFormattingConnectorUuid: values.signatureFormattingConnectorUuid,
        signatureFormattingConnectorAttributes: formattingAttributeValues,
        family: values.signatureFamilyCode,
        level,
        timestampSource: embedsTimestamp(values.signatureLevel)
            ? { signingProfileUuid: values.timestampSourceProfileUuid, type: TimestampSourceType.Internal }
            : undefined,
        requireNonRepudiation: values.requireNonRepudiation,
        requiredExtendedKeyUsageOids: values.requiredExtendedKeyUsageOids,
        allowedSigningRequestAttributes: values.allowedSigningRequestAttributes.filter((name) => declaredPermissionNames.has(name)),
    };
}

interface Props {
    workflowType: ContentSigningWorkflowType;
    /** Profile being edited. Core authorizes the declarations and attribute fetches against it. */
    signingProfileUuid?: string;
    /** Workflow the edited profile saved, whose attribute values and timestamp source the fields show. */
    savedWorkflow?: ContentSigningWorkflowDto;
}

const required = buildValidationRules([validateRequired()]);

const paneTitles: Record<string, string> = {
    [profileOnlyGroup]: 'Profile settings',
    [ungroupedRequestGroup]: 'Signing request attributes',
};
const groupTitleOf = (group: string) => {
    const requestGroup = splitRequestGroupOf(group);
    if (requestGroup !== undefined) return `${readableGroupTitle(requestGroup)} (profile only)`;
    return paneTitles[group] ?? readableGroupTitle(group);
};

const profileOnlyNote = <span className="text-sm text-content-subtle">Request cannot set</span>;

/** Folding the pane hides the switches beside its attributes, so its summary names the ones they allow. */
const requestMaySetNote = (allowedLabels: string[]) =>
    allowedLabels.length > 0 ? `Requests may set: ${allowedLabels.join(', ')}` : 'Requests may set none';

export default function ContentSigningWorkflowFields({ workflowType, signingProfileUuid, savedWorkflow }: Readonly<Props>): ReactElement {
    const dispatch = useDispatch();
    const formattingAttributeModels = useSelector(signingProfileSelectors.contentSigningProfileAndSigningRequestAttributeModels);
    const isFetchingFormattingAttributes = useSelector(signingProfileSelectors.isFetchingContentSigningProfileAttributes);
    const failedFormattingAttributesFetch = useSelector(signingProfileSelectors.failedContentSigningProfileAttributesFetch);
    const signingRequestAttributeDescriptors = useSelector(signingProfileSelectors.contentSigningRequestAttributeDescriptors);
    const requestGroupCodes = requestGroupCodesOf(signingRequestAttributeDescriptors);
    const declaredPermissionNames = declaredPermissionNamesOf(signingRequestAttributeDescriptors);
    const editorDescriptors = useMemo(
        () => withPanesByKind(formattingAttributeModels, signingRequestAttributeDescriptors),
        [formattingAttributeModels, signingRequestAttributeDescriptors],
    );
    const listedFor = useSelector(signingProfileSelectors.contentSigningAttributesListedFor);
    const { control, trigger, getValues, setValue } = useFormContext<ContentSigningFormValues>();
    const allowedNames = useWatch({ control, name: 'allowedSigningRequestAttributes' });
    const allowedNamesRefusal = useFormState({ control, name: 'allowedSigningRequestAttributes' }).errors.allowedSigningRequestAttributes
        ?.message;
    const individuallyAllowedLabelsIn = (connectorGroup: string | undefined) =>
        signingRequestAttributeDescriptors
            .filter((descriptor) => groupOf(descriptor) === connectorGroup && allowedNames.includes(descriptor.name))
            .map(labelOf);
    // The editor's descriptors carry pane codes in place of connector groups, so switches read the listing's own descriptors.
    const listedSigningRequestAttributesByName = new Map(
        signingRequestAttributeDescriptors.map((descriptor) => [descriptor.name, descriptor]),
    );
    const summaryNoteOf = (pane: string) => {
        if (pane === ungroupedRequestGroup) return requestMaySetNote(individuallyAllowedLabelsIn(undefined));
        const isRequestGroup = requestGroupCodes.has(pane);
        if (!isRequestGroup) return undefined;
        const isWholeGroupAllowed = allowedNames.includes(pane);
        const allowedMemberLabels = individuallyAllowedLabelsIn(pane);
        return !isWholeGroupAllowed && allowedMemberLabels.length > 0 ? requestMaySetNote(allowedMemberLabels) : undefined;
    };
    // The editor unmounts while a listing is pending. These values hold the draft, so the editor shows it again when it reloads.
    const [draftAttributes, setDraftAttributes] = useState<{
        connectorUuid: string;
        familyCode: string;
        attributes: AttributeResponseModel[];
    }>();
    const { field: connector } = useController({ control, name: 'signatureFormattingConnectorUuid', rules: required });
    const { field: family } = useController({ control, name: 'signatureFamilyCode', rules: required });
    // The rule reads the picker's verdict through this ref. A Controller captures its rules at registration.
    const [selectionError, setSelectionError] = useState<string>();
    const selectionErrorRef = useRef(selectionError);
    selectionErrorRef.current = selectionError;
    const { field: level } = useController({
        control,
        name: 'signatureLevel',
        rules: buildValidationRules([validateRequired(), () => selectionErrorRef.current]),
    });

    useEffect(() => {
        dispatch(signingProfileActions.listSignatureFormattingConnectors({ workflowType }));
    }, [dispatch, workflowType]);

    useEffect(() => {
        if (!connector.value || !family.value || !level.value) return;
        dispatch(
            signingProfileActions.listContentSigningProfileAttributes({
                connectorUuid: connector.value,
                family: family.value,
                level: level.value,
                signingProfileUuid,
            }),
        );
    }, [dispatch, connector.value, family.value, level.value, signingProfileUuid]);

    // Clearing the connector or family keeps the draft. Choosing the same pair again resumes it, and another connector
    // or family starts from its own saved values.
    const chosenFormattingRef = useRef({ connectorUuid: connector.value, familyCode: family.value });
    useEffect(() => {
        const previous = chosenFormattingRef.current;
        if (!connector.value || !family.value) return;
        if (previous.connectorUuid === connector.value && previous.familyCode === family.value) return;
        chosenFormattingRef.current = { connectorUuid: connector.value, familyCode: family.value };
        const isFirstChosenConnector = !previous.connectorUuid;
        if (isFirstChosenConnector) return;
        setDraftAttributes(undefined);
        setValue(
            'allowedSigningRequestAttributes',
            savedForFormatting(connector.value, family.value, savedWorkflow)?.allowedSigningRequestAttributes ?? [],
        );
    }, [connector.value, family.value, savedWorkflow, setValue]);

    // biome-ignore lint/correctness/useExhaustiveDependencies: the level is re-validated whenever the picker's verdict changes.
    useEffect(() => {
        void trigger('signatureLevel');
    }, [trigger, selectionError]);

    const draft: ContentSigningFormattingDraft = {
        connectorUuid: connector.value || undefined,
        familyCode: family.value || undefined,
        level: level.value || undefined,
    };
    const savedAttributes = savedForFormatting(connector.value, family.value, savedWorkflow)?.signatureFormattingConnectorAttributes;
    const shownAttributes =
        draftAttributes?.connectorUuid === connector.value && draftAttributes.familyCode === family.value
            ? draftAttributes.attributes
            : savedAttributes;
    const keepEditorValues = () => {
        const shown = { connectorUuid: connector.value, family: family.value, level: level.value };
        if (!isListedFor(listedFor, shown)) return;
        const listedNames = new Set(formattingAttributeModels.map((model) => model.name));
        const collected = draftContentSigningAttributes(formattingAttributeModels, getValues());
        const edited = asEditorAttributes(
            [...collected, ...clearedAttributes(formattingAttributeModels, collected)],
            formattingAttributeModels,
        );
        const unlisted = (shownAttributes ?? []).filter((attribute) => !listedNames.has(attribute.name));
        setDraftAttributes({ connectorUuid: connector.value, familyCode: family.value, attributes: [...edited, ...unlisted] });
    };
    const changeDraft = (next: ContentSigningFormattingDraft) => {
        keepEditorValues();
        connector.onChange(next.connectorUuid ?? '');
        family.onChange(next.familyCode ?? '');
        level.onChange(next.level ?? '');
    };

    return (
        <div className="space-y-4">
            <ContentSigningFormattingFields
                workflowType={workflowType}
                value={draft}
                onChange={changeDraft}
                onSelectionErrorChange={setSelectionError}
                signingProfileUuid={signingProfileUuid}
            />
            {embedsTimestamp(level.value) && (
                <TimestampSourceField
                    savedSource={savedWorkflow?.timestampSource?.signingProfile}
                    signingProfileUuid={signingProfileUuid}
                />
            )}
            {level.value && (
                <Widget title="Signature Formatting Connector Attributes" noBorder busy={isFetchingFormattingAttributes}>
                    {failedFormattingAttributesFetch && (
                        <p className="text-xs text-danger">
                            Failed to list the formatting connector attributes
                            {failedFormattingAttributesFetch.reason ? `: ${failedFormattingAttributesFetch.reason}` : ''}
                        </p>
                    )}
                    {formattingAttributeModels.length > 0 && (
                        <AttributeEditor
                            id={contentSigningAttributesEditorId}
                            attributeDescriptors={editorDescriptors}
                            attributes={shownAttributes}
                            groupTitle={groupTitleOf}
                            collapsibleGroups
                            groupSummaryNote={summaryNoteOf}
                            renderGroupControl={(group) => {
                                if (requestGroupCodes.has(group))
                                    return (
                                        <AllowedSigningRequestGroupSwitch
                                            groupCode={group}
                                            title={readableGroupTitle(group)}
                                            memberNames={requestGroupMemberNamesOf(group, signingRequestAttributeDescriptors)}
                                        />
                                    );
                                return group === profileOnlyGroup && profileOnlyNote;
                            }}
                            renderAttributeControl={(editorDescriptor) => {
                                const listedDescriptor = listedSigningRequestAttributesByName.get(editorDescriptor.name);
                                return (
                                    listedDescriptor && (
                                        <AllowedSigningRequestAttributeSwitch
                                            name={editorDescriptor.name}
                                            label={editorDescriptor.properties.label}
                                            enclosingGroup={groupOf(listedDescriptor)}
                                        />
                                    )
                                );
                            }}
                        />
                    )}
                    {signingRequestAttributeDescriptors.length > 0 && (
                        <output className="block" data-testid="allowed-signing-request-attributes-status">
                            {!allowedNames.some((name) => declaredPermissionNames.has(name)) && (
                                <p className="text-xs text-content-subtle">
                                    Signing requests under this profile can set no signing request attribute.
                                </p>
                            )}
                            {allowedNamesRefusal && <p className="text-xs text-danger">{allowedNamesRefusal}</p>}
                        </output>
                    )}
                    {!isFetchingFormattingAttributes && !failedFormattingAttributesFetch && formattingAttributeModels.length === 0 && (
                        <p className="text-xs text-content-subtle">The connector declares no attributes for this level.</p>
                    )}
                </Widget>
            )}
        </div>
    );
}
