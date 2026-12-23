// Mock localStorage and __ENV__ before any other imports
if (typeof window !== 'undefined') {
    if (!window.localStorage) {
        const localStorageMock = {
            getItem: (key: string) => {
                if (key === 'theme') return 'light';
                return null;
            },
            setItem: () => {},
            removeItem: () => {},
            clear: () => {},
        };
        Object.defineProperty(window, 'localStorage', {
            value: localStorageMock,
            writable: true,
        });
    }

    // Set up __ENV__ for API URL configuration
    if (!(window as any).__ENV__) {
        (window as any).__ENV__ = {
            BASE_URL: '/administrator',
            API_URL: '/api',
            LOGIN_URL: '/login',
            LOGOUT_URL: '/logout',
            ENABLE_PROXIES: true,
        };
    }
}

import 'reactflow/dist/style.css';
import '../src/tailwindcss.css';

import { afterMount, beforeMount } from '@playwright/experimental-ct-react/hooks';
import { type ReactNode, useEffect } from 'react';

let firstCommit: Promise<void>;

function CommitSignal({ onCommit, children }: Readonly<{ onCommit: () => void; children: ReactNode }>) {
    useEffect(onCommit, [onCommit]);
    return children;
}

// `mount()` returns once React has scheduled the render, so a test reading the page straight away can see it still empty.
// A parent's effect runs after its children's, so waiting for this one covers the first commit and the mount effects,
// but not a later render those effects cause.
beforeMount(async ({ App }) => {
    let onCommit = () => {};
    firstCommit = new Promise((resolve) => {
        onCommit = resolve;
    });
    // A component that throws while rendering never commits; the test then has to see the error rather than hang.
    window.addEventListener('error', onCommit, { once: true });
    return (
        <CommitSignal onCommit={onCommit}>
            <App />
        </CommitSignal>
    );
});

afterMount(() => firstCommit);
