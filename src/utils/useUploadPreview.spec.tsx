import { test, expect, type Locator, type Page } from '../../playwright/ct-test';
import { CertificateType, InspectedEntryKind, type InspectionResponseDto } from 'types/openapi';
import { type HarnessProps, UseUploadPreviewWithStore } from 'utils/useUploadPreview-harness';

const DELAY_MS = 500;
const CERTIFICATE_ERROR = 'The file could not be read as a certificate.';
const REQUEST_ERROR = 'The content could not be read as a certificate request.';

const [one, two, three] = ['b25l', 'dHdv', 'dGhyZWU='];
const blank = 'ICAK';

const pemBlock = (label: string) => `-----BEGIN ${label}-----\nMIIB\n-----END ${label}-----`;
const certificateWithKey = btoa(`${pemBlock('CERTIFICATE')}\n${pemBlock('ENCRYPTED PRIVATE KEY')}\n`);

const inspection: InspectionResponseDto = {
    containerDigest: 'digest',
    entries: [
        {
            entryReference: 'reference',
            kind: InspectedEntryKind.Certificate,
            certificateType: CertificateType.X509,
            subjectDn: 'CN=subject',
            issuerDn: 'CN=issuer',
        },
    ],
};
const shown = JSON.stringify(['CN=subject', 'CN=issuer']);

const sent = (...files: string[]) => JSON.stringify(files.map((file) => ({ inspectionRequestDto: { file } })));

