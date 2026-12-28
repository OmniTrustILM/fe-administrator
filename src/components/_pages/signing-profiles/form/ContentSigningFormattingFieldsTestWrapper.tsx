import { combineReducers, configureStore, type Middleware } from '@reduxjs/toolkit';
import { useState } from 'react';
import { Provider } from 'react-redux';
import enumsReducer from 'ducks/enums';
import signingProfilesReducer, { actions, initialState } from 'ducks/signing-profiles';
import type { PlatformEnumModel } from 'types/enums';
import { type SignatureFamilyDeclaration, SigningWorkflowType } from 'types/openapi';
import type { ConnectorResponseModel } from 'types/connectors';
import type { ContentSigningWorkflowType } from 'utils/signing-workflow-type';
import ContentSigningFormattingFields, { type ContentSigningFormattingDraft } from './ContentSigningFormattingFields';

/** Declarations Core answers per connector UUID; `null` makes the fetch fail. */
export type DeclarationsByConnector = Record<string, SignatureFamilyDeclaration[] | null>;

type DeclarationsRequest = ReturnType<typeof actions.listSignatureFormattingConnectorDeclarations>['payload'];

/** Stands in for the epic: reports each declarations fetch and answers it from the given map. */
function declarationsAnswerer(
    declarationsByConnector: DeclarationsByConnector,
    onRequest: (request: DeclarationsRequest) => void,
): Middleware {
    return (store) => (next) => (action) => {
        const result = next(action);
        if (actions.listSignatureFormattingConnectorDeclarations.match(action)) {
            onRequest(action.payload);
            const { connectorUuid } = action.payload;
            const declarations = declarationsByConnector[connectorUuid];
            setTimeout(() =>
                store.dispatch(
                    declarations
                        ? actions.listSignatureFormattingConnectorDeclarationsSuccess({ connectorUuid, declarations })
                        : actions.listSignatureFormattingConnectorDeclarationsFailure({ connectorUuid, reason: 'Connector unreachable' }),
                ),
            );
        }
        return result;
    };
}

/**
 * The picker over a store holding the given connectors and platform enums. Its draft and declarations fetches are printed for assertions,
 * and a button per replacement draft puts it in place without the pickers, as a form reset does.
 */
export function ContentSigningFormattingFieldsTestWrapper({
    connectors,
    declarationsByConnector,
    workflowType = SigningWorkflowType.DocumentSigning,
    initialDraft = {},
    signingProfileUuid,
    failedConnectorsFetch,
    platformEnums = {},
    declaredWorkflowTypesByConnector = {},
    isFetchingDeclaredWorkflowTypes = false,
    replacementDrafts = [],
}: Readonly<{
    connectors: Pick<ConnectorResponseModel, 'uuid' | 'name'>[];
    declarationsByConnector: DeclarationsByConnector;
    workflowType?: ContentSigningWorkflowType;
    initialDraft?: ContentSigningFormattingDraft;
    signingProfileUuid?: string;
    failedConnectorsFetch?: { reason?: string };
    platformEnums?: PlatformEnumModel;
    /** Workflow types each connector declares. A connector left out went unread. */
    declaredWorkflowTypesByConnector?: Record<string, SigningWorkflowType[]>;
    isFetchingDeclaredWorkflowTypes?: boolean;
    replacementDrafts?: ContentSigningFormattingDraft[];
}>) {
    const [requests, setRequests] = useState<DeclarationsRequest[]>([]);
    const [store] = useState(() =>
        configureStore({
            reducer: combineReducers({ enums: enumsReducer, signingProfiles: signingProfilesReducer }),
            preloadedState: {
                enums: { platformEnums },
                signingProfiles: {
                    ...initialState,
                    signatureFormattingConnectors: connectors as ConnectorResponseModel[],
                    signatureFormattingConnectorsWorkflowType: workflowType,
                    failedSignatureFormattingConnectorsFetch: failedConnectorsFetch,
                    declaredWorkflowTypesByConnector,
                    isFetchingDeclaredWorkflowTypes,
                },
            },
            middleware: (getDefaultMiddleware) =>
                getDefaultMiddleware({ serializableCheck: false }).concat(
                    declarationsAnswerer(declarationsByConnector, (request) => setRequests((previous) => [...previous, request])),
                ),
        }),
    );
    const [draft, setDraft] = useState(initialDraft);
    return (
        <Provider store={store}>
            <ContentSigningFormattingFields
                workflowType={workflowType}
                value={draft}
                onChange={setDraft}
                signingProfileUuid={signingProfileUuid}
            />
            <output data-testid="draft">{JSON.stringify(draft)}</output>
            <output data-testid="declarations-requests">{JSON.stringify(requests)}</output>
            {replacementDrafts.map((replacement) => (
                <button key={replacement.connectorUuid} type="button" onClick={() => setDraft(replacement)}>
                    {`Replace draft with ${replacement.connectorUuid}`}
                </button>
            ))}
        </Provider>
    );
}
