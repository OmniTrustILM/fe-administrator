import { test, expect } from 'playwright/ct-test';
import type { Page } from '@playwright/test';
import type { CustomAttributeModel } from 'types/attributes';
import {
    AttributeContentType,
    AttributeVersion,
    SignatureLevel,
    type SigningProfileDto,
    type SigningProfileRequestDto,
    SigningWorkflowType,
    TimestampSourceType,
} from 'types/openapi';
import { signatureAlgorithmAttributeUuid } from 'utils/attributes/signatureAlgorithm';
import { ContentSigningProfileFormTestWrapper } from './ContentSigningProfileFormTestWrapper';
import {
    core,
    coreWithCodeSigning,
    coreWithCustomSigning,
    coreWithDefaultStampPage,
    coreWithDigestChoice,
    coreWithMlDsa65Certificate,
    coreWithMixedAppearanceGroup,
    coreWithRequiredStampPage,
    coreWithSigningPin,
    coreWithStampHeight,
    coreWithStampImage,
    coreWithVisibleSignature,
    DOCUMENT_SIGNING_EKU,
    formattingAttribute,
    invoiceSigningProfile,
    packagingAttribute,
    profileWithSavedPackaging,
    profileWithRetiredSource,
    profileWithUnlistedSource,
    profileWithUnreadableSource,
    rawSigningProfile,
    requestValue,
    SAVED_SIGNING_REQUEST_ATTRIBUTES,
    savedProfile,
} from './contentSigningFormFixtures';
import { tspTimestampingProfile } from './rawSigningFormFixtures';
import {
    addExtendedKeyUsage,
    choose,
    chooseWorkflow,
    editDescription,
    lastWorkflow,
    requests,
    TAB_DOCUMENT_SIGNING,
    TAB_GENERAL,
    TAB_RECORD_POLICY,
    TAB_SIGNING_SCHEME,
    toggleSwitch,
} from './signingProfileFormTestHelpers';

const allowedSwitch = (permissionName: string) => `allowedSigningRequestAttribute-${permissionName}`;

async function chooseFormatting(page: Page, level: string) {
    await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
    await choose(page, 'contentSigningFormattingConnector', 'PAdES Connector');
    await choose(page, 'signatureLevel', level);
}

const groupToggle = (page: Page, title: string) => page.getByRole('button', { name: title, exact: true });

async function showGroup(page: Page, title: string) {
    await expect(groupToggle(page, title)).toHaveAttribute('aria-expanded', 'false');
    await groupToggle(page, title).click();
}

const NOTHING_ALLOWED = 'Signing requests under this profile can set no signing request attribute.';

const SIGNING_OPERATION_ATTRIBUTES = 'Signing Operation Attributes';

// A text input stays read-only until it has focus.
async function typeInto(page: Page, label: string, value: string) {
    const input = page.getByLabel(label, { exact: true });
    await input.click();
    await input.fill(value);
}

async function startPadesProfile(
    page: Page,
    mount: (component: JSX.Element) => Promise<unknown>,
    answers = core,
    certificate = 'Plain Cert (1)',
) {
    await mount(<ContentSigningProfileFormTestWrapper core={answers} />);
    const nameInput = page.locator('#signingProfileName');
    await nameInput.focus();
    await nameInput.fill('DocumentSigning');
    await chooseWorkflow(page, 'Document Signing');
    await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
    await choose(page, 'certificateUuid', certificate);
    await chooseFormatting(page, 'PAdES-B-T');
    await choose(page, 'timestampSource', 'Durable TSA');
}

const savedNames = (workflow: { signatureFormattingConnectorAttributes: { name: string }[] }) =>
    workflow.signatureFormattingConnectorAttributes.map((attribute) => attribute.name);

async function requireDocumentSigningPurpose(page: Page) {
    await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
    await toggleSwitch(page, 'requireNonRepudiation', true);
    await addExtendedKeyUsage(page, DOCUMENT_SIGNING_EKU);
}

