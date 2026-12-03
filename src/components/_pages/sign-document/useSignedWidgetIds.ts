import { useEffect, useState } from 'react';
import { readSignedWidgetIds } from 'utils/pdf/pdfDocument';

type ReadWidgetIds = { status: 'read'; ids: ReadonlySet<string> };

export type SignedWidgetIds = { status: 'reading' } | ReadWidgetIds;

const reading: SignedWidgetIds = { status: 'reading' };
const noneSigned: ReadWidgetIds = { status: 'read', ids: new Set() };

/**
 * Reads the widgets of the signature fields that PDF bytes hold signed. Bytes pdf-lib cannot read count as holding none, and the
 * connector still refuses a signed field in them.
 */
export function useSignedWidgetIds(bytes: Uint8Array): SignedWidgetIds {
    const [read, setRead] = useState<{ bytes: Uint8Array; signedWidgetIds: ReadWidgetIds }>();

    useEffect(() => {
        let cancelled = false;
        readSignedWidgetIds(bytes).then(
            (ids) => !cancelled && setRead({ bytes, signedWidgetIds: { status: 'read', ids } }),
            () => !cancelled && setRead({ bytes, signedWidgetIds: noneSigned }),
        );
        return () => {
            cancelled = true;
        };
    }, [bytes]);

    return read?.bytes === bytes ? read.signedWidgetIds : reading;
}
