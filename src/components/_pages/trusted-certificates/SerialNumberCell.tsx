import { Copy } from 'lucide-react';

import Button from 'components/Button';
import { useCopyToClipboard } from 'utils/common-hooks';

type Props = {
    /** Names the test ids: the trusted certificate's uuid, or `bundle-` and the fingerprint for a deployment bundle certificate. */
    id: string;
    serialNumber?: string;
};

/** A serial number cut short so the DN columns keep their width, with the full value on hover and copy. */
export default function SerialNumberCell({ id, serialNumber }: Readonly<Props>) {
    const copyToClipboard = useCopyToClipboard();

    if (!serialNumber) return <>-</>;

    return (
        <span className="inline-flex items-center gap-1">
            <span
                className="inline-block max-w-28 truncate align-bottom"
                title={serialNumber}
                data-testid={`trusted-certificates-serial-${id}`}
            >
                {serialNumber}
            </span>
            <Button
                variant="transparent"
                color="primary"
                title="Copy serial number"
                aria-label="Copy serial number"
                className="!p-1"
                data-testid={`trusted-certificates-serial-copy-${id}`}
                onClick={(event) => {
                    event.stopPropagation();
                    copyToClipboard(serialNumber, event.currentTarget, 'Failed to copy serial number to clipboard');
                }}
            >
                <Copy size={16} />
            </Button>
        </span>
    );
}
