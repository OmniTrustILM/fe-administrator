import cn from 'classnames';
import Button from 'components/Button';
import Container from 'components/Container';
import Select from 'components/Select';
import Widget from 'components/Widget';
import { getAttributeEditorErrorKey, isShownByEditor } from 'components/Attributes/AttributeEditor/attributeEditorKeys';
import {
    allowedSigningRequestAttributeDescriptorsOf,
    labelOf,
    permissionNamesFor,
    permissionTitleOf,
} from 'components/_pages/signing-profiles/form/signingRequestAttributePermissions';
import {
    isEnabledWithIlmNative,
    actions as nativeSigningActions,
    selectors as nativeSigningSelectors,
    type SignDocumentOutcome,
} from 'ducks/native-signing';
import { isListedFor, actions as signingProfileActions, selectors as signingProfileSelectors } from 'ducks/signing-profiles';
import { transformAttributeDescriptorDtoToModel } from 'ducks/transform/attributes';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useParams } from 'react-router';
import { isPdf } from 'utils/pdf/pdfDocument';
import type { CoordinatePlacement } from 'utils/pdf/pdfPlacement';
import type { AttributeDescriptorModel } from 'types/attributes';
import { type BaseAttributeDto, Resource, ResourceAction, type SigningProfileDto } from 'types/openapi';
import { joinSentences, type ListedCause, placeCauses } from 'utils/refusal';
import { isContentSigningWorkflow } from 'utils/type-guards';
import { useActionAvailability } from 'utils/useActionAvailability';
import { useRefusedFieldErrors } from 'utils/useRefusedFieldErrors';
import DocumentField from './DocumentField';
import InputDocumentPane from './InputDocumentPane';
import PageControls, { initialView } from './PageControls';
import SigningRequestAttributesFields from './SigningRequestAttributesFields';
import SignResultPane from './SignResultPane';
import {
    asOptionalOverrides,
    attributeNameOf,
    type ChosenDocument,
    signDocumentAttributesEditorId,
    signDocumentRequestOf,
} from './signDocumentRequest';
import {
    canChooseField,
    canDrawPlacement,
    chosenFieldValues,
    coordinatePlacementInForm,
    drawnPlacementValues,
    drawsVisibleSignature,
    fieldNameInForm,
    placementNames,
    seededPlacementFields,
    withoutAnchorNames,
    withoutPagePlacementNames,
} from './stampPlacement';

// At three columns, the input and a signed result share three grid rows: the titles, what sits above each page, and the pages.
// Both pages then start level. The widget's inner container steps aside to put its children in those rows.
// A refusal stays out of the shared rows, so its callout leaves the input page where it is.
const levelWithOtherPage = '2xl:row-span-3 2xl:grid 2xl:grid-rows-subgrid 2xl:gap-y-0';
const childrenInGridRows = { className: 'contents' };

function unsignableReason(profile: SigningProfileDto): string | undefined {
    if (!isContentSigningWorkflow(profile.workflow)) return 'This profile does not sign content.';
    if (!profile.enabled) return 'This profile is disabled.';
    if (!isEnabledWithIlmNative(profile)) return 'This profile does not have ILM Native active.';
    return undefined;
}

/** Why the chosen profile cannot sign, judged from the profile once it is loaded, or else from the picker's list. */
function profileErrorOf(
    profileUuid: string | undefined,
    loadedProfile: SigningProfileDto | undefined,
    listed: { isFetching: boolean; includesProfile: boolean },
): string | undefined {
    if (loadedProfile) return unsignableReason(loadedProfile);
    if (profileUuid === undefined || listed.isFetching || listed.includesProfile) return undefined;
    return 'This profile is not available for signing documents.';
}

const noRefusal: { byField: Map<string, string>; listed: ListedCause[] } = { byField: new Map(), listed: [] };

/**
 * Where the page shows each cause of a refusal: a refused request's cause beside the field of the attribute it names, and every other
 * cause in the result, under the attribute's label. A cause hints at the request attribute that would fill it only when the editor
 * shows that attribute or its group.
 */
