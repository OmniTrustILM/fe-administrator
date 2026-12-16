import { test, expect } from '../../../../../playwright/ct-test';
import type { Page } from '@playwright/test';
import { testInitialState } from 'ducks/test-reducers';
import RaProfileFormCreateWithStore from './RaProfileFormCreateWithStore';

// End-to-end-ish coverage of the create-mode orchestration: authoring request attributes while
// creating an RA profile drives a create → request-attributes PATCH → redirect chain that lives in
// the component. The store is instrumented in RaProfileFormCreateWithStore — captured actions assert
// what was dispatched, and window.__raProfileStore__ lets the test stand in for the (epic-less) create
// outcome. The authority is pre-selected via the form's `authorityId` prop.

// An authority connector's own RA-profile attributes: a read-only info box plus a required field.
const connectorDescriptors = [
    {
        uuid: 'info-uuid',
        name: 'info_raProfileGuidance',
        type: 'info',
        contentType: 'text',
        content: [{ data: 'Choosing a certificate template' }],
        properties: { label: 'Template guidance', visible: true, required: false, readOnly: true, list: false, multiSelect: false },
    },
    {
        uuid: 'template-uuid',
        name: 'raprofile_template_name',
        type: 'data',
        contentType: 'string',
        properties: { label: 'Certificate template', visible: true, required: true, readOnly: false, list: false, multiSelect: false },
    },
];

type CapturedAction = { type: string; payload?: Record<string, unknown> };

async function capturedActions(page: Page): Promise<CapturedAction[]> {
    return page.evaluate(() => (globalThis as unknown as { __raProfileActions__: CapturedAction[] }).__raProfileActions__ ?? []);
}

async function dispatchToStore(page: Page, action: CapturedAction): Promise<void> {
    await page.evaluate(
        (a) => (globalThis as unknown as { __raProfileStore__: { dispatch: (x: unknown) => void } }).__raProfileStore__.dispatch(a),
        action,
    );
}

async function fillName(page: Page, value: string): Promise<void> {
    // TextInput is readonly until focused (anti-autofill), so click before fill.
    await page.locator('#name').click();
    await page.locator('#name').fill(value);
}

async function authorAttribute(page: Page, name: string, label: string): Promise<void> {
    await page.getByRole('tab', { name: 'Request Attributes' }).click();
    await page.getByTestId('request-attribute-authoring-attribute-add').click();
    await page.locator('#ra-attr-name').click();
    await page.locator('#ra-attr-name').fill(name);
    await page.locator('#ra-attr-label').click();
    await page.locator('#ra-attr-label').fill(label);
    // A definition must carry a mapping target; SAN/dNSName needs no OID options wired into the store.
    await page.getByTestId('select-ra-attr-mapping-0-trigger').click();
    await page.getByRole('option', { name: 'Subject Alternative Name' }).click();
    await page.getByTestId('select-ra-attr-general-name-type-0-trigger').click();
    await page.getByRole('option', { name: 'dNSName' }).click();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('request-attribute-authoring-attribute-row')).toHaveCount(1);
}

const PATCH_ACTION = 'raProfileRequestAttributes/updateRaProfileRequestAttributes';

async function authorMergeMode(page: Page): Promise<void> {
    await page.getByRole('tab', { name: 'Request Attributes' }).click();
    await page.getByTestId('request-attribute-authoring-merge-merge').click();
    await expect(page.getByTestId('request-attribute-authoring-merge-mode').getByRole('radio', { name: /^Merge/ })).toBeChecked();
}

/** Submits the form, stands in for the create epic's success and returns the follow-up request-attributes PATCH. */
async function createAndAwaitPatch(page: Page): Promise<CapturedAction | undefined> {
    await page.getByTestId('progress-button').click();

    const create = (await capturedActions(page)).find((a) => a.type === 'raprofiles/createRaProfile');
    expect(create?.payload?.deferRedirect).toBe(true);

    // Flipping isCreating true -> false fires the component's finish-hook, which dispatches the
    // request-attributes PATCH using the returned UUID.
    await dispatchToStore(page, {
        type: 'raprofiles/createRaProfileSuccess',
        payload: { uuid: 'created-uuid', authorityInstanceUuid: 'auth-1' },
    });
    await expect.poll(async () => (await capturedActions(page)).some((a) => a.type === PATCH_ACTION)).toBe(true);

    return (await capturedActions(page)).find((a) => a.type === PATCH_ACTION);
}

