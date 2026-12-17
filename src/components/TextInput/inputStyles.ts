const inputShapeClassName =
    'text-content py-2.5 sm:py-3 px-4 block w-full rounded-lg text-sm disabled:opacity-50 disabled:pointer-events-none bg-surface-raised placeholder-content-hint';

const validInputToneClassName = 'border-outline focus:border-brand focus:ring-brand';

const invalidInputToneClassName = 'border-danger focus:border-danger focus:ring-danger';

/**
 * Classes for a text-style input (TextInput, DatePicker, etc.), with the border and ring of a valid or an invalid one. An input carries
 * one tone only: of two colour utilities on one element, the stylesheet order, not the class order, decides which one shows.
 */
export function inputClassNameFor(invalid: boolean): string {
    return `${inputShapeClassName} ${invalid ? invalidInputToneClassName : validInputToneClassName}`;
}

export const inputBaseClassName = inputClassNameFor(false);