function placeRefusal(
    outcome: SignDocumentOutcome | undefined,
    fieldDescriptors: AttributeDescriptorModel[],
    listedDescriptors: { signingProfileAttributes: BaseAttributeDto[]; signingRequestAttributes: BaseAttributeDto[] },
) {
    if (outcome?.kind === 'signed' || !outcome?.refusal) return noRefusal;
    const shownFields = fieldDescriptors.flatMap((descriptor) => {
        const fieldKey = getAttributeEditorErrorKey(signDocumentAttributesEditorId, descriptor);
        return fieldKey === undefined ? [] : [{ descriptor, fieldKey }];
    });
    const fieldKeysByName = new Map(
        outcome.kind === 'failed' ? shownFields.map(({ descriptor, fieldKey }) => [descriptor.name, fieldKey] as const) : [],
    );
    const fillableNames = new Set(
        fieldDescriptors.filter(isShownByEditor).flatMap((descriptor) => permissionNamesFor(descriptor as BaseAttributeDto)),
    );
    const { signingProfileAttributes, signingRequestAttributes } = listedDescriptors;
    const descriptorsByName = new Map(
        [...signingProfileAttributes, ...signingRequestAttributes].map((descriptor) => [descriptor.name, descriptor]),
    );
    const fillHintOf = (fillableBy: string) =>
        fillableNames.has(fillableBy) ? `Set a value in ${permissionTitleOf(fillableBy, signingRequestAttributes)}.` : undefined;
    return placeCauses(outcome.refusal.causes, {
        fieldOf: (name) => fieldKeysByName.get(name),
        labelOf: (name) => {
            const descriptor = descriptorsByName.get(name);
            return descriptor ? labelOf(descriptor) : name;
        },
        formatCause: (cause) => joinSentences(cause.reason, cause.fillableBy && fillHintOf(cause.fillableBy)),
    });
}

/** The document a signing request carried, and whether its profile keeps the records that settle an unknown outcome. */
type Signing = { documentName: string; recordsSignings: boolean };

/**
 * Signs one document through the native signing API under a chosen profile. On a wide screen the controls, the input and the result
 * sit side by side, so the drawn box and the signed stamp show together.
 */