test.describe('SigningProfileForm - content signing workflow', () => {
    test('offers every signing workflow', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={coreWithCodeSigning} />);

        await expect(page.getByRole('radio')).toHaveCount(5);
        for (const workflow of ['Timestamping', 'Document Signing', 'Code Signing', 'Custom Signing', 'Raw Signing'])
            await expect(page.getByRole('radio', { name: workflow })).toBeEnabled();
    });

    test('shows code signing as unavailable while no connector declares a family of it', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);

        await expect(page.getByRole('radio', { name: 'Code Signing' })).toBeDisabled();
        await expect(page.getByText('Unavailable until a connector declares a code signing family.')).toBeVisible();
    });

    test('says that code signing support is being checked until every connector has answered', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, declaredWorkflowTypesPending: true }} />);

        await expect(page.getByRole('radio', { name: 'Code Signing' })).toBeDisabled();
        await expect(page.getByText('Checking whether a connector declares a code signing family.')).toBeVisible();
    });

    for (const unknown of [{ declaredWorkflowTypesFail: true }, { hasUnreadableConnector: true }])
        test(`says that code signing support is unknown on ${Object.keys(unknown)[0]}`, async ({ mount, page }) => {
            await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, ...unknown }} />);

            await expect(page.getByRole('radio', { name: 'Code Signing' })).toBeDisabled();
            await expect(
                page.getByText('Not every connector could be read. Reload the page to check for code signing again.'),
            ).toBeVisible();
        });

    test('offers code signing when one connector declares it and another cannot be read', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...coreWithCodeSigning, hasUnreadableConnector: true }} />);

        await expect(page.getByRole('radio', { name: 'Code Signing' })).toBeEnabled();
    });

    test('saves a custom-signing profile with a family of that type', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={coreWithCustomSigning} />);
        const nameInput = page.locator('#signingProfileName');
        await nameInput.focus();
        await nameInput.fill('PassportSigning');
        await chooseWorkflow(page, 'Custom Signing');
        await page.getByRole('tab', { name: '2 · Custom Signing Properties' }).click();
        await choose(page, 'contentSigningFormattingConnector', 'MRTD Connector');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await choose(page, 'certificateUuid', 'Plain Cert (1)');

        await page.getByRole('button', { name: 'Create' }).click();

        await expect.poll(() => lastWorkflow(page, 'createSigningProfile')).toBeDefined();
        const workflow = await lastWorkflow(page, 'createSigningProfile');
        expect(workflow).toMatchObject({ type: SigningWorkflowType.CustomSigning, family: 'mrtd-sod', level: SignatureLevel.Signed });
    });

    test('clears the connector and family once the type changes to another content-signing type', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={coreWithCustomSigning} />);
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-T');
        await page.getByRole('tab', { name: TAB_GENERAL }).click();

        await chooseWorkflow(page, 'Custom Signing');

        await page.getByRole('tab', { name: '2 · Custom Signing Properties' }).click();
        await expect(page.getByTestId('select-contentSigningFormattingConnector-trigger')).toContainText('Select a connector');
        await expect(page.getByTestId('select-signatureLevel-trigger')).not.toContainText('PAdES-B-T');
        await expect(page.locator('#timestampSource')).toHaveCount(0);
    });

    test('asks for the connectors and certificates of the chosen workflow', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);

        await chooseWorkflow(page, 'Document Signing');
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await page.getByTestId('select-contentSigningFormattingConnector-trigger').click();

        await expect(page.getByRole('option')).toHaveText(['PAdES Connector', 'CAdES Connector']);
        await expect
            .poll(() => requests(page, 'listSignatureFormattingConnectors'))
            .toEqual([{ workflowType: SigningWorkflowType.Timestamping }, { workflowType: SigningWorkflowType.DocumentSigning }]);
        await expect
            .poll(async () => (await requests(page, 'listSigningCertificates')).at(-1))
            .toEqual({ workflowType: SigningWorkflowType.DocumentSigning, requireNonRepudiation: false, requiredExtendedKeyUsageOids: [] });
    });

    test('offers the certificate purpose above the certificate on the Signing Scheme tab', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');

        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.getByTestId('select-contentSigningFormattingConnector-trigger')).toBeVisible();
        await expect(page.locator('label[for="requireNonRepudiation"]').first()).toBeHidden();
        await expect(page.getByTestId('hostname-list-input-requiredExtendedKeyUsageOidInput')).toBeHidden();

        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        const extendedKeyUsageInput = page.getByTestId('hostname-list-input-requiredExtendedKeyUsageOidInput');
        await expect(page.locator('label[for="requireNonRepudiation"]').first()).toBeVisible();
        await expect(extendedKeyUsageInput).toBeVisible();
        const purposeBottom = await extendedKeyUsageInput.evaluate((element) => element.getBoundingClientRect().bottom);
        const certificateTop = await page
            .getByTestId('select-certificateUuid-trigger')
            .evaluate((element) => element.getBoundingClientRect().top);
        expect(purposeBottom).toBeLessThan(certificateTop);
    });

    test('leaves the raw-signing note off the Signing Scheme tab', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();

        await expect(page.getByTestId('select-certificateUuid-trigger')).toBeVisible();
        await expect(page.getByText('Integrators sign through the ILM Native API.', { exact: false })).toHaveCount(0);
    });

    test('offers no certificate purpose to timestamping', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Timestamping');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();

        await expect(page.getByTestId('select-certificateUuid-trigger')).toBeVisible();
        await expect(page.locator('#requireNonRepudiation')).toHaveCount(0);
        await expect(page.getByTestId('hostname-list-input-requiredExtendedKeyUsageOidInput')).toHaveCount(0);
    });

    test("drops a half-entered OID when another profile's edit page opens", async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile, linkedProfile: invoiceSigningProfile }} />,
        );
        await expect(page.locator('#signingProfileName')).toHaveValue('DocumentSigning');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await page.getByTestId('hostname-list-input-requiredExtendedKeyUsageOidInput').fill('1.3.6');

        await page.getByRole('link', { name: 'Edit InvoiceSigning' }).click();

        await expect(page.locator('#signingProfileName')).toHaveValue('InvoiceSigning');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await expect(page.getByTestId('hostname-list-input-requiredExtendedKeyUsageOidInput')).toHaveValue('');
    });

    test('asks again for the certificates when a certificate-purpose knob changes', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');

        await requireDocumentSigningPurpose(page);

        await expect
            .poll(async () => (await requests(page, 'listSigningCertificates')).at(-1))
            .toEqual({
                workflowType: SigningWorkflowType.DocumentSigning,
                requireNonRepudiation: true,
                requiredExtendedKeyUsageOids: [DOCUMENT_SIGNING_EKU],
            });
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await page.getByTestId('select-certificateUuid-trigger').click();
        await expect(page.getByRole('option')).toHaveText(['Qualified Cert (2)']);
    });

    test('asks again for the certificates when only non-repudiation changes', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();

        await toggleSwitch(page, 'requireNonRepudiation', true);

        await expect
            .poll(async () => (await requests(page, 'listSigningCertificates')).at(-1))
            .toEqual({ workflowType: SigningWorkflowType.DocumentSigning, requireNonRepudiation: true, requiredExtendedKeyUsageOids: [] });
    });

    test('clears the connector and the certificate when the workflow changes', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await choose(page, 'contentSigningFormattingConnector', 'PAdES Connector');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await choose(page, 'certificateUuid', 'Plain Cert (1)');

        await page.getByRole('tab', { name: '1 · General' }).click();
        await chooseWorkflow(page, 'Timestamping');
        await chooseWorkflow(page, 'Document Signing');

        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.getByTestId('select-contentSigningFormattingConnector-trigger')).not.toContainText('PAdES Connector');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await expect(page.getByTestId('select-certificateUuid-trigger')).not.toContainText('Plain Cert (1)');
    });

    test('keeps a selected certificate the knobs filter out and names it', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await choose(page, 'certificateUuid', 'Plain Cert (1)');

        await requireDocumentSigningPurpose(page);
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();

        await expect(page.getByTestId('select-certificateUuid-trigger')).toContainText('Plain Cert (1)');
        await expect(page.getByText('Plain Cert (1) is not among the certificates this profile admits.')).toBeVisible();
    });

    test('names no unadmitted certificate when the certificates cannot be listed', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile, certificatesRefusal: 'Core is down' }} />,
        );
        await editDescription(page);

        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await expect(page.getByText(/is not among the certificates/)).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeEnabled();
    });

    test('says why the certificates could not be listed', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, certificatesRefusal: 'Core is down' }} />);
        await chooseWorkflow(page, 'Document Signing');

        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await expect(page.getByText('The signing certificates could not be listed. Core is down')).toBeVisible();
    });

    test('asks for the formatting attributes of the chosen level and offers them', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');

        await chooseFormatting(page, 'PAdES-B-B');

        await expect
            .poll(async () => (await requests(page, 'listContentSigningProfileAttributes')).at(-1))
            .toEqual({ connectorUuid: 'c-pades', family: 'pades', level: SignatureLevel.Signed });
        await showGroup(page, 'Profile settings');
        await expect(page.getByLabel('Signing Reason')).toBeVisible();
    });

    test('says why the formatting attributes could not be listed', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, formattingAttributesRefusal: 'connector unavailable' }} />);
        await chooseWorkflow(page, 'Document Signing');

        await chooseFormatting(page, 'PAdES-B-B');

        await expect(page.getByText('Failed to list the formatting connector attributes: connector unavailable')).toBeVisible();
    });

    test('sections the signing request attributes by group with a toggle per group and per signing request attribute', async ({
        mount,
        page,
    }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');

        await chooseFormatting(page, 'PAdES-B-T');

        await expect(page.getByText('Signature appearance', { exact: true })).toBeVisible();
        await showGroup(page, 'Signature appearance');
        await expect(page.getByLabel('stamp-page', { exact: true })).toBeVisible();
        await showGroup(page, 'Signing request attributes');
        await expect(page.getByLabel('timestamp-policy', { exact: true })).toBeVisible();
        await expect(page.locator(`#${allowedSwitch('signature_appearance')}`)).not.toBeChecked();
        await expect(page.locator(`#${allowedSwitch('timestamp-policy')}`)).not.toBeChecked();
        await expect(page.locator(`#${allowedSwitch('stamp-page')}`)).not.toBeChecked();
        await expect(page.locator(`#${allowedSwitch('reason')}`)).toHaveCount(0);
    });

    test('gathers the signing profile attributes without a group in a pane that requests cannot set', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-T');

        await showGroup(page, 'Profile settings');

        const pane = page.getByTestId('attribute-group-__profile__');
        await expect(pane).toContainText('Request cannot set');
        await expect(pane.getByLabel('Signing Reason')).toBeVisible();
        await expect(pane.getByLabel('timestamp-policy', { exact: true })).toHaveCount(0);
    });

    test('gathers the signing request attributes without a group in a titled pane, each with its own switch', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-T');

        await showGroup(page, 'Signing request attributes');

        const pane = page.getByTestId('attribute-group-__request__');
        await expect(pane).not.toContainText('Request cannot set');
        await expect(pane.getByLabel('timestamp-policy', { exact: true })).toBeVisible();
        await expect(pane.getByRole('checkbox', { name: 'Request may set timestamp-policy' })).toBeVisible();
        await expect(pane.getByLabel('stamp-page', { exact: true })).toHaveCount(0);
    });

    test('names in a folded summary the signing request attributes without a group that requests may set', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-T');
        const summary = page.getByTestId('attribute-group-summary-__request__');
        await expect(summary).toHaveText('Nothing set · Requests may set none');

        await showGroup(page, 'Signing request attributes');
        await toggleSwitch(page, allowedSwitch('timestamp-policy'), true);
        await groupToggle(page, 'Signing request attributes').click();

        await expect(summary).toHaveText('Nothing set · Requests may set: timestamp-policy');
    });

    test('folds a signing request attribute group that holds no value to a summary line', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');

        await chooseFormatting(page, 'PAdES-B-T');

        await expect(groupToggle(page, 'Signature appearance')).toHaveAttribute('aria-expanded', 'false');
        await expect(page.getByTestId('attribute-group-summary-signature_appearance')).toHaveText('Nothing set');
        await expect(page.getByLabel('stamp-page', { exact: true })).toBeHidden();
    });

    test('shows a folded group on demand', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-T');

        await showGroup(page, 'Signature appearance');

        await expect(groupToggle(page, 'Signature appearance')).toHaveAttribute('aria-expanded', 'true');
        await expect(page.getByLabel('stamp-page', { exact: true })).toBeVisible();
        await expect(page.getByTestId('attribute-group-summary-signature_appearance')).toHaveCount(0);
    });

    test('opens a group that holds a saved value', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile }} />);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();

        await expect(page.getByLabel('stamp-page', { exact: true })).toHaveValue('last');
    });

    test('opens a group that holds a required attribute', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={coreWithRequiredStampPage} />);
        await chooseWorkflow(page, 'Document Signing');

        await chooseFormatting(page, 'PAdES-B-T');

        await expect(page.getByRole('textbox', { name: 'stamp-page *' })).toBeVisible();
    });

    test("sends the certificate key's only signature algorithm without asking for it", async ({ mount, page }) => {
        await startPadesProfile(page, mount, coreWithMlDsa65Certificate, 'ML-DSA-65 Cert (3)');

        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        const create = page.getByRole('button', { name: 'Create', exact: true });
        await expect(create).toBeEnabled();
        await expect(page.getByText(SIGNING_OPERATION_ATTRIBUTES, { exact: true })).toHaveCount(0);
        await create.click();

        await expect
            .poll(async () => {
                const created = (await requests(page, 'createSigningProfile')).at(-1) as
                    | { signingProfileRequestDto: SigningProfileRequestDto }
                    | undefined;
                return created?.signingProfileRequestDto.signingScheme;
            })
            .toMatchObject({
                signingOperationAttributes: [
                    { uuid: signatureAlgorithmAttributeUuid, name: 'signatureAlgorithm', content: [{ data: 'ML-DSA-65' }] },
                ],
            });
    });

    test('shows the signing operation attributes of a key that offers a choice', async ({ mount, page }) => {
        await startPadesProfile(page, mount, coreWithDigestChoice);

        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();

        await expect(page.getByText(SIGNING_OPERATION_ATTRIBUTES, { exact: true })).toBeVisible();
    });

    test('names the values of a folded group in its summary and saves them', async ({ mount, page }) => {
        await startPadesProfile(page, mount);
        await showGroup(page, 'Signature appearance');
        await typeInto(page, 'stamp-page', 'first');

        await groupToggle(page, 'Signature appearance').click();

        await expect(page.getByTestId('attribute-group-summary-signature_appearance')).toHaveText('Set: stamp-page');
        await page.getByRole('button', { name: 'Create', exact: true }).click();
        await expect.poll(() => lastWorkflow(page, 'createSigningProfile')).toBeDefined();
        const workflow = await lastWorkflow(page, 'createSigningProfile');
        expect(workflow.signatureFormattingConnectorAttributes).toContainEqual(
            expect.objectContaining({ name: 'stamp-page', content: [{ data: 'first' }] }),
        );
    });

    test("gives a group's signing profile attributes a pane after the group, apart from its switch", async ({ mount, page }) => {
        await startPadesProfile(page, mount, coreWithMixedAppearanceGroup);

        await toggleSwitch(page, allowedSwitch('signature_appearance'), true);
        await showGroup(page, 'Signature appearance (profile only)');
        await typeInto(page, 'stamp-font', 'Helvetica');

        await expect(page.locator('[data-testid^="attribute-group-toggle-"]')).toHaveText([
            'Profile settings',
            'Signature appearance',
            'Signature appearance (profile only)',
            'Signing request attributes',
        ]);
        await expect(page.getByTestId('attribute-group-__profile__:signature_appearance')).not.toContainText('Request may set');
        await page.getByRole('button', { name: 'Create', exact: true }).click();
        await expect.poll(() => lastWorkflow(page, 'createSigningProfile')).toBeDefined();
        const workflow = await lastWorkflow(page, 'createSigningProfile');
        expect(workflow.allowedSigningRequestAttributes).toEqual(['signature_appearance']);
        expect(workflow.signatureFormattingConnectorAttributes).toContainEqual(
            expect.objectContaining({ name: 'stamp-font', content: [{ data: 'Helvetica' }] }),
        );
    });

    test('lets requests be allowed to set a folded group', async ({ mount, page }) => {
        await startPadesProfile(page, mount);

        await toggleSwitch(page, allowedSwitch('signature_appearance'), true);

        await expect(page.getByLabel('stamp-page', { exact: true })).toBeHidden();
        await page.getByRole('button', { name: 'Create', exact: true }).click();
        await expect
            .poll(() => lastWorkflow(page, 'createSigningProfile'))
            .toMatchObject({ allowedSigningRequestAttributes: ['signature_appearance'] });
    });

    test('asks for a timestamp source only above the SIGNED level', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');

        await chooseFormatting(page, 'PAdES-B-B');
        await expect(page.getByTestId('select-timestampSource-trigger')).toHaveCount(0);

        await choose(page, 'signatureLevel', 'PAdES-B-T');
        await page.getByTestId('select-timestampSource-trigger').click();
        await expect(page.getByRole('option')).toHaveText(['Durable TSA', 'DocumentSigning']);
        await expect(page.getByText('Hidden TSA could not be read, so it is not offered.')).toBeVisible();
    });

    test('lists the timestamp sources only for a level that embeds a timestamp', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');

        await chooseFormatting(page, 'PAdES-B-B');
        await expect.poll(() => requests(page, 'listSignatureFormattingConnectors')).not.toHaveLength(0);
        expect(await requests(page, 'listTimestampSourceCandidates')).toHaveLength(0);

        await choose(page, 'signatureLevel', 'PAdES-B-T');
        await expect.poll(() => requests(page, 'listTimestampSourceCandidates')).toHaveLength(1);
    });

    test('offers no profile as its own timestamp source', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile }} />);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.getByTestId('select-timestampSource-trigger')).toContainText('Durable TSA');

        await page.getByTestId('select-timestampSource-trigger').click();

        await expect(page.getByRole('option')).toHaveText(['Durable TSA']);
    });

    test('keeps Create disabled until a level that embeds a timestamp has a source', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        const nameInput = page.locator('#signingProfileName');
        await nameInput.focus();
        await nameInput.fill('DocumentSigning');
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-T');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await choose(page, 'certificateUuid', 'Plain Cert (1)');

        await expect(page.getByRole('button', { name: 'Create', exact: true })).toBeDisabled();

        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await choose(page, 'timestampSource', 'Durable TSA');
        await expect(page.getByRole('button', { name: 'Create', exact: true })).toBeEnabled();
    });

    test('creates a content-signing profile', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        const nameInput = page.locator('#signingProfileName');
        await nameInput.focus();
        await nameInput.fill('DocumentSigning');
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-T');
        await choose(page, 'timestampSource', 'Durable TSA');
        await showGroup(page, 'Profile settings');
        await page.getByLabel('Signing Reason').focus();
        await page.getByLabel('Signing Reason').fill('Contract');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await choose(page, 'certificateUuid', 'Plain Cert (1)');

        await page.getByRole('button', { name: 'Create', exact: true }).click();

        await expect
            .poll(async () => ((await requests(page, 'createSigningProfile')).at(-1) as any)?.signingProfileRequestDto?.workflow)
            .toEqual({
                type: SigningWorkflowType.DocumentSigning,
                signatureFormattingConnectorUuid: 'c-pades',
                signatureFormattingConnectorAttributes: [
                    expect.objectContaining({ uuid: 'attr-reason', name: 'reason', content: [{ data: 'Contract' }] }),
                ],
                family: 'pades',
                level: SignatureLevel.Timestamped,
                timestampSource: { signingProfileUuid: 'tsa-1', type: TimestampSourceType.Internal },
                requireNonRepudiation: false,
                requiredExtendedKeyUsageOids: [],
                allowedSigningRequestAttributes: [],
            });
    });

    test('creates a profile with an uploaded stamp image', async ({ mount, page }) => {
        const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
        await mount(<ContentSigningProfileFormTestWrapper core={coreWithStampImage} />);
        const nameInput = page.locator('#signingProfileName');
        await nameInput.focus();
        await nameInput.fill('DocumentSigning');
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-T');
        await choose(page, 'timestampSource', 'Durable TSA');
        await showGroup(page, 'Signature appearance');
        await page
            .locator('input[type="file"][id$="stamp-image"]')
            .setInputFiles({ name: 'stamp.png', mimeType: 'image/png', buffer: Buffer.from(pixel, 'base64') });
        await expect(page.getByRole('img', { name: 'stamp-image' })).toBeVisible();
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await choose(page, 'certificateUuid', 'Plain Cert (1)');

        await page.getByRole('button', { name: 'Create', exact: true }).click();

        await expect.poll(() => lastWorkflow(page, 'createSigningProfile')).toBeDefined();
        const workflow = await lastWorkflow(page, 'createSigningProfile');
        expect(workflow.signatureFormattingConnectorAttributes).toContainEqual(
            expect.objectContaining({
                name: 'stamp-image',
                version: AttributeVersion.V3,
                contentType: AttributeContentType.File,
                content: [
                    { contentType: AttributeContentType.File, data: { content: pixel, fileName: 'stamp.png', mimeType: 'image/png' } },
                ],
            }),
        );
    });

    test('leaves a file attribute that was visited but left empty out of the profile', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={coreWithStampImage} />);
        const nameInput = page.locator('#signingProfileName');
        await nameInput.focus();
        await nameInput.fill('DocumentSigning');
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-T');
        await choose(page, 'timestampSource', 'Durable TSA');
        await showGroup(page, 'Signature appearance');
        await expect(page.getByText('stamp-image')).toBeVisible();
        await showGroup(page, 'Profile settings');
        await typeInto(page, 'Signing Reason', 'Contract');
        const stampImageContent = page.locator('input[id$="stamp-image-content"]');
        await stampImageContent.focus();
        await stampImageContent.blur();
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await choose(page, 'certificateUuid', 'Plain Cert (1)');

        await page.getByRole('button', { name: 'Create', exact: true }).click();

        await expect.poll(() => lastWorkflow(page, 'createSigningProfile')).toBeDefined();
        expect(savedNames(await lastWorkflow(page, 'createSigningProfile'))).toEqual(['reason']);
    });

    test('creates a profile that allows one signing request attribute of a group by its name', async ({ mount, page }) => {
        await startPadesProfile(page, mount);
        await showGroup(page, 'Signature appearance');

        await toggleSwitch(page, allowedSwitch('stamp-page'), true);
        await page.getByRole('button', { name: 'Create', exact: true }).click();

        await expect
            .poll(() => lastWorkflow(page, 'createSigningProfile'))
            .toMatchObject({ allowedSigningRequestAttributes: ['stamp-page'] });
    });

    test("shows a group's attribute switches on and locked while the group is allowed", async ({ mount, page }) => {
        await startPadesProfile(page, mount);

        await toggleSwitch(page, allowedSwitch('signature_appearance'), true);
        await showGroup(page, 'Signature appearance');

        await expect(page.locator(`#${allowedSwitch('stamp-page')}`)).toBeChecked();
        await expect(page.locator(`#${allowedSwitch('stamp-page')}`)).toBeDisabled();
    });

    test("unlocks a group's attribute switches once the group is no longer allowed", async ({ mount, page }) => {
        await startPadesProfile(page, mount);
        await toggleSwitch(page, allowedSwitch('signature_appearance'), true);
        await showGroup(page, 'Signature appearance');

        await toggleSwitch(page, allowedSwitch('signature_appearance'), false);
        await page.getByRole('button', { name: 'Create', exact: true }).click();

        await expect(page.locator(`#${allowedSwitch('stamp-page')}`)).not.toBeChecked();
        await expect(page.locator(`#${allowedSwitch('stamp-page')}`)).toBeEnabled();
        await expect.poll(() => lastWorkflow(page, 'createSigningProfile')).toMatchObject({ allowedSigningRequestAttributes: [] });
    });

    test('keeps the other allowed attributes once a whole group is allowed', async ({ mount, page }) => {
        await startPadesProfile(page, mount);
        await showGroup(page, 'Signing request attributes');
        await toggleSwitch(page, allowedSwitch('timestamp-policy'), true);

        await toggleSwitch(page, allowedSwitch('signature_appearance'), true);
        await page.getByRole('button', { name: 'Create', exact: true }).click();

        await expect
            .poll(() => lastWorkflow(page, 'createSigningProfile'))
            .toMatchObject({ allowedSigningRequestAttributes: ['timestamp-policy', 'signature_appearance'] });
    });

    test('replaces the attributes of a group allowed by name once the whole group is allowed', async ({ mount, page }) => {
        await startPadesProfile(page, mount);
        await showGroup(page, 'Signature appearance');
        await toggleSwitch(page, allowedSwitch('stamp-page'), true);

        await toggleSwitch(page, allowedSwitch('signature_appearance'), true);
        await page.getByRole('button', { name: 'Create', exact: true }).click();

        await expect
            .poll(() => lastWorkflow(page, 'createSigningProfile'))
            .toMatchObject({ allowedSigningRequestAttributes: ['signature_appearance'] });
    });

    test('names in a folded summary the attributes of a group that requests may set by name', async ({ mount, page }) => {
        await startPadesProfile(page, mount);
        const summary = page.getByTestId('attribute-group-summary-signature_appearance');
        await expect(summary).toHaveText('Nothing set');

        await showGroup(page, 'Signature appearance');
        await toggleSwitch(page, allowedSwitch('stamp-page'), true);
        await groupToggle(page, 'Signature appearance').click();

        await expect(summary).toHaveText('Nothing set · Requests may set: stamp-page');
    });

    test('names no attribute allowed by name in the folded summary of a group allowed as a whole', async ({ mount, page }) => {
        const editedProfile = {
            ...savedProfile,
            workflow: {
                ...savedProfile.workflow,
                signatureFormattingConnectorAttributes: savedProfile.workflow.signatureFormattingConnectorAttributes?.filter(
                    (attribute) => attribute.name === 'reason',
                ),
                allowedSigningRequestAttributes: ['signature_appearance', 'stamp-page'],
            },
        } as typeof savedProfile;
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile }} />);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();

        await expect(page.getByTestId('attribute-group-summary-signature_appearance')).toHaveText('Nothing set');
    });

    test('names each allowed signing request attribute switch after what it allows', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-T');
        await showGroup(page, 'Signing request attributes');

        await expect(page.getByRole('checkbox', { name: 'Request may set Signature appearance' })).toBeVisible();
        await expect(page.getByRole('checkbox', { name: 'Request may set timestamp-policy' })).toBeVisible();
    });

    test('announces that requests may set no signing request attribute', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-T');
        await showGroup(page, 'Signing request attributes');
        await toggleSwitch(page, allowedSwitch('timestamp-policy'), true);
        const status = page.getByTestId('allowed-signing-request-attributes-status');
        await expect(status).toHaveRole('status');
        await expect(status).toBeEmpty();

        await toggleSwitch(page, allowedSwitch('timestamp-policy'), false);

        await expect(status).toHaveText(NOTHING_ALLOWED);
    });

    test('says that requests may set no signing request attribute while none is allowed', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-T');

        await expect(page.getByText(NOTHING_ALLOWED)).toBeVisible();
        await showGroup(page, 'Signing request attributes');
        await toggleSwitch(page, allowedSwitch('timestamp-policy'), true);
        await expect(page.getByText(NOTHING_ALLOWED)).toHaveCount(0);
    });

    test('creates a profile that allows the toggled signing request attributes and keeps their typed values', async ({ mount, page }) => {
        await startPadesProfile(page, mount);
        await toggleSwitch(page, allowedSwitch('signature_appearance'), true);
        await showGroup(page, 'Signature appearance');
        await typeInto(page, 'stamp-page', 'first');

        await page.getByRole('button', { name: 'Create', exact: true }).click();

        await expect
            .poll(() => lastWorkflow(page, 'createSigningProfile'))
            .toMatchObject({ allowedSigningRequestAttributes: ['signature_appearance'] });
        const workflow = await lastWorkflow(page, 'createSigningProfile');
        expect(workflow.signatureFormattingConnectorAttributes).toContainEqual(
            expect.objectContaining({ name: 'stamp-page', content: [{ data: 'first' }] }),
        );
    });

    test('keeps a signing request attribute value whether or not requests may set it', async ({ mount, page }) => {
        await startPadesProfile(page, mount);
        await showGroup(page, 'Signing request attributes');
        await typeInto(page, 'timestamp-policy', '1.2.3');
        await toggleSwitch(page, allowedSwitch('timestamp-policy'), true);
        await toggleSwitch(page, allowedSwitch('timestamp-policy'), false);

        await expect(page.getByLabel('timestamp-policy', { exact: true })).toHaveValue('1.2.3');
        await page.getByRole('button', { name: 'Create', exact: true }).click();

        await expect.poll(() => lastWorkflow(page, 'createSigningProfile')).toMatchObject({ allowedSigningRequestAttributes: [] });
        const workflow = await lastWorkflow(page, 'createSigningProfile');
        expect(workflow.signatureFormattingConnectorAttributes).toContainEqual(
            expect.objectContaining({ name: 'timestamp-policy', content: [{ data: '1.2.3' }] }),
        );
    });

    test('creates a content-signing profile that records the raw signature and the data to be signed', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        const nameInput = page.locator('#signingProfileName');
        await nameInput.focus();
        await nameInput.fill('DocumentSigning');
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-B');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await choose(page, 'certificateUuid', 'Plain Cert (1)');
        await page.getByRole('tab', { name: TAB_RECORD_POLICY }).click();
        await toggleSwitch(page, 'recordingEnabled', true);
        await toggleSwitch(page, 'recordSignature', true);
        await toggleSwitch(page, 'recordDtbs', true);

        await page.getByRole('button', { name: 'Create', exact: true }).click();

        await expect
            .poll(async () => ((await requests(page, 'createSigningProfile')).at(-1) as any)?.signingProfileRequestDto?.recordPolicy)
            .toMatchObject({ recordingEnabled: true, recordRequestMetadata: false, recordSignature: true, recordDtbs: true });
    });

    test('sends no timestamp source at the SIGNED level', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        const nameInput = page.locator('#signingProfileName');
        await nameInput.focus();
        await nameInput.fill('DocumentSigning');
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-T');
        await choose(page, 'timestampSource', 'Durable TSA');
        await choose(page, 'signatureLevel', 'PAdES-B-B');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await choose(page, 'certificateUuid', 'Plain Cert (1)');

        await page.getByRole('button', { name: 'Create', exact: true }).click();

        await expect
            .poll(async () => ((await requests(page, 'createSigningProfile')).at(-1) as any)?.signingProfileRequestDto?.workflow)
            .toMatchObject({ level: SignatureLevel.Signed });
        const workflow = ((await requests(page, 'createSigningProfile')).at(-1) as any).signingProfileRequestDto.workflow;
        expect(workflow).not.toHaveProperty('timestampSource');
    });

    test('loads a saved content-signing profile for editing', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile }} />);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();

        await expect(page.getByTestId('select-contentSigningFormattingConnector-trigger')).toContainText('PAdES Connector');
        await expect(page.getByTestId('select-signatureFamily-trigger')).toBeHidden();
        await expect(page.getByTestId('select-signatureLevel-trigger')).toContainText('PAdES-B-T');
        await expect(page.getByTestId('select-timestampSource-trigger')).toContainText('Durable TSA');
        await expect(page.getByLabel('Signing Reason')).toHaveValue('Contract');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await expect(page.locator('#requireNonRepudiation')).toBeChecked();
        await expect(page.getByRole('button', { name: `Remove ${DOCUMENT_SIGNING_EKU}` })).toBeVisible();
        await expect(page.getByTestId('select-certificateUuid-trigger')).toContainText('Qualified Cert (2)');
    });

    test('offers every declared choice of a list attribute with a saved selection', async ({ mount, page }) => {
        const signingProfileAttributesByLevel = { [SignatureLevel.Timestamped]: [packagingAttribute] };
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{ ...core, signingProfileAttributesByLevel, editedProfile: profileWithSavedPackaging }}
            />,
        );
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();

        const packaging = page.getByTestId('select-__attributes__contentSigningProfileAttrs__.packagingSelect-trigger');
        await expect(packaging).toContainText('Enveloped');
        await packaging.click();
        await expect(page.getByRole('option', { name: 'Enveloping' })).toBeVisible();
    });

    test('keeps the saved signing request attributes while the formatting is unchanged', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile }} />);
        await editDescription(page);

        await page.getByRole('button', { name: 'Update', exact: true }).click();

        await expect
            .poll(() => lastWorkflow(page, 'updateSigningProfile'))
            .toMatchObject({
                type: SigningWorkflowType.DocumentSigning,
                signatureFormattingConnectorUuid: 'c-pades',
                family: 'pades',
                level: SignatureLevel.Timestamped,
                timestampSource: { signingProfileUuid: 'tsa-1', type: TimestampSourceType.Internal },
                requireNonRepudiation: true,
                requiredExtendedKeyUsageOids: [DOCUMENT_SIGNING_EKU],
                allowedSigningRequestAttributes: SAVED_SIGNING_REQUEST_ATTRIBUTES,
            });
        const workflow = await lastWorkflow(page, 'updateSigningProfile');
        expect(savedNames(workflow)).toEqual(['reason', 'stamp-page', 'timestamp-policy']);
        expect(workflow.signatureFormattingConnectorAttributes).toEqual(
            expect.arrayContaining([
                requestValue('attr-stamp-page', 'stamp-page', 'last'),
                requestValue('attr-timestamp-policy', 'timestamp-policy', '1.2.3.4'),
            ]),
        );
    });

    test('keeps the saved signing request attributes the new level still declares', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile }} />);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.getByTestId('select-signatureLevel-trigger')).toContainText('PAdES-B-T');

        await choose(page, 'signatureLevel', 'PAdES-B-B');
        await page.getByRole('button', { name: 'Update', exact: true }).click();

        await expect
            .poll(() => lastWorkflow(page, 'updateSigningProfile'))
            .toMatchObject({ level: SignatureLevel.Signed, allowedSigningRequestAttributes: ['signature_appearance'] });
        const workflow = await lastWorkflow(page, 'updateSigningProfile');
        expect(savedNames(workflow)).toEqual(['reason', 'stamp-page']);
        expect(workflow.signatureFormattingConnectorAttributes).toContainEqual(requestValue('attr-stamp-page', 'stamp-page', 'last'));
    });

    test('carries nothing saved over to another connector', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile }} />);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.getByLabel('Signing Reason')).toHaveValue('Contract');

        await choose(page, 'contentSigningFormattingConnector', 'CAdES Connector');
        await choose(page, 'signatureLevel', 'PAdES-B-T');

        await expect(page.getByLabel('Signing Reason')).toHaveValue('');
        await expect(page.locator(`#${allowedSwitch('signature_appearance')}`)).not.toBeChecked();
        await page.getByRole('button', { name: 'Update', exact: true }).click();
        await expect.poll(() => lastWorkflow(page, 'updateSigningProfile')).toMatchObject({ signatureFormattingConnectorUuid: 'c-cades' });
        const workflow = await lastWorkflow(page, 'updateSigningProfile');
        expect(workflow.allowedSigningRequestAttributes).toEqual([]);
        expect(savedNames(workflow)).toEqual([]);
    });

    test('keeps the edits when the level is listed again', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile }} />);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.getByLabel('Signing Reason')).toHaveValue('Contract');
        await typeInto(page, 'Signing Reason', 'Typed');
        await typeInto(page, 'stamp-page', 'first');
        await toggleSwitch(page, allowedSwitch('timestamp-policy'), false);

        await choose(page, 'signatureLevel', 'PAdES-B-B');
        await choose(page, 'signatureLevel', 'PAdES-B-T');

        await expect(page.getByLabel('timestamp-policy', { exact: true })).toBeVisible();
        await expect(page.getByLabel('Signing Reason')).toHaveValue('Typed');
        await expect(page.getByLabel('stamp-page', { exact: true })).toHaveValue('first');
        await expect(page.locator(`#${allowedSwitch('signature_appearance')}`)).toBeChecked();
        await expect(page.locator(`#${allowedSwitch('timestamp-policy')}`)).not.toBeChecked();
    });

    test('keeps an integer the editor rejects as typed across a level change', async ({ mount, page }) => {
        await startPadesProfile(page, mount, coreWithStampHeight);
        await showGroup(page, 'Profile settings');
        await typeInto(page, 'stamp-height', '1.5');

        await choose(page, 'signatureLevel', 'PAdES-B-B');
        await choose(page, 'signatureLevel', 'PAdES-B-T');

        await expect(page.getByLabel('stamp-height', { exact: true })).toHaveValue('1.5');
        await expect(page.getByText('Value must be an integer')).toBeVisible();
    });

    test('saves a secret typed before a level change as typed', async ({ mount, page }) => {
        await startPadesProfile(page, mount, coreWithSigningPin);
        await showGroup(page, 'Profile settings');
        await typeInto(page, 'signing-pin', '1234');

        await choose(page, 'signatureLevel', 'PAdES-B-B');
        await choose(page, 'signatureLevel', 'PAdES-B-T');
        await choose(page, 'timestampSource', 'Durable TSA');
        await page.getByRole('button', { name: 'Create', exact: true }).click();

        await expect
            .poll(async () => (await lastWorkflow(page, 'createSigningProfile')).signatureFormattingConnectorAttributes)
            .toContainEqual(expect.objectContaining({ name: 'signing-pin', content: [{ data: { secret: '1234' } }] }));
    });

    test('keeps a list selection when the chosen level is chosen again', async ({ mount, page }) => {
        const signingProfileAttributesByLevel = { [SignatureLevel.Timestamped]: [packagingAttribute] };
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{ ...core, signingProfileAttributesByLevel, editedProfile: profileWithSavedPackaging }}
            />,
        );
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        const packaging = page.getByTestId('select-__attributes__contentSigningProfileAttrs__.packagingSelect-trigger');
        await expect(packaging).toContainText('Enveloped');
        await packaging.click();
        await page.getByRole('option', { name: 'Enveloping' }).click();

        await choose(page, 'signatureLevel', 'PAdES-B-T');

        await expect(packaging).toContainText('Enveloping');
    });

    test("shows the saved values of a profile opened from another profile's edit page", async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile, linkedProfile: invoiceSigningProfile }} />,
        );
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await typeInto(page, 'Signing Reason', 'Typed');
        await choose(page, 'signatureLevel', 'PAdES-B-B');

        await page.getByRole('link', { name: 'Edit InvoiceSigning' }).click();

        await expect(page.locator('#signingProfileName')).toHaveValue('InvoiceSigning');
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.getByLabel('Signing Reason')).toHaveValue('Invoice');
    });

    test('keeps a cleared field empty when the next level declares a default for it', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={coreWithDefaultStampPage} />);
        await chooseWorkflow(page, 'Document Signing');
        await chooseFormatting(page, 'PAdES-B-T');
        await expect(page.getByLabel('stamp-page', { exact: true })).toHaveValue('first');
        await typeInto(page, 'stamp-page', '');

        await choose(page, 'signatureLevel', 'PAdES-B-B');

        await expect(page.getByTestId('attribute-group-toggle-signature_appearance')).toBeVisible();
        await expect(page.getByLabel('stamp-page', { exact: true })).toHaveValue('');
    });

    test('keeps the edits the new level still declares and drops the rest', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile }} />);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.getByLabel('stamp-page', { exact: true })).toHaveValue('last');
        await typeInto(page, 'stamp-page', 'first');
        await typeInto(page, 'timestamp-policy', '9.9');

        await choose(page, 'signatureLevel', 'PAdES-B-B');
        await expect(page.getByLabel('timestamp-policy', { exact: true })).toHaveCount(0);
        await page.getByRole('button', { name: 'Update', exact: true }).click();

        await expect
            .poll(() => lastWorkflow(page, 'updateSigningProfile'))
            .toMatchObject({ level: SignatureLevel.Signed, allowedSigningRequestAttributes: ['signature_appearance'] });
        const workflow = await lastWorkflow(page, 'updateSigningProfile');
        expect(savedNames(workflow)).toEqual(['reason', 'stamp-page']);
        expect(workflow.signatureFormattingConnectorAttributes).toContainEqual(requestValue('attr-stamp-page', 'stamp-page', 'first'));
    });

    test('keeps the edits across a level whose listing fails', async ({ mount, page }) => {
        const refusal = 'The connector cannot list the attributes of this level';
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{ ...core, editedProfile: savedProfile, formattingAttributeRefusalsByLevel: { [SignatureLevel.Signed]: refusal } }}
            />,
        );
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.getByLabel('Signing Reason')).toHaveValue('Contract');
        await typeInto(page, 'Signing Reason', 'Typed');

        await choose(page, 'signatureLevel', 'PAdES-B-B');
        await expect(page.getByText(`Failed to list the formatting connector attributes: ${refusal}`)).toBeVisible();
        await choose(page, 'signatureLevel', 'PAdES-B-T');

        await expect(page.getByLabel('Signing Reason')).toHaveValue('Typed');
    });

    test('keeps the saved values and allowed names across a level that does not declare them', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile }} />);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.getByLabel('timestamp-policy', { exact: true })).toHaveValue('1.2.3.4');

        await choose(page, 'signatureLevel', 'PAdES-B-B');
        await expect(page.getByLabel('timestamp-policy', { exact: true })).toHaveCount(0);
        await choose(page, 'signatureLevel', 'PAdES-B-T');

        await expect(page.getByLabel('timestamp-policy', { exact: true })).toHaveValue('1.2.3.4');
        await expect(page.locator(`#${allowedSwitch('timestamp-policy')}`)).toBeChecked();
        await page.getByRole('button', { name: 'Update', exact: true }).click();
        await expect
            .poll(() => lastWorkflow(page, 'updateSigningProfile'))
            .toMatchObject({ level: SignatureLevel.Timestamped, allowedSigningRequestAttributes: SAVED_SIGNING_REQUEST_ATTRIBUTES });
        const workflow = await lastWorkflow(page, 'updateSigningProfile');
        expect(savedNames(workflow)).toEqual(['reason', 'stamp-page', 'timestamp-policy']);
    });

    test('keeps the saved values when another profile left a listing of another level', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{ ...core, editedProfile: savedProfile, cachedListing: { connectorUuid: 'c-pades', level: SignatureLevel.Signed } }}
            />,
        );
        await editDescription(page);

        await page.getByRole('button', { name: 'Update', exact: true }).click();

        await expect
            .poll(async () => savedNames(await lastWorkflow(page, 'updateSigningProfile')))
            .toEqual(['reason', 'stamp-page', 'timestamp-policy']);
    });

    test('keeps the edits when the connector is cleared and chosen again', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile }} />);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.getByLabel('Signing Reason')).toHaveValue('Contract');
        await typeInto(page, 'Signing Reason', 'Typed');

        await page.getByTestId('select-contentSigningFormattingConnector-clear').click();
        await choose(page, 'contentSigningFormattingConnector', 'PAdES Connector');
        await choose(page, 'signatureLevel', 'PAdES-B-T');

        await expect(page.getByLabel('Signing Reason')).toHaveValue('Typed');
    });

    test('keeps the saved allowed signing request attributes when the saved connector is cleared and chosen again', async ({
        mount,
        page,
    }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile }} />);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.locator(`#${allowedSwitch('signature_appearance')}`)).toBeChecked();

        await page.getByTestId('select-contentSigningFormattingConnector-clear').click();
        await choose(page, 'contentSigningFormattingConnector', 'PAdES Connector');
        await choose(page, 'signatureLevel', 'PAdES-B-T');

        await expect(page.locator(`#${allowedSwitch('signature_appearance')}`)).toBeChecked();
        await page.getByRole('button', { name: 'Update', exact: true }).click();
        await expect
            .poll(() => lastWorkflow(page, 'updateSigningProfile'))
            .toMatchObject({
                signatureFormattingConnectorUuid: 'c-pades',
                allowedSigningRequestAttributes: SAVED_SIGNING_REQUEST_ATTRIBUTES,
            });
    });

    test('carries nothing saved over to another family of the same connector', async ({ mount, page }) => {
        const cades = {
            code: 'cades',
            label: 'CAdES',
            workflowType: SigningWorkflowType.DocumentSigning,
            levels: [
                { level: SignatureLevel.Signed, name: 'CAdES-B-B' },
                { level: SignatureLevel.Timestamped, name: 'CAdES-B-T' },
            ],
            transferModes: [],
        };
        const declarationsByConnector = { ...core.declarationsByConnector, 'c-pades': [...core.declarationsByConnector['c-pades'], cades] };
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, declarationsByConnector, editedProfile: savedProfile }} />);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.getByLabel('Signing Reason')).toHaveValue('Contract');

        await choose(page, 'signatureFamily', 'CAdES');
        await choose(page, 'signatureLevel', 'CAdES-B-T');

        await expect(page.getByLabel('Signing Reason')).toHaveValue('');
        await expect(page.locator(`#${allowedSwitch('signature_appearance')}`)).not.toBeChecked();
        await page.getByRole('button', { name: 'Update', exact: true }).click();
        await expect.poll(() => lastWorkflow(page, 'updateSigningProfile')).toMatchObject({ family: 'cades' });
        const workflow = await lastWorkflow(page, 'updateSigningProfile');
        expect(workflow.allowedSigningRequestAttributes).toEqual([]);
        expect(savedNames(workflow)).toEqual([]);
    });

    test('keeps Update disabled while the formatting attributes are pending', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile, formattingAttributesPending: true }} />,
        );
        await editDescription(page);

        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeDisabled();
    });

    test('keeps Update disabled while the signing operation attributes are pending', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{ ...core, editedProfile: savedProfile, signingOperationAttributesPending: true }}
            />,
        );
        await editDescription(page);

        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeDisabled();
    });

    test('keeps Update disabled while the timestamp sources are pending', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile, timestampSourcesPending: true }} />,
        );
        await editDescription(page);
        await expect.poll(() => requests(page, 'listContentSigningProfileAttributes')).not.toHaveLength(0);

        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeDisabled();
    });

    test('enables Update at a level without a timestamp while the timestamp sources are pending', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile, timestampSourcesPending: true }} />,
        );
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.getByTestId('select-signatureLevel-trigger')).toContainText('PAdES-B-T');

        await choose(page, 'signatureLevel', 'PAdES-B-B');

        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeEnabled();
    });

    test('keeps Update disabled when the formatting attributes cannot be listed', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{ ...core, editedProfile: savedProfile, formattingAttributesRefusal: 'connector unavailable' }}
            />,
        );
        await editDescription(page);

        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.getByText('Failed to list the formatting connector attributes: connector unavailable')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeDisabled();
    });

    test('keeps Update disabled when Core refuses the attributes of the chosen level', async ({ mount, page }) => {
        const refusal = 'The connector cannot list the attributes of this level';
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{ ...core, editedProfile: savedProfile, formattingAttributeRefusalsByLevel: { [SignatureLevel.Signed]: refusal } }}
            />,
        );
        await editDescription(page);
        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeEnabled();

        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await choose(page, 'signatureLevel', 'PAdES-B-B');

        await expect(page.getByText(`Failed to list the formatting connector attributes: ${refusal}`)).toBeVisible();
        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeDisabled();
    });

    test('names a saved timestamp source that could not be read', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: profileWithUnreadableSource }} />);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();

        await expect(page.getByTestId('select-timestampSource-trigger')).toContainText('Hidden TSA');
        await expect(
            page.getByText('Hidden TSA could not be read to check it still meets the requirements for a timestamp source.'),
        ).toBeVisible();
        await expect(page.getByText('Hidden TSA could not be read, so it is not offered.')).toHaveCount(0);
    });

    test('names a saved timestamp source that no longer meets the requirements and keeps Update disabled', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: profileWithRetiredSource }} />);
        await editDescription(page);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();

        await expect(page.getByTestId('select-timestampSource-trigger')).toContainText('Retired TSA');
        await expect(page.getByText('Retired TSA no longer meets the requirements for a timestamp source.').first()).toBeVisible();
        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeDisabled();
    });

    test('leaves a saved timestamp source this account cannot list for Core to judge', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: profileWithUnlistedSource }} />);
        await editDescription(page);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();

        await expect(page.getByTestId('select-timestampSource-trigger')).toContainText('Unlisted TSA');
        await expect(page.getByText('Unlisted TSA is not among the timestamping profiles this account can list.')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeEnabled();
    });

    test('ignores a cached profile other than the one being edited', async ({ mount, page }) => {
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{ ...core, pendingProfileUuid: savedProfile.uuid, cachedProfile: { ...rawSigningProfile, uuid: 'sp-other' } }}
            />,
        );

        await expect(page.getByText('Edit Signing Profile').first()).toBeVisible();
        await expect(page.getByText('RawSigning')).toHaveCount(0);
    });
});

