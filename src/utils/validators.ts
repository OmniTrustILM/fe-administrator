import cronValidator from 'cron-expression-validator';
import regexpTree from 'regexp-tree';

// A single form-field validator. The `value` type is intentionally `never` so that validators with
// concrete parameter types (e.g. `(value: string) => ...`) remain assignable to this aggregate type;
// callers narrow the value themselves. Only the composing helpers below rely on this shape.
export type FieldValidator = (value: never, allValues?: object, fieldState?: unknown) => string | undefined;

export const composeValidators =
    (...validators: FieldValidator[]) =>
    (value: unknown, allValues?: object, fieldState?: unknown): string | undefined =>
        validators
            .filter((validator) => typeof validator === 'function')
            .reduce<string | undefined>((error, validator) => error || validator(value as never, allValues, fieldState), undefined);

export const validateRequired = () => (value: unknown) => {
    const isValid = !!(Array.isArray(value) ? value.length > 0 : value) || typeof value === 'boolean';
    return isValid ? undefined : 'Required Field';
};

type ValidatableValue = string | number | boolean | null | undefined;

const getValueFromObject = (value: unknown): ValidatableValue => {
    if (typeof value === 'object' && value && Object.hasOwn(value, 'label') && Object.hasOwn(value, 'value')) {
        return (value as { value: { data: ValidatableValue } }).value.data;
    }
    // Attribute content objects from list (select) fields are stored as {data, reference}.
    // Extract the primitive data value so pattern validators can test it correctly.
    if (typeof value === 'object' && value && Object.hasOwn(value, 'data')) {
        return (value as { data: ValidatableValue }).data;
    }
    return value as ValidatableValue;
};

export const validatePattern = (pattern: RegExp, message?: string) => (value: unknown) => {
    if (Array.isArray(value)) {
        return value.reduce((prev, curr) => prev && pattern.test(String(getValueFromObject(curr))), true)
            ? undefined
            : message || `Value must conform to ${pattern}`;
    }
    const validationInput = getValueFromObject(value);
    return !validationInput || pattern.test(String(validationInput)) ? undefined : message || `Value must conform to ${pattern}`;
};

export const validateInteger = () => validatePattern(/^[+-]?(\d*)$/, 'Value must be an integer');

export const validatePositiveInteger = () => validatePattern(/^\d+$/, 'Value must be a positive integer');

export const validateWholeNumber = () => validatePattern(/^\d+$/, 'Value must be a whole number');

export const validateNonZeroInteger = () => validatePattern(/^[+-]?([1-9]\d*)$/, 'Value must be a non-zero integer');

export const validateFloat = () => validatePattern(/^[+-]?(\d*[.])?\d+$/, 'Value must be a float without an exponent.');

export const validateAlphaNumericWithoutAccents = () => {
    return validatePattern(/^[a-zA-Z0-9-._~]+$/, 'Value can only contain numbers or letters, dash, underscore, dot or tilde.');
};

export const validateAlphaNumericWithSpecialChars = () => {
    const word = String.raw`'?[a-zA-Z0-9À-ž]+(?:[\-/_'.][a-zA-Z0-9À-ž]+)*'?`;
    return validatePattern(
        new RegExp(`^${word}(?: ${word})*$`),
        'Value can only contain numbers or letters, optionally wrapped in apostrophes, separated by a space, dash, apostrophe, slash, underscore or dot',
    );
};

export const validateEmail = () => validatePattern(/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]+$/, 'Value must be a valid email address');

export const validateRoutelessUrl = () =>
    validatePattern(/^((https?):\/\/)?[a-zA-Z0-9\-.]+(:\d+)?$/, 'Value must be a valid url. Example: http://localhost:8443');