test.describe('RaProfileForm (create mode) request-attributes chain', () => {
    test('renders the request-attributes editor in create mode with a pre-selected authority', async ({ mount, page }) => {
        const component = await mount(<RaProfileFormCreateWithStore />);

        await page.getByRole('tab', { name: 'Request Attributes' }).click();

        // Authority pre-selected → no "select an authority" hint, editor enabled for authoring.
        await expect(component.getByText('Select an authority to configure request attributes.')).toHaveCount(0);
        await expect(component.getByTestId('request-attribute-authoring-attributes-empty')).toBeVisible();
        await expect(component.getByTestId('request-attribute-authoring-attribute-add')).toBeEnabled();
    });

    test('shows the merge-mode selector, defaulting to Static only, and hides the value-source bindings section', async ({
        mount,
        page,
    }) => {
        const component = await mount(<RaProfileFormCreateWithStore />);

        await page.getByRole('tab', { name: 'Request Attributes' }).click();

        await expect(component.getByTestId('request-attribute-authoring-attributes-empty')).toBeVisible();
        const mergeMode = page.getByTestId('request-attribute-authoring-merge-mode');
        await expect(mergeMode).toBeVisible();
        await expect(mergeMode.getByRole('radio', { name: /Static only/ })).toBeChecked();
        await expect(page.getByTestId('request-attribute-authoring-bindings')).toHaveCount(0);
        await expect(page.getByTestId('request-attribute-authoring-binding-add')).toHaveCount(0);
    });

    test('a chosen merge mode counts as authored and rides the follow-up PATCH', async ({ mount, page }) => {
        await mount(<RaProfileFormCreateWithStore />);

        await fillName(page, 'ProfileWithMergeMode');
        await authorMergeMode(page);

        const patch = await createAndAwaitPatch(page);
        expect(patch?.payload?.data).toMatchObject({ mergeMode: 'merge', valueSourceBindings: [] });
    });

    test('attribute tabs are disabled until an authority is selected', async ({ mount, page }) => {
        await mount(<RaProfileFormCreateWithStore authorityId="" />);

        await expect(page.getByRole('tab', { name: 'Connector Attributes' })).toBeDisabled();
        await expect(page.getByRole('tab', { name: 'Custom Attributes' })).toBeDisabled();
        await expect(page.getByRole('tab', { name: 'Request Attributes' })).toBeDisabled();
    });

    test('empty request-attributes tab: create dispatches with no defer and no follow-up PATCH', async ({ mount, page }) => {
        await mount(<RaProfileFormCreateWithStore />);

        await fillName(page, 'ProfileNoAttrs');
        await expect(page.getByTestId('progress-button')).toBeEnabled();
        await page.getByTestId('progress-button').click();

        const actions = await capturedActions(page);
        const create = actions.find((a) => a.type === 'raprofiles/createRaProfile');
        expect(create).toBeTruthy();
        expect(create?.payload?.deferRedirect).toBe(false);
        // No authored attributes → the chain must not fire the request-attributes PATCH.
        expect(actions.some((a) => a.type === PATCH_ACTION)).toBe(false);
    });

    test('authored attributes: create defers redirect and chains the request-attributes PATCH', async ({ mount, page }) => {
        await mount(<RaProfileFormCreateWithStore />);

        await fillName(page, 'ProfileWithAttrs');
        await authorAttribute(page, 'serverFqdn', 'Server FQDN');

        const patch = await createAndAwaitPatch(page);
        expect(patch?.payload?.raProfileUuid).toBe('created-uuid');
        expect(patch?.payload?.authorityUuid).toBe('auth-1');
    });

    // A connector that supplies its own RA-profile attributes (an info guidance box plus a required
    // field) is the shape the create modal actually runs in. Covers the whole chain in that shape:
    // authoring only a merge mode must still submit, and a rejected follow-up PATCH must
    // still release the modal rather than leave it open with the profile already created.
    test('with connector attributes present, a merge-mode-only set still creates and settles on a rejected PATCH', async ({
        mount,
        page,
    }) => {
        await mount(
            <RaProfileFormCreateWithStore
                preloadedState={{
                    authorities: { ...testInitialState.authorities, raProfileAttributeDescriptors: connectorDescriptors } as never,
                }}
            />,
        );

        await fillName(page, 'ProfileWithConnectorAttrs');

        await page.getByRole('tab', { name: 'Connector Attributes' }).click();
        const template = page.getByTestId('text-input-__attributes__ra-profile__.raprofile_template_name');
        await expect(template).toBeVisible({ timeout: 15000 });
        await template.click();
        await template.fill('Roman');

        await authorMergeMode(page);

        await expect(page.getByTestId('progress-button')).toBeEnabled();
        await createAndAwaitPatch(page);

        // Core rejecting the set must not strand the modal: the chain redirects on the PATCH's own finish.
        await dispatchToStore(page, {
            type: 'raProfileRequestAttributes/updateRaProfileRequestAttributesFailure',
            payload: { error: 'rejected by core' },
        });
        await expect.poll(async () => (await capturedActions(page)).some((a) => a.type === 'appRedirect/redirect')).toBe(true);
    });

    test('create failure releases the lock so the user can retry from the open form', async ({ mount, page }) => {
        await mount(<RaProfileFormCreateWithStore />);

        await fillName(page, 'ProfileFails');
        await authorAttribute(page, 'serverFqdn', 'Server FQDN');

        await page.getByTestId('progress-button').click();
        // The create lock is engaged while the chain is in flight.
        await expect(page.getByTestId('progress-button')).toBeDisabled();

        // Stand in for the create epic's failure: the finish-hook must release the lock.
        await dispatchToStore(page, { type: 'raprofiles/createRaProfileFailure', payload: { error: 'boom' } });

        await expect(page.getByTestId('progress-button')).toBeEnabled();
        // Failed create → the request-attributes PATCH must never have fired.
        expect((await capturedActions(page)).some((a) => a.type === PATCH_ACTION)).toBe(false);
    });
});

