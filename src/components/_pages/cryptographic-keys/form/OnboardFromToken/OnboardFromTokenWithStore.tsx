import { configureStore, type Middleware, type MiddlewareAPI, type UnknownAction } from '@reduxjs/toolkit';
import Dialog from 'components/Dialog';
import { useMemo } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import {
    actions as customAttributeActions,
    slice as customAttributeSlice,
    type State as CustomAttributeState,
} from 'ducks/customAttributes';
import { testReducers } from 'ducks/test-reducers';
import { actions as tokenKeyActions, slice as tokenKeySlice, type State as TokenKeyState } from 'ducks/token-keys';
import { actions as tokenProfileActions, slice as tokenProfileSlice, type State as TokenProfileState } from 'ducks/token-profiles';
import type { CustomAttributeModel } from 'types/attributes';
import type { TokenKeyListResponseDto, TokenKeyOnboardingResultDto, TokenProfileDto } from 'types/openapi';
import OnboardFromToken from './index';

type State = Omit<ReturnType<typeof testReducers>, 'customAttributes' | 'tokenprofiles' | 'tokenKeys'> & {
    customAttributes: CustomAttributeState;
    tokenprofiles: TokenProfileState;
    tokenKeys: TokenKeyState;
};

function reducer(state: State | undefined, action: UnknownAction): State {
    return {
        ...testReducers(state, action),
        customAttributes: customAttributeSlice.reducer(state?.customAttributes, action),
        tokenprofiles: tokenProfileSlice.reducer(state?.tokenprofiles, action),
        tokenKeys: tokenKeySlice.reducer(state?.tokenKeys, action),
    };
}

export type OnboardFromTokenWithStoreProps = Readonly<{
    profiles: TokenProfileDto[];
    page: TokenKeyListResponseDto;
    /** Answers every listing after the first in place of the page. */
    relistedPage?: TokenKeyListResponseDto;
    /** Answers each listing of the second page. */
    secondPage?: TokenKeyListResponseDto;
    /** Leaves each listing of this page in flight. */
    unansweredPage?: number;
    /** Fails each listing of key pairs with this error in place of the page. */
    listingError?: string;
    /** Leaves an onboarding in flight when absent. */
    onboardingResults?: TokenKeyOnboardingResultDto[];
    keyCustomAttributes?: CustomAttributeModel[];
    /** Refuses each listing of the key custom attributes with this status. */
    keyCustomAttributesErrorStatus?: number;
    /** Opens over a store that still holds an earlier refusal of the key custom attributes. */
    earlierKeyCustomAttributesRefusal?: boolean;
    /** Mounts the wizard in the dialog the key list opens it in. */
    inDialog?: boolean;
    onAction?: (action: UnknownAction) => void;
    onCancel?: () => void;
    onDone?: () => void;
}>;

const noop = () => {};

const KEY_CUSTOM_ATTRIBUTES_REFUSAL = 'Failed to get Resource Custom Attributes list (403): Access Denied';

export type OnboardFromTokenStoreHolder = {
    __onboardFromTokenStore__: {
        dispatch: (action: UnknownAction) => void;
        getState: () => { tokenKeys: { onboardingRequestId?: string } };
    };
};

function answerLater(api: MiddlewareAPI, answered: UnknownAction) {
    setTimeout(() => api.dispatch(answered), 0);
}

/** Mounts the wizard on the real token profile, token key and custom attribute slices. The fixtures answer their requests, each listing with a fresh copy, as the API does. */
export default function OnboardFromTokenWithStore({
    profiles,
    page,
    relistedPage,
    secondPage,
    unansweredPage,
    listingError,
    onboardingResults,
    keyCustomAttributes,
    keyCustomAttributesErrorStatus,
    earlierKeyCustomAttributesRefusal = false,
    inDialog = false,
    onAction,
    onCancel = noop,
    onDone = noop,
}: OnboardFromTokenWithStoreProps) {
    const store = useMemo(() => {
        let listings = 0;
        const pageFor = (pageNumber: number) => {
            if (pageNumber === 2 && secondPage) return secondPage;
            return listings++ > 0 && relistedPage ? relistedPage : page;
        };
        const answer: Middleware = (api) => (next) => (action) => {
            const result = next(action);
            onAction?.(action as UnknownAction);
            if (tokenProfileActions.listKeyListableTokenProfiles.match(action)) {
                answerLater(api, tokenProfileActions.listKeyListableTokenProfilesSuccess({ tokenProfiles: profiles }));
            } else if (tokenKeyActions.listTokenKeys.match(action) && action.payload.pageNumber !== unansweredPage) {
                answerLater(
                    api,
                    listingError === undefined
                        ? tokenKeyActions.listTokenKeysSuccess({ tokenKeys: structuredClone(pageFor(action.payload.pageNumber)) })
                        : tokenKeyActions.listTokenKeysFailure({ error: listingError }),
                );
            } else if (tokenKeyActions.onboardTokenKeys.match(action) && onboardingResults) {
                answerLater(api, tokenKeyActions.onboardTokenKeysSuccess({ requestId: action.meta.requestId, results: onboardingResults }));
            } else if (customAttributeActions.listResourceCustomAttributes.match(action)) {
                answerLater(
                    api,
                    keyCustomAttributesErrorStatus === undefined
                        ? customAttributeActions.listResourceCustomAttributesSuccess(keyCustomAttributes ?? [])
                        : customAttributeActions.listResourceCustomAttributesFailure({
                              error: KEY_CUSTOM_ATTRIBUTES_REFUSAL,
                              status: keyCustomAttributesErrorStatus,
                          }),
                );
            }
            return result;
        };
        const earlierRefusal = customAttributeSlice.reducer(
            undefined,
            customAttributeActions.listResourceCustomAttributesFailure({ error: KEY_CUSTOM_ATTRIBUTES_REFUSAL, status: 403 }),
        );
        return configureStore({
            reducer,
            middleware: (getDefault) => getDefault({ serializableCheck: false }).concat(answer),
            preloadedState: earlierKeyCustomAttributesRefusal ? ({ customAttributes: earlierRefusal } as never) : undefined,
        });
    }, [
        profiles,
        page,
        relistedPage,
        secondPage,
        unansweredPage,
        listingError,
        onboardingResults,
        keyCustomAttributes,
        keyCustomAttributesErrorStatus,
        earlierKeyCustomAttributesRefusal,
        onAction,
    ]);
    // A test answers an onboarding left in flight through this store, after acting while it runs.
    (globalThis as unknown as OnboardFromTokenStoreHolder).__onboardFromTokenStore__ = store;

    const wizard = <OnboardFromToken onCancel={onCancel} onDone={onDone} />;
    return (
        <Provider store={store}>
            <MemoryRouter>{inDialog ? <Dialog isOpen caption="Create Key" size="xxl" buttons={[]} body={wizard} /> : wizard}</MemoryRouter>
        </Provider>
    );
}
