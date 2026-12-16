import cn from 'classnames';
import { useEffect, useRef } from 'react';
import Label from 'components/Label';

type Props = {
    checked: boolean;
    onChange: (checked: boolean) => void;
    placeholder?: string;
    id?: string;
    label?: string;
    disabled?: boolean;
    dataTestId?: string;
    /** Id of an element describing the checkbox, such as why it is disabled — announced by screen readers. */
    ariaDescribedBy?: string;
    /** Shows the mixed state, for a checkbox that stands for several values that differ. */
    indeterminate?: boolean;
};

/** The input's own look, for a caller that needs the checkbox without this component's label. */
export const CHECKBOX_INPUT_CLASS =
    'border-outline rounded-sm not-checked:not-indeterminate:bg-surface-raised text-brand-solid focus:ring-brand';

function Checkbox({ checked, onChange, id, label, disabled = false, dataTestId, ariaDescribedBy, indeterminate = false }: Readonly<Props>) {
    const inputRef = useRef<HTMLInputElement>(null);

    // The mixed state is a property of the element, not an attribute React can render.
    useEffect(() => {
        if (inputRef.current) inputRef.current.indeterminate = indeterminate;
    }, [indeterminate]);

    return (
        <div className="flex items-center h-5" data-testid={dataTestId ? `${dataTestId}-wrapper` : undefined}>
            <input
                ref={inputRef}
                id={id}
                type="checkbox"
                checked={checked}
                onChange={(e) => onChange(e.target.checked)}
                data-testid={dataTestId ?? 'checkbox'}
                className={CHECKBOX_INPUT_CLASS}
                disabled={disabled}
                aria-describedby={ariaDescribedBy}
            />
            <Label htmlFor={id} className={cn('ml-2 !mb-0', { 'sr-only': !label, 'cursor-pointer': !disabled, 'opacity-60': disabled })}>
                {label || 'Checkbox'}
            </Label>
        </div>
    );
}

export default Checkbox;
