import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import Callout from 'components/Callout';
import Dialog from 'components/Dialog';
import Tabs from 'components/Tabs';
import CertificateUploadDialog from 'components/_pages/certificates/CertificateUploadDialog';
import { actions, selectors } from 'ducks/trusted-certificates';
import { Resource, ResourceAction, TrustedCertificatePurpose } from 'types/openapi';
import type { TrustedCertificateBulkResultModel } from 'types/trusted-certificates';
import { useActionAvailability } from 'utils/useActionAvailability';

import PurposeFields from './PurposeFields';
import TrustCandidatePicker from './TrustCandidatePicker';

type Props = {
    isOpen: boolean;
    onClose: () => void;
    /** Inventory certificate ticked when the dialog opens. */
    preselect?: string;
};

const DEFAULT_PURPOSES = [TrustedCertificatePurpose.Validation];

const SHA256_HEX = /^[0-9a-f]{64}$/i;

/** An item Core added but sends a message with, such as a platform that refused the certificate. */
const isNoted = (item: TrustedCertificateBulkResultModel['items'][number]) => item.success && !!item.message;

const addButtonLabel = (count: number) => `Add ${count} certificate${count === 1 ? '' : 's'}`;

export default function TrustedCertificateAddDialog({ isOpen, onClose, preselect }: Readonly<Props>) {
    const dispatch = useDispatch();
    const platform = useSelector(selectors.platform);
    const platformUnavailable = useSelector(selectors.platformUnavailable);
    const candidates = useSelector(selectors.candidates);
    const preselectedCandidate = useSelector(selectors.preselectedCandidate);
    const lastResult = useSelector(selectors.lastResult);
    const isAdding = useSelector(selectors.isAdding);
    const isUpdating = useSelector(selectors.isUpdating);
    const isRemoving = useSelector(selectors.isRemoving);
    const isApplying = useSelector(selectors.isApplying);
    const mayUpload = useActionAvailability(Resource.Certificates)(ResourceAction.Create).available;

    const managed = platform?.managed ?? false;
    // A failed read clears the platform, and the list reads it again after every list call, even with the dialog open. Until
    // it answers, which purposes apply is unknown, so nothing is added: the chosen purposes wait rather than turn into a guess.
    const platformKnown = platform !== undefined;

    const [tab, setTab] = useState(0);
    const [selected, setSelected] = useState<string[]>([]);
    const [purposes, setPurposes] = useState<TrustedCertificatePurpose[]>(DEFAULT_PURPOSES);
    const awaitingResult = useRef(false);
    // An added certificate is trusted, so the search the picker runs next drops it; its result is named from this record,
    // which keeps every name sent while the dialog is open, since an earlier result stays on screen through a retry.
    const sentNames = useRef<Record<string, string | undefined>>({});

    // Without a managed platform there is no purpose to choose: everything added is a validation trust anchor.
    const requestPurposes = managed ? purposes : DEFAULT_PURPOSES;

    const close = useCallback(() => {
        dispatch(actions.clearLastResult());
        setSelected([]);
        setPurposes(DEFAULT_PURPOSES);
        setTab(0);
        awaitingResult.current = false;
        sentNames.current = {};
        onClose();
    }, [dispatch, onClose]);

    // A result left by an earlier Update, Remove or Re-apply is not this dialog's to show. The preselected certificate is
    // ticked once per opening, so unticking it sticks while the user moves between the tabs.
    useEffect(() => {
        if (!isOpen) return;
        dispatch(actions.clearLastResult());
        if (preselect) {
            setSelected([preselect]);
            dispatch(actions.getPreselectedCandidate({ uuid: preselect }));
        }
    }, [dispatch, isOpen, preselect]);

    useEffect(() => {
        if (!awaitingResult.current || !lastResult) return;
        awaitingResult.current = false;
        const refused = new Set(lastResult.items.filter((item) => !item.success).map((item) => item.reference));
        // Core keeps a trust the platform refused and says so on the added item, which the dialog must not close over.
        if (refused.size === 0 && !lastResult.items.some(isNoted)) {
            close();
            return;
        }
        setSelected((current) => current.filter((uuid) => refused.has(uuid)));
    }, [lastResult, close]);

    const add = (request: { certificateUuids?: string[]; certificateContent?: string }) => {
        for (const uuid of request.certificateUuids ?? []) {
            sentNames.current[uuid] = listedSubjectOf(uuid) ?? sentNames.current[uuid];
        }
        awaitingResult.current = true;
        dispatch(actions.addTrustedCertificates({ request: { ...request, purposes: requestPurposes } }));
    };

    const failures = useMemo(() => lastResult?.items.filter((item) => !item.success) ?? [], [lastResult]);
    const notes = useMemo(() => lastResult?.items.filter(isNoted) ?? [], [lastResult]);
    // The preselected certificate is often not on the page shown, so it is named from its own read.
    const listedSubjectOf = (reference: string) =>
        candidates.find((candidate) => candidate.uuid === reference)?.subjectDn ??
        (preselectedCandidate?.uuid === reference ? preselectedCandidate.subjectDn : undefined);
    // An add by file is reported under the SHA-256 of its content, which names nothing the user would recognise.
    const subjectOf = (reference: string) =>
        sentNames.current[reference] ?? listedSubjectOf(reference) ?? (SHA256_HEX.test(reference) ? 'Uploaded file' : reference);

    const tabs = [{ title: 'From inventory' }, ...(mayUpload ? [{ title: 'Upload file' }] : [])];
    const onUploadTab = mayUpload && tab === 1;
    const hasPurpose = requestPurposes.length > 0;
    // Every write reports into the one result this dialog reads, and a link from a certificate's detail opens it whatever runs.
    const isWriting = isAdding || isUpdating || isRemoving || isApplying;
    const canSubmit = platformKnown && hasPurpose && !isWriting;

    const body = (
        <div className="space-y-4 text-left">
            <Tabs tabs={tabs} selectedTab={tab} onTabChange={setTab} />

            {platformUnavailable && !platformKnown && (
                <Callout severity="warning" dataTestId="trusted-certificates-add-platform-unknown">
                    Platform trust state is unavailable, so the purposes cannot be offered and nothing can be added. Close this dialog and
                    refresh the list to try again.
                </Callout>
            )}
            <PurposeFields value={purposes} onChange={setPurposes} managed={managed} />
            {managed && !hasPurpose && <p className="text-sm text-danger">Choose at least one purpose.</p>}

            {onUploadTab ? (
                <div data-testid="trusted-certificates-add-file">
                    <CertificateUploadDialog
                        showCustomAttributes={false}
                        okButtonTitle="Upload and add"
                        onCancel={close}
                        onUpload={({ fileContent }) => {
                            if (fileContent && canSubmit) add({ certificateContent: fileContent });
                        }}
                    />
                </div>
            ) : (
                <TrustCandidatePicker selected={selected} onChange={setSelected} />
            )}

            {failures.length > 0 && (
                <Callout severity="warning" role="alert" dataTestId="trusted-certificates-add-results">
                    <p className="font-medium mb-1">Not every certificate was added:</p>
                    <ul className="space-y-1">
                        {failures.map((item) => (
                            <li
                                key={item.reference}
                                data-testid={`trusted-certificates-add-result-${item.reference}`}
                                className="break-all"
                            >
                                {subjectOf(item.reference)}: {item.message ?? 'refused'}
                            </li>
                        ))}
                    </ul>
                </Callout>
            )}
            {notes.length > 0 && (
                <Callout severity="warning" role="alert" dataTestId="trusted-certificates-add-notes">
                    <p className="font-medium mb-1">Added, with a note:</p>
                    <ul className="space-y-1">
                        {notes.map((item) => (
                            <li key={item.reference} data-testid={`trusted-certificates-add-note-${item.reference}`} className="break-all">
                                {subjectOf(item.reference)}: {item.message}
                            </li>
                        ))}
                    </ul>
                </Callout>
            )}
        </div>
    );

    return (
        <Dialog
            isOpen={isOpen}
            toggle={close}
            size="xl"
            icon="shield-check"
            caption="Add trusted certificate"
            dataTestId="trusted-certificates-add-dialog"
            body={body}
            buttons={
                onUploadTab
                    ? []
                    : [
                          { color: 'secondary', variant: 'outline', onClick: close, body: 'Cancel' },
                          {
                              color: 'primary',
                              onClick: () => add({ certificateUuids: selected }),
                              body: addButtonLabel(selected.length),
                              disabled: selected.length === 0 || !canSubmit,
                          },
                      ]
            }
        />
    );
}
