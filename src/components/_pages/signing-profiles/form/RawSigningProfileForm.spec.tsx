import type { Page } from '@playwright/test';
import { test, expect } from 'playwright/ct-test';
import type { CustomAttributeModel } from 'types/attributes';
import { type SigningProfileDto, type SigningProfileRequestDto, SigningWorkflowType } from 'types/openapi';
import { ContentSigningProfileFormTestWrapper } from './ContentSigningProfileFormTestWrapper';
import { core, DOCUMENT_SIGNING_EKU, rawSigningProfile, savedProfile } from './contentSigningFormFixtures';
import { rawIlmNativeProfile, rawProfileWithoutPurpose, tspTimestampingProfile } from './rawSigningFormFixtures';
import {
    addExtendedKeyUsage,
    choose,
    chooseWorkflow,
    editDescription,
    lastWorkflow,
    requests,
    TAB_GENERAL,
    TAB_RAW_SIGNING_SCHEME,
    TAB_SIGNING_SCHEME,
    toggleSwitch,
} from './signingProfileFormTestHelpers';

const SIGNATURE_ALGORITHM_NOTE =
    "Integrators sign through the ILM Native API. The certificate's key and the Signing Operation Attributes below set the signature algorithm. Each request must name the digest algorithm that goes with it.";

const RAW_SIGNING_CERTIFICATES_HINT =
    'Raw signing lists only certificates whose RSA or ECDSA key is on a cryptography provider registered through a v2 connector that supports data digest signing.';

const ILM_NATIVE_WARNING = 'Saving under the Timestamping workflow deactivates ILM Native on this profile.';
const TSP_WARNING = 'Saving under this workflow deactivates TSP on this profile.';

const DEPARTMENT_ATTRIBUTE = {
    uuid: 'department-uuid',
    name: 'department',
    type: 'custom',
    contentType: 'string',
    properties: { label: 'Department', visible: true, required: true, readOnly: false, list: false, multiSelect: false },
} as unknown as CustomAttributeModel;

const lastCertificateQuery = async (page: Page) => (await requests(page, 'listSigningCertificates')).at(-1);

async function fillRawSigningProfile(page: Page) {
    const nameInput = page.locator('#signingProfileName');
    await nameInput.focus();
    await nameInput.fill('RawSigning');
    await chooseWorkflow(page, 'Raw Signing');
    await page.getByRole('tab', { name: TAB_RAW_SIGNING_SCHEME }).click();
    await toggleSwitch(page, 'requireNonRepudiation', true);
    await addExtendedKeyUsage(page, DOCUMENT_SIGNING_EKU);
    await choose(page, 'certificateUuid', 'Qualified Cert (2)');
}

