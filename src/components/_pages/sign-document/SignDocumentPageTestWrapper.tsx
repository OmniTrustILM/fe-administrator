import { combineReducers, configureStore, type Middleware, type Reducer, type UnknownAction } from '@reduxjs/toolkit';
import connectorsReducer from 'ducks/connectors';
import resourceReducer, { actions as resourceActions } from 'ducks/resource';
import nativeSigningReducer, { actions as nativeSigningActions, type SignDocumentOutcome } from 'ducks/native-signing';
import signingProfilesReducer, { actions as signingProfileActions } from 'ducks/signing-profiles';
import userInterfaceReducer from 'ducks/user-interface';
import { useState } from 'react';
import { Provider } from 'react-redux';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { type BaseAttributeDto, ResourceAction, type SigningProfileDto, type SigningProfileListDto } from 'types/openapi';
import SignDocumentPage from './index';

const identity =
    <S,>(initial: S): Reducer<S> =>
    (state) =>
        state ?? initial;

/** What Core answers the page with. */
export interface SignCore {
    signableProfiles: SigningProfileListDto[];
    profiles: SigningProfileDto[];
    signingRequestAttributes: BaseAttributeDto[];
    /** The signing profile attributes the listing returns besides the signing request attributes; none when left out. */
    signingProfileAttributes?: BaseAttributeDto[];
    /** How Core answers the signing request; left out, the request stays pending. */
    signAnswer?: SignDocumentOutcome;
    /** What the caller may do with each profile; Sign when left out. */
    allowedActions?: ResourceAction[];
    /** Signature levels whose signing request attribute listing Core never answers. */
    unansweredLevels?: string[];
}

function answer(core: SignCore, action: UnknownAction): UnknownAction | undefined {
    if (nativeSigningActions.listSignableProfiles.match(action)) {
        return nativeSigningActions.listSignableProfilesSuccess({ signingProfiles: core.signableProfiles });
    }
    if (signingProfileActions.getSigningProfile.match(action)) {
        const signingProfile = core.profiles.find((profile) => profile.uuid === action.payload.uuid);
        return signingProfile && signingProfileActions.getSigningProfileSuccess({ signingProfile });
    }
    if (signingProfileActions.listContentSigningProfileAttributes.match(action)) {
        if (core.unansweredLevels?.includes(action.payload.level)) return undefined;
        return signingProfileActions.listContentSigningProfileAttributesSuccess({
            signingProfileAttributes: core.signingProfileAttributes ?? [],
            signingRequestAttributes: core.signingRequestAttributes,
        });
    }
    if (resourceActions.listObjectAllowedActions.match(action)) {
        const allowedActions = core.allowedActions ?? [ResourceAction.Sign];
        return resourceActions.listObjectAllowedActionsSuccess({
            resource: action.payload.resource,
            answers: action.payload.uuids.map((uuid) => ({ uuid, allowedActions })),
        });
    }
    if (nativeSigningActions.signDocument.match(action) && core.signAnswer) {
        const outcome = core.signAnswer;
        return outcome.kind === 'signed'
            ? nativeSigningActions.signDocumentSuccess({ result: outcome.result })
            : nativeSigningActions.signDocumentFailure({ outcome });
    }
    return undefined;
}

/** Stands in for the epics: prints each signing request and answers every request from `core`. */
function coreStandIn(core: SignCore, onSignRequest: (payload: unknown) => void): Middleware {
    return (store) => (next) => (action) => {
        const result = next(action);
        if (nativeSigningActions.signDocument.match(action)) onSignRequest(action.payload);
        const response = answer(core, action as UnknownAction);
        if (response) setTimeout(() => store.dispatch(response));
        return result;
    };
}

function CurrentRoute() {
    return <output data-testid="route">{useLocation().pathname}</output>;
}

/** The Sign Document page at `route` over a store whose Core answers from `core`. */
export function SignDocumentPageTestWrapper({ core, route = '/signdocument' }: Readonly<{ core: SignCore; route?: string }>) {
    const [signRequests, setSignRequests] = useState<unknown[]>([]);
    const [store] = useState(() =>
        configureStore({
            reducer: combineReducers({
                enums: identity({ platformEnums: {} }),
                auth: identity({ profile: { username: 'tester', permissions: { allowedListings: [] } } }),
                resource: resourceReducer,
                nativeSigning: nativeSigningReducer,
                signingProfiles: signingProfilesReducer,
                customAttributes: identity({ resourceCustomAttributesContents: [], isFetchingResourceCustomAttributes: false }),
                connectors: connectorsReducer,
                userInterface: userInterfaceReducer,
            }),
            middleware: (getDefaultMiddleware) =>
                getDefaultMiddleware({ serializableCheck: false }).concat(
                    coreStandIn(core, (payload) => setSignRequests((previous) => [...previous, payload])),
                ),
        }),
    );
    return (
        <Provider store={store}>
            <MemoryRouter initialEntries={[route]}>
                <Routes>
                    <Route path="/signdocument/:id?" element={<SignDocumentPage />} />
                    <Route path="/signingrecords" element={<p>Signing records list</p>} />
                </Routes>
                <Link to="/signdocument/sp-reason">Open Reason Only PAdES</Link>
                <CurrentRoute />
            </MemoryRouter>
            <output data-testid="sign-requests">{JSON.stringify(signRequests)}</output>
        </Provider>
    );
}
