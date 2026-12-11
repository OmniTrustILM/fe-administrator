import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KeyAlgorithm, KeyFormat, KeyType, Resource } from 'types/openapi';
import { setupReactActEnvironment } from '../../test-utils/reactActEnvironment';
import { KEY_HEADERS, PublicKeyDetails, discoveredKey, keyCells, publicKeyCell } from './discoveryKeyColumns';

setupReactActEnvironment();

vi.mock('components/Button', () => ({
    // Mirrors the real Button: `title` feeds its tooltip and never reaches the element, so only aria-label names it.
    default: ({ children, onClick, 'aria-label': ariaLabel, 'data-testid': testId }: any) => (
        <button type="button" onClick={onClick} aria-label={ariaLabel} data-testid={testId}>
            {children}
        </button>
    ),
}));

const enums = {
    type: { [KeyType.Public]: { code: KeyType.Public, label: 'Public key' } },
    algorithm: { [KeyAlgorithm.Rsa]: { code: KeyAlgorithm.Rsa, label: 'RSA' } },
    format: { [KeyFormat.SubjectPublicKeyInfo]: { code: KeyFormat.SubjectPublicKeyInfo, label: 'SPKI' } },
} as any;

const PUBLIC_KEY = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA';

const keyItem = (over: Record<string, unknown> = {}) => ({
    uuid: 'item-1',
    payload: {
        resource: Resource.Keys,
        type: KeyType.Public,
        algorithm: KeyAlgorithm.Rsa,
        length: 2048,
        fingerprint: 'e3b0c44298fc1c14',
        publicKeyFormat: KeyFormat.SubjectPublicKeyInfo,
        publicKey: PUBLIC_KEY,
        ...over,
    },
});

describe('discoveredKey', () => {
    it('recognizes a key payload by the resource that discriminates it', () => {
        expect(discoveredKey(keyItem())?.algorithm).toBe(KeyAlgorithm.Rsa);
    });

    it('has nothing for a certificate payload or for an item whose payload could not be decoded', () => {
        expect(discoveredKey({ payload: { resource: Resource.Certificates, certificateData: 'MII' } as any })).toBeUndefined();
        expect(discoveredKey({ payload: undefined })).toBeUndefined();
    });
});

describe('keyCells', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        container.remove();
    });

    const render = async (item: any) => {
        const cells = keyCells(item, enums);
        expect(cells).toHaveLength(KEY_HEADERS.length);
        await act(async () => root.render(<div>{cells}</div>));
    };

    it('labels the key from what the provider reported and names its type and format the way the platform does', async () => {
        await render(keyItem());

        expect(container.querySelector('[data-testid="key-type"]')?.textContent).toBe('Public key');
        expect(container.querySelector('[data-testid="key-type"] [data-testid="badge"]')).not.toBeNull();
        expect(container.querySelector('[data-testid="key-algorithm"]')?.textContent).toBe('RSA 2048');
        expect(container.querySelector('[data-testid="key-format"]')?.textContent).toBe('SPKI');
        expect(container.querySelector('[data-testid="key-fingerprint"]')?.textContent).toBe('e3b0c44298fc1c14');
    });

    it.each([
        ['an RSA key by its size', { algorithm: KeyAlgorithm.Rsa, length: 3072 }, 'RSA 3072'],
        ['an ECDSA key by its curve', { algorithm: KeyAlgorithm.Ecdsa, parameterSet: 'P-256', length: 256 }, 'ECDSA P-256'],
        [
            'a post-quantum key by its parameter set',
            { algorithm: KeyAlgorithm.MlDsa, parameterSet: 'ML-DSA-44', length: 10496 },
            'ML-DSA-44',
        ],
        ['an unsized key by its algorithm alone', { algorithm: KeyAlgorithm.MlKem }, 'ML-KEM'],
    ])('labels %s from the platform description in place of what the provider reported', async (_case, keyDescription, algorithm) => {
        await render({ ...keyItem({ algorithm: KeyAlgorithm.Unknown, length: 2048 }), keyDescription });

        expect(container.querySelector('[data-testid="key-algorithm"]')?.textContent).toBe(algorithm);
    });

    it('labels a key the provider reported unsized by its algorithm alone', async () => {
        await render(keyItem({ type: KeyType.Private, length: undefined, publicKey: undefined, publicKeyFormat: undefined }));

        expect(container.querySelector('[data-testid="key-algorithm"]')?.textContent).toBe('RSA');
    });

    it('leaves the public key cells empty for a key whose material is never reported', async () => {
        // A PRIVATE_KEY, SECRET_KEY or SPLIT_KEY report omits both by contract: empty here is the contract holding.
        await render(keyItem({ type: KeyType.Private, publicKey: undefined, publicKeyFormat: undefined }));

        expect(container.querySelector('[data-testid="key-type"]')?.textContent).toBe(KeyType.Private);
        expect(container.querySelector('[data-testid="key-format"]')?.textContent).toBe('');
    });

    it('still fills the row for an item whose payload could not be decoded', async () => {
        await render({ uuid: 'item-1', payload: undefined });

        // Each cell has to be there and be empty: a missing one would read as empty too, and the row would lose a column.
        for (const testId of ['key-type', 'key-algorithm', 'key-format', 'key-fingerprint']) {
            const cell = container.querySelector(`[data-testid="${testId}"]`);
            expect(cell, testId).not.toBeNull();
            expect(cell?.textContent, testId).toBe('');
        }
    });
});

describe('publicKeyCell', () => {
    let container: HTMLDivElement;
    let root: Root;
    const show = vi.fn();

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        show.mockReset();
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        container.remove();
    });

    it('offers the key for reading rather than showing a fragment of it in a column', async () => {
        await act(async () => root.render(<div>{publicKeyCell(keyItem() as any, show)}</div>));

        const eye = container.querySelector<HTMLButtonElement>('[data-testid="show-public-key-item-1"]');
        expect(eye?.getAttribute('aria-label')).toBe('Show public key');
        await act(async () => eye?.click());

        expect(show).toHaveBeenCalledWith(expect.objectContaining({ publicKey: PUBLIC_KEY }));
    });

    it('has no action for a key whose material is never reported', async () => {
        const noMaterial = keyItem({ type: KeyType.Private, publicKey: undefined, publicKeyFormat: undefined });
        await act(async () => root.render(<div>{publicKeyCell(noMaterial as any, show)}</div>));

        expect(container.querySelector('[data-testid="show-public-key-item-1"]')).toBeNull();
    });
});

describe('PublicKeyDetails', () => {
    let container: HTMLDivElement;
    let root: Root;
    const copy = vi.fn();

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        copy.mockReset();
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        container.remove();
    });

    it('shows the whole key with the format it is encoded in, and copies it unabridged', async () => {
        await act(async () => root.render(<PublicKeyDetails discoveredKey={keyItem().payload as any} enums={enums} onCopy={copy} />));

        expect(container.querySelector('[data-testid="public-key-format"]')?.textContent).toBe('SPKI');
        expect(container.querySelector('[data-testid="public-key-value"]')?.textContent).toBe(PUBLIC_KEY);

        const copyButton = container.querySelector<HTMLButtonElement>('[data-testid="copy-public-key"]');
        expect(copyButton?.getAttribute('aria-label')).toBe('Copy public key');
        await act(async () => copyButton?.click());
        expect(copy).toHaveBeenCalledWith(PUBLIC_KEY, copyButton);
    });
});
