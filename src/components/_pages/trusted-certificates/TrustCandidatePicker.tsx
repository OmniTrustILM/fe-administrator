import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import Button from 'components/Button';
import Checkbox from 'components/Checkbox';
import Spinner from 'components/Spinner';
import TextInput from 'components/TextInput';
import { actions, selectors, TRUST_CANDIDATES_PAGE_SIZE } from 'ducks/trusted-certificates';
import type { CertificateListResponseModel } from 'types/certificate';
import { dateFormatter } from 'utils/dateUtil';

type Props = {
    selected: string[];
    onChange: (selected: string[]) => void;
};

const SEARCH_DEBOUNCE_MS = 300;

export default function TrustCandidatePicker({ selected, onChange }: Readonly<Props>) {
    const dispatch = useDispatch();
    const shown = useSelector(selectors.candidates);
    const total = useSelector(selectors.candidatesTotal);
    const isFetching = useSelector(selectors.isFetchingCandidates);
    // A tick made while an add runs would be dropped by its result, which narrows the selection to what it refused.
    const isAdding = useSelector(selectors.isAdding);
    const preselectedCandidate = useSelector(selectors.preselectedCandidate);
    // Bumped by an add, after which a certificate it trusted no longer matches the search.
    const refreshToken = useSelector(selectors.listRefreshToken);
    const [search, setSearch] = useState('');
    const [query, setQuery] = useState({ search: '', pageNumber: 1 });

    useEffect(() => {
        const timer = setTimeout(
            () => setQuery((current) => (current.search === search ? current : { search, pageNumber: 1 })),
            SEARCH_DEBOUNCE_MS,
        );
        return () => clearTimeout(timer);
    }, [search]);

    // Core searches the whole inventory, so every page holds only certificates not trusted yet, among those the user may see.
    // biome-ignore lint/correctness/useExhaustiveDependencies: the token is read for its change alone, to search again
    useEffect(() => {
        dispatch(actions.listCandidates(query));
    }, [dispatch, query, refreshToken]);

    const firstShown = (query.pageNumber - 1) * TRUST_CANDIDATES_PAGE_SIZE + 1;
    const lastShown = Math.min(query.pageNumber * TRUST_CANDIDATES_PAGE_SIZE, total);
    const turnPage = (pageNumber: number) => setQuery((current) => ({ ...current, pageNumber }));

    // A selected certificate the current page does not list, such as one preselected from its detail or ticked on another
    // page, stays visible, ticked or not, so it can be unticked and ticked again.
    const [pinned, setPinned] = useState<string[]>([]);
    useEffect(() => {
        const missing = selected.filter((uuid) => !pinned.includes(uuid) && !shown.some((candidate) => candidate.uuid === uuid));
        if (missing.length > 0) setPinned((current) => [...current, ...missing]);
    }, [selected, shown, pinned]);
    const unlisted = pinned.filter((uuid) => !shown.some((candidate) => candidate.uuid === uuid));

    // A pinned row is named from the last page that listed it, or from the preselected certificate's own read. Runs only
    // when either changes: the page and the read can hold the same certificate as two objects, so no merge settles both.
    const [known, setKnown] = useState<Record<string, CertificateListResponseModel>>({});
    useEffect(() => {
        const listed = [...shown, ...(preselectedCandidate ? [preselectedCandidate] : [])];
        if (listed.length > 0) {
            setKnown((current) => ({ ...current, ...Object.fromEntries(listed.map((candidate) => [candidate.uuid, candidate])) }));
        }
    }, [shown, preselectedCandidate]);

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
                            label={known[uuid]?.subjectDn || `Selected certificate ${uuid}`}
                            checked={selected.includes(uuid)}
                            disabled={isAdding}
                            onChange={(checked) => toggle(uuid, checked)}
                        />
                        <p className="ml-6 text-xs text-content-subtle break-all">
                            {known[uuid]
                                ? `Issuer: ${known[uuid].issuerDn || '-'} · Expires ${dateFormatter(known[uuid].notAfter)} · not on this page of the search`
                                : 'Not on this page of the search.'}
                        </p>
                    </div>
                ))}
                {shown.map((candidate) => (
                    <div key={candidate.uuid} className="px-3 py-2">
                        <Checkbox
                            id={`trusted-certificates-candidate-${candidate.uuid}`}
                            dataTestId={`trusted-certificates-candidate-${candidate.uuid}`}
                            label={candidate.subjectDn || candidate.uuid}
                            checked={selected.includes(candidate.uuid)}
                            disabled={isAdding}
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
            {total > TRUST_CANDIDATES_PAGE_SIZE && (
                <div className="flex items-center justify-between gap-2 text-xs text-content-subtle">
                    <span data-testid="trusted-certificates-candidates-range">
                        {firstShown}–{lastShown} of {total}
                    </span>
                    <div className="flex gap-2">
                        <Button
                            variant="outline"
                            color="secondary"
                            disabled={query.pageNumber === 1 || isFetching}
                            onClick={() => turnPage(query.pageNumber - 1)}
                            data-testid="trusted-certificates-candidates-previous"
                        >
                            Previous
                        </Button>
                        <Button
                            variant="outline"
                            color="secondary"
                            disabled={lastShown >= total || isFetching}
                            onClick={() => turnPage(query.pageNumber + 1)}
                            data-testid="trusted-certificates-candidates-next"
                        >
                            Next
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}