test.describe('useUploadPreview', () => {
    test.beforeEach(async ({ page }) => {
        await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
        await page.clock.pauseAt(new Date('2026-01-01T00:00:10Z'));
    });

    type Mount = (element: React.JSX.Element) => Promise<Locator>;

    const open = async (mount: Mount, props: Partial<HarnessProps> = {}) => {
        const component = await mount(
            <UseUploadPreviewWithStore granted={['createCertificates']} contents={[one, two, three]} inspection={inspection} {...props} />,
        );
        const press = (name: string) => component.getByRole('button', { name, exact: true }).click();
        return {
            press,
            preview: component.getByTestId('preview'),
            error: component.getByTestId('error'),
            stable: component.getByTestId('stable'),
            inspected: component.getByTestId('inspected'),
            resets: component.getByTestId('resets'),
        };
    };

    const settle = (page: Page) => page.clock.runFor(DELAY_MS);

    const showOne = async (page: Page, hook: Awaited<ReturnType<typeof open>>) => {
        await hook.press('load 0');
        await settle(page);
        await expect(hook.inspected).toHaveText(sent(one));
        await hook.press('answer');
        await expect(hook.preview).toHaveText(shown);
    };

    test('inspects the content loaded last, once typing pauses', async ({ mount, page }) => {
        const hook = await open(mount);

        await hook.press('load 0');
        await page.clock.runFor(DELAY_MS - 1);
        await hook.press('load 1');
        await page.clock.runFor(DELAY_MS - 1);
        await hook.press('load 2');
        await page.clock.runFor(DELAY_MS - 1);
        await expect(hook.inspected).toHaveText('[]');
        await page.clock.runFor(1);

        await expect(hook.inspected).toHaveText(sent(three));
        await expect(hook.stable).toHaveText('true');
    });

    test('sends only the certificate block of a file that also holds a private key', async ({ mount, page }) => {
        const hook = await open(mount, { contents: [certificateWithKey] });

        await hook.press('load 0');
        await settle(page);

        await expect(hook.inspected).toHaveText(sent(btoa(pemBlock('CERTIFICATE'))));
    });

    test('does not inspect the same content again, whether it waits, runs or is answered', async ({ mount, page }) => {
        const hook = await open(mount);

        await hook.press('load 0');
        await page.clock.runFor(DELAY_MS - 1);
        await hook.press('load 0');
        await page.clock.runFor(1);
        await expect(hook.inspected).toHaveText(sent(one));
        await hook.press('load 0');
        await settle(page);
        await hook.press('answer');
        await hook.press('load 0');
        await settle(page);

        await expect(hook.preview).toHaveText(shown);
        await expect(hook.inspected).toHaveText(sent(one));
    });

    for (const [when, action] of [
        ['after clear', 'clear'],
        ['after blank content', 'load 1'],
    ]) {
        test(`inspects the same content again ${when}`, async ({ mount, page }) => {
            const hook = await open(mount, { contents: [one, blank] });
            await showOne(page, hook);

            await hook.press(action);
            await expect(hook.preview).toHaveText('');
            await hook.press('load 0');
            await settle(page);

            await expect(hook.inspected).toHaveText(sent(one, one));
        });
    }

    test('inspects the content again when it is cleared and loaded in one go', async ({ mount, page }) => {
        const hook = await open(mount);
        await showOne(page, hook);

        await hook.press('clear and load 0');
        await expect(hook.preview).toHaveText('');
        await settle(page);

        await expect(hook.inspected).toHaveText(sent(one, one));
    });

    test('inspects nothing for blank content', async ({ mount, page }) => {
        const hook = await open(mount, { contents: [blank] });
        await expect(hook.resets).toHaveText('1');

        await hook.press('load 0');
        await settle(page);

        await expect(hook.inspected).toHaveText('[]');
        await expect(hook.resets).toHaveText('1');
    });

    for (const action of ['clear', 'load 1']) {
        test(`${action} removes the preview at once`, async ({ mount, page }) => {
            const hook = await open(mount);
            await showOne(page, hook);

            await hook.press(action);

            await expect(hook.preview).toHaveText('');
        });

        // Nothing is inspected for this user, so the only resets after the one on mount are those of load and clear.
        test(`${action} resets the inspection`, async ({ mount }) => {
            const hook = await open(mount, { granted: [] });
            await hook.press('load 0');
            await expect(hook.resets).toHaveText('2');

            await hook.press(action);

            await expect(hook.resets).toHaveText('3');
        });

        test(`${action} removes the error at once`, async ({ mount, page }) => {
            const hook = await open(mount);
            await hook.press('load 0');
            await settle(page);
            await hook.press('refuse');
            await expect(hook.error).toHaveText(CERTIFICATE_ERROR);

            await hook.press(action);

            await expect(hook.error).toHaveText('');
        });
    }

    test('does not show an answer to earlier content under newer content', async ({ mount, page }) => {
        const hook = await open(mount);
        await hook.press('load 0');
        await settle(page);
        await hook.press('load 1');

        await hook.press('answer');
        await expect(hook.preview).toHaveText('');
        await hook.press('refuse');
        await expect(hook.error).toHaveText('');
    });

    for (const permission of ['createCertificates', 'importKeys'] as const) {
        test(`inspects for a user with the ${permission} permission alone`, async ({ mount, page }) => {
            const hook = await open(mount, { granted: [permission] });

            await hook.press('load 0');
            await settle(page);

            await expect(hook.inspected).toHaveText(sent(one));
        });
    }

    for (const [who, granted] of [
        ['without either permission', []],
        ['while the permissions are unread', undefined],
    ] as const) {
        test(`inspects nothing ${who}, and inspects the content once it is permitted`, async ({ mount, page }) => {
            const hook = await open(mount, { granted: granted && [...granted] });

            await hook.press('load 0');
            await hook.press('load 1');
            await settle(page);
            await expect(hook.inspected).toHaveText('[]');
            await expect(hook.error).toHaveText('');
            await hook.press('grant');
            await settle(page);

            await expect(hook.inspected).toHaveText(sent(two));
        });
    }

    test('clears the preview while disabled and inspects the content loaded last when enabled', async ({ mount, page }) => {
        const hook = await open(mount);
        await showOne(page, hook);

        await hook.press('toggle enabled');
        await expect(hook.preview).toHaveText('');
        await hook.press('load 1');
        await settle(page);
        await expect(hook.inspected).toHaveText(sent(one));
        await hook.press('toggle enabled');
        await expect(hook.preview).toHaveText('');
        await settle(page);

        await expect(hook.inspected).toHaveText(sent(one, two));
    });

    test('drops the preview of the other kind when the kind changes', async ({ mount, page }) => {
        const hook = await open(mount);
        await showOne(page, hook);

        await hook.press('switch kind');
        await expect(hook.preview).toHaveText('');
        await expect(hook.error).toHaveText('');
        await settle(page);

        await expect(hook.inspected).toHaveText(sent(one, one));
    });

    test('resets the inspection on mount and unmount', async ({ mount }) => {
        const hook = await open(mount);
        await expect(hook.resets).toHaveText('1');

        await hook.press('unmount');

        await expect(hook.resets).toHaveText('2');
    });

    test('keeps working when its effects are cleaned up and run again', async ({ mount, page }) => {
        const hook = await open(mount);

        await hook.press('load 0');
        await hook.press('toggle hidden');
        await hook.press('toggle hidden');
        await settle(page);
        await expect(hook.inspected).toHaveText(sent(one));
        await hook.press('answer');
        await expect(hook.preview).toHaveText(shown);
        await hook.press('toggle hidden');
        await hook.press('toggle hidden');
        await expect(hook.preview).toHaveText('');
        await settle(page);
        await hook.press('answer');

        await expect(hook.preview).toHaveText(shown);
        await expect(hook.inspected).toHaveText(sent(one, one));
    });

    for (const [kind, message] of [
        [InspectedEntryKind.Certificate, CERTIFICATE_ERROR],
        [InspectedEntryKind.SigningRequest, REQUEST_ERROR],
    ] as const) {
        test(`says in its own words that a ${kind} file could not be read`, async ({ mount, page }) => {
            const hook = await open(mount, { kind, inspection: { containerDigest: 'digest', entries: [] } });

            await hook.press('load 0');
            await settle(page);
            await hook.press('refuse');
            await expect(hook.error).toHaveText(message);

            await hook.press('load 1');
            await settle(page);
            await hook.press('answer');
            await expect(hook.error).toHaveText(message);
            await expect(hook.preview).toHaveText('');
        });
    }

    test('shows neither a preview nor an error for a card verifiable certificate', async ({ mount, page }) => {
        const cvc = { entryReference: 'reference', kind: InspectedEntryKind.Certificate, certificateType: CertificateType.Cvc };
        const hook = await open(mount, { contents: [one, two], inspection: { containerDigest: 'digest', entries: [cvc] } });
        await hook.press('load 0');
        await settle(page);
        await hook.press('refuse');
        await expect(hook.error).toHaveText(CERTIFICATE_ERROR);
        await hook.press('load 1');
        await settle(page);

        await hook.press('answer');

        await expect(hook.error).toHaveText('');
        await expect(hook.preview).toHaveText('');
    });

    test("shows the inspection's own error for another failure", async ({ mount, page }) => {
        const hook = await open(mount);
        await hook.press('load 0');
        await settle(page);

        await hook.press('fail');

        await expect(hook.error).toHaveText('The server is away');
    });
});
