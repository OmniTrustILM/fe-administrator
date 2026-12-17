import { test, expect } from '../../../../playwright/ct-test';
import FooterWithStore from '../Footer/FooterWithStore';
import HeaderWithStore from '../Header/HeaderWithStore';

test.describe('Christmas mode', () => {
    test('toggles only while the header logo has keyboard focus', async ({ mount, page }) => {
        await mount(
            <>
                <HeaderWithStore sidebarToggle={() => {}} />
                <input aria-label="Search" />
            </>,
        );

        const scene = page.getByTestId('christmas-scene');
        const snow = page.getByTestId('christmas-snow');
        await expect(scene).toHaveCount(0);
        await expect(snow).toHaveCount(0);

        const search = page.getByRole('textbox', { name: 'Search' });
        await search.pressSequentially('snow');
        await expect(search).toHaveValue('snow');
        await expect(scene).toHaveCount(0);

        const themeToggle = page.getByRole('button', { name: /Theme:/ });
        await themeToggle.focus();
        await page.keyboard.type('snow');
        await expect(scene).toHaveCount(0);

        const logo = page.getByTestId('header-logo-link');
        await logo.focus();
        await page.keyboard.type('sno');
        await themeToggle.focus();
        await logo.focus();
        await page.keyboard.press('w');
        await expect(scene).toHaveCount(0);

        await page.keyboard.type('sno');
        await expect(scene).toHaveCount(0);
        await page.keyboard.press('w');
        await expect(scene).toBeVisible();
        await expect(scene).toHaveAttribute('aria-hidden', 'true');
        await expect(snow).toHaveAttribute('aria-hidden', 'true');
        await expect(logo).toBeFocused();

        await page.keyboard.type('snow');
        await expect(scene).toHaveCount(0);
        await expect(snow).toHaveCount(0);
    });

    test('expires incomplete sequences and restarts on a new first letter', async ({ mount, page }) => {
        await page.clock.install();
        await mount(<HeaderWithStore sidebarToggle={() => {}} />);

        await page.getByTestId('header-logo-link').focus();
        await page.keyboard.type('sno');
        await page.clock.fastForward(2_100);
        await page.keyboard.press('w');
        await expect(page.getByTestId('christmas-scene')).toHaveCount(0);

        await page.keyboard.type('ssnow');
        await expect(page.getByTestId('christmas-scene')).toBeVisible();
    });

    test('uses the current header surface and keeps controls in place with reduced motion', async ({ mount, page }) => {
        await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.addStyleTag({ content: ':root.dark { --surface-header: rgb(77, 42, 91); }' });
        await mount(<HeaderWithStore sidebarToggle={() => {}} />);
        await page.evaluate(async () => {
            await document.fonts.ready;
        });

        const header = page.getByTestId('header');
        const logo = page.getByTestId('header-logo-link');
        const menu = page.getByTestId('header-sidebar-toggle');
        const logoBox = await logo.boundingBox();
        const menuBox = await menu.boundingBox();
        await expect(header).toHaveCSS('background-color', 'rgb(77, 42, 91)');

        await logo.focus();
        await page.keyboard.type('snow');
        const scene = page.getByTestId('christmas-scene');
        const snow = page.getByTestId('christmas-snow');
        await expect(scene).toBeVisible();
        await expect(scene.locator('.christmas-scene__flake').first()).toHaveCSS('animation-name', 'none');
        await expect(snow).toBeHidden();
        await expect(scene).toHaveCSS('pointer-events', 'none');
        await expect(header).toHaveCSS('background-color', 'rgb(77, 42, 91)');
        expect(await logo.boundingBox()).toEqual(logoBox);
        expect(await menu.boundingBox()).toEqual(menuBox);

        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
        await expect(header).toHaveCSS('background-color', 'rgb(0, 115, 207)');
        await expect(scene.locator('.christmas-scene__flake').first()).toHaveCSS('animation-name', 'christmas-snowfall');
        await expect(snow).toBeVisible();
        await expect(snow).toHaveCSS('top', '100px');
        await expect(snow).toHaveCSS('width', '390px');
        await expect(snow.locator('.christmas-snow__flake:visible')).toHaveCount(16);
    });

    test('decorates the chrome and cursors while keeping full-page snow clear of pointer interactions', async ({ mount, page }) => {
        let tableActions = 0;
        await page.setViewportSize({ width: 1200, height: 800 });
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await mount(
            <>
                <HeaderWithStore sidebarToggle={() => {}} />
                <main style={{ padding: 32 }}>
                    <p>Certificate inventory</p>
                    <input type="text" aria-label="Filter certificates" />
                    <button
                        type="button"
                        onClick={() => {
                            tableActions += 1;
                        }}
                    >
                        Table action
                    </button>
                    <button type="button" disabled>
                        Disabled action
                    </button>
                    <button type="button" className="cursor-default">
                        Legend entry
                    </button>
                </main>
            </>,
        );

        const legend = page.getByRole('button', { name: 'Legend entry' });
        const legendCursor = await legend.evaluate((element) => getComputedStyle(element).cursor);
        await page.getByTestId('header-logo-link').focus();
        await page.keyboard.type('snow');
        const snow = page.getByTestId('christmas-snow');
        const flakes = snow.locator('.christmas-snow__flake');
        await expect(snow).toBeVisible();
        await expect(snow).toHaveCSS('pointer-events', 'none');
        await expect(snow).toHaveCSS('top', '68px');
        await expect(snow).toHaveCSS('width', '1200px');
        await expect(snow).toHaveCSS('background-image', 'none');
        await expect(flakes).toHaveCount(32);
        await expect(flakes.first()).toHaveCSS('animation-name', 'christmas-page-snowfall');
        const trimHeight = await page.getByTestId('header').evaluate((header) => getComputedStyle(header, '::after').height);
        expect(trimHeight).toBe('2px');

        const tableAction = page.getByRole('button', { name: 'Table action' });
        await tableAction.click();
        await expect.poll(() => tableActions).toBe(1);
        await expect(tableAction).toHaveCSS('cursor', /^url\(.*\)\s+11\s+2,\s*pointer$/);
        const inventory = page.getByText('Certificate inventory');
        const workspace = page.getByRole('main');
        await expect(workspace).toHaveCSS('cursor', /^url\(.*\)\s+2\s+1,\s*auto$/);
        await expect(inventory).toHaveCSS('cursor', 'auto');
        await expect(page.getByRole('textbox', { name: 'Filter certificates' })).toHaveCSS('cursor', 'text');
        await expect(page.getByRole('button', { name: 'Disabled action' })).toHaveCSS('cursor', 'not-allowed');
        await expect(legend).toHaveCSS('cursor', legendCursor);

        await page.emulateMedia({ reducedMotion: 'reduce' });
        await expect(snow).toBeHidden();

        await page.getByTestId('header-logo-link').focus();
        await page.keyboard.type('snow');
        await expect(tableAction).toHaveCSS('cursor', 'pointer');
        await expect(workspace).toHaveCSS('cursor', 'auto');
    });
});

test.describe('Christmas mode on touch screens', () => {
    test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

    test('toggles on the third footer copyright tap', async ({ mount, page }) => {
        await mount(
            <>
                <HeaderWithStore sidebarToggle={() => {}} />
                <FooterWithStore />
            </>,
        );
        const copyright = page.getByText('Identity Lifecycle Management', { exact: false });
        const scene = page.getByTestId('christmas-scene');

        await copyright.tap();
        await copyright.tap();
        await expect(scene).toHaveCount(0);

        await copyright.tap();
        await expect(scene).toBeVisible();

        await copyright.tap();
        await copyright.tap();
        await copyright.tap();
        await expect(scene).toHaveCount(0);
    });
});
