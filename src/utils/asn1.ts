import type { Asn1NodeDto } from 'types/openapi';

export const byteLength = (hex: string) => hex.length / 2;

const escaped = (character: string) => {
    const inJson = JSON.stringify(character).slice(1, -1);
    return inJson === character ? String.raw`\u${(character.codePointAt(0) ?? 0).toString(16).padStart(4, '0')}` : inJson;
};

// A line break in a value must not look like the next element.
const onOneLine = (value: string) => value.replaceAll(/[\p{Cc}\p{Zl}\p{Zp}]/gu, escaped);

/** The structure as indented text, one element per line, for the clipboard. */
export function asn1ToText(node: Asn1NodeDto, indent = ''): string {
    const name = node.name && `(${node.name})`;
    // The bytes of an encoded structure are left out, since its elements follow.
    const content = node.value === undefined ? !node.children?.length && node.hex : onOneLine(node.value);
    const line = indent + [node.type, content, name].filter(Boolean).join(' ');
    return [line, ...(node.children ?? []).map((child) => asn1ToText(child, `${indent}  `))].join('\n');
}
