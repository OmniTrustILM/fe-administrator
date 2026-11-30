import { useEffect, useId, useRef, useState } from 'react';
import type { ChosenDocument } from './signDocumentRequest';

type Props = {
    document?: ChosenDocument;
    disabled?: boolean;
    /** Called with nothing as a file is picked, and with the document once it is read. */
    onChange: (document: ChosenDocument | undefined) => void;
};

/**
 * A file picker that reads the latest chosen file whole, so the request and the preview see the same bytes. Nothing is chosen until
 * that read succeeds.
 */
export default function DocumentField({ document, disabled, onChange }: Readonly<Props>) {
    const inputId = useId();
    const [readError, setReadError] = useState<string>();
    const latestPick = useRef<File>(undefined);

    // A read that finishes after the field is gone chooses nothing.
    useEffect(
        () => () => {
            latestPick.current = undefined;
        },
        [],
    );

    const read = async (input: HTMLInputElement) => {
        const file = input.files?.[0];
        if (!file) return;
        latestPick.current = file;
        setReadError(undefined);
        onChange(undefined);
        try {
            const bytes = new Uint8Array(await file.arrayBuffer());
            if (latestPick.current === file) onChange({ name: file.name, bytes });
        } catch {
            if (latestPick.current !== file) return;
            setReadError(`The file ${file.name} cannot be read.`);
            // Picking the same file again then fires a change event and retries the read.
            input.value = '';
        }
    };

    return (
        <div className="flex flex-col gap-1">
            <label htmlFor={inputId} className="block text-sm font-medium text-content-muted">
                Document
            </label>
            <input
                id={inputId}
                type="file"
                disabled={disabled}
                className="text-sm text-content file:mr-3 file:rounded file:border-0 file:bg-surface-sunken file:px-3 file:py-1.5 file:text-content"
                onChange={(event) => void read(event.target)}
            />
            {document && (
                <p className="text-xs text-content-subtle">
                    {document.name}, {document.bytes.length.toLocaleString()} bytes
                </p>
            )}
            {readError && (
                <p role="alert" className="text-xs text-danger">
                    {readError}
                </p>
            )}
        </div>
    );
}
