import { configureStore } from '@reduxjs/toolkit';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { reducers } from 'ducks/reducers';
import { actions as groupsActions } from 'ducks/certificateGroups';
import { actions as cmpActions } from 'ducks/cmp-profiles';
import { actions as customAttrActions } from 'ducks/customAttributes';
import { actions as raActions, selectors as raSelectors } from 'ducks/ra-profiles';
import { actions as userActions } from 'ducks/users';
import { CmpProfileDetailDtoVariantEnum, ProtectionMethod, Resource } from 'types/openapi';

import CmpProfileForm from './index';

// @ts-expect-error test env flag
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const user = { uuid: 'u-1', username: 'admin', enabled: true };
const group = { uuid: 'g-1', name: 'group-one' };

const profile = {
    uuid: 'cmp-1',
    name: 'cmp1',
    description: '',
    enabled: true,
    variant: CmpProfileDetailDtoVariantEnum.V2,
    requestProtectionMethod: ProtectionMethod.SharedSecret,
    responseProtectionMethod: ProtectionMethod.SharedSecret,
    customAttributes: [],
    certificateAssociations: { ownerUuid: 'u-1', groupUuids: ['g-1'], customAttributes: [] },
};

function createStore() {
    return configureStore({
        reducer: reducers,
        middleware: (getDefaultMiddleware) => getDefaultMiddleware({ serializableCheck: false, immutableCheck: false }),
    });
}

