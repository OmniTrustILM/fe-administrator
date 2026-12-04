import { readFile } from 'node:fs/promises';
import { PDFDocument } from '@cantoo/pdf-lib';
import { expect, type Locator, type Page, test } from '../../../../playwright/ct-test';
import { completeBufferRead, completeFileRead, failBufferRead, holdBufferReads, holdFileReads } from '../../../../playwright/fileReads';
import {
    listed,
    placementGroup,
    placingProfile,
    reasonOnlyProfile,
    signCore,
    timestampedProfile,
    visibleSignatureValues,
} from './signDocumentFixtures';
import { SignDocumentPageTestWrapper } from './SignDocumentPageTestWrapper';
import { testPdf } from 'components/PdfPageView/testPdf';

const a4: [number, number] = [595, 842];

async function pdfBytes(pageCount = 1): Promise<Buffer> {
    return pdfOfPages(Array.from({ length: pageCount }, () => a4));
}

async function pdfOfPages(sizes: [number, number][]): Promise<Buffer> {
    const pdf = await PDFDocument.create();
    for (const size of sizes) pdf.addPage(size);
    return Buffer.from(await pdf.save());
}

async function chooseDocument(component: Locator, name: string, buffer: Buffer, mimeType = 'application/pdf') {
    await component.getByLabel('Document').setInputFiles({ name, mimeType, buffer });
}

async function chooseProfile(browser: Page, component: Locator, name: string) {
    await component.getByTestId('select-signingProfile-trigger').click();
    await browser.getByRole('option', { name, exact: true }).click();
    // Choosing a profile resets the page, which drops a document picked before the reset lands.
    await expect(component.getByTestId('select-signingProfile-trigger')).toHaveText(name);
}

async function drag(browser: Page, overlay: Locator, from: [number, number], to: [number, number]) {
    await overlay.evaluate((element) => element.scrollIntoView({ block: 'start' }));
    const bounds = (await overlay.boundingBox())!;
    await browser.mouse.move(bounds.x + from[0], bounds.y + from[1]);
    await browser.mouse.down();
    await browser.mouse.move(bounds.x + to[0], bounds.y + to[1]);
    await browser.mouse.up();
}

/** The editor keeps an input read-only until it is clicked. */
async function typeInto(input: Locator, text: string) {
    await input.click();
    await input.fill(text);
}

/** An A4 contract with an empty signature field `Provider` at the top-left corner. */
const contractWithField = async () =>
    Buffer.from(await testPdf([{ size: a4, signatureFields: [{ name: 'Provider', area: [0, 742, 300, 100] }] }]));

const requestAttributesOf = (request: { request: { requestAttributes?: Array<{ name: string; content: Array<{ data: unknown }> }> } }) =>
    Object.fromEntries((request.request.requestAttributes ?? []).map(({ name, content }) => [name, content[0].data]));

const signRequestsOf = async (component: Locator) => JSON.parse((await component.getByTestId('sign-requests').textContent()) || '[]');

