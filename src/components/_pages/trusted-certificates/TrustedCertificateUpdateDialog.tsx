import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';

import Callout from 'components/Callout';
import Dialog from 'components/Dialog';
import { actions } from 'ducks/trusted-certificates';
import type { TrustedCertificatePurpose } from 'types/openapi';
import type { TrustedCertificateModel } from 'types/trusted-certificates';

import PurposeFields, { PURPOSES } from './PurposeFields';

type Props = {
    isOpen: boolean;
    onClose: () => void;
    rows: TrustedCertificateModel[];
};

/** The purposes every given row has, so a mixed selection ticks only what they share. */
const sharedPurposes = (rows: TrustedCertificateModel[]) =>
    rows.length === 0 ? [] : PURPOSES.filter((purpose) => rows.every((row) => row.purposes.includes(purpose)));

const samePurposes = (a: TrustedCertificatePurpose[], b: TrustedCertificatePurpose[]) =>
    a.length === b.length && a.every((purpose) => b.includes(purpose));

export default function TrustedCertificateUpdateDialog({ isOpen, onClose, rows }: Readonly<Props>) {
    const dispatch = useDispatch();
    const [purposes, setPurposes] = useState<TrustedCertificatePurpose[]>([]);
    const [touched, setTouched] = useState(false);

    // Seeded when the dialog opens or the selection changes, not when a background refresh hands in the same rows as new
    // objects, which would undo the purposes chosen so far.
    const selectionKey = rows.map((row) => row.uuid).join(',');
    // biome-ignore lint/correctness/useExhaustiveDependencies: the rows are read for the selection the key names
    useEffect(() => {
        if (!isOpen) return;
        setPurposes(sharedPurposes(rows));
        setTouched(false);
    }, [isOpen, selectionKey]);

    const mixed = rows.some((row) => !samePurposes(row.purposes, rows[0].purposes));
    const changesNothing = rows.every((row) => samePurposes(row.purposes, purposes));
    const choose = (next: TrustedCertificatePurpose[]) => {
        setPurposes(next);
        setTouched(true);
    };

    const update = () => {
        dispatch(actions.updateTrustedCertificates({ request: { uuids: rows.map((row) => row.uuid), purposes } }));
        onClose();
    };

    return (
        <Dialog
            isOpen={isOpen}
            toggle={onClose}
            size="md"
            icon="shield-check"
            caption="Update trusted certificates"
            dataTestId="trusted-certificates-update-dialog"
            body={
                <div className="space-y-4 text-left">
                    <ul className="text-sm text-content break-all">
                        {rows.map((row) => (
                            <li key={row.uuid}>{row.subject ?? row.uuid}</li>
                        ))}
                    </ul>
                    {mixed && (
                        <Callout severity="warning" dataTestId="trusted-certificates-update-mixed">
                            The selected certificates have different purposes. Only the purposes they share are ticked; choose the purposes
                            all of them should have.
                        </Callout>
                    )}
                    <PurposeFields value={purposes} onChange={choose} managed />
                    <p className="text-xs text-content-subtle">Sets the ticked purposes on every selected certificate.</p>
                    <p className="text-xs text-content-subtle">
                        Unticking both is refused: use Remove. To rotate a CA, add the new certificate with the same purposes and remove the
                        old one once nothing chains to it.
                    </p>
                </div>
            }
            buttons={[
                { color: 'secondary', variant: 'outline', onClick: onClose, body: 'Cancel' },
                {
                    color: 'primary',
                    onClick: update,
                    body: `Update ${rows.length} certificate${rows.length === 1 ? '' : 's'}`,
                    disabled: purposes.length === 0 || rows.length === 0 || changesNothing || (mixed && !touched),
                },
            ]}
        />
    );
}
