import { useCallback, useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import Button from 'components/Button';
import Spinner from 'components/Spinner';
import Asn1Tree from 'components/_pages/certificates/Asn1Dialog/Asn1Tree';
import { actions as certificateActions, selectors as certificateSelectors } from 'ducks/certificates';
import { actions as userInterfaceActions } from 'ducks/user-interface';
import type { CertificateAsn1Dto } from 'types/openapi';

type Props = Readonly<{
    certificateUuid: string;
    isCSR?: boolean;
}>;

// The modal content travels in an action, so it reads the structure from the store instead of holding it.
function Asn1Content({ certificateUuid, field }: Readonly<{ certificateUuid: string; field: keyof CertificateAsn1Dto }>) {
    const answer = useSelector(certificateSelectors.certificateAsn1);
    const root = answer?.uuid === certificateUuid ? answer.asn1[field] : undefined;
    return root ? <Asn1Tree root={root} /> : null;
}

export default function Asn1Dialog({ certificateUuid, isCSR }: Props) {
    const dispatch = useDispatch();
    const answer = useSelector(certificateSelectors.certificateAsn1);
    const isFetching = useSelector(certificateSelectors.isFetchingAsn1);
    const field = isCSR ? 'certificateRequest' : 'certificate';
    // How far this dialog got with its own click; the store is shared with the other dialog.
    const phase = useRef<'reading' | 'shown'>(undefined);

    const release = useCallback(() => {
        if (!phase.current) return;
        if (phase.current === 'shown') dispatch(userInterfaceActions.hideGlobalModal());
        phase.current = undefined;
        dispatch(certificateActions.clearCertificateAsn1());
    }, [dispatch]);

    // biome-ignore lint/correctness/useExhaustiveDependencies: another certificate must release what was opened for this one
    useEffect(() => release, [certificateUuid, release]);

    useEffect(() => {
        if (phase.current !== 'reading' || isFetching) return;
        if (answer?.uuid !== certificateUuid || !answer.asn1[field]) {
            release();
            return;
        }
        phase.current = 'shown';
        dispatch(
            userInterfaceActions.showGlobalModal({
                isOpen: true,
                size: 'xl',
                title: 'ASN.1 Structure',
                content: <Asn1Content certificateUuid={certificateUuid} field={field} />,
                showCloseButton: true,
                cancelButtonCallback: release,
            }),
        );
    }, [answer, isFetching, certificateUuid, field, dispatch, release]);

    return (
        <>
            <Spinner active={isFetching} />
            <Button
                variant="transparent"
                disabled={isFetching}
                onClick={() => {
                    phase.current = 'reading';
                    dispatch(certificateActions.getCertificateAsn1({ uuid: certificateUuid }));
                }}
                title="Show ASN.1 Structure"
                className="text-brand !p-0 hover:bg-transparent"
            >
                Show
            </Button>
        </>
    );
}