export const validateUrlWithRoute = (value: string) => {
    return !value || /^(https?:\/\/)?([\w.-]+)(:\d+)?(\/[\w#.-]*)*\/?$/.test(value) ? undefined : 'Value must be a valid url';
};

const IP_OCTET = String.raw`(?:25[0-5]|2[0-4]\d|[01]?\d\d?)`;
const IP_REGEX = new RegExp(String.raw`^${IP_OCTET}\.${IP_OCTET}\.${IP_OCTET}\.${IP_OCTET}$`);

const RESOURCE_INDICATOR_ERROR = 'Value must be an absolute http or https URL without credentials or a fragment';
const URI_PATH_CHAR = String.raw`[A-Za-z0-9\-_.!~*'():@&=+$,;/]|%[0-9A-Fa-f]{2}|[^\u0000-   -     　]`;
const URI_PATH_AND_QUERY_REGEX = new RegExp(String.raw`^(?:${URI_PATH_CHAR})*(?:\?(?:${URI_PATH_CHAR}|[?[\]])*)?$`);
const HOSTNAME_LABEL_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/;
const IPV6_GROUP_REGEX = /^[0-9A-Fa-f]{1,4}$/;
const IPV6_REFERENCE_REGEX = /^\[([0-9A-Fa-f:.]+)(?:%[A-Za-z0-9_.]+)?\]$/;
const PORT_REGEX = /^\d*$/;

/** A hostname as `java.net.URI` reads one: dot-separated labels, of which the rightmost starts with a letter when there are several. */
function isUriHostname(host: string): boolean {
    const labels = host.endsWith('.') ? host.slice(0, -1).split('.') : host.split('.');
    if (!labels.every((label) => HOSTNAME_LABEL_REGEX.test(label))) return false;
    const [lastLabel] = labels.slice(-1);
    return labels.length === 1 || /^[A-Za-z]/.test(lastLabel);
}

function isIpv6Address(address: string): boolean {
    const halves = address.split('::');
    if (halves.length > 2) return false;
    const groups = halves.flatMap((half) => (half === '' ? [] : half.split(':')));
    let groupCount = groups.length;
    const lastGroup = groups.at(-1);
    if (lastGroup?.includes('.')) {
        if (!IP_REGEX.test(lastGroup)) return false;
        groups.pop();
        groupCount += 1;
    }
    if (!groups.every((group) => IPV6_GROUP_REGEX.test(group))) return false;
    return halves.length === 2 ? groupCount < 8 : groupCount === 8;
}

/** A server-based authority without userinfo, as `java.net.URI` parses it: a hostname, IPv4 or bracketed IPv6 host and an optional port. */
function isUriServerAuthority(authority: string): boolean {
    if (authority.includes('@')) return false;
    const ipv6End = authority.startsWith('[') ? authority.indexOf(']') + 1 : 0;
    const portStart = authority.indexOf(':', ipv6End);
    const host = portStart < 0 ? authority : authority.slice(0, portStart);
    const port = portStart < 0 ? '' : authority.slice(portStart + 1);
    if (!PORT_REGEX.test(port)) return false;
    const ipv6Address = IPV6_REFERENCE_REGEX.exec(host)?.[1];
    if (ipv6Address !== undefined) return isIpv6Address(ipv6Address);
    return IP_REGEX.test(host) || isUriHostname(host);
}

/** Splits an absolute URI at its `://`, then at the first `/` or `?` after the authority. */
function splitAbsoluteUri(value: string): { scheme: string; authority: string; pathAndQuery: string } | undefined {
    const separator = value.indexOf('://');
    if (separator < 0) return undefined;
    const rest = value.slice(separator + 3);
    const pathStart = rest.search(/[/?]/);
    const authorityEnd = pathStart < 0 ? rest.length : pathStart;
    return { scheme: value.slice(0, separator), authority: rest.slice(0, authorityEnd), pathAndQuery: rest.slice(authorityEnd) };
}

/** An RFC 8707 resource indicator as Core accepts it: an absolute http or https URI without credentials or a fragment. A blank value is unset. */
export const validateResourceIndicator = () => (value: string | undefined) => {
    const trimmed = value?.trim();
    if (!trimmed) return undefined;
    const uri = splitAbsoluteUri(trimmed);
    const isValid =
        uri !== undefined &&
        ['http', 'https'].includes(uri.scheme.toLowerCase()) &&
        isUriServerAuthority(uri.authority) &&
        URI_PATH_AND_QUERY_REGEX.test(uri.pathAndQuery);
    return isValid ? undefined : RESOURCE_INDICATOR_ERROR;
};

export const validateCustomIp = (value: string) => {
    return !value || IP_REGEX.test(value) ? undefined : 'Value must be a valid ip address';
};

const rangeMessage = (from?: number, to?: number) => {
    if (from !== undefined && to !== undefined) return `Value must be between ${from} and ${to}`;
    return from === undefined ? `Value must not exceed ${to}` : `Value must be at least ${from}`;
};

/** Inclusive bounds, each optional; checks every item of a multi-value field and leaves blanks and non-numbers to the validators composed before it. */
export const validateRange = (from?: number, to?: number, message?: string) => (value: unknown) => {
    const isInRange = (item: unknown) => {
        const validationInput = getValueFromObject(item);
        if (validationInput === undefined || validationInput === null || String(validationInput).trim() === '') return true;
        const number = Number(validationInput);
        if (Number.isNaN(number)) return true;
        return (from === undefined || number >= from) && (to === undefined || number <= to);
    };
    const isValid = Array.isArray(value) ? value.every(isInRange) : isInRange(value);
    return isValid ? undefined : message || rangeMessage(from, to);
};

/** A numeric floor: `validateRange` with only the lower bound. `'0'` is a value, not empty. */
export const validateMinimum = (min: number) => validateRange(min);

/** A numeric ceiling: `validateRange` with only the upper bound. */
export const validateMaximum = (max: number) => validateRange(undefined, max);

export const validateLength = (min: number, max: number) => (value: unknown) => {
    const validationInput = getValueFromObject(value);
    if (!validationInput) return undefined;
    const length = typeof validationInput === 'string' || Array.isArray(validationInput) ? validationInput.length : Number.NaN;
    return length >= min && length <= max ? undefined : `Value must be between ${min} and ${max} characters long`;
};

// Core's register-side rule for a pre-registration challenge (@Size(12, 255), printable ASCII). A blank value is
// no challenge at all — Core tests it with String.isBlank() — so it passes here. The verify path (issue, renew,
// rekey) has no format rule and must not use this.
export const validateRegistrationChallenge = () => (value: string | undefined) =>
    !value?.trim() || (value.length >= 12 && value.length <= 255 && /^[\x20-\x7E]+$/.test(value))
        ? undefined
        : 'Challenge must be 12–255 printable ASCII characters';

export const validateDuration =
    (denominations: ('d' | 'h' | 'm' | 's')[] = ['d', 'h', 'm', 's']) =>
    (value: string) => {
        if (!value?.trim()) return undefined;
        const regexPattern = String.raw`^(\d{1,10}\s*[${denominations.join('')}]\s*)+$`;
        const regex = new RegExp(regexPattern);
        return regex.test(value.trim())
            ? undefined
            : `Invalid duration. Should be formatted as: ${denominations.map((d) => '0' + d).join(' ')}.`;
    };

// A duration whose every part is zero (0h, 0d 0h). Says nothing about the format: pair it with validateDuration.
export const validatePositiveDuration =
    (message = 'Duration must be positive') =>
    (value: string) => {
        const parts = value?.match(/\d+/g);
        return parts?.every((part) => Number(part) === 0) ? message : undefined;
    };

export const validateQuartzCronExpression = () => (value: string) => {
    const unwrapped = getValueFromObject(value);
    // Keep the unwrapped {label,value}/{data} string when present; otherwise fall back to the raw
    // value so a non-string input is still forwarded and makes `isValidCronExpression` throw, which
    // the catch below turns into the generic error message.
    const validationInput = typeof unwrapped === 'string' ? unwrapped : value;

    try {
        const validObj: { isValid: boolean; errorMessage: string | string[] } = cronValidator.isValidCronExpression(validationInput, {
            error: true,
        });

        if (!validationInput || validObj.isValid) return undefined;

        return Array.isArray(validObj.errorMessage) ? validObj.errorMessage.join(', ') : validObj.errorMessage;
    } catch {
        return 'Unknown error, please check the cron expression.';
    }
};

const OID_ARC = String.raw`(0|[1-9]\d*)`;
const OID_SHAPE = new RegExp(String.raw`^[0-2](\.${OID_ARC}){1,50}$`);
// X.660 caps the second arc at 39 under the first arcs 0 and 1, as Core's published OID pattern does.
const OID_ROOT_ARCS = new RegExp(String.raw`^([01]\.(\d|[1-3]\d)|2\.${OID_ARC})(\.|$)`);

export const validateOid = () => {
    const shape = validatePattern(OID_SHAPE, 'Must be a dot-separated numeric OID (e.g. 1.2.840.113549.1.1.11)');
    const rootArcs = validatePattern(OID_ROOT_ARCS, 'The second arc must be 0 to 39 when the first arc is 0 or 1');
    return (value: unknown) => shape(value) ?? rootArcs(value);
};

export const validateOidCode = () => validatePattern(/^[A-Za-z][A-Za-z0-9-]*$/, 'Value must be a valid OID code');

// Letters that must NOT follow a single backslash (\\X is OK)
const FORBIDDEN_AFTER_SINGLE_BACKSLASH = new Set([
    'Q',
    'E',
    'R',
    'T',
    'U',
    'u',
    'I',
    'i',
    'O',
    'o',
    'P',
    'p',
    'F',
    'G',
    'g',
    'H',
    'h',
    'J',
    'j',
    'K',
    'k',
    'L',
    'l',
    'Z',
    'z',
    'X',
    'x',
    'C',
    'V',
    'N',
]);

// Disallow these PCRE/JS tokens — not POSIX ARE
const FORBIDDEN_TOKENS = [
    // Inline groups & modifiers not in POSIX ARE
    '(?=',
    '(?!',
    '(?:',
    '(?i',
    '(?m',
    '(?s',
    '(?x',
    '(?>',
    '(?P<',
    '(?<',
    '(?#',
    // Unicode/Property escapes & named backrefs
    String.raw`\k<`,
    String.raw`\N`,
    String.raw`\p{`,
    String.raw`\P{`,
    String.raw`\u{`,
    String.raw`\x{`,
    // PCRE specials
    String.raw`\Q`,
    String.raw`\E`,
    String.raw`\R`,
    String.raw`\K`,
    String.raw`\G`,
    String.raw`\L`,
    String.raw`\U`,
];

// Valid POSIX classes (must be used as [[:name:]])
const POSIX_CLASSES = new Set([
    'alnum',
    'alpha',
    'blank',
    'cntrl',
    'digit',
    'graph',
    'lower',
    'print',
    'punct',
    'space',
    'upper',
    'xdigit',
]);

const hasUnescapedSequence = (haystack: string, seq: string): boolean => {
    for (let i = 0; i <= haystack.length - seq.length; i++) {
        if (haystack.slice(i, i + seq.length) !== seq) continue;
        let bs = 0;
        for (let j = i - 1; j >= 0 && haystack[j] === '\\'; j--) bs++;
        if (bs % 2 === 0) {
            return true;
        }
    }
    return false;
};

// 0) Quick JS parse for gross syntax errors
const checkJsParse = (value: string): string => {
    try {
        regexpTree.parse(`/${value}/`);
        return '';
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return `Invalid regex pattern: ${message}`;
    }
};

// 1) Forbid known non-POSIX/PCRE tokens outright
const checkForbiddenTokens = (value: string): string => {
    for (const tok of FORBIDDEN_TOKENS) {
        if (hasUnescapedSequence(value, tok)) {
            return `Unsupported regex token for PostgreSQL POSIX: "${tok}"`;
        }
    }
    return '';
};

// 2) Single-backslash rule — forbid \X for letters not valid in POSIX ARE
const checkForbiddenEscapes = (value: string): string => {
    for (let i = 0; i < value.length - 1; i++) {
        if (value[i] !== '\\') continue;
        let backslashes = 1;
        for (let j = i - 1; j >= 0 && value[j] === '\\'; j--) backslashes++;
        if (backslashes % 2 === 1) {
            const next = value[i + 1];
            if (FORBIDDEN_AFTER_SINGLE_BACKSLASH.has(next)) {
                return `Unsupported escape sequence "\\${next}". Use "\\\\${next}" or remove it.`;
            }
        }
    }
    return '';
};

// Validate a POSIX character class starting at position i (the ':' after '[')
const checkPosixClass = (value: string, i: number): { error: string; newIndex: number } => {
    const end = value.indexOf(':]', i + 1);
    if (end === -1) return { error: 'Unterminated POSIX character class.', newIndex: i };
    const name = value.slice(i + 1, end);
    if (!POSIX_CLASSES.has(name)) return { error: `Unknown POSIX class [:${name}:].`, newIndex: i };
    return { error: '', newIndex: end + 1 };
};

// Validate a quantifier {m}, {m,}, or {m,n} starting at position i (the '{')
const checkQuantifier = (value: string, i: number): { error: string; newIndex: number } => {
    const close = value.indexOf('}', i + 1);
    if (close === -1) return { error: 'Unterminated quantifier "{...}".', newIndex: i };
    const body = value.slice(i + 1, close);
    if (!/^\d+(,\d*)?$/.test(body)) {
        return { error: `Invalid quantifier "{${body}}". Use {m}, {m,}, or {m,n}.`, newIndex: i };
    }
    const [mStr, nStr] = body.split(',');
    const m = Number(mStr);
    if (nStr?.length) {
        const n = Number(nStr);
        if (Number.isNaN(n) || m > n) return { error: `Invalid quantifier range "{${body}}".`, newIndex: i };
    }
    return { error: '', newIndex: close };
};

type StructureState = { paren: number; inBracket: boolean };

const updateParenBalance = (ch: string, state: StructureState): string => {
    if (state.inBracket) return '';
    if (ch === '(') state.paren++;
    else if (ch === ')') {
        state.paren--;
        if (state.paren < 0) return 'Unbalanced ")".';
    }
    return '';
};

const updateBracketState = (ch: string, state: StructureState): void => {
    if (ch === '[' && !state.inBracket) state.inBracket = true;
    else if (ch === ']' && state.inBracket) state.inBracket = false;
};

const tryPosixClassAt = (value: string, i: number, state: StructureState): { error: string; newIndex: number } => {
    if (!state.inBracket || value[i] !== ':' || i === 0 || value[i - 1] !== '[') return { error: '', newIndex: i };
    return checkPosixClass(value, i);
};

const tryQuantifierAt = (value: string, i: number, state: StructureState): { error: string; newIndex: number } => {
    if (state.inBracket || value[i] !== '{') return { error: '', newIndex: i };
    return checkQuantifier(value, i);
};

// 3) Structural checks for (), [], and {m,n}
const checkStructure = (value: string): string => {
    const state: StructureState = { paren: 0, inBracket: false };

    for (let i = 0; i < value.length; i++) {
        const ch = value[i];

        if (ch === '\\') {
            i++; // NOSONAR - skip the escaped char
            continue;
        }

        const parenError = updateParenBalance(ch, state);
        if (parenError) return parenError;

        updateBracketState(ch, state);

        const posix = tryPosixClassAt(value, i, state);
        if (posix.error) return posix.error;
        i = posix.newIndex; // NOSONAR - intentional for-loop skip-ahead

        const quant = tryQuantifierAt(value, i, state);
        if (quant.error) return quant.error;
        i = quant.newIndex; // NOSONAR - intentional for-loop skip-ahead
    }

    if (state.inBracket) return 'Unterminated character class "[...]"';
    if (state.paren !== 0) return 'Unbalanced parentheses "(...)"';
    return '';
};

// Count unescaped capturing groups in the pattern
const countCapturingGroups = (value: string): number => {
    let count = 0;
    for (let i = 0; i < value.length; i++) {
        if (value[i] === '\\') {
            i++;
            continue;
        }
        if (value[i] === '(') count++;
    }
    return count;
};

// 4) Backreferences \1..\9 must refer to existing capturing groups
const checkBackreferences = (value: string): string => {
    const groupCount = countCapturingGroups(value);
    for (let i = 0; i < value.length - 1; i++) {
        if (value[i] !== '\\') continue;
        let bs = 1;
        for (let j = i - 1; j >= 0 && value[j] === '\\'; j--) bs++;
        if (bs % 2 === 1) {
            const d = (value.codePointAt(i + 1) ?? 0) - 48; // '1'..'9' -> 1..9
            if (d >= 1 && d <= 9 && d > groupCount) {
                return `Backreference \\${d} refers to non-existent capturing group.`;
            }
        }
    }
    return '';
};

export const validatePostgresPosixRegex = (value: string): string => {
    if (!value) return '';

    return (
        checkJsParse(value) ||
        checkForbiddenTokens(value) ||
        checkForbiddenEscapes(value) ||
        checkStructure(value) ||
        checkBackreferences(value)
    );
};

export const validateIso8601Duration = () => (value: unknown) => {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'string') return 'Value must be a valid ISO 8601 duration (e.g., PT1H)';
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (trimmed === 'P' || trimmed.endsWith('T')) return 'Value must be a valid ISO 8601 duration (e.g., PT1H)';
    const datePart = /^P(\d+D)?(T.*)?$/.exec(trimmed);
    if (!datePart) return 'Value must be a valid ISO 8601 duration (e.g., PT1H)';
    const timePart = datePart[2];
    if (!timePart) return undefined;
    return /^T(\d+H)?(\d+M)?(\d+(?:\.\d+)?S)?$/.test(timePart) ? undefined : 'Value must be a valid ISO 8601 duration (e.g., PT1H)';
};

const NTP_FQDN_LABEL_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
const NTP_FQDN_TLD_REGEX = /^[a-zA-Z]{2,}$/;
const NTP_SIMPLE_HOST_REGEX = /^[a-zA-Z0-9-]+$/;
const NTP_IPV4_REGEX = /^\d{1,3}(?:\.\d{1,3}){3}$/;

const isValidFqdn = (s: string): boolean => {
    const labels = s.split('.');
    if (labels.length < 2) return false;
    const tld = labels.at(-1);
    if (!tld || !NTP_FQDN_TLD_REGEX.test(tld)) return false;
    return labels.slice(0, -1).every((l) => NTP_FQDN_LABEL_REGEX.test(l));
};

const isValidNtpServer = (s: string): boolean =>
    isValidFqdn(s) || NTP_SIMPLE_HOST_REGEX.test(s) || (NTP_IPV4_REGEX.test(s) && s.split('.').every((p) => Number(p) <= 255));

export const validateNtpServer = () => (value: string | undefined) => {
    if (!value) return undefined;
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    return isValidNtpServer(trimmed) ? undefined : 'Value must be a valid NTP server address (IP or hostname)';
};

export const validateNtpServers = () => (value: string | string[] | undefined) => {
    if (!value) return undefined;
    const servers = Array.isArray(value) ? value : value.split(',').map((s) => s.trim());
    if (servers.length === 0 || (servers.length === 1 && servers[0] === '')) return undefined;

    const invalid = servers.filter((s) => !isValidNtpServer(s));
    if (invalid.length > 0) {
        return `Value must be a comma-separated list of valid NTP server addresses (IP or hostname)`;
    }
    return undefined;
};
