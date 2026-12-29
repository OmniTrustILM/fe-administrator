import { Activity, useState } from 'react';
import { Provider, useDispatch } from 'react-redux';
import { actions as authActions, slice as authSlice } from 'ducks/auth';
import { actions as inspectionActions, slice as inspectionSlice } from 'ducks/inspections';
import type { UserProfileDetailModel } from 'types/auth';
import { InspectedEntryKind, type InspectionResponseDto, Resource, ResourceAction } from 'types/openapi';
import { overlaySliceReducer, useRecordingStore } from 'utils/test-helpers';
import type { PreviewKind } from 'utils/upload-preview';
import { useUploadPreview } from 'utils/useUploadPreview';

export const profileWith = (...granted: Array<'createCertificates' | 'importKeys'>): UserProfileDetailModel =>
    ({
        username: 'uploader',
        permissions: {
            allowedListings: [],
            allowedActions: [
                ...(granted.includes('createCertificates') ? [{ resource: Resource.Certificates, actions: [ResourceAction.Create] }] : []),
                ...(granted.includes('importKeys') ? [{ resource: Resource.Keys, actions: [ResourceAction.ImportKey] }] : []),
            ],
        },
    }) as unknown as UserProfileDetailModel;

const authReducer = overlaySliceReducer('auth', authSlice.reducer, [authActions.getProfileSuccess]);

export const uploadPreviewReducer = overlaySliceReducer(
    'inspections',
    inspectionSlice.reducer,
    [
        inspectionActions.inspectFile,
        inspectionActions.inspectFileSuccess,
        inspectionActions.inspectFileFailure,
        inspectionActions.resetInspection,
    ],
    authReducer,
);

export type HarnessProps = Readonly<{
    kind?: PreviewKind;
    /** What the signed-in user holds; `undefined` leaves the profile unread. */
    granted?: Array<'createCertificates' | 'importKeys'>;
    /** One button each, which loads that content. */
    contents: string[];
    /** The answer the "answer" button gives the running inspection. */
    inspection?: InspectionResponseDto;
}>;

/** Stand-ins for the outcomes of the running inspection. */
export function InspectionOutcomes({ inspection }: Readonly<{ inspection?: InspectionResponseDto }>) {
    const dispatch = useDispatch();
    return (
        <>
            <button
                type="button"
                data-testid="simulate-inspection-answer"
                onClick={() => dispatch(inspectionActions.inspectFileSuccess({ inspection: inspection! }))}
            >
                inspection answer
            </button>
            <button
                type="button"
                data-testid="simulate-inspection-refusal"
                onClick={() => dispatch(inspectionActions.inspectFileFailure({ error: 'No request there', status: 422 }))}
            >
                inspection refusal
            </button>
        </>
    );
}

function Preview({ kind: initialKind = InspectedEntryKind.Certificate, contents, inspection }: HarnessProps) {
    const dispatch = useDispatch();
    const [kind, setKind] = useState<PreviewKind>(initialKind);
    const [enabled, setEnabled] = useState(true);
    const { preview, error, load, clear } = useUploadPreview(kind, enabled);
    // Callers put both callbacks in effect dependencies, so they must not change between renders.
    const [first] = useState({ load, clear });
    const stable = first.load === load && first.clear === clear;

    const button = (name: string, onClick: () => void) => (
        <button type="button" key={name} onClick={onClick}>
            {name}
        </button>
    );

    return (
        <>
            {contents.map((content, index) => button(`load ${index}`, () => load(content)))}
            {button('clear', clear)}
            {button('clear and load 0', () => {
                clear();
                load(contents[0]);
            })}
            {button('toggle enabled', () => setEnabled((value) => !value))}
            {button('switch kind', () =>
                setKind((value) =>
                    value === InspectedEntryKind.Certificate ? InspectedEntryKind.SigningRequest : InspectedEntryKind.Certificate,
                ),
            )}
            {button('grant', () => dispatch(authActions.getProfileSuccess({ profile: profileWith('createCertificates') })))}
            {button('answer', () => dispatch(inspectionActions.inspectFileSuccess({ inspection: inspection! })))}
            {button('refuse', () => dispatch(inspectionActions.inspectFileFailure({ error: 'No keystore there', status: 422 })))}
            {button('fail', () => dispatch(inspectionActions.inspectFileFailure({ error: 'The server is away', status: 500 })))}
            <output data-testid="preview">{preview ? JSON.stringify([preview.subjectDn, preview.issuerDn]) : ''}</output>
            <output data-testid="error">{error ?? ''}</output>
            <output data-testid="stable">{String(stable)}</output>
        </>
    );
}

export function UseUploadPreviewWithStore({ granted, ...props }: HarnessProps) {
    const [preloadedState] = useState(() => ({ auth: { profile: granted && profileWith(...granted) } }));
    const { store, dispatched } = useRecordingStore(preloadedState, 'inspections/', uploadPreviewReducer);
    const [mounted, setMounted] = useState(true);
    const [hidden, setHidden] = useState(false);

    return (
        <Provider store={store}>
            {/* Hiding cleans the effects up and showing runs them again, with the state kept, as StrictMode does in development. */}
            <Activity mode={hidden ? 'hidden' : 'visible'}>{mounted && <Preview {...props} />}</Activity>
            <button type="button" onClick={() => setHidden((value) => !value)}>
                toggle hidden
            </button>
            <button type="button" onClick={() => setMounted(false)}>
                unmount
            </button>
            <output data-testid="inspected">
                {JSON.stringify(dispatched.filter(inspectionActions.inspectFile.match).map((action) => action.payload))}
            </output>
            <output data-testid="resets">{dispatched.filter(inspectionActions.resetInspection.match).length}</output>
        </Provider>
    );
}
