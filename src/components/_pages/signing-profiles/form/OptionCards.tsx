import type { ReactElement } from 'react';

interface Option<T extends string> {
    value: T;
    label: string;
    /** Disables the option and shows this reason on its card. */
    unavailableReason?: string;
}

interface Props<T extends string> {
    name: string;
    label: string;
    options: readonly Option<T>[];
    selected: T;
    onSelect: (value: T) => void;
}

function cardClassName(isSelected: boolean, isUnavailable: boolean): string {
    if (isUnavailable) return 'cursor-not-allowed border-outline bg-surface-raised text-content-subtle';
    if (isSelected) return 'cursor-pointer border-brand bg-brand-subtle text-content';
    return 'cursor-pointer border-outline bg-surface-raised text-content hover:border-brand';
}

/** Required single-choice group whose options render as selectable cards. */
export default function OptionCards<T extends string>({ name, label, options, selected, onSelect }: Readonly<Props<T>>): ReactElement {
    return (
        <div>
            <p className="block text-sm font-medium text-content-muted mb-2">
                {label} <span className="text-danger">*</span>
            </p>
            <div className="space-y-2">
                {options.map((option) => {
                    const isSelected = option.value === selected;
                    const isUnavailable = option.unavailableReason !== undefined;
                    return (
                        <label
                            key={option.value}
                            className={`flex items-center gap-x-3 p-3 border rounded-lg ${cardClassName(isSelected, isUnavailable)}`}
                        >
                            <input
                                type="radio"
                                name={name}
                                value={option.value}
                                checked={isSelected}
                                disabled={isUnavailable}
                                className="not-checked:bg-surface-raised accent-brand-solid"
                                onChange={() => onSelect(option.value)}
                            />
                            <span className="text-sm font-medium">{option.label}</span>
                            {isUnavailable && <span className="text-xs">{option.unavailableReason}</span>}
                        </label>
                    );
                })}
            </div>
        </div>
    );
}
