import { combineReducers, configureStore, type Middleware, type Reducer, type UnknownAction } from '@reduxjs/toolkit';
import { useState } from 'react';
import { Provider } from 'react-redux';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import connectorsReducer from 'ducks/connectors';
import userInterfaceReducer from 'ducks/user-interface';
import signingProfilesReducer, { actions } from 'ducks/signing-profiles';
import type { CustomAttributeModel } from 'types/attributes';
import {
    type BaseAttributeDto,
    type CertificateDto,
    type NameAndUuidDto,
    Resource,
    type SignatureFamilyDeclaration,
    type SignatureLevel,
    type SigningProfileDto,
    type SigningWorkflowType,
} from 'types/openapi';
import type { ConnectorResponseModel } from 'types/connectors';
import type { Refusal } from 'utils/refusal';
import SigningProfileForm from './SigningProfileForm';

const identity =
    <S,>(initial: S): Reducer<S> =>
    (state) =>
        state ?? initial;

/** A signing certificate Core holds, with the purposes the certificate-purpose knobs filter on. */
export interface HeldCertificate {
    uuid: string;
    displayName: string;
    commonName: string;
    serialNumber: string;
    nonRepudiation?: boolean;
    extendedKeyUsageOids?: string[];
}

export interface CoreAnswers {
    connectorsByWorkflow: Partial<Record<SigningWorkflowType, Pick<ConnectorResponseModel, 'uuid' | 'name'>[]>>;
    declarationsByConnector: Record<string, SignatureFamilyDeclaration[]>;
    certificates: HeldCertificate[];
    signingProfileAttributesByLevel?: Partial<Record<SignatureLevel, BaseAttributeDto[]>>;
    signingRequestAttributesByLevel?: Partial<Record<SignatureLevel, BaseAttributeDto[]>>;
    /** Reason Core gives for refusing every formatting attribute listing. */
    formattingAttributesRefusal?: string;
    /** Reason Core gives for refusing the formatting attribute listing at one level. */
    formattingAttributeRefusalsByLevel?: Partial<Record<SignatureLevel, string>>;
    /** Leaves the search for the declared workflow types unanswered. */
    declaredWorkflowTypesPending?: boolean;
    /** Fails the search for the declared workflow types. */
    declaredWorkflowTypesFail?: boolean;
    /** Answers the search for the declared workflow types with one connector left unread. */
    hasUnreadableConnector?: boolean;
    /** Leaves the formatting attribute listing unanswered. */
    formattingAttributesPending?: boolean;
    /** Reason Core gives for refusing every certificate query; the queries succeed without it. */
    certificatesRefusal?: string;
    timestampSources?: {
        candidates: Pick<SigningProfileDto, 'uuid' | 'name' | 'enabled'>[];
        ineligible?: NameAndUuidDto[];
        unreadable: NameAndUuidDto[];
    };
    /** Leaves the timestamp-source listing unanswered. */
    timestampSourcesPending?: boolean;
    /** Profile the detail fetch returns. */
    editedProfile?: SigningProfileDto;
    /** Profile a link on the page opens for editing, while the form stays mounted. A second link returns to the edited profile. */
    linkedProfile?: SigningProfileDto;
    /** Profile the route edits while its detail fetch stays unanswered. */
    pendingProfileUuid?: string;
    /** Profile an earlier page left in the store. */
    cachedProfile?: SigningProfileDto;
    /** Fails every profile create and update without a refusal, as Core does on an error other than a 422. */
    saveFails?: boolean;
    /** Refusal Core answers every profile create and update with, as a 422 problem document. */
    saveProblem?: Refusal;
    /** Holds Core's answer to each profile create and update until the "Answer held saves" button is clicked. */
    holdsSaveAnswers?: boolean;
    /** Attributes the timestamping workflow's formatting connector declares. */
    timestampingAttributes?: BaseAttributeDto[];
    /** Formatting-attribute listing another profile's edit page left in the store, of the PAdES family. */
    cachedListing?: { connectorUuid: string; level: SignatureLevel };
    /** Custom attribute definitions available to signing profiles. */
    customAttributes?: CustomAttributeModel[];
    /** Signing operation attributes the chosen certificate's key declares. */
    signingOperationAttributes?: BaseAttributeDto[];
    /** Leaves the signing operation attribute lookup unanswered. */
    signingOperationAttributesPending?: boolean;
}

