import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';

import Callout from 'components/Callout';
import Dialog from 'components/Dialog';
import { actions } from 'ducks/trusted-certificates';
import { TrustedCertificatePurpose } from 'types/openapi';
import type { TrustedCertificateModel, TrustedCertificateUpdateRequestModel } from 'types/trusted-certificates';

import { hasPlatformPurpose } from './deploymentTrust';
import PurposeFields, { type DeploymentPlatform, PURPOSES } from './PurposeFields';

type Props = {
    isOpen: boolean;
    onClose: () => void;
    rows: TrustedCertificateModel[];
    /** Whether the deployment configuration sets platform trust, so that only Validation can change. */
    platformFromDeployment?: boolean;
};

/** The purposes every given row has, so a mixed selection ticks only what they share. */
const sharedPurposes = (rows: TrustedCertificateModel[]) =>
    rows.length === 0 ? [] : PURPOSES.filter((purpose) => rows.every((row) => row.purposes.includes(purpose)));

const samePurposes = (a: TrustedCertificatePurpose[], b: TrustedCertificatePurpose[]) =>
    a.length === b.length && a.every((purpose) => b.includes(purpose));

const hasValidation = (row: TrustedCertificateModel) => row.purposes.includes(TrustedCertificatePurpose.Validation);

const uuidsOf = (rows: TrustedCertificateModel[]) => rows.map((row) => row.uuid);

/** The Platform checkbox where the deployment sets platform trust: the value of the selected rows. */
const deploymentPlatformOf = (rows: TrustedCertificateModel[]): DeploymentPlatform => {
    const withPlatform = rows.filter(hasPlatformPurpose).length;
    if (withPlatform === rows.length) return 'all';
    return withPlatform === 0 ? 'none' : 'some';
};

/**
 * Where the deployment sets platform trust, Core accepts the platform purpose only as each row has it, and a request
 * carries one set of purposes: the rows are sent as one request per platform value. A row without the platform purpose
 * whose Validation is unticked would keep nothing; it is left out, for Remove.
 */
const deploymentRequests = (rows: TrustedCertificateModel[], validation: boolean): TrustedCertificateUpdateRequestModel[] => {
    const withPlatform = rows.filter(hasPlatformPurpose);
    const withoutPlatform = rows.filter((row) => !hasPlatformPurpose(row));
    const requests: TrustedCertificateUpdateRequestModel[] = [];
    if (withPlatform.length > 0) {
        const purposes = validation
            ? [TrustedCertificatePurpose.Validation, TrustedCertificatePurpose.Platform]
            : [TrustedCertificatePurpose.Platform];
        requests.push({ uuids: uuidsOf(withPlatform), purposes });
    }
    if (withoutPlatform.length > 0 && validation) {
        requests.push({ uuids: uuidsOf(withoutPlatform), purposes: [TrustedCertificatePurpose.Validation] });
    }
    return requests;
};

export default function TrustedCertificateUpdateDialog({ isOpen, onClose, rows, platformFromDeployment = false }: Readonly<Props>) {
    const dispatch = useDispatch();
    const [purposes, setPurposes] = useState<TrustedCertificatePurpose[]>([]);
    const [touched, setTouched] = useState(false);

    // Seeded when the dialog opens or the selection changes, not when a background refresh hands in the same rows as new
    // objects, which would undo the purposes chosen so far.
    const selectionKey = rows.map((row) => row.uuid).join(',');
    // biome-ignore lint/correctness/useExhaustiveDependencies: the rows are read for the selection the key names
    useEffect(() => {
        if (!isOpen) return;
        const shared = sharedPurposes(rows);
        setPurposes(platformFromDeployment ? shared.filter((purpose) => purpose === TrustedCertificatePurpose.Validation) : shared);
        setTouched(false);
    }, [isOpen, selectionKey, platformFromDeployment]);

    const choose = (next: TrustedCertificatePurpose[]) => {
        setPurposes(next);
        setTouched(true);
    };

    const validation = purposes.includes(TrustedCertificatePurpose.Validation);
    const keptForRemove = platformFromDeployment && !validation ? rows.filter((row) => !hasPlatformPurpose(row)) : [];
    const requests = platformFromDeployment ? deploymentRequests(rows, validation) : [{ uuids: uuidsOf(rows), purposes }];
    const mixed = platformFromDeployment
        ? rows.some((row) => hasValidation(row) !== hasValidation(rows[0]))
        : rows.some((row) => !samePurposes(row.purposes, rows[0].purposes));
    const changesNothing = platformFromDeployment
        ? rows.every((row) => keptForRemove.includes(row) || hasValidation(row) === validation)
        : rows.every((row) => samePurposes(row.purposes, purposes));
    const refusedClientSide = !platformFromDeployment && purposes.length === 0;
    const updatedCount = requests.reduce((count, request) => count + request.uuids.length, 0);

    const update = () => {
        dispatch(actions.updateTrustedCertificates({ requests }));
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
                    <PurposeFields
                        value={purposes}
                        onChange={choose}
                        managed={!platformFromDeployment}
                        deploymentPlatform={platformFromDeployment ? deploymentPlatformOf(rows) : undefined}
                    />
                    {keptForRemove.length > 0 && (
                        <Callout severity="warning" dataTestId="trusted-certificates-update-use-remove">
                            <p className="mb-1">Use Remove for these certificates; without Validation they would keep no purpose:</p>
                            <ul className="break-all">
                                {keptForRemove.map((row) => (
                                    <li key={row.uuid}>{row.subject ?? row.uuid}</li>
                                ))}
                            </ul>
                        </Callout>
                    )}
                    <p className="text-xs text-content-subtle">
                        {platformFromDeployment
                            ? 'Sets Validation on every selected certificate; Platform stays as the deployment configuration sets it.'
                            : 'Sets the ticked purposes on every selected certificate.'}
                    </p>
                    {!platformFromDeployment && (
                        <p className="text-xs text-content-subtle">
                            Unticking both is refused: use Remove. To rotate a CA, add the new certificate with the same purposes and remove
                            the old one once nothing chains to it.
                        </p>
                    )}
                </div>
            }
            buttons={[
                { color: 'secondary', variant: 'outline', onClick: onClose, body: 'Cancel' },
                {
                    color: 'primary',
                    onClick: update,
                    body: `Update ${updatedCount} certificate${updatedCount === 1 ? '' : 's'}`,
                    disabled: refusedClientSide || updatedCount === 0 || changesNothing || (mixed && !touched),
                },
            ]}
        />
    );
}