// A required single-select custom attribute: the shape whose value used to be lost when a failed save
// remounted the custom attribute editor.
const requiredListCustomAttribute = {
    uuid: 'stage-uuid',
    name: 'stage',
    version: 3,
    type: 'custom',
    contentType: 'string',
    content: [{ data: 's1' }, { data: 's2' }, { data: 's3' }],
    properties: { label: 'Stage', visible: true, required: true, readOnly: false, list: true, multiSelect: false },
};

const STAGE_TRIGGER = 'select-__attributes__customRaProfile__.stageSelect-trigger';

test.describe('RaProfileForm (create mode) custom attributes after a failed create', () => {
    test('keeps a selected required list value, so the form can be resubmitted as is', async ({ mount, page }) => {
        await mount(<RaProfileFormCreateWithStore />);
        await dispatchToStore(page, {
            type: 'customAttributes/listResourceCustomAttributesSuccess',
            payload: [requiredListCustomAttribute] as unknown as Record<string, unknown>,
        });

        await fillName(page, 'ProfileWithStage');
        await page.getByRole('tab', { name: 'Custom Attributes' }).click();
        await page.getByTestId(STAGE_TRIGGER).click();
        await page.getByRole('option', { name: 's2', exact: true }).click();
        await expect(page.getByTestId('progress-button')).toBeEnabled();

        await page.getByTestId('progress-button').click();
        await expect(page.getByTestId('progress-button')).toBeDisabled();
        await dispatchToStore(page, { type: 'raprofiles/createRaProfileFailure', payload: { error: 'boom' } });

        // The select can keep showing a value the form has already dropped, so the enabled button and the retried payload are the checks.
        await expect(page.getByTestId('progress-button')).toBeEnabled();

        await page.getByTestId('progress-button').click();
        const creates = (await capturedActions(page)).filter((a) => a.type === 'raprofiles/createRaProfile');
        expect(creates).toHaveLength(2);
        expect(JSON.stringify(creates[1].payload)).toContain('"s2"');
    });
});

const UPDATE_PROFILE_ACTION = 'raprofiles/updateRaProfile';

const editModeState = {
    authorities: { ...testInitialState.authorities, authorities: [{ uuid: 'auth-1', name: 'Authority One' }] },
    raprofiles: {
        ...testInitialState.raprofiles,
        raProfile: {
            uuid: 'profile-1',
            name: 'BoundProfile',
            description: '',
            enabled: true,
            authorityInstanceUuid: 'auth-1',
            attributes: [],
            customAttributes: [],
            certificateRequestAttributes: {
                requestAttributes: [],
                mergeMode: 'merge',
                valueSourceBindings: [{ attributeName: 'datacenter', valueSourceType: 'none' }],
            },
        },
    },
};