describe('CmpProfileForm challenge source', () => {
    let root: Root;
    let container: HTMLDivElement;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
        vi.clearAllMocks();
    });

    async function renderForm(store: ReturnType<typeof createStore>, cmpProfile: any = profile, beforeDetail: () => void = () => {}) {
        await act(async () => {
            root.render(
                <Provider store={store}>
                    <MemoryRouter initialEntries={['/']}>
                        <CmpProfileForm cmpProfileId="cmp-1" />
                    </MemoryRouter>
                </Provider>,
            );
        });
        await act(async () => beforeDetail());
        await act(async () => {
            store.dispatch(cmpActions.getCmpProfileSuccess({ cmpProfile }));
            store.dispatch(userActions.listSuccess({ users: [user] as any }));
            store.dispatch(groupsActions.listGroupsSuccess({ groups: [group] as any }));
            store.dispatch(
                customAttrActions.receiveMultipleResourceCustomAttributes([
                    { resource: Resource.CmpProfiles, customAttributes: [] },
                    { resource: Resource.Certificates, customAttributes: [] },
                ]),
            );
        });
        await act(async () => {});
    }

    async function submitAndCaptureUpdate(store: ReturnType<typeof createStore>, dispatched: unknown[]) {
        const form = container.querySelector('form') as HTMLFormElement;
        await act(async () => {
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        });
        await act(async () => {});
        return dispatched.find((a: any) => a.type === cmpActions.updateCmpProfile.type) as any;
    }

    function trackedStore() {
        const store = createStore();
        const dispatched: unknown[] = [];
        const originalDispatch = store.dispatch;
        (store as any).dispatch = (action: any) => {
            dispatched.push(action);
            return originalDispatch(action);
        };
        return { store, dispatched };
    }

    it('shows the challenge source selector and the shared secret field for a protocolDefault profile', async () => {
        await renderForm(createStore());

        expect(container.querySelector('[data-testid="select-challengeSource-trigger"]')).toBeTruthy();
        expect(container.querySelector('#sharedSecret')).toBeTruthy();
    });

    it('hides the shared secret field for a certificateRegistration profile', async () => {
        await renderForm(createStore(), { ...profile, challengeSource: 'certificateRegistration' });

        // The per-registration challenge is the MAC secret — a stored profile secret is not configurable.
        expect(container.querySelector('[data-testid="select-challengeSource-trigger"]')).toBeTruthy();
        expect(container.querySelector('#sharedSecret')).toBeNull();
    });

    it('sends the stored challenge source and no shared secret for a certificateRegistration profile', async () => {
        const { store, dispatched } = trackedStore();
        await renderForm(store, { ...profile, challengeSource: 'certificateRegistration' });

        const update = await submitAndCaptureUpdate(store, dispatched);
        expect(update).toBeTruthy();
        expect(update.payload.updateCmpRequest.challengeSource).toBe('certificateRegistration');
        expect(update.payload.updateCmpRequest.sharedSecret).toBeUndefined();
    });

    it('locks the variant and request protection method for a certificateRegistration profile', async () => {
        await renderForm(createStore(), { ...profile, challengeSource: 'certificateRegistration' });

        // Core accepts registration mode only with the v2 variant and shared-secret request protection.
        const variantRadios = container.querySelectorAll('input[name="variant"]');
        expect(variantRadios.length).toBeGreaterThan(0);
        for (const radio of variantRadios) {
            expect((radio as HTMLInputElement).disabled).toBe(true);
        }
        const protectionTrigger = container.querySelector(
            '[data-testid="select-selectedRequestProtectionMethodSelect-trigger"]',
        ) as HTMLButtonElement;
        expect(protectionTrigger.disabled).toBe(true);
    });

    async function pickSelectOption(triggerTestId: string, code: string) {
        const trigger = container.querySelector(`[data-testid="${triggerTestId}"]`) as HTMLButtonElement;
        await act(async () => {
            trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            trigger.click();
        });
        await act(async () => {});
        const option = Array.from(document.querySelectorAll('[role="option"]')).find((el) => el.textContent === code) as HTMLElement;
        expect(option).toBeTruthy();
        await act(async () => {
            option.click();
        });
        // Radix returns focus to the closed popover's trigger on a zero-delay timer; opening the next
        // Select before it fires lets that focus land outside the new popover and dismiss it.
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
    }

    it('requires a new shared secret when switching a certificateRegistration profile back to protocolDefault', async () => {
        const { store, dispatched } = trackedStore();
        await renderForm(store, { ...profile, challengeSource: 'certificateRegistration' });

        await pickSelectOption('select-challengeSource-trigger', 'protocolDefault');

        // Registration mode cleared the stored secret, so there is nothing to "keep current":
        // submitting without a new secret must be blocked by validation.
        const secretInput = container.querySelector('#sharedSecret') as HTMLInputElement;
        expect(secretInput).toBeTruthy();
        expect(await submitAndCaptureUpdate(store, dispatched)).toBeUndefined();

        const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
        await act(async () => {
            setValue.call(secretInput, 'new-secret');
            secretInput.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await act(async () => {});

        const update = await submitAndCaptureUpdate(store, dispatched);
        expect(update).toBeTruthy();
        expect(update.payload.updateCmpRequest.sharedSecret).toBe('new-secret');
        expect(update.payload.updateCmpRequest.challengeSource).toBe('protocolDefault');
    });

    it('defaults the challenge source to protocolDefault when the profile has none', async () => {
        const { store, dispatched } = trackedStore();
        await renderForm(store);

        const update = await submitAndCaptureUpdate(store, dispatched);
        expect(update).toBeTruthy();
        expect(update.payload.updateCmpRequest.challengeSource).toBe('protocolDefault');
    });

    it('restores the stored variant and protection method after a registration round trip', async () => {
        const { store, dispatched } = trackedStore();
        await renderForm(store, {
            ...profile,
            variant: 'v3',
            requestProtectionMethod: ProtectionMethod.Signature,
        });

        const checkedVariant = () =>
            (Array.from(container.querySelectorAll('input[name="variant"]')) as HTMLInputElement[]).find((r) => r.checked)?.value;
        expect(checkedVariant()).toBe('v3');

        await pickSelectOption('select-challengeSource-trigger', 'certificateRegistration');
        // Registration mode renders the forced v2, but the form value is only normalized in the payload.
        expect(checkedVariant()).toBe('v2');

        await pickSelectOption('select-challengeSource-trigger', 'protocolDefault');
        expect(checkedVariant()).toBe('v3');

        const update = await submitAndCaptureUpdate(store, dispatched);
        expect(update).toBeTruthy();
        expect(update.payload.updateCmpRequest.variant).toBe('v3');
        expect(update.payload.updateCmpRequest.requestProtectionMethod).toBe(ProtectionMethod.Signature);
    });

    async function renderCreateForm(store: ReturnType<typeof createStore>) {
        await act(async () => {
            root.render(
                <Provider store={store}>
                    <MemoryRouter initialEntries={['/']}>
                        <CmpProfileForm />
                    </MemoryRouter>
                </Provider>,
            );
        });
        await act(async () => {
            store.dispatch(
                customAttrActions.receiveMultipleResourceCustomAttributes([
                    { resource: Resource.CmpProfiles, customAttributes: [] },
                    { resource: Resource.Certificates, customAttributes: [] },
                ]),
            );
        });
        await act(async () => {});
    }

    async function typeName(name: string) {
        const nameInput = container.querySelector('#name') as HTMLInputElement;
        const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
        await act(async () => {
            setValue.call(nameInput, name);
            nameInput.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await act(async () => {});
    }

    const createButton = () => container.querySelector('button[type="submit"]') as HTMLButtonElement;

    it('enables Create for a new certificateRegistration profile and submits the forced protection method and variant', async () => {
        const { store, dispatched } = trackedStore();
        await renderCreateForm(store);

        await typeName('cmp2');
        await pickSelectOption('select-challengeSource-trigger', 'certificateRegistration');
        await pickSelectOption('select-selectedResponseProtectionMethodSelect-trigger', 'sharedSecret');

        expect(createButton().disabled).toBe(false);
        await act(async () => {
            createButton().click();
        });
        await act(async () => {});

        const create = dispatched.find((a: any) => a.type === cmpActions.createCmpProfile.type) as any;
        expect(create).toBeTruthy();
        expect(create.payload.challengeSource).toBe('certificateRegistration');
        expect(create.payload.requestProtectionMethod).toBe(ProtectionMethod.SharedSecret);
        expect(create.payload.variant).toBe('v2');
        expect(create.payload.sharedSecret).toBeUndefined();
    });

    it('enables Create when registration mode hides a shared-secret field that was still empty', async () => {
        await renderCreateForm(createStore());

        await typeName('cmp2');
        await pickSelectOption('select-selectedResponseProtectionMethodSelect-trigger', 'sharedSecret');
        await pickSelectOption('select-selectedRequestProtectionMethodSelect-trigger', 'sharedSecret');
        expect(container.querySelector('#sharedSecret')).toBeTruthy();
        expect(createButton().disabled).toBe(true);

        // The per-registration challenge replaces the profile secret, so the hidden field must stop blocking submission.
        await pickSelectOption('select-challengeSource-trigger', 'certificateRegistration');
        expect(container.querySelector('#sharedSecret')).toBeNull();
        expect(createButton().disabled).toBe(false);
    });

    it('enables Create when certificateRegistration is picked last and disables it again on the way back', async () => {
        await renderCreateForm(createStore());

        await typeName('cmp2');
        await pickSelectOption('select-selectedResponseProtectionMethodSelect-trigger', 'sharedSecret');
        expect(createButton().disabled).toBe(true);

        await pickSelectOption('select-challengeSource-trigger', 'certificateRegistration');
        expect(createButton().disabled).toBe(false);

        // Outside registration mode the variant and request protection method are the user's to fill again.
        await pickSelectOption('select-challengeSource-trigger', 'protocolDefault');
        expect(createButton().disabled).toBe(true);
    });

    it('requires a fresh secret when a signature-protected profile switches to shared-secret protection', async () => {
        const { store, dispatched } = trackedStore();
        await renderForm(store, {
            ...profile,
            requestProtectionMethod: ProtectionMethod.Signature,
        });

        await pickSelectOption('select-selectedRequestProtectionMethodSelect-trigger', 'sharedSecret');

        // A signature-protected profile stores no MAC secret, so there is nothing to "keep current".
        const secretInput = container.querySelector('#sharedSecret') as HTMLInputElement;
        expect(secretInput).toBeTruthy();
        expect(secretInput.placeholder).toBe('Shared Secret');
        expect(await submitAndCaptureUpdate(store, dispatched)).toBeUndefined();
    });

    it('drops attribute descriptors left from another RA profile when its own has no authority', async () => {
        const store = createStore();
        const leftover = [{ uuid: 'attr-1', name: 'leftover' }] as any;
        const raProfileWithoutAuthority = { uuid: 'ra-1', name: 'ra-one', enabled: true };

        // Seeded once the form is up, so clearing on mount alone would not remove them.
        await renderForm(store, { ...profile, raProfile: raProfileWithoutAuthority }, () => {
            store.dispatch(raActions.listIssuanceAttributesDescriptorsSuccess({ uuid: 'ra-other', attributesDescriptors: leftover }));
            store.dispatch(raActions.listRevocationAttributeDescriptorsSuccess({ uuid: 'ra-other', attributesDescriptors: leftover }));
        });

        expect(raSelectors.issuanceAttributes(store.getState())).toBeUndefined();
        expect(raSelectors.revocationAttributes(store.getState())).toBeUndefined();
    });

    it('drops the descriptors of the previous RA profile when one without an authority is picked', async () => {
        const { store, dispatched } = trackedStore();
        const raProfileOnAuthority = { uuid: 'ra-1', name: 'ra-on-authority', enabled: true, authorityInstanceUuid: 'authority-1' };
        const raProfileWithoutAuthority = { uuid: 'ra-2', name: 'ra-without-authority', enabled: true };
        const loaded = [{ uuid: 'attr-1', name: 'loaded' }] as any;
        await renderForm(store, { ...profile, raProfile: raProfileOnAuthority });
        await act(async () => {
            store.dispatch(raActions.listRaProfilesSuccess({ raProfiles: [raProfileOnAuthority, raProfileWithoutAuthority] as any }));
            store.dispatch(raActions.listIssuanceAttributesDescriptorsSuccess({ uuid: 'ra-1', attributesDescriptors: loaded }));
            store.dispatch(raActions.listRevocationAttributeDescriptorsSuccess({ uuid: 'ra-1', attributesDescriptors: loaded }));
        });

        await pickSelectOption('select-selectedRaProfileSelect-trigger', 'ra-without-authority');

        expect(raSelectors.issuanceAttributes(store.getState())).toBeUndefined();
        expect(raSelectors.revocationAttributes(store.getState())).toBeUndefined();
        const update = await submitAndCaptureUpdate(store, dispatched);
        expect(update.payload.updateCmpRequest.raProfileUuid).toBe('ra-2');
        expect(update.payload.updateCmpRequest.issueCertificateAttributes).toEqual([]);
        expect(update.payload.updateCmpRequest.revokeCertificateAttributes).toEqual([]);
    });

    const updateButton = () => container.querySelector('button[type="submit"]') as HTMLButtonElement;

    async function changeDescription(value: string) {
        const input = container.querySelector('#description') as HTMLInputElement | HTMLTextAreaElement;
        const prototype = input instanceof HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
        const setValue = Object.getOwnPropertyDescriptor(prototype, 'value')!.set!;
        await act(async () => {
            setValue.call(input, value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await act(async () => {});
    }

    it('keeps Update disabled until both attribute descriptor lists of its RA profile arrive', async () => {
        const store = createStore();
        const raProfileOnAuthority = { uuid: 'ra-1', name: 'ra-on-authority', enabled: true, authorityInstanceUuid: 'authority-1' };
        await renderForm(store, { ...profile, raProfile: raProfileOnAuthority });
        await changeDescription('changed');

        expect(updateButton().disabled).toBe(true);
        await act(async () => {
            store.dispatch(raActions.listIssuanceAttributesDescriptorsSuccess({ uuid: 'ra-1', attributesDescriptors: [] }));
        });
        expect(updateButton().disabled).toBe(true);
        await act(async () => {
            store.dispatch(raActions.listRevocationAttributeDescriptorsSuccess({ uuid: 'ra-1', attributesDescriptors: [] }));
        });

        expect(updateButton().disabled).toBe(false);
    });

    it('keeps Update disabled when an attribute descriptor list of its RA profile fails to load', async () => {
        const store = createStore();
        const raProfileOnAuthority = { uuid: 'ra-1', name: 'ra-on-authority', enabled: true, authorityInstanceUuid: 'authority-1' };
        await renderForm(store, { ...profile, raProfile: raProfileOnAuthority });
        await changeDescription('changed');

        await act(async () => {
            store.dispatch(raActions.listIssuanceAttributesDescriptorsSuccess({ uuid: 'ra-1', attributesDescriptors: [] }));
            store.dispatch(raActions.listRevocationAttributeDescriptorsFailure({ error: 'boom' }));
        });

        expect(updateButton().disabled).toBe(true);
    });
});
