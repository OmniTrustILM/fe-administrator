import { isValidElement, useState } from 'react';
import { Provider, useSelector } from 'react-redux';
import GlobalModal from 'components/GlobalModal';
import { actions as certificateActions, initialState as certificatesInitialState, slice } from 'ducks/certificates';
import { testInitialState } from 'ducks/test-reducers';
import { selectors as userInterfaceSelectors } from 'ducks/user-interface';
import type { CertificateAsn1Dto } from 'types/openapi';
import { overlaySliceReducer, useRecordingStore } from 'utils/test-helpers';

import Asn1Dialog from 'components/_pages/certificates/Asn1Dialog/Asn1Dialog';

const reducer = overlaySliceReducer('certificates', slice.reducer, [
    certificateActions.getCertificateAsn1,
    certificateActions.getCertificateAsn1Success,
    certificateActions.getCertificateAsn1Failure,
    certificateActions.clearCertificateAsn1,
]);

/** What the action that opened the modal carried as its content. */
function ModalContent() {
    const { content } = useSelector(userInterfaceSelectors.selectGlobalModal);
    return <output data-testid="modal-content">{isValidElement(content) && JSON.stringify(content.props)}</output>;
}

export type Asn1DialogWithStoreProps = Readonly<{
    /** Which dialogs are mounted: the certificate's, the request's, or both. */
    dialogs?: ('certificate' | 'request')[];
    /** An answer the store holds before anything is clicked. */
    stored?: { uuid: string; asn1: CertificateAsn1Dto };
}>;

export default function Asn1DialogWithStore({ dialogs = ['certificate'], stored }: Asn1DialogWithStoreProps) {
    const [preloadedState] = useState(() => ({
        certificates: { ...testInitialState.certificates, ...certificatesInitialState, certificateAsn1: stored },
    }));
    const { store, dispatched } = useRecordingStore(preloadedState, 'certificates/', reducer);
    const [certificateUuid, setCertificateUuid] = useState('cert-1');
    const [mounted, setMounted] = useState(dialogs);

    const answer = (uuid: string, asn1: CertificateAsn1Dto) => () =>
        store.dispatch(certificateActions.getCertificateAsn1Success({ uuid, asn1 }));
    const both = {
        certificate: { type: 'UTF8String', value: 'certificate structure' },
        certificateRequest: { type: 'UTF8String', value: 'request structure' },
    };

    return (
        <Provider store={store}>
            {mounted.map((dialog) => (
                <div key={dialog} data-testid={dialog}>
                    <Asn1Dialog certificateUuid={certificateUuid} isCSR={dialog === 'request'} />
                </div>
            ))}
            <GlobalModal />
            <ModalContent />
            {/* Stand-ins for the epic's outcomes and for the page around the dialog. */}
            <button type="button" onClick={answer(certificateUuid, both)}>
                answer
            </button>
            <button type="button" onClick={answer('cert-1', both)}>
                answer for the first
            </button>
            <button type="button" onClick={answer('cert-9', both)}>
                answer for another
            </button>
            <button type="button" onClick={answer(certificateUuid, {})}>
                answer without structures
            </button>
            <button type="button" onClick={() => store.dispatch(certificateActions.getCertificateAsn1Failure({ error: 'nope' }))}>
                fail
            </button>
            <button type="button" onClick={() => setCertificateUuid('cert-2')}>
                next certificate
            </button>
            {dialogs.map((dialog) => (
                <button key={dialog} type="button" onClick={() => setMounted((shown) => shown.filter((each) => each !== dialog))}>
                    unmount {dialog}
                </button>
            ))}
            <output data-testid="dispatched">{dispatched.map((action) => action.type.replace('certificates/', '')).join(' ')}</output>
            <output data-testid="requested">
                {JSON.stringify(dispatched.filter(certificateActions.getCertificateAsn1.match).map((action) => action.payload.uuid))}
            </output>
        </Provider>
    );
}