/** Requests the form sends, in order, as the action type without the slice prefix and its payload. */
export type RecordedRequest = { type: string; payload: unknown };

const recordedTypes = new Set<string>([
    actions.listSignatureFormattingConnectors.type,
    actions.listSigningCertificates.type,
    actions.listContentSigningProfileAttributes.type,
    actions.listTimestampSourceCandidates.type,
    actions.createSigningProfile.type,
    actions.updateSigningProfile.type,
]);

function answerDeclaredWorkflowTypes(core: CoreAnswers): UnknownAction | undefined {
    if (core.declaredWorkflowTypesPending) return undefined;
    if (core.declaredWorkflowTypesFail) return actions.listDeclaredWorkflowTypesFailure();
    const workflowTypesByConnector = Object.fromEntries(
        Object.entries(core.declarationsByConnector).map(([connectorUuid, declarations]) => [
            connectorUuid,
            declarations.flatMap(({ workflowType }) => workflowType ?? []),
        ]),
    );
    return actions.listDeclaredWorkflowTypesSuccess({
        workflowTypesByConnector,
        hasUnreadableConnector: core.hasUnreadableConnector ?? false,
    });
}

function answer(core: CoreAnswers, action: UnknownAction): UnknownAction | undefined {
    if (actions.listSignatureFormattingConnectors.match(action)) {
        const { workflowType } = action.payload;
        const connectors = (core.connectorsByWorkflow[workflowType] ?? []) as ConnectorResponseModel[];
        return actions.listSignatureFormattingConnectorsSuccess({ connectors });
    }
    if (actions.listDeclaredWorkflowTypes.match(action)) {
        return answerDeclaredWorkflowTypes(core);
    }
    if (actions.listSignatureFormattingConnectorDeclarations.match(action)) {
        const { connectorUuid } = action.payload;
        return actions.listSignatureFormattingConnectorDeclarationsSuccess({
            connectorUuid,
            declarations: core.declarationsByConnector[connectorUuid] ?? [],
        });
    }
    if (actions.listSigningCertificates.match(action)) {
        if (core.certificatesRefusal) return actions.listSigningCertificatesFailure({ error: core.certificatesRefusal });
        const { requireNonRepudiation, requiredExtendedKeyUsageOids = [] } = action.payload;
        const offered = core.certificates.filter(
            (certificate) =>
                (!requireNonRepudiation || certificate.nonRepudiation) &&
                requiredExtendedKeyUsageOids.every((oid) => certificate.extendedKeyUsageOids?.includes(oid)),
        );
        return actions.listSigningCertificatesSuccess({ signingCertificates: offered as CertificateDto[] });
    }
    if (actions.listContentSigningProfileAttributes.match(action)) {
        if (core.formattingAttributesPending) return undefined;
        const refusal = core.formattingAttributesRefusal ?? core.formattingAttributeRefusalsByLevel?.[action.payload.level];
        if (refusal) return actions.listContentSigningProfileAttributesFailure({ reason: refusal });
        return actions.listContentSigningProfileAttributesSuccess({
            signingProfileAttributes: core.signingProfileAttributesByLevel?.[action.payload.level] ?? [],
            signingRequestAttributes: core.signingRequestAttributesByLevel?.[action.payload.level] ?? [],
        });
    }
    if (actions.listTimestampSourceCandidates.match(action)) {
        if (core.timestampSourcesPending) return undefined;
        const { candidates, ineligible = [], unreadable } = core.timestampSources ?? { candidates: [], unreadable: [] };
        return actions.listTimestampSourceCandidatesSuccess({ candidates: candidates as SigningProfileDto[], ineligible, unreadable });
    }
    if (actions.createSigningProfile.match(action) && (core.saveProblem || core.saveFails)) {
        return actions.createSigningProfileFailure({ requestId: action.payload.requestId, refusal: core.saveProblem });
    }
    if (actions.updateSigningProfile.match(action) && (core.saveProblem || core.saveFails)) {
        return actions.updateSigningProfileFailure({ requestId: action.payload.requestId, refusal: core.saveProblem });
    }
    if (actions.listSignatureFormattingConnectorAttributes.match(action) && core.timestampingAttributes) {
        return actions.listSignatureFormattingConnectorAttributesSuccess({ attributeDescriptors: core.timestampingAttributes });
    }
    if (actions.getSigningProfile.match(action)) {
        const signingProfile = [core.editedProfile, core.linkedProfile].find((profile) => profile?.uuid === action.payload.uuid);
        return signingProfile && actions.getSigningProfileSuccess({ signingProfile });
    }
    if (actions.listSignatureAttributesForCertificate.match(action)) {
        if (core.signingOperationAttributesPending) return undefined;
        return actions.listSignatureAttributesForCertificateSuccess({ attributeDescriptors: core.signingOperationAttributes ?? [] });
    }
    return undefined;
}

