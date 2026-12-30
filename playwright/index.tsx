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
import { Component, type ReactNode, useEffect } from 'react';

let firstCommit: Promise<void>;

function CommitSignal({ onCommit, children }: Readonly<{ onCommit: () => void; children: ReactNode }>) {
    // React hands an error thrown by a mount effect to the boundary only after this effect has run, in the same task.
    useEffect(() => queueMicrotask(onCommit), [onCommit]);
    return children;
}

class MountErrorBoundary extends Component<Readonly<{ onError: (error: Error) => void; children: ReactNode }>> {
    componentDidCatch(error: Error) {
        this.props.onError(error);
        // Rethrown so that an error after the first commit still reaches the page as uncaught.
        throw error;
    }

    render() {
        return this.props.children;
    }
}

// `mount()` returns once React has scheduled the render, so a test reading the page straight away can see it still empty.
// A parent's effect runs after its children's, so waiting for this one covers the first commit and the mount effects,
// but not a later render those effects cause. A component that throws before then makes `mount()` reject with its error.
beforeMount(async ({ App }) => {
    let onCommit = () => {};
    let onError: (error: Error) => void = () => {};
    firstCommit = new Promise((resolve, reject) => {
        onCommit = resolve;
        onError = reject;
    });
    return (
        <MountErrorBoundary onError={onError}>
            <CommitSignal onCommit={onCommit}>
                <App />
            </CommitSignal>
        </MountErrorBoundary>
    );
});

afterMount(() => firstCommit);
