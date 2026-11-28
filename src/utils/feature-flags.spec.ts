import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

/**
 * feature-flags reads `window.__ENV__` once at module-load time, so each test must reset the module registry
 * (via `vi.resetModules`) and re-import the module dynamically after setting up the desired environment.
 */

describe('feature-flags', () => {
    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    // -------------------------------------------------------------------------
    // isProxiesEnabled
    // -------------------------------------------------------------------------

    describe('isProxiesEnabled', () => {
        test('is true when ENABLE_PROXIES is explicitly true', async () => {
            vi.stubGlobal('__ENV__', { ENABLE_PROXIES: true });
            const { featureFlags } = await import('./feature-flags');
            expect(featureFlags.isProxiesEnabled).toBe(true);
        });

        test('is false when ENABLE_PROXIES is explicitly false', async () => {
            vi.stubGlobal('__ENV__', { ENABLE_PROXIES: false });
            const { featureFlags } = await import('./feature-flags');
            expect(featureFlags.isProxiesEnabled).toBe(false);
        });

        test('is false when ENABLE_PROXIES is absent (opt-in semantics)', async () => {
            vi.stubGlobal('__ENV__', {});
            const { featureFlags } = await import('./feature-flags');
            expect(featureFlags.isProxiesEnabled).toBe(false);
        });

        test('is false when __ENV__ is undefined entirely', async () => {
            vi.stubGlobal('__ENV__', undefined);
            const { featureFlags } = await import('./feature-flags');
            expect(featureFlags.isProxiesEnabled).toBe(false);
        });
    });

    test('exposes no trusted certificates flag, since the section is gated by permission', async () => {
        vi.stubGlobal('__ENV__', { ENABLE_PROXIES: true });
        const { featureFlags } = await import('./feature-flags');
        expect(Object.keys(featureFlags)).toEqual(['isProxiesEnabled']);
    });
});