const isSave = (action: UnknownAction) => actions.createSigningProfile.match(action) || actions.updateSigningProfile.match(action);

/** Stands in for the epics: records the form's requests and answers each from `core`, or holds a save's answer in `heldAnswers`. */
function coreStandIn(core: CoreAnswers, onRequest: (request: RecordedRequest) => void, heldAnswers: UnknownAction[]): Middleware {
    return (store) => (next) => (action) => {
        const result = next(action);
        const { type, payload } = action as UnknownAction & { payload: unknown };
        if (recordedTypes.has(type)) {
            onRequest({ type: type.replace(/^signingProfiles\//, ''), payload });
        }
        const response = answer(core, action as UnknownAction);
        if (response && core.holdsSaveAnswers && isSave(action as UnknownAction)) heldAnswers.push(response);
        else if (response) setTimeout(() => store.dispatch(response));
        return result;
    };
}

/** The signing-profile form over a store whose Core answers from `core`. Its requests are printed for assertions. */
export function ContentSigningProfileFormTestWrapper({ core }: Readonly<{ core: CoreAnswers }>) {
    const { editedProfile, linkedProfile, cachedProfile, cachedListing, customAttributes = [] } = core;
    const editedUuid = editedProfile?.uuid ?? core.pendingProfileUuid;
    const [requests, setRequests] = useState<RecordedRequest[]>([]);
    const [heldAnswers] = useState<UnknownAction[]>(() => []);
    const [store] = useState(() => {
        const configured = configureStore({
            reducer: combineReducers({
                enums: identity({ platformEnums: {} }),
                signingProfiles: signingProfilesReducer,
                timeQualityConfigurations: identity({ timeQualityConfigurations: [], isFetchingList: false }),
                customAttributes: identity({
                    resourceCustomAttributesContents: [{ resource: Resource.SigningProfiles, resourceUuid: '', customAttributes }],
                    isFetchingResourceCustomAttributes: false,
                }),
                connectors: connectorsReducer,
                userInterface: userInterfaceReducer,
            }),
            middleware: (getDefaultMiddleware) =>
                getDefaultMiddleware({ serializableCheck: false }).concat(
                    coreStandIn(core, (request) => setRequests((previous) => [...previous, request]), heldAnswers),
                ),
        });
        if (cachedProfile) configured.dispatch(actions.getSigningProfileSuccess({ signingProfile: cachedProfile }));
        if (cachedListing) {
            configured.dispatch(actions.listContentSigningProfileAttributes({ ...cachedListing, family: 'pades' }));
        }
        return configured;
    });
    return (
        <Provider store={store}>
            <MemoryRouter initialEntries={[editedUuid ? `/signingprofiles/edit/${editedUuid}` : '/signingprofiles/add']}>
                <Routes>
                    <Route path="/signingprofiles/add" element={<SigningProfileForm />} />
                    <Route path="/signingprofiles/edit/:id" element={<SigningProfileForm />} />
                </Routes>
                {linkedProfile && <Link to={`/signingprofiles/edit/${linkedProfile.uuid}`}>Edit {linkedProfile.name}</Link>}
                {linkedProfile && editedProfile && (
                    <Link to={`/signingprofiles/edit/${editedProfile.uuid}`}>Edit {editedProfile.name}</Link>
                )}
            </MemoryRouter>
            {core.holdsSaveAnswers && (
                <button
                    type="button"
                    onClick={() => {
                        for (const held of heldAnswers.splice(0)) store.dispatch(held);
                    }}
                >
                    Answer held saves
                </button>
            )}
            <output data-testid="requests">{JSON.stringify(requests)}</output>
        </Provider>
    );
}
