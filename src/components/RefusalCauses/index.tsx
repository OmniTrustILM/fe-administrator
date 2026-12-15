import type { ListedCause } from 'utils/refusal';

/** Core's summary of a refusal, followed by each cause listed apart from the fields, under the label of the attribute it names. */
export default function RefusalCauses({ detail, causes }: Readonly<{ detail?: string; causes: ListedCause[] }>) {
    return (
        <>
            {detail && <p className="mt-1">{detail}</p>}
            {causes.length > 0 && (
                <ul className="mt-1 list-disc pl-5">
                    {causes.map(({ label, text }) => (
                        <li key={label ? `${label} — ${text}` : text}>
                            {label && `${label} — `}
                            {text}
                        </li>
                    ))}
                </ul>
            )}
        </>
    );
}