test.describe('SignDocumentPage', () => {
    test('preselects the profile the route names and shows the attributes it allows', async ({ mount }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);

        await expect(component.getByTestId('select-signingProfile-trigger')).toHaveText('Placing PAdES');
        await expect(component.getByLabel('Stamp Left')).toBeVisible();
        await expect(component.getByLabel('Signing Reason')).toBeVisible();
    });

    test('says why a profile the route names cannot sign', async ({ mount }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route="/signdocument/sp-disabled" />);

        await expect(component.getByText('This profile is not available for signing documents.')).toBeVisible();
        await expect(component.getByRole('button', { name: 'Sign', exact: true })).toBeDisabled();
    });

    test('says why a loaded profile cannot sign and keeps Sign off', async ({ mount }) => {
        const core = { ...signCore, profiles: [{ ...placingProfile, enabled: false }, reasonOnlyProfile] };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());

        await expect(component.getByText('This profile is disabled.')).toBeVisible();
        await expect(component.getByRole('button', { name: 'Sign', exact: true })).toBeDisabled();
    });

    test('says why a loaded profile without ILM Native active cannot sign', async ({ mount }) => {
        const core = { ...signCore, profiles: [{ ...placingProfile, enabledProtocols: [] }, reasonOnlyProfile] };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());

        await expect(component.getByText('This profile does not have ILM Native active.')).toBeVisible();
        await expect(component.getByRole('button', { name: 'Sign', exact: true })).toBeDisabled();
    });

    test('keeps Sign off for a caller without the Sign permission on the profile', async ({ mount }) => {
        const core = { ...signCore, allowedActions: [] };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());

        await expect(component.getByText(/sign permission/)).toBeVisible();
        await expect(component.getByRole('button', { name: 'Sign', exact: true })).toBeDisabled();
    });

    test('offers Sign above the request attributes', async ({ mount }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await expect(component.getByLabel('Stamp Left')).toBeVisible();

        const sign = (await component.getByRole('button', { name: 'Sign', exact: true }).boundingBox())!;
        const attributes = (await component.getByRole('heading', { name: 'Request Attributes' }).boundingBox())!;
        expect(sign.y + sign.height).toBeLessThan(attributes.y);
    });

    test('folds a request attribute group and still sends its values', async ({ mount }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await component.getByLabel('Stamp Left').click();
        await component.getByLabel('Stamp Left').fill('40');

        await component.getByTestId(`attribute-group-toggle-${placementGroup}`).click();
        await expect(component.getByLabel('Stamp Left')).toBeHidden();
        await expect(component.getByTestId(`attribute-group-summary-${placementGroup}`)).toContainText('Stamp Left');

        await component.getByRole('button', { name: 'Sign', exact: true }).click();
        const [request] = await signRequestsOf(component);
        expect(request.request.requestAttributes).toEqual([expect.objectContaining({ name: 'placementOriginX', content: [{ data: 40 }] })]);
    });

    test('follows the profile a new route names', async ({ mount }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await expect(component.getByLabel('Stamp Left')).toBeVisible();
        await component.getByRole('link', { name: 'Open Reason Only PAdES' }).click();

        await expect(component.getByTestId('select-signingProfile-trigger')).toHaveText('Reason Only PAdES');
        await expect(component.getByLabel('Stamp Left')).toHaveCount(0);
    });

    test('sends only the attributes the tester set', async ({ mount }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await component.getByLabel('Signing Reason').click();
        await component.getByLabel('Signing Reason').fill('Approved');
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        const [request] = await signRequestsOf(component);
        expect(request.request.requestAttributes).toEqual([expect.objectContaining({ name: 'reason', content: [{ data: 'Approved' }] })]);
    });

    test('sends a stamp image the tester picked', async ({ mount }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await component
            .locator('input[type="file"]')
            .last()
            .setInputFiles({ name: 'stamp.png', mimeType: 'image/png', buffer: Buffer.from('stamp') });
        await expect(component.locator('input[value="stamp.png"]')).toBeAttached();
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        const [request] = await signRequestsOf(component);
        expect(request.request.requestAttributes).toEqual([expect.objectContaining({ name: 'visibleSignatureImage' })]);
    });

    test("shows the profile's own values and sends none of them", async ({ mount, page: browser }) => {
        const profileValues = [
            { name: 'location', content: [{ data: 'Brno' }] },
            { name: 'placementOriginX', content: [{ data: 72 }] },
        ];
        const profile = {
            ...placingProfile,
            workflow: { ...placingProfile.workflow, signatureFormattingConnectorAttributes: profileValues },
        };
        const core = { ...signCore, profiles: [profile, reasonOnlyProfile] };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'draft.pdf', await pdfBytes());
        await expect(component.getByLabel('Signing Location')).toHaveValue('Brno');
        await drag(browser, component.getByTestId('stamp-box-overlay'), [20, 30], [200, 90]);
        await expect(component.getByLabel('Stamp Left')).toHaveValue('20');

        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await expect(component.getByLabel('Stamp Left')).toHaveValue('72');
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        const [request] = await signRequestsOf(component);
        expect(request.request.requestAttributes).toBeUndefined();
    });

    test('fills the placement fields from a drawn box and sends them with the document', async ({ mount, page: browser }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} />);
        await chooseProfile(browser, component, 'Placing PAdES');
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await drag(browser, component.getByTestId('stamp-box-overlay'), [20, 30], [200, 90]);

        await expect(component.getByLabel('Stamp Left')).toHaveValue('20');
        await expect(component.getByLabel('Stamp Width')).toHaveValue('180');
        await expect(component.getByLabel('Signing Location')).toHaveValue('Prague');
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        const [request] = await signRequestsOf(component);
        expect(request.signingProfileUuid).toBe(placingProfile.uuid);
        expect(request.request.items).toEqual([{ identifier: 'contract.pdf', document: expect.any(String) }]);
        expect(request.request.requestAttributes.map((attribute: { name: string }) => attribute.name).sort()).toEqual([
            'placementHeight',
            'placementOriginX',
            'placementOriginY',
            'placementPage',
            'placementWidth',
        ]);
    });

    test('puts the placement back and sends no box when the tester picks another document', async ({ mount, page: browser }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'draft.pdf', await pdfBytes());
        await drag(browser, component.getByTestId('stamp-box-overlay'), [20, 30], [200, 90]);
        await expect(component.getByLabel('Stamp Left')).toHaveValue('20');

        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await expect(component.getByText(/^contract\.pdf, /)).toBeVisible();
        await expect(component.getByLabel('Stamp Left')).toHaveValue('');
        await expect(component.getByLabel('Stamp Top')).toHaveValue('0');
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        const [request] = await signRequestsOf(component);
        expect(request.request.requestAttributes).toBeUndefined();
    });

    test('signs into the field a click chooses, in place of a box drawn before', async ({ mount, page: browser }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await contractWithField());
        await drag(browser, component.getByTestId('stamp-box-overlay'), [320, 30], [500, 90]);
        await expect(component.getByLabel('Stamp Left')).toHaveValue('320');

        await component.getByRole('button', { name: 'Provider' }).click();
        await expect(component.getByLabel('Signature Field')).toHaveValue('Provider');
        await expect(component.getByLabel('Stamp Left')).toHaveValue('');
        await expect(component.getByRole('button', { name: 'Provider' })).toHaveAttribute('aria-pressed', 'true');
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        const [request] = await signRequestsOf(component);
        expect(requestAttributesOf(request)).toEqual({ placementFieldId: 'Provider' });
    });

    test('drops the chosen field when a box is drawn', async ({ mount, page: browser }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await contractWithField());
        await component.getByRole('button', { name: 'Provider' }).click();

        await drag(browser, component.getByTestId('stamp-box-overlay'), [320, 30], [500, 90]);
        await expect(component.getByLabel('Signature Field')).toHaveValue('');
        await expect(component.getByRole('button', { name: 'Provider' })).toHaveAttribute('aria-pressed', 'false');
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        const [request] = await signRequestsOf(component);
        expect(Object.keys(requestAttributesOf(request)).sort()).toEqual([
            'placementHeight',
            'placementOriginX',
            'placementOriginY',
            'placementPage',
            'placementWidth',
        ]);
    });

    test('shows a field typed in as chosen', async ({ mount }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await contractWithField());

        await typeInto(component.getByLabel('Signature Field'), 'Provider');
        await expect(component.getByRole('button', { name: 'Provider' })).toHaveAttribute('aria-pressed', 'true');
    });

    test('puts the field back and sends none when the tester picks another document', async ({ mount }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'draft.pdf', await contractWithField());
        await component.getByRole('button', { name: 'Provider' }).click();
        await expect(component.getByLabel('Signature Field')).toHaveValue('Provider');

        await chooseDocument(component, 'contract.pdf', await contractWithField());
        await expect(component.getByText(/^contract\.pdf, /)).toBeVisible();
        await expect(component.getByLabel('Signature Field')).toHaveValue('');
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        const [request] = await signRequestsOf(component);
        expect(request.request.requestAttributes).toBeUndefined();
    });

    test("puts the profile's field back when the tester picks another document", async ({ mount }) => {
        const profileValues = [...visibleSignatureValues, { name: 'placementFieldId', content: [{ data: 'Customer' }] }];
        const profile = {
            ...placingProfile,
            workflow: { ...placingProfile.workflow, signatureFormattingConnectorAttributes: profileValues },
        };
        const core = { ...signCore, profiles: [profile, reasonOnlyProfile] };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'draft.pdf', await contractWithField());
        await expect(component.getByLabel('Signature Field')).toHaveValue('Customer');
        await component.getByRole('button', { name: 'Provider' }).click();
        await expect(component.getByLabel('Signature Field')).toHaveValue('Provider');

        await chooseDocument(component, 'contract.pdf', await contractWithField());
        await expect(component.getByText(/^contract\.pdf, /)).toBeVisible();
        await expect(component.getByLabel('Signature Field')).toHaveValue('Customer');
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        const [request] = await signRequestsOf(component);
        expect(request.request.requestAttributes).toBeUndefined();
    });

    test("puts the profile's anchor back when the tester picks another document", async ({ mount }) => {
        const profileValues = [...visibleSignatureValues, { name: 'placementZoom', content: [{ data: 150 }] }];
        const profile = {
            ...placingProfile,
            workflow: { ...placingProfile.workflow, signatureFormattingConnectorAttributes: profileValues },
        };
        const core = { ...signCore, profiles: [profile, reasonOnlyProfile] };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'draft.pdf', await contractWithField());
        await expect(component.getByLabel('Stamp Zoom')).toHaveValue('150');
        await component.getByRole('button', { name: 'Provider' }).click();
        await expect(component.getByLabel('Stamp Zoom')).toHaveValue('');

        await chooseDocument(component, 'contract.pdf', await contractWithField());
        await expect(component.getByText(/^contract\.pdf, /)).toBeVisible();
        await expect(component.getByLabel('Stamp Zoom')).toHaveValue('150');
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        const [request] = await signRequestsOf(component);
        expect(request.request.requestAttributes).toBeUndefined();
    });

    test('empties the anchor the tester set when a field is chosen or a box is drawn', async ({ mount, page: browser }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await contractWithField());
        await typeInto(component.getByLabel('Stamp Zoom'), '150');

        await component.getByRole('button', { name: 'Provider' }).click();
        await expect(component.getByLabel('Stamp Zoom')).toHaveValue('');
        await typeInto(component.getByLabel('Stamp Zoom'), '150');
        await drag(browser, component.getByTestId('stamp-box-overlay'), [320, 30], [500, 90]);
        await expect(component.getByLabel('Stamp Zoom')).toHaveValue('');
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        const [request] = await signRequestsOf(component);
        expect(Object.keys(requestAttributesOf(request))).not.toContain('placementZoom');
    });

    test('says the placement has no effect for a profile that draws no visible signature', async ({ mount }) => {
        const profile = { ...placingProfile, workflow: { ...placingProfile.workflow, signatureFormattingConnectorAttributes: [] } };
        const core = { ...signCore, profiles: [profile, reasonOnlyProfile] };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await contractWithField());

        await expect(component).toContainText('Visible signature is off');
    });

    test('draws the placement for a profile that draws a visible signature', async ({ mount }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await contractWithField());
        await expect(component.getByRole('button', { name: 'Provider' })).toBeVisible();

        await expect(component).not.toContainText('Visible signature is off');
    });

    test('outlines the fields but takes no click for a profile that withholds the field name', async ({ mount }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${reasonOnlyProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await contractWithField());

        await expect(component.getByTestId('signature-widget')).toHaveText('Provider');
        await expect(component.getByRole('button', { name: 'Provider' })).toHaveCount(0);
        await expect(component).toContainText('choosing a field is off');
    });

    test('names the chosen profile in the address and drops the document', async ({ mount, page: browser }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} />);
        await chooseProfile(browser, component, 'Placing PAdES');
        await chooseDocument(component, 'contract.pdf', await pdfBytes());

        await expect(component.getByTestId('route')).toHaveText(`/signdocument/${placingProfile.uuid}`);
        await expect(component.getByTestId('stamp-box-overlay')).toBeVisible();
        await chooseProfile(browser, component, 'Reason Only PAdES');
        await expect(component.getByTestId('route')).toHaveText(`/signdocument/${reasonOnlyProfile.uuid}`);
        await expect(component.getByText(/^contract\.pdf, /)).toHaveCount(0);
        await expect(component.getByTestId('stamp-box-overlay')).toHaveCount(0);
    });

    test('sends no default the editor filled in after the tester takes back a choice', async ({ mount, page: browser }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await component.getByTestId('select-__attributes__signDocumentRequestAttributes__.commitmentsSelect-trigger').click();
        await browser.getByRole('option', { name: 'Approval' }).click();
        await browser.getByRole('option', { name: 'Approval' }).click();
        await browser.keyboard.press('Escape');
        await expect(component.getByLabel('Signing Location')).toHaveValue('Prague');
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        const [request] = await signRequestsOf(component);
        expect(request.request.requestAttributes).toBeUndefined();
    });

    test('turns drawing off for a profile that withholds part of the placement', async ({ mount }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${reasonOnlyProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());

        await expect(component.getByText(/drawing a box is off/)).toBeVisible();
        await expect(component.getByTestId('stamp-box-overlay')).toHaveCount(0);
    });

    test('lists the reasons a refused request gives', async ({ mount }) => {
        const core = {
            ...signCore,
            signAnswer: { kind: 'failed' as const, status: 422, reasons: ['Attribute placementPage is not allowed'] },
        };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        await expect(component.getByTestId('sign-failed')).toContainText('Signing was refused (422).');
        await expect(component.getByTestId('sign-failed')).toContainText('Attribute placementPage is not allowed');
    });

    test('keeps the input and points to the signing records when the outcome is unknown', async ({ mount }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        await expect(component.getByTestId('sign-unknown')).toBeVisible();
        await expect(component.getByTestId('pdf-page').first()).toBeVisible();
        await component.getByRole('link', { name: /signing records/i }).click();
        await expect(component.getByText('Signing records list')).toBeVisible();
    });

    test('says there are no signing records to check when the profile keeps none', async ({ mount }) => {
        const profile = { ...placingProfile, recordPolicy: { recordingEnabled: false } };
        const core = { ...signCore, profiles: [profile, reasonOnlyProfile] };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        await expect(component.getByTestId('sign-unknown')).toContainText('This profile keeps no signing records to check.');
        await expect(component.getByRole('link', { name: /signing records/i })).toHaveCount(0);
    });

    test('takes the outcome of a signing abandoned for another profile as unknown, with the records of the profile that signed', async ({
        mount,
    }) => {
        const unrecorded = { ...reasonOnlyProfile, recordPolicy: { recordingEnabled: false } };
        const core = { ...signCore, profiles: [placingProfile, unrecorded], signAnswer: undefined };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await component.getByRole('button', { name: 'Sign', exact: true }).click();
        await expect(component.getByTestId('select-signingProfile-trigger')).toBeDisabled();
        await component.getByRole('link', { name: 'Open Reason Only PAdES' }).click();
        await expect(component.getByTestId('select-signingProfile-trigger')).toHaveText('Reason Only PAdES');

        await expect(component.getByTestId('sign-unknown')).toBeVisible();
        await expect(component.getByRole('link', { name: /signing records/i })).toBeVisible();
    });

    test('drops a stamp image still being read when another profile is chosen', async ({ mount, page: browser }) => {
        const imageProfile = { ...placingProfile, uuid: 'sp-image', name: 'Image PAdES' };
        const core = {
            ...signCore,
            signableProfiles: [...signCore.signableProfiles, listed(imageProfile)],
            profiles: [...signCore.profiles, imageProfile],
        };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await holdFileReads(browser);
        await component
            .locator('input[type="file"]')
            .last()
            .setInputFiles({ name: 'stamp.png', mimeType: 'image/png', buffer: Buffer.from('stamp') });
        await chooseProfile(browser, component, 'Image PAdES');
        await completeFileRead(browser, 0);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        await expect(component.locator('input[value="stamp.png"]')).toHaveCount(0);
        const [request] = await signRequestsOf(component);
        expect(request.request.requestAttributes).toBeUndefined();
    });

    test('previews a signed PDF and downloads it under a signed name', async ({ mount, page: browser }) => {
        const signed = await pdfBytes();
        const core = {
            ...signCore,
            signAnswer: {
                kind: 'signed' as const,
                result: { identifier: 'contract.pdf', output: signed.toString('base64'), mediaType: 'application/pdf' },
            },
        };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        await expect(component.getByText('Signed as application/pdf.')).toBeVisible();
        await expect(component.getByTestId('pdf-page')).toHaveCount(2);
        const download = browser.waitForEvent('download');
        await component.getByRole('button', { name: /Download/ }).click();
        expect((await download).suggestedFilename()).toBe('contract-signed.pdf');
        expect(await readFile(await (await download).path())).toEqual(signed);
    });

    test('moves the signed preview with the input and keeps it on its own last page', async ({ mount }) => {
        const core = {
            ...signCore,
            signAnswer: {
                kind: 'signed' as const,
                result: {
                    identifier: 'contract.pdf',
                    output: (
                        await pdfOfPages([
                            [200, 300],
                            [400, 100],
                        ])
                    ).toString('base64'),
                    mediaType: 'application/pdf',
                },
            },
        };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(
            component,
            'contract.pdf',
            await pdfOfPages([
                [200, 300],
                [400, 100],
                [300, 300],
            ]),
        );
        await component.getByRole('button', { name: 'Sign', exact: true }).click();
        const signedPage = component.getByTestId('signed-preview').getByTestId('pdf-page');
        const signedPageSize = async () => {
            const { width, height } = (await signedPage.locator('canvas').boundingBox())!;
            return [width, height];
        };
        await expect(signedPage).toBeVisible();

        await component.getByRole('button', { name: 'Next' }).click();
        await expect.poll(signedPageSize).toEqual([400, 100]);
        await component.getByRole('button', { name: 'Zoom in' }).click();
        await expect.poll(signedPageSize).toEqual([500, 125]);
        await component.getByRole('button', { name: 'Next' }).click();
        await expect(component.getByText('Page 3 of 3')).toBeVisible();
        await expect.poll(signedPageSize).toEqual([500, 125]);
    });

    test("hides the previous profile's fields and keeps Sign off while the new profile's attributes are listed", async ({
        mount,
        page: browser,
    }) => {
        const core = {
            ...signCore,
            signableProfiles: [...signCore.signableProfiles, listed(timestampedProfile)],
            profiles: [...signCore.profiles, timestampedProfile],
            unansweredLevels: [timestampedProfile.workflow.level],
        };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await expect(component.getByLabel('Stamp Left')).toBeVisible();
        await chooseProfile(browser, component, 'Timestamped PAdES');
        await chooseDocument(component, 'contract.pdf', await pdfBytes());

        await expect(component.getByLabel('Stamp Left')).toHaveCount(0);
        await expect(component.getByRole('button', { name: 'Sign', exact: true })).toBeDisabled();
    });

    test('locks the box and the profile while the document is being signed', async ({ mount }) => {
        const core = { ...signCore, signAnswer: undefined };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await component.getByRole('button', { name: 'Sign', exact: true }).click();

        await expect(component.getByRole('application', { name: /^Stamp placement/ })).toHaveAttribute('aria-disabled', 'true');
        await expect(component.getByTestId('stamp-box-overlay').getByRole('status')).toHaveCount(0);
        await expect(component.getByTestId('select-signingProfile-trigger')).toBeDisabled();
    });

    test('takes no dropped stamp image while the document is being signed', async ({ mount, page: browser }) => {
        const core = { ...signCore, signAnswer: undefined };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await component.getByRole('button', { name: 'Sign', exact: true }).click();
        await expect(component.getByTestId('select-signingProfile-trigger')).toBeDisabled();
        await holdFileReads(browser);

        const dataTransfer = await browser.evaluateHandle(() => {
            const transfer = new DataTransfer();
            transfer.items.add(new File(['stamp'], 'stamp.png', { type: 'image/png' }));
            return transfer;
        });
        await component.getByRole('region', { name: 'File drop zone' }).dispatchEvent('drop', { dataTransfer });

        // The drop started no read, so there is none to complete.
        await expect(completeFileRead(browser, 0)).rejects.toThrow();
    });

    test('shows a zero the editor filled in', async ({ mount }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);

        await expect(component.getByLabel('Stamp Top')).toHaveValue('0');
    });

    test('keeps only the latest document pick, whichever read finishes first', async ({ mount, page: browser }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await holdBufferReads(browser);
        await chooseDocument(component, 'draft.pdf', await pdfBytes());
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await completeBufferRead(browser, 1);
        await completeBufferRead(browser, 0);

        await expect(component.getByText(/^contract\.pdf, /)).toBeVisible();
        await expect(component.getByText(/^draft\.pdf, /)).toHaveCount(0);
    });

    test('keeps the newer document when an older pick fails to read afterwards', async ({ mount, page: browser }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await holdBufferReads(browser);
        await chooseDocument(component, 'broken.pdf', await pdfBytes());
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await completeBufferRead(browser, 1);
        await failBufferRead(browser, 0);

        await expect(component.getByText(/^contract\.pdf, /)).toBeVisible();
        await expect(component.getByRole('alert')).toHaveCount(0);
    });

    test('chooses no document while a pick is read, nor after its read fails', async ({ mount, page: browser }) => {
        const component = await mount(<SignDocumentPageTestWrapper core={signCore} route={`/signdocument/${placingProfile.uuid}`} />);
        await holdBufferReads(browser);
        await chooseDocument(component, 'contract.pdf', await pdfBytes());
        await completeBufferRead(browser, 0);
        await expect(component.getByRole('button', { name: 'Sign', exact: true })).toBeEnabled();

        await chooseDocument(component, 'broken.pdf', await pdfBytes());
        await expect(component.getByRole('button', { name: 'Sign', exact: true })).toBeDisabled();
        await failBufferRead(browser, 1);

        await expect(component.getByRole('alert')).toHaveText('The file broken.pdf cannot be read.');
        await expect(component.getByText(/^contract\.pdf, /)).toHaveCount(0);
        await expect(component.getByRole('button', { name: 'Sign', exact: true })).toBeDisabled();
    });

    test('signs a document that is not a PDF without showing it', async ({ mount }) => {
        const core = {
            ...signCore,
            signAnswer: {
                kind: 'signed' as const,
                result: { identifier: 'data.xml', output: Buffer.from('<signed/>').toString('base64'), mediaType: 'application/xml' },
            },
        };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'data.xml', Buffer.from('<data/>'), 'application/xml');

        await expect(component.getByTestId('pdf-page')).toHaveCount(0);
        await component.getByRole('button', { name: 'Sign', exact: true }).click();
        await expect(component.getByText('Signed as application/xml.')).toBeVisible();
        await expect(component.getByTestId('pdf-page')).toHaveCount(0);
    });
});

