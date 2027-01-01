import { type ReactElement, useEffect, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router';
import AttributeViewer from 'components/Attributes/AttributeViewer';
import CustomTable, { type TableDataRow } from 'components/CustomTable';
import Widget from 'components/Widget';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { actions as signingProfileActions, selectors as signingProfileSelectors } from 'ducks/signing-profiles';
import { PlatformEnum, Resource, SignatureLevel } from 'types/openapi';
import { workflowTypeLabels } from 'utils/signing-workflow-type';
import type { ContentSigningWorkflowDto } from 'utils/type-guards';
import { createWidgetDetailHeaders } from 'utils/widget';
import { embedsTimestamp } from 'components/_pages/signing-profiles/form/ContentSigningWorkflowFields';
import { permissionTitleOf } from 'components/_pages/signing-profiles/form/signingRequestAttributePermissions';
import { absent, chips } from './detailCells';

interface Props {
    workflow: ContentSigningWorkflowDto;
    /** Profile shown. Core authorizes the connector's declarations fetch against it. */
    signingProfileUuid: string;
}

/**
 * Shows the family label and Core's name for the level, or the family code and level label when Core's declarations are unavailable.
 * The level row hides only once the declarations show a SIGNED-only family, which has no level to choose.
 */
export default function ContentSigningWorkflowDetail({ workflow, signingProfileUuid }: Readonly<Props>): ReactElement {
    const dispatch = useDispatch();
    const declarations = useSelector(signingProfileSelectors.signatureFormattingConnectorDeclarations);
    const levelEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.SignatureLevel));
    const listedFor = useSelector(signingProfileSelectors.contentSigningAttributesListedFor);
    const listedSigningRequestAttributes = useSelector(signingProfileSelectors.contentSigningRequestAttributeDescriptors);
    const connector = workflow.signatureFormattingConnector;
    const { family, level } = workflow;

    useEffect(() => {
        if (connector) {
            dispatch(
                signingProfileActions.listSignatureFormattingConnectorDeclarations({ connectorUuid: connector.uuid, signingProfileUuid }),
            );
        }
    }, [dispatch, connector, signingProfileUuid]);

    useEffect(() => {
        if (connector && family && level) {
            dispatch(
                signingProfileActions.listContentSigningProfileAttributes({
                    connectorUuid: connector.uuid,
                    family,
                    level,
                    signingProfileUuid,
                }),
            );
        }
    }, [dispatch, connector, family, level, signingProfileUuid]);

    const headers = useMemo(() => createWidgetDetailHeaders(), []);

    const rows: TableDataRow[] = useMemo(() => {
        const connectorDeclarations = connector && declarations?.connectorUuid === connector.uuid ? declarations.declarations : [];
        const familyDeclaration = connectorDeclarations.find(
            (declaration) => declaration.code === workflow.family && declaration.workflowType === workflow.type,
        );
        const levelName = familyDeclaration?.levels.find((declared) => declared.level === workflow.level)?.name;
        const declaresSignedAlone = familyDeclaration?.levels.every((declared) => declared.level === SignatureLevel.Signed) ?? false;
        const levelRows: TableDataRow[] =
            workflow.level && (embedsTimestamp(workflow.level) || !declaresSignedAlone)
                ? [{ id: 'level', columns: ['Signature Level', levelName ?? getEnumLabel(levelEnum, workflow.level)] }]
                : [];
        const timestampSource = workflow.timestampSource?.signingProfile;
        const allowedSigningRequestAttributes = workflow.allowedSigningRequestAttributes ?? [];
        const listsThisWorkflow =
            listedFor?.connectorUuid === connector?.uuid && listedFor?.family === workflow.family && listedFor?.level === workflow.level;
        const signingRequestAttributeDescriptors = listsThisWorkflow ? listedSigningRequestAttributes : [];
        const timestampSourceRows: TableDataRow[] = embedsTimestamp(workflow.level ?? '')
            ? [
                  {
                      id: 'timestampSource',
                      columns: [
                          'Timestamp Source',
                          timestampSource ? (
                              <Link key="value" to={`/${Resource.SigningProfiles.toLowerCase()}/detail/${timestampSource.uuid}`}>
                                  {timestampSource.name}
                              </Link>
                          ) : (
                              absent('None')
                          ),
                      ],
                  },
              ]
            : [];

        return [
            {
                id: 'connectorName',
                columns: [
                    'Signature Formatting Connector',
                    connector ? (
                        <Link key="value" to={`/${Resource.Connectors.toLowerCase()}/detail/${connector.uuid}`}>
                            {connector.name}
                        </Link>
                    ) : (
                        absent('Not configured')
                    ),
                ],
            },
            { id: 'connectorUuid', columns: ['Signature Formatting Connector UUID', connector?.uuid ?? absent('—')] },
            { id: 'family', columns: ['Signature Family', familyDeclaration?.label ?? (workflow.family || absent('—'))] },
            ...levelRows,
            ...timestampSourceRows,
            {
                id: 'allowedSigningRequestAttributes',
                columns: [
                    'Allowed Signing Request Attributes',
                    allowedSigningRequestAttributes.length > 0
                        ? chips(allowedSigningRequestAttributes, (name) => permissionTitleOf(name, signingRequestAttributeDescriptors))
                        : absent('None'),
                ],
            },
        ];
    }, [workflow, connector, declarations, levelEnum, listedFor, listedSigningRequestAttributes]);

    const attributes = workflow.signatureFormattingConnectorAttributes ?? [];

    return (
        <>
            <Widget title={`${workflowTypeLabels[workflow.type]} Workflow Configuration`} titleSize="large">
                <CustomTable headers={headers} data={rows} />
            </Widget>
            {attributes.length > 0 && (
                <Widget title="Signature Formatting Connector Attributes" titleSize="large">
                    <AttributeViewer attributes={attributes} />
                </Widget>
            )}
        </>
    );
}