test.describe('SigningProfileForm - save refusal', () => {
    const update = (page: Page) => page.getByRole('button', { name: 'Update', exact: true }).click();
    const TAB_CUSTOM_ATTRIBUTES = '5 · Custom Attributes';
    const departmentAttribute = {
        uuid: 'department-uuid',
        name: 'department',
        type: 'custom',
        contentType: 'string',
        properties: { label: 'Department', visible: true, required: false, readOnly: false, list: false, multiSelect: false },
    } as unknown as CustomAttributeModel;
    const withCustomValue = (name: string, data: string) =>
        ({
            ...savedProfile,
            customAttributes: [{ uuid: `${name}-uuid`, name, contentType: 'string', content: [{ data }] }],
        }) as SigningProfileDto;

    test('marks each field the refusal names and lists the other causes in the alert', async ({ mount, page }) => {
        const saveProblem = {
            detail: "The formatting connector refuses 4 attributes of Signing Profile 'DocumentSigning'.",
            causes: [
                { name: 'reason', reason: 'The reason cannot be parsed.' },
                { name: 'stamp-page', reason: 'No stamp page is set', fillableBy: 'signature_appearance' },
                { name: 'signatureReason', reason: 'The signature formatting connector does not define signatureReason' },
                { reason: 'The connector no longer serves the family.' },
            ],
        };
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile, saveProblem }} />);
        await editDescription(page);

        await update(page);

        await expect(page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING })).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByText('The reason cannot be parsed.')).toBeVisible();
        await expect(
            page.getByText('No stamp page is set. Set a value in Signature appearance, or allow requests to set it.'),
        ).toBeVisible();
        const alert = page.getByTestId('save-refused');
        await expect(alert.getByRole('listitem')).toHaveText([
            'signatureReason — The signature formatting connector does not define signatureReason',
            'The connector no longer serves the family.',
        ]);
    });

    test('scrolls to a refused field once its folded group opens', async ({ mount, page }) => {
        await page.setViewportSize({ width: 1280, height: 400 });
        const withoutStampPage = {
            ...savedProfile,
            workflow: {
                ...savedProfile.workflow,
                signatureFormattingConnectorAttributes: savedProfile.workflow.signatureFormattingConnectorAttributes.filter(
                    (attribute) => attribute.name !== 'stamp-page',
                ),
            },
        } as SigningProfileDto;
        const saveProblem = { detail: 'Refused.', causes: [{ name: 'stamp-page', reason: 'The stamp page is out of range.' }] };
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: withoutStampPage, saveProblem }} />);
        await expect(page.getByTestId('attribute-group-toggle-signature_appearance')).toHaveAttribute('aria-expanded', 'false');
        await editDescription(page);

        await update(page);

        await expect(page.getByLabel('stamp-page', { exact: true })).toBeInViewport();
    });

    test("clears a refused field's reason once the operator edits it", async ({ mount, page }) => {
        const saveProblem = { detail: 'Refused.', causes: [{ name: 'reason', reason: 'The reason cannot be parsed.' }] };
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile, saveProblem }} />);
        await editDescription(page);
        await update(page);
        await expect(page.getByText('The reason cannot be parsed.')).toBeVisible();

        const reason = page.getByLabel('Signing Reason');
        await reason.click();
        await reason.fill('Approved');

        await expect(page.getByText('The reason cannot be parsed.')).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeEnabled();
    });

    test('drops the refusal and shows no error once another connector is chosen', async ({ mount, page }) => {
        const saveProblem = {
            detail: 'Refused.',
            causes: [{ name: 'reason', reason: 'The reason cannot be parsed.' }, { reason: 'The connector no longer serves the family.' }],
        };
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile, saveProblem }} />);
        await editDescription(page);
        await update(page);
        await expect(page.getByTestId('save-refused')).toBeVisible();

        await page.getByTestId('select-contentSigningFormattingConnector-clear').click();
        await choose(page, 'contentSigningFormattingConnector', 'CAdES Connector');

        await expect(page.getByTestId('save-refused')).toHaveCount(0);
        await expect(page.getByText('The reason cannot be parsed.')).toHaveCount(0);
        await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0);
    });

    test('shows the reason beside a refused switch', async ({ mount, page }) => {
        const saveProblem = { detail: 'Refused.', causes: [{ name: 'visibleSignature', reason: 'No placement mode is set.' }] };
        await mount(
            <ContentSigningProfileFormTestWrapper core={{ ...coreWithVisibleSignature, editedProfile: savedProfile, saveProblem }} />,
        );
        await editDescription(page);

        await update(page);

        await expect(page.getByText('No placement mode is set.')).toBeVisible();
        const visibleSignature = page.getByRole('checkbox', { name: 'Visible Signature' });
        await expect(visibleSignature).toHaveAttribute('aria-invalid', 'true');
        await expect(visibleSignature).toHaveAccessibleDescription('No placement mode is set.');
    });

    test('shows the reason beside a refused file and saves again once the file is replaced', async ({ mount, page }) => {
        const saveProblem = { detail: 'Refused.', causes: [{ name: 'stamp-image', reason: 'The stamp image cannot be read.' }] };
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...coreWithStampImage, editedProfile: savedProfile, saveProblem }} />);
        await editDescription(page);

        await update(page);

        const stampImageContent = page.locator('input[id$="stamp-image-content"]');
        await expect(stampImageContent).toHaveAttribute('aria-invalid', 'true');
        await expect(stampImageContent).toHaveAccessibleDescription('The stamp image cannot be read.');

        await page
            .locator('input[type="file"][id$="stamp-image"]')
            .setInputFiles({ name: 'stamp.png', mimeType: 'image/png', buffer: Buffer.from('stamp') });
        await expect(page.getByText('The stamp image cannot be read.')).toHaveCount(0);
        await update(page);

        await expect.poll(async () => (await requests(page, 'updateSigningProfile')).length).toBe(2);
    });

    test('marks a refused attribute of the timestamping connector on its tab', async ({ mount, page }) => {
        const tsaPolicy = formattingAttribute('attr-tsa-policy', 'tsaPolicy', undefined, false, 'TSA Policy');
        const saveProblem = { detail: 'Refused.', causes: [{ name: 'tsaPolicy', reason: 'The policy is not an OID.' }] };
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{ ...core, editedProfile: tspTimestampingProfile, timestampingAttributes: [tsaPolicy], saveProblem }}
            />,
        );
        await editDescription(page, 'Timestamping');

        await update(page);

        await expect(page.getByRole('tab', { name: '2 · Timestamping Properties' })).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByLabel('TSA Policy', { exact: true })).toHaveAttribute('aria-invalid', 'true');
        await expect(page.getByText('The policy is not an OID.')).toBeVisible();
    });

    test('marks a refused custom attribute on its tab', async ({ mount, page }) => {
        const saveProblem = { detail: 'Refused.', causes: [{ name: 'department', reason: 'Department is not a cost centre.' }] };
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{
                    ...core,
                    editedProfile: withCustomValue('department', 'Sales'),
                    customAttributes: [departmentAttribute],
                    saveProblem,
                }}
            />,
        );
        await editDescription(page);

        await update(page);

        await expect(page.getByRole('tab', { name: TAB_CUSTOM_ATTRIBUTES })).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByLabel('Department', { exact: true })).toHaveAttribute('aria-invalid', 'true');
        await expect(page.getByText('Department is not a cost centre.')).toBeVisible();
    });

    test('lists the cause of a name a workflow attribute and a custom attribute share, and marks neither', async ({ mount, page }) => {
        const customReason = {
            ...departmentAttribute,
            uuid: 'reason-uuid',
            name: 'reason',
            properties: { ...departmentAttribute.properties, label: 'Custom Reason' },
        };
        const saveProblem = { detail: 'Refused.', causes: [{ name: 'reason', reason: 'The reason cannot be parsed.' }] };
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{ ...core, editedProfile: withCustomValue('reason', 'Audit'), customAttributes: [customReason], saveProblem }}
            />,
        );
        await editDescription(page);

        await update(page);

        await expect(page.getByTestId('save-refused').getByRole('listitem')).toHaveText(['reason — The reason cannot be parsed.']);
        await expect(page.getByRole('tab', { name: TAB_GENERAL })).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByLabel('Signing Reason')).not.toHaveAttribute('aria-invalid', 'true');
        await page.getByRole('tab', { name: TAB_CUSTOM_ATTRIBUTES }).click();
        await expect(page.getByLabel('Custom Reason')).not.toHaveAttribute('aria-invalid', 'true');
    });

    test('switches to the tab of a refused field once, and stays on the tab the operator chose after the fields reload', async ({
        mount,
        page,
    }) => {
        const saveProblem = { detail: 'Refused.', causes: [{ name: 'department', reason: 'Department is not a cost centre.' }] };
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{
                    ...core,
                    editedProfile: withCustomValue('department', 'Sales'),
                    customAttributes: [departmentAttribute],
                    saveProblem,
                }}
            />,
        );
        await editDescription(page);
        await update(page);
        await expect(page.getByRole('tab', { name: TAB_CUSTOM_ATTRIBUTES })).toHaveAttribute('aria-selected', 'true');
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();
        await expect(page.locator(`#${allowedSwitch('timestamp-policy')}`)).toHaveCount(1);

        await choose(page, 'signatureLevel', 'PAdES-B-B');

        await expect(page.locator(`#${allowedSwitch('timestamp-policy')}`)).toHaveCount(0);
        await expect(page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING })).toHaveAttribute('aria-selected', 'true');
    });

    test('saves again once the operator deletes a refused custom attribute', async ({ mount, page }) => {
        const saveProblem = { detail: 'Refused.', causes: [{ name: 'department', reason: 'Department is not a cost centre.' }] };
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{
                    ...core,
                    editedProfile: withCustomValue('department', 'Sales'),
                    customAttributes: [departmentAttribute],
                    saveProblem,
                }}
            />,
        );
        await editDescription(page);
        await update(page);
        await expect(page.getByText('Department is not a cost centre.')).toBeVisible();

        await page.getByRole('button', { name: 'Delete department' }).click();

        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeEnabled();
        await update(page);
        await expect.poll(async () => (await requests(page, 'updateSigningProfile')).length).toBe(2);
    });

    test("keeps a fixed field's reason gone after the fields reload", async ({ mount, page }) => {
        const saveProblem = { detail: 'Refused.', causes: [{ name: 'department', reason: 'Department is not a cost centre.' }] };
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{
                    ...core,
                    editedProfile: withCustomValue('department', 'Sales'),
                    customAttributes: [departmentAttribute],
                    saveProblem,
                }}
            />,
        );
        await editDescription(page);
        await update(page);
        const department = page.getByLabel('Department', { exact: true });
        await department.focus();
        await department.fill('Finance');
        await expect(page.getByText('Department is not a cost centre.')).toHaveCount(0);
        await page.getByRole('tab', { name: TAB_DOCUMENT_SIGNING }).click();

        await choose(page, 'signatureLevel', 'PAdES-B-B');

        await expect(page.locator(`#${allowedSwitch('timestamp-policy')}`)).toHaveCount(0);
        await page.getByRole('tab', { name: TAB_CUSTOM_ATTRIBUTES }).click();
        await expect(page.getByText('Department is not a cost centre.')).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeEnabled();
    });

    test('shows the refusal of an abandoned save on neither profile, even once the operator returns', async ({ mount, page }) => {
        const saveProblem = { detail: 'Refused.', causes: [{ name: 'reason', reason: 'The reason cannot be parsed.' }] };
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{ ...core, editedProfile: savedProfile, linkedProfile: invoiceSigningProfile, saveProblem, holdsSaveAnswers: true }}
            />,
        );
        await editDescription(page);
        await update(page);
        await expect.poll(async () => (await requests(page, 'updateSigningProfile')).length).toBe(1);
        await page.getByRole('link', { name: 'Edit InvoiceSigning' }).click();
        await expect(page.locator('#signingProfileName')).toHaveValue('InvoiceSigning');

        await page.getByRole('button', { name: 'Answer held saves' }).click();

        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeVisible();
        await expect(page.getByTestId('save-refused')).toHaveCount(0);
        await expect(page.getByText('The reason cannot be parsed.')).toHaveCount(0);

        await page.getByRole('link', { name: 'Edit DocumentSigning' }).click();

        await expect(page.locator('#signingProfileName')).toHaveValue('DocumentSigning');
        await expect(page.getByTestId('save-refused')).toHaveCount(0);
        await expect(page.getByText('The reason cannot be parsed.')).toHaveCount(0);
    });

    test('marks the allowed signing request attributes a refusal names', async ({ mount, page }) => {
        const reason = 'visible_signature_frame names neither a declared group nor an ungrouped request attribute';
        const saveProblem = { detail: 'Refused.', causes: [{ name: 'workflow.allowedSigningRequestAttributes', reason }] };
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile, saveProblem }} />);
        await editDescription(page);

        await update(page);

        await expect(page.getByTestId('allowed-signing-request-attributes-status')).toContainText(reason);
        await expect(page.getByTestId('save-refused').getByRole('listitem')).toHaveCount(0);

        await toggleSwitch(page, allowedSwitch('timestamp-policy'), false);

        await expect(page.getByText(reason)).toHaveCount(0);
    });

    test('lists every cause of an older refusal in the alert', async ({ mount, page }) => {
        const saveProblem = { causes: [{ reason: 'Name is already taken' }] };
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: savedProfile, saveProblem }} />);
        await editDescription(page);

        await update(page);

        await expect(page.getByTestId('save-refused').getByRole('listitem')).toHaveText(['Name is already taken']);
        await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeEnabled();
    });
});
