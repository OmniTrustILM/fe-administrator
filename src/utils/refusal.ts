/** One problem behind a refusal: the refused attribute or field path in `name`, or the request as a whole without it. */
export interface RefusalCause {
    name?: string;
    reason: string;
    /** The `allowedSigningRequestAttributes` entry, a group code or an attribute name, that would let a request fill a missing value. */
    fillableBy?: string;
}

/** Core's refusal of a request, read from a problem document or from an older body of messages. */
export interface Refusal {
    detail?: string;
    itemIdentifier?: string;
    causes: RefusalCause[];
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const textOf = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value : undefined);

function causeOf(value: unknown): RefusalCause | undefined {
    if (!isRecord(value)) return undefined;
    const reason = textOf(value.reason);
    if (reason === undefined) return undefined;
    const name = textOf(value.name);
    const fillableBy = textOf(value.fillableBy);
    return { ...(name && { name }), reason, ...(fillableBy && { fillableBy }) };
}

const isProblemDocument = (body: Record<string, unknown>) => 'detail' in body || 'causes' in body;

/**
 * The refusal an error body gives: a problem document, a list of messages, or an object's message when no problem member says anything.
 * Members the problem document gains in later versions are ignored, and so is a cause without a reason.
 */
export function refusalOf(body: unknown): Refusal | undefined {
    if (Array.isArray(body)) {
        const causes = body.flatMap((message) => {
            const reason = textOf(message);
            return reason ? [{ reason }] : [];
        });
        return causes.length > 0 ? { causes } : undefined;
    }
    if (!isRecord(body)) return undefined;
    return (isProblemDocument(body) ? problemRefusalOf(body) : undefined) ?? messageRefusalOf(body);
}

function problemRefusalOf(body: Record<string, unknown>): Refusal | undefined {
    const detail = textOf(body.detail);
    const itemIdentifier = textOf(body.itemIdentifier);
    const causes = Array.isArray(body.causes) ? body.causes.map(causeOf).filter((cause) => cause !== undefined) : [];
    if (detail === undefined && causes.length === 0) return undefined;
    const ownCauses = causes.filter((cause) => !repeatsTheDetail(cause, detail, itemIdentifier));
    return { ...(detail && { detail }), ...(itemIdentifier && { itemIdentifier }), causes: ownCauses };
}

/** Core gives a refusal without causes its detail as the only cause, which would show the same sentence twice. */
function repeatsTheDetail(cause: RefusalCause, detail: string | undefined, itemIdentifier: string | undefined): boolean {
    if (cause.name !== undefined || detail === undefined) return false;
    return cause.reason === detail || (itemIdentifier !== undefined && `Item '${itemIdentifier}': ${cause.reason}` === detail);
}

function messageRefusalOf(body: Record<string, unknown>): Refusal | undefined {
    const message = textOf(body.message);
    return message ? { causes: [{ reason: message }] } : undefined;
}

/** The first text followed by the second as a sentence of its own. */
export function joinSentences(first: string, second: string | undefined): string {
    if (!second) return first;
    return /[.!?]$/.test(first) ? `${first} ${second}` : `${first}. ${second}`;
}

/** A cause shown in a list, under the label of the attribute it names. */
export interface ListedCause {
    label?: string;
    text: string;
}

/** The line a listed cause shows. */
export const listedLine = ({ label, text }: ListedCause): string => (label ? `${label} — ${text}` : text);

export interface CausePlacement {
    /** The form field that shows the cause beside it, or nothing to list the cause apart. */
    fieldOf: (name: string) => string | undefined;
    labelOf: (name: string) => string;
    formatCause: (cause: RefusalCause) => string;
}

/** The causes split into the text shown beside each form field they name, and the causes listed apart, each line once. */
export function placeCauses(
    causes: RefusalCause[],
    { fieldOf, labelOf, formatCause }: CausePlacement,
): { byField: Map<string, string>; listed: ListedCause[] } {
    const byField = new Map<string, string>();
    const listed: ListedCause[] = [];
    const listedLines = new Set<string>();
    for (const cause of causes) {
        const text = formatCause(cause);
        const field = cause.name === undefined ? undefined : fieldOf(cause.name);
        if (field === undefined) {
            const entry = cause.name === undefined ? { text } : { label: labelOf(cause.name), text };
            const line = listedLine(entry);
            if (!listedLines.has(line)) {
                listedLines.add(line);
                listed.push(entry);
            }
        } else {
            const shown = byField.get(field);
            byField.set(field, shown === undefined ? text : joinSentences(shown, text));
        }
    }
    return { byField, listed };
}
