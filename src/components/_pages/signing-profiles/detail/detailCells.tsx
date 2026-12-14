/** A value the profile leaves unset, shown as a muted word. */
export const absent = (text: string) => (
    <span key="value" className="text-content-subtle text-sm">
        {text}
    </span>
);

/** One chip per value, named by `nameOf`, with the raw value as tooltip when the name differs. */
export const chips = (values: string[], nameOf: (value: string) => string = (value) => value) => (
    <div key="value" className="flex flex-wrap gap-1">
        {values.map((value) => (
            <span
                key={value}
                title={nameOf(value) === value ? undefined : value}
                className="inline-flex items-center rounded-full bg-surface-sunken px-2.5 py-0.5 text-xs font-medium text-content-muted"
            >
                {nameOf(value)}
            </span>
        ))}
    </div>
);