async function changeMergeModeAndSave(page: Page): Promise<void> {
    await page.getByRole('tab', { name: 'Request Attributes' }).click();
    await page.getByTestId('request-attribute-authoring-merge-staticOnly').click();
    await expect(page.getByTestId('progress-button')).toBeEnabled();
    await page.getByTestId('progress-button').click();
    await expect.poll(async () => (await capturedActions(page)).some((a) => a.type === PATCH_ACTION)).toBe(true);
}

test.describe('RaProfileForm (edit mode) save chain', () => {
    test('saves the request attributes first and the profile only after Core accepts them', async ({ mount, page }) => {
        await mount(<RaProfileFormCreateWithStore raProfileId="profile-1" preloadedState={editModeState} />);

        await changeMergeModeAndSave(page);

        const patch = (await capturedActions(page)).find((a) => a.type === PATCH_ACTION);
        expect(patch?.payload?.raProfileUuid).toBe('profile-1');
        expect(patch?.payload?.data).toMatchObject({
            mergeMode: 'staticOnly',
            valueSourceBindings: [{ attributeName: 'datacenter', valueSourceType: 'none' }],
        });
        expect((await capturedActions(page)).some((a) => a.type === UPDATE_PROFILE_ACTION)).toBe(false);

        await dispatchToStore(page, { type: 'raProfileRequestAttributes/updateRaProfileRequestAttributesSuccess', payload: {} });

        await expect.poll(async () => (await capturedActions(page)).some((a) => a.type === UPDATE_PROFILE_ACTION)).toBe(true);
        const update = (await capturedActions(page)).find((a) => a.type === UPDATE_PROFILE_ACTION);
        expect(update?.payload?.profileUuid).toBe('profile-1');
    });

    test('changing the authority keeps the stored value-source bindings in the save', async ({ mount, page }) => {
        await mount(
            <RaProfileFormCreateWithStore
                raProfileId="profile-1"
                preloadedState={{
                    ...editModeState,
                    authorities: {
                        ...editModeState.authorities,
                        authorities: [...editModeState.authorities.authorities, { uuid: 'auth-2', name: 'Authority Two' }],
                    },
                }}
            />,
        );

        await page.getByTestId('select-authoritySelect-trigger').click();
        await page.getByRole('option', { name: 'Authority Two' }).click();
        await changeMergeModeAndSave(page);

        const patch = (await capturedActions(page)).find((a) => a.type === PATCH_ACTION);
        expect(patch?.payload?.data).toMatchObject({
            mergeMode: 'staticOnly',
            valueSourceBindings: [{ attributeName: 'datacenter', valueSourceType: 'none' }],
        });
    });

    test('a rejected PATCH withholds the profile save and leaves the form open for a retry', async ({ mount, page }) => {
        await mount(<RaProfileFormCreateWithStore raProfileId="profile-1" preloadedState={editModeState} />);

        await changeMergeModeAndSave(page);
        await dispatchToStore(page, {
            type: 'raProfileRequestAttributes/updateRaProfileRequestAttributesFailure',
            payload: { error: 'rejected by core' },
        });

        await expect(page.getByTestId('progress-button')).toBeEnabled();
        expect((await capturedActions(page)).some((a) => a.type === UPDATE_PROFILE_ACTION)).toBe(false);
    });

    test('an RA profile that issues only CVC replaces the request-attributes editor with a note', async ({ mount, page }) => {
        await mount(
            <RaProfileFormCreateWithStore
                raProfileId="profile-1"
                preloadedState={{
                    ...editModeState,
                    raprofiles: {
                        ...editModeState.raprofiles,
                        certificateTypes: { 'profile-1': { authorityUuid: 'auth-1', certificateTypes: ['CVC'] } },
                    },
                }}
            />,
        );

        await page.getByRole('tab', { name: 'Request Attributes' }).click();

        await expect(page.getByTestId('request-attributes-fixed-note')).toBeVisible();
        await expect(page.getByTestId('request-attribute-authoring-attribute-add')).toHaveCount(0);
    });

    test('a request-attributes draft made before the types say CVC only is dropped, so the profile still saves', async ({
        mount,
        page,
    }) => {
        await mount(<RaProfileFormCreateWithStore raProfileId="profile-1" preloadedState={editModeState} />);
        await page.getByRole('tab', { name: 'Request Attributes' }).click();
        await page.getByTestId('request-attribute-authoring-merge-staticOnly').click();

        await dispatchToStore(page, {
            type: 'raprofiles/listCertificateTypesSuccess',
            payload: { authorityUuid: 'auth-1', uuid: 'profile-1', certificateTypes: ['CVC'] },
        });
        await expect(page.getByTestId('request-attributes-fixed-note')).toBeVisible();
        await page.locator('#description').fill('Changed description');
        await page.getByTestId('progress-button').click();

        await expect.poll(async () => (await capturedActions(page)).some((a) => a.type === UPDATE_PROFILE_ACTION)).toBe(true);
        expect((await capturedActions(page)).some((a) => a.type === PATCH_ACTION)).toBe(false);
    });

    test('a request-attributes draft cannot be saved until the types of the RA profile are known', async ({ mount, page }) => {
        await mount(
            <RaProfileFormCreateWithStore
                raProfileId="profile-1"
                preloadedState={{
                    ...editModeState,
                    raprofiles: { ...editModeState.raprofiles, holdCertificateTypesLookup: true },
                }}
            />,
        );
        await page.getByRole('tab', { name: 'Request Attributes' }).click();
        await page.getByTestId('request-attribute-authoring-merge-staticOnly').click();

        await expect(page.getByTestId('progress-button')).toBeDisabled();

        await dispatchToStore(page, {
            type: 'raprofiles/listCertificateTypesSuccess',
            payload: { authorityUuid: 'auth-1', uuid: 'profile-1', certificateTypes: ['X.509'] },
        });

        await expect(page.getByTestId('progress-button')).toBeEnabled();
    });

    test('opening Edit over a cached profile takes the description from the fresh detail response', async ({ mount, page }) => {
        const cached = { ...editModeState.raprofiles.raProfile, description: 'Cached description' };
        await mount(
            <RaProfileFormCreateWithStore
                raProfileId="profile-1"
                preloadedState={{ ...editModeState, raprofiles: { ...editModeState.raprofiles, raProfile: cached } }}
                withDetailFetch
            />,
        );

        await dispatchToStore(page, {
            type: 'raprofiles/getRaProfileDetailSuccess',
            payload: { raProfile: { ...cached, description: 'Fresh description' } },
        });

        await expect(page.locator('#description')).toHaveValue('Fresh description');
    });

    test('a failed profile save after a saved request-attribute set keeps the attribute values for the retry', async ({ mount, page }) => {
        await mount(
            <RaProfileFormCreateWithStore
                raProfileId="profile-1"
                preloadedState={{
                    ...editModeState,
                    raprofiles: {
                        ...editModeState.raprofiles,
                        raProfile: {
                            ...editModeState.raprofiles.raProfile,
                            customAttributes: [{ uuid: 'stage-uuid', name: 'stage', contentType: 'string', content: [{ data: 's1' }] }],
                        },
                    },
                }}
            />,
        );
        await dispatchToStore(page, {
            type: 'customAttributes/listResourceCustomAttributesSuccess',
            payload: [requiredListCustomAttribute] as unknown as Record<string, unknown>,
        });

        await page.getByRole('tab', { name: 'Custom Attributes' }).click();
        await expect(page.getByTestId(STAGE_TRIGGER)).toHaveText('s1');
        await page.getByTestId(STAGE_TRIGGER).click();
        await page.getByRole('option', { name: 's2', exact: true }).click();

        await changeMergeModeAndSave(page);
        await dispatchToStore(page, {
            type: 'raprofiles/raProfileRequestAttributesUpdated',
            payload: { uuid: 'profile-1', certificateRequestAttributes: { requestAttributes: [], mergeMode: 'staticOnly' } },
        });
        await dispatchToStore(page, { type: 'raProfileRequestAttributes/updateRaProfileRequestAttributesSuccess', payload: {} });
        await expect.poll(async () => (await capturedActions(page)).some((a) => a.type === UPDATE_PROFILE_ACTION)).toBe(true);

        await dispatchToStore(page, { type: 'raprofiles/updateRaProfileFailure', payload: { error: 'boom' } });

        await page.getByRole('tab', { name: 'Custom Attributes' }).click();
        await expect(page.getByTestId(STAGE_TRIGGER)).toHaveText('s2');
        await expect(page.getByTestId('progress-button')).toBeEnabled();
        await page.getByTestId('progress-button').click();

        const updates = (await capturedActions(page)).filter((a) => a.type === UPDATE_PROFILE_ACTION);
        expect(updates).toHaveLength(2);
        expect(JSON.stringify(updates[1].payload)).toContain('"s2"');
    });
});
