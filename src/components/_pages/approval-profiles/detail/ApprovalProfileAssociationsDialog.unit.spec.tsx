import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';

import ApprovalProfileAssociationsDialog from './ApprovalProfileAssociationsDialog';
import { actions as approvalProfileActions } from 'ducks/approval-profiles';
import { Resource } from 'types/openapi';
import { setupReactActEnvironment } from '../../test-utils/reactActEnvironment';
import { useDispatchMock, useSelectorMock } from '../../test-utils/reactReduxMockModule';

setupReactActEnvironment();

const selectProps: Record<string, any> = {};

vi.mock('react-redux', async () => await import('../../test-utils/reactReduxMockModule'));

vi.mock('components/Dialog', () => ({
    default: ({ isOpen, body }: any) => (isOpen ? <div>{body}</div> : null),
}));

vi.mock('components/Select', () => ({
    default: (props: any) => {
        selectProps[props.id] = props;
        return <div data-testid={props.id} />;
    },
}));

vi.mock('components/Button', () => ({
    default: ({ children, ...props }: any) => <button {...props}>{children}</button>,
}));

describe('ApprovalProfileAssociationsDialog', () => {
    let container: HTMLDivElement;
    let root: Root;
    let dispatch: ReturnType<typeof vi.fn>;
    let onClose: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        dispatch = vi.fn();
        onClose = vi.fn();
        useDispatchMock.mockReturnValue(dispatch);
        for (const key of Object.keys(selectProps)) delete selectProps[key];

        const state = {
            raprofiles: {
                raProfiles: [
                    { uuid: 'ra-1', name: 'RA 1' },
                    { uuid: 'ra-2', name: 'RA 2' },
                ],
            },
            vaultProfiles: { vaultProfiles: [{ uuid: 'vp-1', name: 'Vault 1' }] },
            enums: { platformEnums: { Resource: { raProfiles: { label: 'RA Profile' }, vaultProfiles: { label: 'Vault Profile' } } } },
        } as any;
        useSelectorMock.mockImplementation((selector: any) => selector(state));
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const render = async () => {
        await act(async () => {
            root.render(
                <ApprovalProfileAssociationsDialog
                    isOpen
                    onClose={onClose}
                    approvalProfileUuid="ap-1"
                    associations={[{ resource: Resource.RaProfiles, objectUuid: 'ra-1', name: 'RA 1' }]}
                />,
            );
        });
    };

    const chooseResource = async (resource: Resource) => {
        await act(async () => {
            selectProps['association-resource-select'].onChange(resource);
        });
    };

    it('offers RA profile and Vault profile as resources', async () => {
        await render();
        expect(selectProps['association-resource-select'].options).toEqual([
            { value: Resource.RaProfiles, label: 'RA Profile' },
            { value: Resource.VaultProfiles, label: 'Vault Profile' },
        ]);
    });

    it('offers RA profiles not yet associated', async () => {
        await render();
        await chooseResource(Resource.RaProfiles);
        expect(selectProps['association-object-select'].options).toEqual([{ value: 'ra-2', label: 'RA 2' }]);
    });

    it('offers vault profiles after switching resource', async () => {
        await render();
        await chooseResource(Resource.RaProfiles);
        await chooseResource(Resource.VaultProfiles);
        expect(selectProps['association-object-select'].options).toEqual([{ value: 'vp-1', label: 'Vault 1' }]);
    });

    it('shows the required message after the resource select is left empty', async () => {
        await render();
        await act(async () => {
            selectProps['association-resource-select'].onBlur();
        });
        expect(container.textContent).toContain('Required Field');
    });

    it('shows the required message after the object select is left empty', async () => {
        await render();
        await chooseResource(Resource.RaProfiles);
        await act(async () => {
            selectProps['association-object-select'].onBlur();
        });
        expect(container.textContent).toContain('Required Field');
    });

    it('object select is searchable', async () => {
        await render();
        await chooseResource(Resource.RaProfiles);
        expect(selectProps['association-object-select'].isSearchable).toBe(true);
    });

    it('dispatches associate with name for selected object', async () => {
        await render();
        await chooseResource(Resource.RaProfiles);
        await act(async () => {
            selectProps['association-object-select'].onChange('ra-2');
        });
        await act(async () => {
            (container.querySelector('button[type="submit"]') as HTMLButtonElement).click();
        });
        expect(dispatch).toHaveBeenCalledWith(
            approvalProfileActions.associateApprovalProfileToResource({
                uuid: 'ap-1',
                resource: Resource.RaProfiles,
                associationObjectUuid: 'ra-2',
                associationObjectName: 'RA 2',
            }),
        );
        expect(onClose).toHaveBeenCalled();
    });
});
