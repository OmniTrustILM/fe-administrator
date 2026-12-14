import { vi } from 'vitest';

export const selectPropsMock = vi.fn();

export default function SelectMock(props: Readonly<{ id?: string }>) {
    selectPropsMock(props);
    return <div data-testid={props.id} />;
}
