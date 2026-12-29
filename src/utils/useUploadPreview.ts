import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { actions as inspectionActions, selectors as inspectionSelectors } from 'ducks/inspections';
import type { CertificateDetailResponseModel } from 'types/certificate';
import { InspectedEntryKind, Resource, ResourceAction } from 'types/openapi';
import { isBlankUploadContent } from 'utils/certificate';
import { type PreviewKind, previewContent, previewOf } from 'utils/upload-preview';
import { useActionAvailability } from 'utils/useActionAvailability';

// Every inspection writes an audit record, so typed text is inspected only once typing pauses.
const INSPECTION_DELAY_MS = 500;

const UNREADABLE: Record<PreviewKind, string> = {
    [InspectedEntryKind.Certificate]: 'The file could not be read as a certificate.',
    [InspectedEntryKind.SigningRequest]: 'The content could not be read as a certificate request.',
};

/**
 * Previews uploaded content, given in Base64, through the inspection API. A user who may neither create certificates nor
 * import keys may not inspect, and gets no preview and no error.
 */
export function useUploadPreview(
    kind: PreviewKind,
    enabled = true,
): {
    preview: CertificateDetailResponseModel | undefined;
    error: string | undefined;
    load: (content: string) => void;
    clear: () => void;
} {
    const dispatch = useDispatch();
    const mayCreate = useActionAvailability(Resource.Certificates)(ResourceAction.Create).available;
    const mayImport = useActionAvailability(Resource.Keys)(ResourceAction.ImportKey).available;
    const allowed = mayCreate || mayImport;
    const inspection = useSelector(inspectionSelectors.inspection);
    const inspectionError = useSelector(inspectionSelectors.inspectionError);
    const inspectionErrorStatus = useSelector(inspectionSelectors.inspectionErrorStatus);

    // An object, so that content cleared and loaded again in one go still counts as a change.
    const [loaded, setLoaded] = useState<{ content?: string }>({});
    const contentRef = useRef<string>(undefined);

    const replace = useCallback(
        (content: string | undefined) => {
            if (content === contentRef.current) return;
            contentRef.current = content;
            setLoaded({ content });
            dispatch(inspectionActions.resetInspection());
        },
        [dispatch],
    );
    const load = useCallback((content: string) => replace(isBlankUploadContent(content) ? undefined : content), [replace]);
    const clear = useCallback(() => replace(undefined), [replace]);

    useEffect(() => {
        dispatch(inspectionActions.resetInspection());
        return () => {
            dispatch(inspectionActions.resetInspection());
        };
    }, [dispatch]);

    const request = useMemo(
        () => (loaded.content !== undefined && enabled && allowed ? { content: loaded.content, kind } : undefined),
        [loaded, kind, enabled, allowed],
    );
    // The store's answer is shown only while the request it was sent for is still the current one.
    const [sent, setSent] = useState<typeof request>();

    useEffect(() => {
        if (!request) return;
        const timer = setTimeout(() => {
            dispatch(inspectionActions.inspectFile({ inspectionRequestDto: { file: previewContent(request.content, request.kind) } }));
            setSent(request);
        }, INSPECTION_DELAY_MS);
        return () => {
            clearTimeout(timer);
            dispatch(inspectionActions.resetInspection());
        };
    }, [request, dispatch]);

    const answered = !!request && sent === request;
    const preview = answered && inspection ? previewOf(inspection, kind) : undefined;
    // An entry of a type without a preview, such as a card verifiable certificate, was read all the same.
    const unreadable = inspectionErrorStatus === 422 || (!!inspection && !inspection.entries.some((entry) => entry.kind === kind));
    let error: string | undefined;
    if (answered) error = unreadable ? UNREADABLE[kind] : inspectionError;

    return { preview, error, load, clear };
}
