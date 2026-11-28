import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';

import Dialog from 'components/Dialog';
import { actions } from 'ducks/trusted-certificates';
import { TrustedCertificatePurpose } from 'types/openapi';
import type { TrustedCertificateModel } from 'types/trusted-certificates';

import PurposeFields from './PurposeFields';

type Props = {
    isOpen: boolean;
    onClose: () => void;
    rows: TrustedCertificateModel[];
};

const PURPOSES = [TrustedCertificatePurpose.Validation, TrustedCertificatePurpose.Platform];

/** The purposes every given row has, so a mixed selection ticks only what they share. */
const sharedPurposes = (rows: TrustedCertificateModel[]) =>
    rows.length === 0 ? [] : PURPOSES.filter((purpose) => rows.every((row) => row.purposes.includes(purpose)));

export default function TrustedCertificateUpdateDialog({ isOpen, onClose, rows }: Readonly<Props>) {
    const dispatch = useDispatch();
    const [purposes, setPurposes] = useState<TrustedCertificatePurpose[]>([]);

    useEffect(() => {
        if (isOpen) setPurposes(sharedPurposes(rows));
    }, [isOpen, rows]);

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
                    <PurposeFields value={purposes} onChange={setPurposes} managed />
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
                    disabled: purposes.length === 0 || rows.length === 0,
                },
            ]}
        />
    );
}