export default function SignDocumentPage() {
    const { id: routeProfileUuid } = useParams();
    const navigate = useNavigate();
    const dispatch = useDispatch();

    const signableProfiles = useSelector(nativeSigningSelectors.signableProfiles);
    const isFetchingSignableProfiles = useSelector(nativeSigningSelectors.isFetchingSignableProfiles);
    const failedSignableProfilesFetch = useSelector(nativeSigningSelectors.failedSignableProfilesFetch);
    const outcome = useSelector(nativeSigningSelectors.signDocumentOutcome);
    const isSigningDocument = useSelector(nativeSigningSelectors.isSigningDocument);
    const signingProfile = useSelector(signingProfileSelectors.signingProfile);
    const signingRequestAttributeDescriptors = useSelector(signingProfileSelectors.contentSigningRequestAttributeDescriptors);
    const signingProfileAttributeDescriptors = useSelector(signingProfileSelectors.contentSigningProfileAttributeDescriptors);
    const isFetchingSigningRequestAttributes = useSelector(signingProfileSelectors.isFetchingContentSigningProfileAttributes);
    const failedSigningRequestAttributesFetch = useSelector(signingProfileSelectors.failedContentSigningProfileAttributesFetch);
    const signingRequestAttributesListedFor = useSelector(signingProfileSelectors.contentSigningAttributesListedFor);

    const [profileUuid, setProfileUuid] = useState(routeProfileUuid);
    const [document, setDocument] = useState<ChosenDocument>();
    const [signing, setSigning] = useState<Signing>();
    const [view, setView] = useState(initialView);
    const [pageCount, setPageCount] = useState(0);
    const [editedNames, setEditedNames] = useState<ReadonlySet<string>>(new Set());

    const methods = useForm();
    const formValues = methods.watch();
    const can = useActionAvailability(Resource.SigningProfiles, profileUuid);
    const signAvailability = can(ResourceAction.Sign);

    const loadedProfile = signingProfile?.uuid === profileUuid ? signingProfile : undefined;
    const workflow = loadedProfile && isContentSigningWorkflow(loadedProfile.workflow) ? loadedProfile.workflow : undefined;
    const connectorUuid = workflow?.signatureFormattingConnector?.uuid;
    const family = workflow?.family;
    const level = workflow?.level;
    const profileValues = workflow?.signatureFormattingConnectorAttributes;
    const descriptorsMatchWorkflow =
        !!connectorUuid && !!family && !!level && isListedFor(signingRequestAttributesListedFor, { connectorUuid, family, level });
    const allowedDescriptors = useMemo(
        () =>
            descriptorsMatchWorkflow
                ? asOptionalOverrides(
                      allowedSigningRequestAttributeDescriptorsOf(
                          signingRequestAttributeDescriptors,
                          workflow?.allowedSigningRequestAttributes ?? [],
                      ).map(transformAttributeDescriptorDtoToModel),
                  )
                : [],
        [descriptorsMatchWorkflow, signingRequestAttributeDescriptors, workflow?.allowedSigningRequestAttributes],
    );
    const refusal = useMemo(
        () =>
            placeRefusal(outcome, allowedDescriptors, {
                signingProfileAttributes: descriptorsMatchWorkflow ? signingProfileAttributeDescriptors : [],
                signingRequestAttributes: descriptorsMatchWorkflow ? signingRequestAttributeDescriptors : [],
            }),
        [outcome, allowedDescriptors, descriptorsMatchWorkflow, signingProfileAttributeDescriptors, signingRequestAttributeDescriptors],
    );
    useRefusedFieldErrors(methods, outcome?.kind === 'signed' ? undefined : outcome?.refusal, refusal.byField);
    const documentIsPdf = document !== undefined && isPdf(document.bytes);
    const drawingAllowed = canDrawPlacement(allowedDescriptors);
    const placement = coordinatePlacementInForm(signDocumentAttributesEditorId, formValues);
    const fieldChoosingAllowed = canChooseField(allowedDescriptors);
    const chosenFieldName = fieldNameInForm(signDocumentAttributesEditorId, formValues);
    const visibleSignatureDrawn = drawsVisibleSignature(signDocumentAttributesEditorId, formValues, editedNames, profileValues);

    useEffect(() => {
        dispatch(nativeSigningActions.listSignableProfiles());
        return () => {
            dispatch(nativeSigningActions.clearSignDocumentOutcome());
        };
    }, [dispatch]);

    useEffect(() => {
        if (profileUuid) dispatch(signingProfileActions.getSigningProfile({ uuid: profileUuid }));
    }, [dispatch, profileUuid]);

    useEffect(() => {
        if (!profileUuid || !connectorUuid || !family || !level) return;
        dispatch(
            signingProfileActions.listContentSigningProfileAttributes({ connectorUuid, family, level, signingProfileUuid: profileUuid }),
        );
    }, [dispatch, profileUuid, connectorUuid, family, level]);

    // The editor seeds profile values and connector defaults with setValue, which leaves a field clean.
    // An edit is a change event or a write that dirties the field, such as a picked file.
    useEffect(() => {
        const subscription = methods.watch((_values, { name, type }) => {
            const edited = name && (type === 'change' || methods.getFieldState(name).isDirty) ? attributeNameOf(name) : undefined;
            if (edited) setEditedNames((current) => (current.has(edited) ? current : new Set(current).add(edited)));
        });
        return () => subscription.unsubscribe();
    }, [methods]);

    // A document is chosen for one profile. Another profile starts from an empty page.
    const chooseProfile = useCallback(
        (uuid: string | undefined) => {
            setProfileUuid(uuid);
            setDocument(undefined);
            setView(initialView);
            setPageCount(0);
            methods.reset({});
            setEditedNames(new Set());
            dispatch(nativeSigningActions.clearSignDocumentOutcome());
        },
        [dispatch, methods],
    );

    useEffect(() => {
        chooseProfile(routeProfileUuid);
    }, [chooseProfile, routeProfileUuid]);

    // A placement measures a page of one document. The next document starts again from the profile's placement.
    const chooseDocument = (chosen: ChosenDocument | undefined) => {
        setDocument(chosen);
        setView(initialView);
        setPageCount(0);
        for (const [name, value] of seededPlacementFields(signDocumentAttributesEditorId, allowedDescriptors, profileValues))
            methods.resetField(name, { defaultValue: value });
        setEditedNames(withoutPagePlacementNames);
        dispatch(nativeSigningActions.clearSignDocumentOutcome());
    };

    // The request leaves out an anchor the page empties. An emptied selection may not read as empty content.
    const placeBy = useCallback(
        (values: Array<[string, unknown]>) => {
            for (const [formKey, value] of values) methods.setValue(formKey, value, { shouldDirty: true, shouldValidate: true });
            setEditedNames((current) => withoutAnchorNames(new Set([...current, ...placementNames])));
        },
        [methods],
    );
    const fillPlacement = useCallback(
        (drawn: CoordinatePlacement) => placeBy(drawnPlacementValues(signDocumentAttributesEditorId, drawn)),
        [placeBy],
    );
    const chooseField = useCallback(
        (fieldName: string) => placeBy(chosenFieldValues(signDocumentAttributesEditorId, fieldName)),
        [placeBy],
    );

    const profileOptions = signableProfiles.map((profile) => ({ value: profile.uuid, label: profile.name }));
    const profileListed = profileOptions.some((option) => option.value === profileUuid);
    const profileError = profileErrorOf(profileUuid, loadedProfile, {
        isFetching: isFetchingSignableProfiles,
        includesProfile: profileListed,
    });
    const failedListingReason = failedSignableProfilesFetch?.reason ? `: ${failedSignableProfilesFetch.reason}` : '';
    const profileFieldError = failedSignableProfilesFetch ? `Failed to list the signing profiles${failedListingReason}` : profileError;
    const canSign =
        document !== undefined &&
        loadedProfile !== undefined &&
        profileError === undefined &&
        descriptorsMatchWorkflow &&
        signAvailability.available &&
        !isSigningDocument;

    const sign = methods.handleSubmit((values) => {
        if (!canSign || !profileUuid) return;
        setSigning({ documentName: document.name, recordsSignings: loadedProfile.recordPolicy?.recordingEnabled !== false });
        dispatch(
            nativeSigningActions.signDocument({
                signingProfileUuid: profileUuid,
                request: signDocumentRequestOf(document, allowedDescriptors, { values, editedNames }),
            }),
        );
    });

    return (
        <Container>
            <FormProvider {...methods}>
                <div className="grid gap-4 lg:grid-cols-[minmax(18rem,26rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] 2xl:grid-cols-[minmax(18rem,26rem)_minmax(0,1fr)_minmax(0,1fr)] 2xl:grid-rows-[auto_auto_auto_1fr]">
                    <Widget
                        title="Sign Document"
                        titleSize="large"
                        className="lg:row-span-2 2xl:row-span-4"
                        busy={isFetchingSignableProfiles || isSigningDocument}
                        widgetExtraTopNode={
                            <div className="flex items-center gap-2">
                                {!signAvailability.available && !signAvailability.loading && signAvailability.reason && (
                                    <p className="text-xs text-content-subtle">{signAvailability.reason}</p>
                                )}
                                <Button type="button" disabled={!canSign} onClick={() => void sign()}>
                                    Sign
                                </Button>
                            </div>
                        }
                    >
                        <div className="space-y-4">
                            <DocumentField key={profileUuid} document={document} disabled={isSigningDocument} onChange={chooseDocument} />
                            <Select
                                id="signingProfile"
                                label="Signing Profile"
                                placeholder="Select an enabled document, code or custom signing profile with ILM Native active"
                                options={profileOptions}
                                value={profileUuid ?? null}
                                isDisabled={isSigningDocument}
                                onChange={(selected) =>
                                    void navigate(typeof selected === 'string' ? `/signdocument/${selected}` : '/signdocument', {
                                        replace: true,
                                    })
                                }
                                error={profileFieldError}
                            />
                            {workflow && (
                                <fieldset
                                    key={`signing-request-attributes-${profileUuid}`}
                                    disabled={isSigningDocument}
                                    className="min-w-0"
                                >
                                    <Widget title="Signing Request Attributes" noBorder busy={isFetchingSigningRequestAttributes}>
                                        <SigningRequestAttributesFields
                                            failedFetch={failedSigningRequestAttributesFetch}
                                            descriptorsMatchWorkflow={descriptorsMatchWorkflow}
                                            allowedDescriptors={allowedDescriptors}
                                            profileValues={profileValues}
                                        />
                                    </Widget>
                                </fieldset>
                            )}
                        </div>
                    </Widget>
                    {document && documentIsPdf && (
                        <Widget title={document.name} className={levelWithOtherPage} innerContainerProps={childrenInGridRows}>
                            <InputDocumentPane
                                document={document}
                                view={view}
                                onPageCount={setPageCount}
                                toolbar={<PageControls view={view} pageCount={pageCount} onChange={setView} />}
                                drawingAllowed={drawingAllowed}
                                placementLocked={isSigningDocument}
                                placement={placement}
                                onPlacementDrawn={fillPlacement}
                                fieldChoosingAllowed={fieldChoosingAllowed}
                                chosenFieldName={chosenFieldName}
                                onFieldChosen={chooseField}
                                visibleSignatureDrawn={visibleSignatureDrawn}
                            />
                        </Widget>
                    )}
                    {outcome && signing && (
                        <Widget
                            title="Result"
                            className={cn(
                                'lg:col-start-2 lg:self-start 2xl:row-start-1',
                                documentIsPdf ? '2xl:col-start-3' : '2xl:col-start-2',
                                outcome.kind === 'signed' ? `${levelWithOtherPage} 2xl:self-stretch` : '2xl:row-span-4',
                            )}
                            innerContainerProps={childrenInGridRows}
                        >
                            <SignResultPane
                                outcome={outcome}
                                inputName={signing.documentName}
                                view={view}
                                recordsSignings={signing.recordsSignings}
                                listedCauses={refusal.listed}
                            />
                        </Widget>
                    )}
                </div>
            </FormProvider>
        </Container>
    );
}