test.describe('SigningProfileForm - raw signing workflow', () => {
    test('leaves out the workflow tab and numbers the remaining tabs in order', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);

        await chooseWorkflow(page, 'Raw Signing');

        await expect(page.getByRole('tab')).toHaveText([TAB_GENERAL, TAB_RAW_SIGNING_SCHEME, '3 · Record Policy', '4 · Custom Attributes']);
    });

    test('keeps a custom attribute the operator edited before choosing raw signing', async ({ mount, page }) => {
        const profileInSales = {
            ...savedProfile,
            customAttributes: [{ uuid: 'department-uuid', name: 'department', contentType: 'string', content: [{ data: 'Sales' }] }],
        } as SigningProfileDto;
        await mount(
            <ContentSigningProfileFormTestWrapper
                core={{ ...core, editedProfile: profileInSales, customAttributes: [DEPARTMENT_ATTRIBUTE] }}
            />,
        );
        await page.getByRole('tab', { name: '5 · Custom Attributes' }).click();
        const department = page.getByLabel('Department');
        await expect(department).toHaveValue('Sales');
        await department.focus();
        await department.fill('Finance');

        await page.getByRole('tab', { name: TAB_GENERAL }).click();
        await chooseWorkflow(page, 'Raw Signing');
        await page.getByRole('tab', { name: '4 · Custom Attributes' }).click();

        await expect(page.getByLabel('Department')).toHaveValue('Finance');
    });

    test('offers the certificate purpose above the certificate on the Signing Scheme tab', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);

        await chooseWorkflow(page, 'Raw Signing');
        await page.getByRole('tab', { name: TAB_RAW_SIGNING_SCHEME }).click();

        const extendedKeyUsageInput = page.getByTestId('hostname-list-input-requiredExtendedKeyUsageOidInput');
        await expect(page.locator('label[for="requireNonRepudiation"]').first()).toBeVisible();
        await expect(extendedKeyUsageInput).toBeVisible();
        await expect(page.getByText(SIGNATURE_ALGORITHM_NOTE)).toBeVisible();
        await expect(page.getByText('No extended key usage OIDs required')).toBeVisible();
        const purposeBottom = await extendedKeyUsageInput.evaluate((element) => element.getBoundingClientRect().bottom);
        const certificateTop = await page
            .getByTestId('select-certificateUuid-trigger')
            .evaluate((element) => element.getBoundingClientRect().top);
        expect(purposeBottom).toBeLessThan(certificateTop);
        await expect(page.getByTestId('select-contentSigningFormattingConnector-trigger')).toHaveCount(0);
        const connectorQueries = (await requests(page, 'listSignatureFormattingConnectors')) as { workflowType: SigningWorkflowType }[];
        expect(connectorQueries.filter((query) => query.workflowType === SigningWorkflowType.RawSigning)).toEqual([]);
    });

    test('creates a raw-signing profile', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await fillRawSigningProfile(page);

        await page.getByRole('button', { name: 'Create', exact: true }).click();

        await expect
            .poll(() => lastWorkflow(page, 'createSigningProfile'))
            .toEqual({
                type: SigningWorkflowType.RawSigning,
                requireNonRepudiation: true,
                requiredExtendedKeyUsageOids: [DOCUMENT_SIGNING_EKU],
            });
        const created = (await requests(page, 'createSigningProfile')).at(-1) as { signingProfileRequestDto: SigningProfileRequestDto };
        expect(created.signingProfileRequestDto.signingScheme).toMatchObject({ certificateUuid: 'cert-nr' });
        expect(created.signingProfileRequestDto.recordPolicy?.recordSignedDocument).toBe(false);
    });

    test('asks for raw-signing certificates filtered by the certificate purpose', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);

        await chooseWorkflow(page, 'Raw Signing');
        await page.getByRole('tab', { name: TAB_RAW_SIGNING_SCHEME }).click();
        await toggleSwitch(page, 'requireNonRepudiation', true);
        await addExtendedKeyUsage(page, DOCUMENT_SIGNING_EKU);

        await expect
            .poll(() => lastCertificateQuery(page))
            .toEqual({
                workflowType: SigningWorkflowType.RawSigning,
                requireNonRepudiation: true,
                requiredExtendedKeyUsageOids: [DOCUMENT_SIGNING_EKU],
            });
    });

    test('says which certificates the raw-signing list holds', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);

        await chooseWorkflow(page, 'Raw Signing');
        await page.getByRole('tab', { name: TAB_RAW_SIGNING_SCHEME }).click();

        await expect(page.getByText(RAW_SIGNING_CERTIFICATES_HINT)).toBeVisible();
    });

    test('gives the raw-signing certificate hint for no other workflow', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);

        for (const workflow of ['Content Signing', 'Timestamping']) {
            await page.getByRole('tab', { name: TAB_GENERAL }).click();
            await chooseWorkflow(page, workflow);
            await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();

            await expect(page.getByTestId('select-certificateUuid-trigger')).toBeVisible();
            await expect(page.getByText(RAW_SIGNING_CERTIFICATES_HINT)).toHaveCount(0);
        }
    });

    test('resets the certificate purpose and certificate once the workflow changes from content signing', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Content Signing');
        await page.getByRole('tab', { name: TAB_SIGNING_SCHEME }).click();
        await toggleSwitch(page, 'requireNonRepudiation', true);
        await addExtendedKeyUsage(page, DOCUMENT_SIGNING_EKU);
        await choose(page, 'certificateUuid', 'Qualified Cert (2)');
        await page.getByRole('tab', { name: TAB_GENERAL }).click();

        await chooseWorkflow(page, 'Raw Signing');

        await page.getByRole('tab', { name: TAB_RAW_SIGNING_SCHEME }).click();
        await expect(page.locator('#requireNonRepudiation')).not.toBeChecked();
        await expect(page.getByTestId('hostname-list-tags-requiredExtendedKeyUsageOidInput')).toHaveCount(0);
        await expect(page.getByTestId('select-certificateUuid-trigger')).toContainText('Select a certificate');
        await expect
            .poll(() => lastCertificateQuery(page))
            .toEqual({ workflowType: SigningWorkflowType.RawSigning, requireNonRepudiation: false, requiredExtendedKeyUsageOids: [] });
    });

    test('edits the certificate purpose of a saved raw-signing profile', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: rawSigningProfile }} />);
        await expect(page.locator('#signingProfileName')).toHaveValue('RawSigning');
        await page.getByRole('tab', { name: TAB_RAW_SIGNING_SCHEME }).click();

        await toggleSwitch(page, 'requireNonRepudiation', false);
        await page.getByRole('button', { name: 'Update', exact: true }).click();

        await expect
            .poll(() => lastWorkflow(page, 'updateSigningProfile'))
            .toEqual({
                type: SigningWorkflowType.RawSigning,
                requireNonRepudiation: false,
                requiredExtendedKeyUsageOids: [DOCUMENT_SIGNING_EKU],
            });
    });

    test('loads a raw-signing profile saved without a certificate purpose', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: rawProfileWithoutPurpose }} />);
        await editDescription(page, 'RawSigning');

        await page.getByRole('tab', { name: TAB_RAW_SIGNING_SCHEME }).click();
        await expect(page.locator('#requireNonRepudiation')).not.toBeChecked();
        await page.getByRole('button', { name: 'Update', exact: true }).click();

        await expect
            .poll(() => lastWorkflow(page, 'updateSigningProfile'))
            .toEqual({ type: SigningWorkflowType.RawSigning, requireNonRepudiation: false, requiredExtendedKeyUsageOids: [] });
    });

    test('refuses an invalid extended key usage OID', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={core} />);
        await chooseWorkflow(page, 'Raw Signing');
        await page.getByRole('tab', { name: TAB_RAW_SIGNING_SCHEME }).click();

        await addExtendedKeyUsage(page, '1.50.1');

        await expect(page.getByText('The second arc must be 0 to 39 when the first arc is 0 or 1')).toBeVisible();
        await expect(page.getByTestId('hostname-list-tags-requiredExtendedKeyUsageOidInput')).toHaveCount(0);
        await expect
            .poll(() => lastCertificateQuery(page))
            .toEqual({ workflowType: SigningWorkflowType.RawSigning, requireNonRepudiation: false, requiredExtendedKeyUsageOids: [] });
    });

    test("keeps the operator's values when Core refuses the save", async ({ mount, page }) => {
        const saveRefusal = 'The signing key signs, or has signed, for Signing Profile(s) of another workflow.';
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, saveRefusal }} />);
        await fillRawSigningProfile(page);

        await page.getByRole('button', { name: 'Create', exact: true }).click();

        await expect.poll(async () => (await requests(page, 'createSigningProfile')).length).toBe(1);
        await expect(page.getByRole('button', { name: 'Create', exact: true })).toBeEnabled();
        await expect(page.locator('#signingProfileName')).toHaveValue('RawSigning');
    });

    test('shows the saved raw-signing certificate purpose and filters the certificates by it', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: rawSigningProfile }} />);
        await expect(page.locator('#signingProfileName')).toHaveValue('RawSigning');

        await page.getByRole('tab', { name: TAB_RAW_SIGNING_SCHEME }).click();
        await expect(page.locator('#requireNonRepudiation')).toBeChecked();
        await expect(page.getByTestId('hostname-list-tags-requiredExtendedKeyUsageOidInput')).toContainText(DOCUMENT_SIGNING_EKU);
        await expect
            .poll(() => lastCertificateQuery(page))
            .toEqual({
                workflowType: SigningWorkflowType.RawSigning,
                requireNonRepudiation: true,
                requiredExtendedKeyUsageOids: [DOCUMENT_SIGNING_EKU],
            });
    });
});

