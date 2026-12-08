import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { actions as approvalProfileActions } from 'ducks/approval-profiles';

import { setupReactActEnvironment } from './reactActEnvironment';
import { useDispatchMock, useSelectorMock } from './reactReduxMockModule';
import { selectPropsMock } from './selectMockModule';

export const elevenApprovalProfiles = Array.from({ length: 11 }, (_, i) => ({ uuid: `ap-${i + 1}`, name: `Approval ${i + 1}` }));

/**
 * Cases shared by the Associate Approval Profile dialogs. The dialog must be rendered with `ap-1` already
 * associated; the spec mocks `react-redux` with reactReduxMockModule and `components/Select` with selectMockModule.
 */
export function describeApprovalProfilePicker(name: string, state: object, renderDialog: () => ReactElement) {
    describe(name, () => {
        let container: HTMLDivElement;
        let root: Root;
        let dispatch: ReturnType<typeof vi.fn>;

        beforeEach(() => {
            setupReactActEnvironment();
            container = document.createElement('div');
            document.body.appendChild(container);
            root = createRoot(container);
            dispatch = vi.fn();
            useDispatchMock.mockReturnValue(dispatch);
            useSelectorMock.mockImplementation((selector: (value: unknown) => unknown) => selector(state));
            selectPropsMock.mockClear();
        });

        afterEach(() => {
            act(() => root.unmount());
            container.remove();
        });

        const render = async () => {
            await act(async () => {
                root.render(renderDialog());
            });
            return selectPropsMock.mock.calls.at(-1)![0];
        };

        it('requests all approval profiles when visible', async () => {
            await render();
            expect(dispatch).toHaveBeenCalledWith(approvalProfileActions.listApprovalProfiles({ itemsPerPage: 1000, pageNumber: 1 }));
        });

        it('offers the eleventh approval profile', async () => {
            const { options } = await render();
            expect(options).toHaveLength(10);
            expect(options).toContainEqual({ value: 'ap-11', label: 'Approval 11' });
        });

        it('renders a searchable select', async () => {
            const { isSearchable } = await render();
            expect(isSearchable).toBe(true);
        });
    });
}
