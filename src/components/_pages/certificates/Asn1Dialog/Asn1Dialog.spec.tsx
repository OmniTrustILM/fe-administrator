import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../../../../../playwright/ct-test';
import Asn1DialogWithStore from 'components/_pages/certificates/Asn1Dialog/Asn1DialogWithStore';

const show = (scope: Page | Locator) => scope.getByRole('button', { name: 'Show' });
const modal = (page: Page) => page.getByTestId('global-modal');
// The open modal takes the pointer from the page behind it, which the harness buttons stand in for.
const pageDoes = (page: Page, name: string) => page.getByRole('button', { name, exact: true, includeHidden: true }).dispatchEvent('click');
const dispatched = async (page: Page) => (await page.getByTestId('dispatched').textContent()) ?? '';

async function expectDispatched(page: Page, types: string) {
    await expect.poll(() => dispatched(page)).toBe(types);
    expect(await dispatched(page)).toBe(types);
}

test.describe('Asn1Dialog', () => {
    test('reads the structure of the certificate by its UUID, with no health state', async ({ mount, page }) => {
        await mount(<Asn1DialogWithStore />);

        await expect(show(page)).toBeEnabled();
        await show(page).click();

        await expect(page.getByTestId('requested')).toHaveText('["cert-1"]');
        await expect(show(page)).toBeDisabled();
    });

    for (const { dialog, shown, hidden } of [
        { dialog: 'certificate', shown: 'certificate structure', hidden: 'request structure' },
        { dialog: 'request', shown: 'request structure', hidden: 'certificate structure' },
    ] as const) {
        test(`shows the structure of the ${dialog} in the modal`, async ({ mount, page }) => {
            await mount(<Asn1DialogWithStore dialogs={[dialog]} />);

            await show(page).click();
            await pageDoes(page, 'answer');

            await expect(modal(page).getByRole('heading', { name: 'ASN.1 Structure' })).toBeVisible();
            await expect(modal(page).getByText(shown)).toBeVisible();
            await expect(modal(page).getByText(hidden)).toHaveCount(0);
        });
    }

    test('keeps the structure out of the action that opens the modal', async ({ mount, page }) => {
        await mount(<Asn1DialogWithStore />);

        await show(page).click();
        await pageDoes(page, 'answer');

        await expect(page.getByTestId('modal-content')).toHaveText('{"certificateUuid":"cert-1","field":"certificate"}');
    });

    test('opens the modal only for the dialog that was clicked', async ({ mount, page }) => {
        await mount(<Asn1DialogWithStore dialogs={['certificate', 'request']} />);

        await show(page.getByTestId('request')).click();
        await pageDoes(page, 'answer');

        await expect(modal(page).getByText('request structure')).toBeVisible();
        await expect(modal(page).getByText('certificate structure')).toHaveCount(0);
    });

    test('opens nothing for an answer about another certificate', async ({ mount, page }) => {
        await mount(<Asn1DialogWithStore />);

        await show(page).click();
        await pageDoes(page, 'answer for another');

        await expect(show(page)).toBeEnabled();
        await expect(modal(page)).toHaveCount(0);
    });

    test('opens no modal and stays usable when there is no structure for the tab', async ({ mount, page }) => {
        await mount(<Asn1DialogWithStore />);

        await show(page).click();
        await pageDoes(page, 'answer without structures');

        await expect(show(page)).toBeEnabled();
        await expect(modal(page)).toHaveCount(0);
        await expectDispatched(page, 'getCertificateAsn1 getCertificateAsn1Success clearCertificateAsn1');
    });

    test('does not open the modal for an answer it did not ask for', async ({ mount, page }) => {
        await mount(
            <Asn1DialogWithStore
                stored={{ uuid: 'cert-1', asn1: { certificate: { type: 'UTF8String', value: 'certificate structure' } } }}
            />,
        );

        await expect(show(page)).toBeEnabled();
        await expect(modal(page)).toHaveCount(0);
    });

    test('drops the structure when the modal is closed', async ({ mount, page }) => {
        await mount(<Asn1DialogWithStore />);
        await show(page).click();
        await pageDoes(page, 'answer');

        await modal(page).getByRole('button', { name: 'Close' }).last().click();

        await expect(modal(page)).toHaveCount(0);
        await expectDispatched(page, 'getCertificateAsn1 getCertificateAsn1Success clearCertificateAsn1');
    });

    for (const [change, control] of [
        ['the page moves to another certificate', 'next certificate'],
        ['the dialog is unmounted', 'unmount certificate'],
    ] as const) {
        test(`cancels its read when ${change}`, async ({ mount, page }) => {
            await mount(<Asn1DialogWithStore />);
            await show(page).click();

            await pageDoes(page, control);
            await expectDispatched(page, 'getCertificateAsn1 clearCertificateAsn1');
            await pageDoes(page, 'answer for the first');

            await expectDispatched(page, 'getCertificateAsn1 clearCertificateAsn1 getCertificateAsn1Success');
            await expect(modal(page)).toHaveCount(0);
        });

        test(`closes its modal when ${change}`, async ({ mount, page }) => {
            await mount(<Asn1DialogWithStore />);
            await show(page).click();
            await pageDoes(page, 'answer');
            await expect(modal(page)).toBeVisible();

            await pageDoes(page, control);

            await expect(modal(page)).toHaveCount(0);
            await expectDispatched(page, 'getCertificateAsn1 getCertificateAsn1Success clearCertificateAsn1');
        });
    }

    test('leaves the read of the other dialog alone when it is unmounted', async ({ mount, page }) => {
        await mount(<Asn1DialogWithStore dialogs={['certificate', 'request']} />);
        await show(page.getByTestId('certificate')).click();

        await pageDoes(page, 'unmount request');
        await pageDoes(page, 'answer');

        await expect(modal(page).getByText('certificate structure')).toBeVisible();
        await expectDispatched(page, 'getCertificateAsn1 getCertificateAsn1Success');
    });

    test('lets go of a failed read, so unmounting it spares the next one', async ({ mount, page }) => {
        await mount(<Asn1DialogWithStore dialogs={['certificate', 'request']} />);
        await show(page.getByTestId('certificate')).click();
        await pageDoes(page, 'fail');
        await show(page.getByTestId('request')).click();

        await pageDoes(page, 'unmount certificate');
        await pageDoes(page, 'answer');

        await expect(modal(page).getByText('request structure')).toBeVisible();
        await expectDispatched(
            page,
            'getCertificateAsn1 getCertificateAsn1Failure clearCertificateAsn1 getCertificateAsn1 getCertificateAsn1Success',
        );
    });
});
