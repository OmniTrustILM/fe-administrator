import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';

import ApprovalProfileAssociations from './ApprovalProfileAssociations';
import { actions as approvalProfileActions } from 'ducks/approval-profiles';
import { actions as raProfileActions } from 'ducks/ra-profiles';
import { actions as vaultProfileActions } from 'ducks/vault-profiles';
import { Resource } from 'types/openapi';
import { LockWidgetNameEnum } from 'types/user-interface';
import { setupReactActEnvironment } from '../../test-utils/reactActEnvironment';
import { useDispatchMock, useSelectorMock } from '../../test-utils/reactReduxMockModule';

setupReactActEnvironment();

const widgetProps = vi.fn();
const buttonProps = vi.fn();

vi.mock('react-redux', async () => await import('../../test-utils/reactReduxMockModule'));

vi.mock('react-router', () => ({
    Link: ({ to, children }: any) => <a href={to}>{children}</a>,
}));

vi.mock('components/Widget', () => ({
    default: (props: any) => {
        widgetProps(props);
        return <div>{props.children}</div>;
    },
}));

vi.mock('components/Button', () => ({
    default: (props: any) => {
        buttonProps(props);
        return <button type="button" data-testid={props['data-testid']} onClick={props.onClick} />;
    },
}));

vi.mock('components/Dialog', () => ({
    default: ({ isOpen, caption, body, buttons }: any) =>
        isOpen ? (
            <div data-testid="confirm-dialog">
                <span>{caption}</span>
                {body}
                {buttons.map((button: any) => (
                    <button key={button.body} type="button" data-testid={`dialog-${button.body}`} onClick={button.onClick} />
                ))}
            </div>
        ) : null,
}));

