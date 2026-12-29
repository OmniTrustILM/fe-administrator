import type { Page } from '@playwright/test';
import { expect, test } from '../../../../../playwright/ct-test';
import Asn1Tree from 'components/_pages/certificates/Asn1Dialog/Asn1Tree';
import type { Asn1NodeDto } from 'types/openapi';
import { createMockStore, withProviders } from 'utils/test-helpers';

const signature = '0a'.repeat(256);
const structure: Asn1NodeDto = {
    type: 'SEQUENCE',
    children: [
        {
            type: 'SET',
            children: [
                { type: 'OBJECT IDENTIFIER', value: '1.2.3.4', name: 'My Custom Attribute' },
                { type: 'UTF8String', value: 'example.com' },
            ],
        },
        { type: 'OCTET STRING', hex: '0403040107' },
        { type: 'BIT STRING', hex: signature },
    ],
};

const tree = (root = structure) => withProviders(<Asn1Tree root={root} />, { store: createMockStore() });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.describe('Asn1Tree', () => {
    test('shows the elements with their types, names and values', async ({ mount, page }) => {
        await mount(tree());

        await expect(page.getByRole('listitem').filter({ hasText: /^OBJECT IDENTIFIER/ })).toHaveText(
            'OBJECT IDENTIFIER My Custom Attribute 1.2.3.4',
        );
        await expect(page.getByText('example.com')).toBeVisible();
        await expect(page.getByText('0403040107')).toBeVisible();
    });

    test('folds long content and shows it on request', async ({ mount, page }) => {
        await mount(tree());
        const bytes = page.getByText(signature);
        await expect(bytes).toBeHidden();

        await page.getByText('256 bytes').click();

        await expect(bytes).toBeVisible();
    });

    test('shows the bytes of a short element with a value on request', async ({ mount, page }) => {
        await mount(tree({ type: 'BIT STRING', value: '101', hex: 'a0' }));
        const bytes = page.getByText('a0', { exact: true });
        await expect(bytes).toBeHidden();

        await page.getByText('101').click();

        await expect(bytes).toBeVisible();
    });

    test('keeps the raw bytes of a decoded structure folded until they are opened', async ({ mount, page }) => {
        await mount(
            tree({
                type: 'BIT STRING',
                hex: '30030101ff',
                children: [{ type: 'SEQUENCE', children: [{ type: 'BOOLEAN', value: 'TRUE' }] }],
            }),
        );
        const bytes = page.getByText('30030101ff');
        await expect(page.getByText('TRUE')).toBeVisible();
        await expect(bytes).toBeHidden();
        await button(page, 'Expand all').click();
        await expect(bytes).toBeHidden();

        await page.getByText('Raw bytes').click();

        await expect(bytes).toBeVisible();
    });

    test('offers no raw bytes for elements that have none or show them already', async ({ mount, page }) => {
        await mount(tree());

        await expect(page.getByText('Raw bytes')).toHaveCount(0);
    });

    test('opens and closes a part with the keyboard', async ({ mount, page }) => {
        await mount(tree());
        const set = page.locator('summary').filter({ hasText: 'SET' });

        await set.focus();
        await page.keyboard.press('Enter');
        await expect(page.getByText('example.com')).toBeHidden();
        await page.keyboard.press('Enter');

        await expect(page.getByText('example.com')).toBeVisible();
    });

    test('expands and collapses everything, also after single parts were changed', async ({ mount, page }) => {
        await mount(tree());

        await button(page, 'Expand all').click();
        await expect(page.getByText(signature)).toBeVisible();
        await button(page, 'Collapse all').click();
        await expect(page.locator('details[open]')).toHaveCount(0);
        await page.locator('summary').first().click();
        await button(page, 'Collapse all').click();

        await expect(page.locator('details[open]')).toHaveCount(0);
    });

    test('copies the whole structure, also what is folded', async ({ mount, page }) => {
        await page.evaluate(() => {
            navigator.clipboard.writeText = (text: string) => {
                document.body.dataset.copied = text;
                return Promise.resolve();
            };
        });
        await mount(tree());

        await button(page, 'Copy').click();

        await expect(page.locator('body')).toHaveAttribute(
            'data-copied',
            /^SEQUENCE\n {2}SET\n {4}OBJECT IDENTIFIER 1\.2\.3\.4 \(My Custom Attribute\)/,
        );
        await expect(page.locator('body')).toHaveAttribute('data-copied', new RegExp(`BIT STRING ${signature}$`));
    });

    test('scrolls instead of squeezing the text of an extremely deep element', async ({ mount, page }) => {
        let deep: Asn1NodeDto = { type: 'UTF8String', value: 'deepest value' };
        for (let level = 0; level < 40; level++) deep = { type: 'SEQUENCE', children: [deep] };
        await page.setViewportSize({ width: 320, height: 800 });
        await mount(tree(deep));

        const label = page.locator('li > div').filter({ hasText: 'deepest value' });
        await label.scrollIntoViewIfNeeded();

        expect((await label.boundingBox())?.width).toBeGreaterThanOrEqual(96);
        await expect(label).toBeInViewport();
    });

    for (const { layout, width, fontSize } of [
        { layout: 'a wide window', width: 1280, fontSize: '100%' },
        { layout: 'a phone', width: 320, fontSize: '100%' },
        { layout: 'a phone with a doubled font size', width: 320, fontSize: '200%' },
    ]) {
        test(`keeps deep and long content inside ${layout}`, async ({ mount, page }) => {
            let deep: Asn1NodeDto = { type: 'UTF8String', value: 'x'.repeat(300) };
            for (let level = 0; level < 10; level++)
                deep = { type: 'OCTET STRING', hex: signature, children: [deep, { type: 'BIT STRING', hex: signature }] };
            await page.setViewportSize({ width, height: 800 });
            await page.evaluate((size) => {
                document.documentElement.style.fontSize = size;
            }, fontSize);
            await mount(tree(deep));
            await button(page, 'Expand all').click();
            await page.getByText('Raw bytes').last().click();

            const overflow = await page.getByTestId('asn1-tree').evaluate((list) => {
                const right = list.getBoundingClientRect().right;
                const outside = Array.from(list.querySelectorAll('li, span, div')).filter(
                    (element) => element.getBoundingClientRect().right > right + 1,
                );
                return { scrolls: list.scrollWidth > list.clientWidth, outside: outside.length };
            });

            expect(overflow).toEqual({ scrolls: false, outside: 0 });
        });
    }
});
