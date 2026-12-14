import Button from 'components/Button';
import Callout from 'components/Callout';
import PdfPageView from 'components/PdfPageView';
import RefusalCauses from 'components/RefusalCauses';
import type { SignDocumentOutcome } from 'ducks/native-signing';
import { useMemo } from 'react';
import { Link } from 'react-router';
import type { SignDocumentResult } from 'types/openapi';
import { base64ToBytes } from 'utils/base64Bytes';
import { triggerBlobDownload } from 'utils/download';
import { isPdf } from 'utils/pdf/pdfDocument';
import type { ListedCause } from 'utils/refusal';
import type { PdfView } from './PageControls';
import { signedFileNameOf } from './signDocumentRequest';
import { usePdfDocument } from './usePdfDocument';

type Props = {
    outcome: SignDocumentOutcome;
    inputName: string;
    view: PdfView;
    /** Whether the profile keeps a signing record of each signing, where an unknown outcome can be checked. */
    recordsSignings: boolean;
    /** The causes of a refusal that no field shows, under the label of the attribute each names. */
    listedCauses: ListedCause[];
};

/**
 * How the signing ended: the signed output to download, with a preview when it is a PDF, Core's summary of a refusal with the causes no
 * field shows, or an unknown outcome that points to the signing records. A preview is a sibling of the download, so a grid can start it level with the input.
 */
export default function SignResultPane({ outcome, inputName, view, recordsSignings, listedCauses }: Readonly<Props>) {
    switch (outcome.kind) {
        case 'signed':
            return <SignedOutput result={outcome.result} inputName={inputName} view={view} />;
        case 'failed':
            return (
                <Callout severity="danger" role="alert" dataTestId="sign-failed">
                    <p className="font-medium">Signing was refused ({outcome.status}).</p>
                    <RefusalCauses detail={outcome.refusal?.detail} causes={listedCauses} />
                </Callout>
            );
        case 'unknown':
            return (
                <Callout severity="warning" role="alert" dataTestId="sign-unknown">
                    <p>
                        The signing outcome could not be confirmed, so the document may or may not have been signed. Signing it again would
                        be a new signing.{' '}
                        {recordsSignings ? (
                            <>
                                Check the <Link to="/signingrecords">signing records</Link> instead.
                            </>
                        ) : (
                            'This profile keeps no signing records to check.'
                        )}
                    </p>
                    <RefusalCauses detail={outcome.refusal?.detail} causes={listedCauses} />
                </Callout>
            );
    }
}

function SignedOutput({ result, inputName, view }: Readonly<{ result: SignDocumentResult; inputName: string; view: PdfView }>) {
    const output = useMemo(() => base64ToBytes(result.output), [result.output]);
    const outputIsPdf = isPdf(output);
    const { pdf, failed } = usePdfDocument(outputIsPdf ? output : undefined);
    const fileName = signedFileNameOf(inputName, result.mediaType);

    return (
        <>
            <div className="space-y-3 pb-3" data-testid="signed-output">
                <Callout severity="success" role="status" dataTestId="sign-succeeded">
                    Signed as {result.mediaType}.
                </Callout>
                <Button type="button" onClick={() => triggerBlobDownload(new Blob([output], { type: result.mediaType }), fileName)}>
                    Download {fileName}
                </Button>
                {failed && <p className="text-sm text-danger">The signed PDF cannot be previewed. Its download is unaffected.</p>}
            </div>
            {pdf && (
                <div className="overflow-auto" data-testid="signed-preview">
                    <PdfPageView pdf={pdf} pageNumber={Math.min(view.pageNumber, pdf.numPages)} scale={view.scale} />
                </div>
            )}
        </>
    );
}