vi.mock('components/CustomTable', () => ({
    default: ({ data }: any) => (
        <table>
            <tbody>
                {data.map((row: any) => (
                    <tr key={row.id} data-testid="association-row">
                        {row.columns.map((column: any, index: number) => (
                            <td key={index}>{column}</td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    ),
}));

vi.mock('./ApprovalProfileAssociationsDialog', () => ({ default: () => null }));

const requires = { available: false, hidden: false, loading: false } as any;

describe('ApprovalProfileAssociations', () => {
    let container: HTMLDivElement;
    let root: Root;
    let dispatch: ReturnType<typeof vi.fn>;
    let state: any;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        dispatch = vi.fn();
        useDispatchMock.mockReturnValue(dispatch);
        widgetProps.mockClear();
        buttonProps.mockClear();

        state = {
            auth: {
                profile: {
                    permissions: {
                        allowedListings: [Resource.RaProfiles, Resource.VaultProfiles],
                        allowedActions: [],
                    },
                },
            },
            approvalProfiles: {
                approvalProfileAssociations: [
                    { resource: Resource.RaProfiles, objectUuid: 'ra-1', name: 'RA 1' },
                    { resource: Resource.VaultProfiles, objectUuid: 'vp-gone', name: 'Gone Vault' },
                ],
                isFetchingAssociations: false,
            },
            raprofiles: { raProfiles: [{ uuid: 'ra-1', name: 'RA 1', authorityInstanceUuid: 'auth-1' }] },
            vaultProfiles: { vaultProfiles: [] },
            enums: { platformEnums: { Resource: { raProfiles: { label: 'RA Profile' }, vaultProfiles: { label: 'Vault Profile' } } } },
        };
        useSelectorMock.mockImplementation((selector: any) => selector(state));
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const render = async () => {
        await act(async () => {
            root.render(<ApprovalProfileAssociations approvalProfileUuid="ap-1" requires={requires} />);
        });
    };

    it('fetches associations and profile lists on mount', async () => {
        await render();
        expect(dispatch).toHaveBeenCalledWith(approvalProfileActions.getApprovalProfileAssociations({ uuid: 'ap-1' }));
        expect(dispatch).toHaveBeenCalledWith(raProfileActions.listRaProfiles());
        expect(dispatch).toHaveBeenCalledWith(vaultProfileActions.listVaultProfiles({ pageNumber: 1, itemsPerPage: 1000, filters: [] }));
    });

    it('forgets the shown associations on unmount', async () => {
        await render();
        act(() => root.unmount());
        expect(dispatch).toHaveBeenCalledWith(approvalProfileActions.clearApprovalProfileAssociations());
        root = createRoot(container);
    });

    it('does not list profiles the user may not list', async () => {
        state.auth.profile.permissions.allowedListings = [Resource.RaProfiles];
        await render();
        expect(dispatch).toHaveBeenCalledWith(raProfileActions.listRaProfiles());
        expect(dispatch).not.toHaveBeenCalledWith(
            vaultProfileActions.listVaultProfiles({ pageNumber: 1, itemsPerPage: 1000, filters: [] }),
        );
    });

    it('renders a row per association with resource label', async () => {
        await render();
        const rows = container.querySelectorAll('[data-testid="association-row"]');
        expect(rows).toHaveLength(2);
        expect(rows[0].textContent).toContain('RA Profile');
        expect(rows[1].textContent).toContain('Vault Profile');
    });

    it('links RA profile name to its detail page', async () => {
        await render();
        const link = container.querySelector('a');
        expect(link?.getAttribute('href')).toBe('/raprofiles/detail/auth-1/ra-1');
        expect(link?.textContent).toBe('RA 1');
    });

    it('links a loaded RA profile without authority through the unknown segment', async () => {
        state.raprofiles.raProfiles = [{ uuid: 'ra-1', name: 'RA 1' }];
        await render();
        expect(container.querySelector('a')?.getAttribute('href')).toBe('/raprofiles/detail/unknown/ra-1');
    });

    it('renders name without link when object is not loaded', async () => {
        await render();
        const rows = container.querySelectorAll('[data-testid="association-row"]');
        expect(rows[1].querySelector('a')).toBeNull();
        expect(rows[1].textContent).toContain('Gone Vault');
    });

    const click = async (selector: string) => {
        await act(async () => {
            (container.querySelector(selector) as HTMLButtonElement).click();
        });
    };

    const dissociateRa1 = approvalProfileActions.dissociateApprovalProfileFromResource({
        uuid: 'ap-1',
        resource: Resource.RaProfiles,
        associationObjectUuid: 'ra-1',
    });

    it('asks for confirmation before removing', async () => {
        await render();
        await click('[data-testid="remove-association-button"]');
        expect(dispatch).not.toHaveBeenCalledWith(dissociateRa1);
        expect(container.querySelector('[data-testid="confirm-dialog"]')?.textContent).toContain('RA 1');
    });

    it('dispatches dissociate when removal is confirmed', async () => {
        await render();
        await click('[data-testid="remove-association-button"]');
        await click('[data-testid="dialog-Remove"]');
        expect(dispatch).toHaveBeenCalledWith(dissociateRa1);
        expect(container.querySelector('[data-testid="confirm-dialog"]')).toBeNull();
    });

    it('keeps the association when removal is cancelled', async () => {
        await render();
        await click('[data-testid="remove-association-button"]');
        await click('[data-testid="dialog-Cancel"]');
        expect(dispatch).not.toHaveBeenCalledWith(dissociateRa1);
        expect(container.querySelector('[data-testid="confirm-dialog"]')).toBeNull();
    });

    it('renders the remove action as a danger button', async () => {
        await render();
        const removeButtons = buttonProps.mock.calls
            .map((call) => call[0])
            .filter((props) => props['data-testid'] === 'remove-association-button');
        expect(removeButtons.length).toBeGreaterThan(0);
        expect(removeButtons.every((props) => props.color === 'danger' && props.variant === 'transparent')).toBe(true);
    });

    it('keeps refresh available while the associations widget is locked', async () => {
        await render();
        const props = widgetProps.mock.calls.at(-1)![0];
        expect(props.widgetLockName).toBe(LockWidgetNameEnum.ApprovalProfileAssociations);
        expect(props.refreshThroughLock).toBe(true);
    });

    it('passes update availability to buttons', async () => {
        await render();
        const widgetButtons = widgetProps.mock.calls.at(-1)![0].widgetButtons;
        expect(widgetButtons.every((button: any) => button.requires === requires)).toBe(true);
        const rowButtons = buttonProps.mock.calls.map((call) => call[0]);
        expect(rowButtons.length).toBeGreaterThan(0);
        expect(rowButtons.every((props: any) => props.requires === requires)).toBe(true);
    });
});
