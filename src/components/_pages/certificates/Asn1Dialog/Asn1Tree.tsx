import { ChevronRight, Copy } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import Button from 'components/Button';
import type { Asn1NodeDto } from 'types/openapi';
import { asn1ToText, byteLength } from 'utils/asn1';
import { useCopyToClipboard } from 'utils/common-hooks';

/** Longer content is folded, so that a key or a signature does not push the structure apart. */
const MAX_SHOWN_BYTES = 32;

/** However deep an element is, its text stays readable, and the tree scrolls instead. */
const LABEL_WIDTH = 'min-w-[96px]';

function NodeLabel({ node, folded }: Readonly<{ node: Asn1NodeDto; folded: boolean }>) {
    return (
        <>
            <span className="text-content-muted">{node.type}</span>
            {node.name && <span className="font-semibold">{` ${node.name}`}</span>}
            {node.value && <span className="whitespace-pre-wrap font-mono">{` ${node.value}`}</span>}
            {node.hex !== undefined && !node.value && (
                <span className={folded ? 'text-content-muted' : 'font-mono'}>
                    {folded ? ` ${byteLength(node.hex)} bytes` : ` ${node.hex}`}
                </span>
            )}
        </>
    );
}

function Foldable({ label, open, children }: Readonly<{ label: ReactNode; open?: boolean; children: ReactNode }>) {
    return (
        <li>
            <details open={open} className="[&[open]>summary>svg]:rotate-90">
                <summary className="flex cursor-pointer list-none items-start gap-1 rounded py-0.5 hover:bg-surface-hover [&::-webkit-details-marker]:hidden">
                    <ChevronRight size="1em" className="mt-[0.25em] shrink-0" aria-hidden="true" />
                    <span className={LABEL_WIDTH}>{label}</span>
                </summary>
                {children}
            </details>
        </li>
    );
}

function Bytes({ hex }: Readonly<{ hex: string }>) {
    return <div className={`ml-5 font-mono ${LABEL_WIDTH}`}>{hex}</div>;
}

function Asn1Node({ node, open }: Readonly<{ node: Asn1NodeDto; open?: boolean }>) {
    const children = node.children ?? [];
    // A value is shown in place of the bytes it was read from.
    const hidesBytes = !!node.hex && (!!node.value || byteLength(node.hex) > MAX_SHOWN_BYTES);

    if (children.length === 0 && !hidesBytes) {
        return (
            <li className="py-0.5 pl-5">
                <div className={LABEL_WIDTH}>
                    <NodeLabel node={node} folded={false} />
                </div>
            </li>
        );
    }

    return (
        <Foldable label={<NodeLabel node={node} folded />} open={open ?? children.length > 0}>
            {children.length > 0 ? (
                // Indented in pixels: an indent that grows with the font pushes deep elements out of view.
                <ul className="ml-[6px] border-l border-divider pl-[8px]">
                    {node.hex && (
                        // Stays closed on "Expand all", because the elements below show the same content.
                        <Foldable label={<span className="text-content-muted">Raw bytes</span>}>
                            <Bytes hex={node.hex} />
                        </Foldable>
                    )}
                    {children.map((child, index) => (
                        <Asn1Node
                            key={index} // NOSONAR(S6479): the elements have no identity and never move
                            node={child}
                            open={open}
                        />
                    ))}
                </ul>
            ) : (
                <Bytes hex={node.hex ?? ''} />
            )}
        </Foldable>
    );
}

export default function Asn1Tree({ root }: Readonly<{ root: Asn1NodeDto }>) {
    const copyToClipboard = useCopyToClipboard();
    // The browser keeps what is open; a new key builds the tree again with everything open or closed.
    const [all, setAll] = useState<{ open?: boolean; key: number }>({ key: 0 });
    const openAll = (open: boolean) => setAll(({ key }) => ({ open, key: key + 1 }));

    return (
        <div className="text-left text-sm text-content">
            <div className="mb-2 flex flex-wrap items-center gap-2">
                <Button variant="transparent" onClick={() => openAll(true)}>
                    Expand all
                </Button>
                <Button variant="transparent" onClick={() => openAll(false)}>
                    Collapse all
                </Button>
                <Button
                    variant="transparent"
                    onClick={(event) =>
                        copyToClipboard(asn1ToText(root), event.currentTarget, 'Failed to copy the ASN.1 structure to clipboard')
                    }
                >
                    <Copy size={16} aria-hidden="true" />
                    Copy
                </Button>
            </div>
            <ul key={all.key} data-testid="asn1-tree" className="max-h-[60vh] overflow-auto [overflow-wrap:anywhere]">
                <Asn1Node node={root} open={all.open} />
            </ul>
        </div>
    );
}
