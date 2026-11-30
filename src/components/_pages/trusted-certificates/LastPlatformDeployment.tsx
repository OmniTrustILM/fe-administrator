import { useSelector } from 'react-redux';

import Callout from 'components/Callout';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { PlatformEnum, TrustedCertificateApplyState } from 'types/openapi';
import type { TrustedCertificateLastApplyModel } from 'types/trusted-certificates';
import { dateFormatter } from 'utils/dateUtil';

type Props = {
    lastApply: TrustedCertificateLastApplyModel;
};

const TEST_ID = 'trusted-certificates-last-deployment';

/**
 * The last deployment of the trusted certificates to the platform. A failed one is a callout naming the deployment ID
 * to quote to support, since the platform's own error text never reaches ILM; any other is a quiet line.
 */
export default function LastPlatformDeployment({ lastApply }: Readonly<Props>) {
    const applyStateEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.TrustedCertificateApplyState));
    const finished = lastApply.finishedAt ? `, finished ${dateFormatter(lastApply.finishedAt)}` : '';
    const summary = `Last platform deployment ${lastApply.deploymentId}: ${getEnumLabel(applyStateEnum, lastApply.state)}, started ${dateFormatter(lastApply.startedAt)}${finished}.`;

    if (lastApply.state === TrustedCertificateApplyState.Failed) {
        return (
            <Callout severity="danger" dataTestId={TEST_ID}>
                <p className="font-medium">{summary}</p>
                <p>Quote the deployment ID when you contact support. Re-apply on a failed row starts a new deployment.</p>
            </Callout>
        );
    }
    return (
        <p className="text-sm text-content-subtle" data-testid={TEST_ID}>
            {summary}
        </p>
    );
}