test.describe('SigningProfileForm - protocol warnings', () => {
    test('warns that saving under Timestamping deactivates ILM Native', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: rawIlmNativeProfile }} />);
        await expect(page.locator('#signingProfileName')).toHaveValue('RawSigning');

        await chooseWorkflow(page, 'Timestamping');
        await expect(page.getByText(ILM_NATIVE_WARNING)).toBeVisible();

        await chooseWorkflow(page, 'Raw Signing');
        await expect(page.getByText(ILM_NATIVE_WARNING)).toHaveCount(0);
    });

    test('gives no ILM Native warning when switching to content signing', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: rawIlmNativeProfile }} />);
        await expect(page.locator('#signingProfileName')).toHaveValue('RawSigning');

        await chooseWorkflow(page, 'Content Signing');

        await expect(page.getByRole('radio', { name: 'Content Signing' })).toBeChecked();
        await expect(page.getByText(ILM_NATIVE_WARNING)).toHaveCount(0);
    });

    test('gives no ILM Native warning for a profile without it', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: rawSigningProfile }} />);
        await expect(page.locator('#signingProfileName')).toHaveValue('RawSigning');

        await chooseWorkflow(page, 'Timestamping');

        await expect(page.getByRole('radio', { name: 'Timestamping' })).toBeChecked();
        await expect(page.getByText(ILM_NATIVE_WARNING)).toHaveCount(0);
    });

    test('warns that saving under another workflow deactivates TSP', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: tspTimestampingProfile }} />);
        await expect(page.locator('#signingProfileName')).toHaveValue('Timestamping');

        await chooseWorkflow(page, 'Raw Signing');
        await expect(page.getByText(TSP_WARNING)).toBeVisible();

        await chooseWorkflow(page, 'Timestamping');
        await expect(page.getByText(TSP_WARNING)).toHaveCount(0);
    });

    test('announces the protocol warnings in a live region', async ({ mount, page }) => {
        await mount(<ContentSigningProfileFormTestWrapper core={{ ...core, editedProfile: rawIlmNativeProfile }} />);
        await expect(page.locator('#signingProfileName')).toHaveValue('RawSigning');
        const liveRegion = page.getByTestId('protocol-warnings');
        await expect(liveRegion).toHaveAttribute('aria-live', 'polite');

        await chooseWorkflow(page, 'Timestamping');

        await expect(liveRegion).toContainText(ILM_NATIVE_WARNING);
    });
});
