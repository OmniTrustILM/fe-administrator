import { useState } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { actions as inspectionActions } from 'ducks/inspections';
import type { InspectionResponseDto } from 'types/openapi';
import { useRecordingStore } from 'utils/test-helpers';
import { profileWith, uploadPreviewReducer } from 'utils/useUploadPreview-harness';

import CertificateUploadDialog from 'components/_pages/certificates/CertificateUploadDialog';

export type CertificateUploadDialogWithStoreProps = Readonly<{
    /** What the signed-in user holds. */
    granted?: Parameters<typeof profileWith>;
    /** The answer the "answer" button gives the running inspection. */
    inspection?: InspectionResponseDto;
}>;

export default function CertificateUploadDialogWithStore({
    granted = ['createCertificates'],
    inspection,
}: CertificateUploadDialogWithStoreProps) {
    const [preloadedState] = useState(() => ({ auth: { profile: profileWith(...granted) } }));
    const { store, dispatched } = useRecordingStore(preloadedState, 'inspections/', uploadPreviewReducer);
    const [uploaded, setUploaded] = useState('');

    return (
        <Provider store={store}>
            <MemoryRouter>
                <CertificateUploadDialog
                    showCustomAttributes={false}
                    onCancel={() => {}}
                    onUpload={(data) => setUploaded(JSON.stringify(data))}
                />
                {/* Stand-ins for the epic's outcomes. */}
                <button type="button" onClick={() => store.dispatch(inspectionActions.inspectFileSuccess({ inspection: inspection! }))}>
                    answer
                </button>
                <button
                    type="button"
                    onClick={() => store.dispatch(inspectionActions.inspectFileFailure({ error: 'No keystore there', status: 422 }))}
                >
                    refuse
                </button>
                <output data-testid="uploaded">{uploaded}</output>
                <output data-testid="inspected">
                    {JSON.stringify(
                        dispatched.filter(inspectionActions.inspectFile.match).map((action) => action.payload.inspectionRequestDto.file),
                    )}
                </output>
            </MemoryRouter>
        </Provider>
    );
}
