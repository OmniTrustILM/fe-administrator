import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import Checkbox from 'components/Checkbox';
import Spinner from 'components/Spinner';
import TextInput from 'components/TextInput';
import { actions, selectors } from 'ducks/trusted-certificates';
import { dateFormatter } from 'utils/dateUtil';

type Props = {
    selected: string[];
    onChange: (selected: string[]) => void;
    /** Certificate ticked when the picker opens, such as the one the certificate detail asked to trust. */
    preselect?: string;
};

const SEARCH_DEBOUNCE_MS = 300;

export default function TrustCandidatePicker({ selected, onChange, preselect }: Readonly<Props>) {
    const dispatch = useDispatch();
    const candidates = useSelector(selectors.candidates);
    const trustedCertificates = useSelector(selectors.trustedCertificates);
    const isFetching = useSelector(selectors.isFetchingCandidates);
    const truncated = useSelector(selectors.candidatesTruncated);
    const [search, setSearch] = useState('');

    useEffect(() => {
        const timer = setTimeout(() => dispatch(actions.listCandidates({ search })), SEARCH_DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [dispatch, search]);

    const preselected = useRef(false);
    useEffect(() => {
        if (preselected.current || !preselect) return;
        preselected.current = true;
        if (!selected.includes(preselect)) onChange([...selected, preselect]);
    }, [preselect, selected, onChange]);

    // A certificate trusted since the search ran, by this dialog or meanwhile, is no longer a candidate.
    const shown = useMemo(() => {
        const trusted = new Set(trustedCertificates.map((row) => row.certificateUuid));
        return candidates.filter((candidate) => !trusted.has(candidate.uuid));
    }, [candidates, trustedCertificates]);

    // A selected certificate the current search does not list, such as one preselected from its detail, stays visible,
    // ticked or not, so it can be unticked and ticked again.
    const [pinned, setPinned] = useState<string[]>([]);
    useEffect(() => {
        const missing = selected.filter((uuid) => !pinned.includes(uuid) && !shown.some((candidate) => candidate.uuid === uuid));
        if (missing.length > 0) setPinned((current) => [...current, ...missing]);
    }, [selected, shown, pinned]);
    const unlisted = pinned.filter((uuid) => !shown.some((candidate) => candidate.uuid === uuid));

    const toggle = (uuid: string, checked: boolean) =>
        onChange(checked ? [...selected.filter((entry) => entry !== uuid), uuid] : selected.filter((entry) => entry !== uuid));

    return (
        <div className="space-y-2">
            <TextInput
                value={search}
                onChange={setSearch}
                placeholder="Search by subject"
                ariaLabel="Search certificates by subject"
                dataTestId="trusted-certificates-candidate-search"
            />
            <p className="text-xs text-content-subtle">
                CA and self-signed certificates that are not trusted yet. Archived certificates are hidden; each certificate is checked on
                its own when you add.
            </p>
            <div
                className="max-h-72 overflow-y-auto border border-divider rounded-lg divide-y divide-divider"
                data-testid="trusted-certificates-candidate-picker"
            >
                {unlisted.map((uuid) => (
                    <div key={uuid} className="px-3 py-2">
                        <Checkbox
                            id={`trusted-certificates-candidate-${uuid}`}
                            dataTestId={`trusted-certificates-candidate-${uuid}`}
                            label={`Selected certificate ${uuid}`}
                            checked={selected.includes(uuid)}
                            onChange={(checked) => toggle(uuid, checked)}
                        />
                        <p className="ml-6 text-xs text-content-subtle">Not listed by the current search.</p>
                    </div>
                ))}
                {shown.map((candidate) => (
                    <div key={candidate.uuid} className="px-3 py-2">
                        <Checkbox
                            id={`trusted-certificates-candidate-${candidate.uuid}`}
                            dataTestId={`trusted-certificates-candidate-${candidate.uuid}`}
                            label={candidate.subjectDn || candidate.uuid}
                            checked={selected.includes(candidate.uuid)}
                            onChange={(checked) => toggle(candidate.uuid, checked)}
                        />
                        <p className="ml-6 text-xs text-content-subtle break-all">
                            Issuer: {candidate.issuerDn || '-'} · Expires {dateFormatter(candidate.notAfter)}
                        </p>
                    </div>
                ))}
                {isFetching && shown.length === 0 && (
                    <div className="relative h-12">
                        <Spinner size="sm" />
                    </div>
                )}
                {!isFetching && shown.length === 0 && unlisted.length === 0 && (
                    <p className="p-3 text-sm text-content-subtle">No matching certificate.</p>
                )}
            </div>
            {truncated && (
                <p className="text-xs text-warning" data-testid="trusted-certificates-candidates-truncated">
                    More certificates match than are shown; refine the search by subject.
                </p>
            )}
        </div>
    );
}
