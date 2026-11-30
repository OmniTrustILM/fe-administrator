import { useEffect, useState } from 'react';
import { readPageFrames } from 'utils/pdf/pdfDocument';
import type { PageFrame } from 'utils/pdf/pdfPlacement';

export type PageFrames = { status: 'idle' } | { status: 'reading' } | { status: 'read'; frames: PageFrame[] } | { status: 'unreadable' };

const idle: PageFrames = { status: 'idle' };
const reading: PageFrames = { status: 'reading' };

/** Reads the frame of each page of PDF bytes, which a box drawn on a page is measured against. */
export function usePageFrames(bytes: Uint8Array | undefined): PageFrames {
    const [read, setRead] = useState<{ bytes: Uint8Array; pageFrames: PageFrames }>();

    useEffect(() => {
        if (!bytes) return;
        let cancelled = false;
        readPageFrames(bytes).then(
            (frames) => !cancelled && setRead({ bytes, pageFrames: { status: 'read', frames } }),
            () => !cancelled && setRead({ bytes, pageFrames: { status: 'unreadable' } }),
        );
        return () => {
            cancelled = true;
        };
    }, [bytes]);

    if (!bytes) return idle;
    return read?.bytes === bytes ? read.pageFrames : reading;
}
