import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, vi } from 'vitest';

import { actions as approvalProfileActions } from 'ducks/approval-profiles';

import { setupReactActEnvironment } from './reactActEnvironment';
import { useDispatchMock, useSelectorMock } from './reactReduxMockModule';
import { selectPropsMock } from './selectMockModule';

export const elevenApprovalProfiles = Array.from({ length: 11 }, (_, i) => ({ uuid: `ap-${i + 1}`, name: `Approval ${i + 1}` }));

/**
 * Checks shared by the Associate Approval Profile dialogs. Call it inside the spec's `describe`; the dialog must be
 * rendered with `ap-1` already associated, and the spec mocks `react-redux` with reactReduxMockModule and
 * `components/Select` with selectMockModule.
 */
export function setupApprovalProfilePicker(state: object, renderDialog: () => ReactElement) {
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
        await act(() => root.render(renderDialog()));
        return selectPropsMock.mock.calls.at(-1)![0];
    };

    return {
        expectsAllApprovalProfilesRequested: async () => {
            await render();
            expect(dispatch).toHaveBeenCalledWith(approvalProfileActions.listApprovalProfiles({ itemsPerPage: 1000, pageNumber: 1 }));
        },
        expectsEleventhApprovalProfileOffered: async () => {
            const { options } = await render();
            expect(options).toHaveLength(10);
            expect(options).toContainEqual({ value: 'ap-11', label: 'Approval 11' });
        },
        expectsSearchableSelect: async () => {
            const { isSearchable } = await render();
            expect(isSearchable).toBe(true);
        },
    };
}