test.describe('SignDocumentPage on a mid-width screen', () => {
    test.use({ viewport: { width: 1200, height: 900 } });

    test('puts the result right under the input', async ({ mount }) => {
        const core = {
            ...signCore,
            signAnswer: {
                kind: 'signed' as const,
                result: {
                    identifier: 'small.pdf',
                    output: (await pdfOfPages([[200, 100]])).toString('base64'),
                    mediaType: 'application/pdf',
                },
            },
        };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'small.pdf', await pdfOfPages([[200, 100]]));
        await component.getByRole('button', { name: 'Sign', exact: true }).click();
        const widgetOf = (title: string) =>
            component.getByRole('heading', { name: title, exact: true }).locator('xpath=ancestor::section[1]');
        await expect(component.getByTestId('signed-output')).toBeVisible();

        const input = (await widgetOf('small.pdf').boundingBox())!;
        const inputPage = (await widgetOf('small.pdf').getByTestId('pdf-page').boundingBox())!;
        const result = (await widgetOf('Result').boundingBox())!;
        expect(result.x).toBe(input.x);
        expect(result.y - (inputPage.y + inputPage.height)).toBeLessThan(80);
    });
});

test.describe('SignDocumentPage on a wide screen', () => {
    test.use({ viewport: { width: 1800, height: 1000 } });

    const widgetOf = (component: Locator, title: string) =>
        component.getByRole('heading', { name: title, exact: true }).locator('xpath=ancestor::section[1]');
    const pageOf = (component: Locator, title: string) => widgetOf(component, title).getByTestId('pdf-page');

    test('starts the signed page level with the input page', async ({ mount }) => {
        const core = {
            ...signCore,
            signAnswer: {
                kind: 'signed' as const,
                result: {
                    identifier: 'small.pdf',
                    output: (await pdfOfPages([[200, 100]])).toString('base64'),
                    mediaType: 'application/pdf',
                },
            },
        };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'small.pdf', await pdfOfPages([[200, 100]]));
        await component.getByRole('button', { name: 'Sign', exact: true }).click();
        await expect(pageOf(component, 'Result')).toBeVisible();

        const inputPage = (await pageOf(component, 'small.pdf').boundingBox())!;
        const signedPage = (await pageOf(component, 'Result').boundingBox())!;
        expect(signedPage.x).toBeGreaterThan(inputPage.x + inputPage.width);
        expect(signedPage.y).toBe(inputPage.y);
    });

    test('keeps the input page in place when signing is refused', async ({ mount }) => {
        const core = {
            ...signCore,
            signAnswer: { kind: 'failed' as const, status: 422, reasons: ['Attribute placementPage is not allowed'] },
        };
        const component = await mount(<SignDocumentPageTestWrapper core={core} route={`/signdocument/${placingProfile.uuid}`} />);
        await chooseDocument(component, 'small.pdf', await pdfOfPages([[200, 100]]));
        const input = widgetOf(component, 'small.pdf');
        const pageOffset = async () => (await pageOf(component, 'small.pdf').boundingBox())!.y - (await input.boundingBox())!.y;
        await expect(pageOf(component, 'small.pdf')).toBeVisible();
        const before = await pageOffset();

        await component.getByRole('button', { name: 'Sign', exact: true }).click();
        await expect(component.getByTestId('sign-failed')).toBeVisible();

        expect(await pageOffset()).toBe(before);
    });
});
