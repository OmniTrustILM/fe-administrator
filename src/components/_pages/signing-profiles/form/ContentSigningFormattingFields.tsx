import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import Select, { type OptionValue } from 'components/Select';
import Spinner from 'components/Spinner';
import { getEnumLabel, selectors as enumSelectors } from 'ducks/enums';
import { actions as signingProfileActions, selectors as signingProfileSelectors } from 'ducks/signing-profiles';
import { PlatformEnum, type SignatureLevel } from 'types/openapi';
import { type ContentSigningWorkflowType, workflowTypeLabels } from 'utils/signing-workflow-type';
import { formattingConnectorListError } from './formattingConnectorListError';

const connectorLabel = 'Signature Formatting Connector';

const clearedSelection = '';

/** Connector and family whose level picker showed a saved level the family no longer declares. */
interface StaleLevelChoice {
    connectorUuid: string;
    familyCode: string;
}

export interface ContentSigningFormattingDraft {
    connectorUuid?: string;
    familyCode?: string;
    level?: SignatureLevel;
}

interface Props {
    /** Type whose connectors and families the pickers offer. */
    workflowType: ContentSigningWorkflowType;
    value: ContentSigningFormattingDraft;
    /**
     * Receives the new draft. A connector change clears the family and level, and a family change clears the level;
     * an empty family or level then takes the sole choice the connector declares.
     */
    onChange: (draft: ContentSigningFormattingDraft) => void;
    /** Receives the family or level the loaded declarations lack, or nothing while they load, fail or declare the choice. */
    onSelectionErrorChange?: (error: string | undefined) => void;
    /** Profile being edited. Core authorizes the declarations fetch against it. */
    signingProfileUuid?: string;
}

/**
 * Connector, family and level pickers. The connectors offered are those that declare the workflow type, those whose declarations are unread
 * and the chosen one. The family and level pickers appear once the connector declares more than one choice. A picker that has shown a saved
 * value the connector no longer declares stays shown until the draft leaves that connector or, for the level picker, that family.
 */
export default function ContentSigningFormattingFields({
    workflowType,
    value,
    onChange,
    onSelectionErrorChange,
    signingProfileUuid,
}: Readonly<Props>) {
    const dispatch = useDispatch();
    const connectorList = useMemo(() => signingProfileSelectors.signatureFormattingConnectorListFor(workflowType), [workflowType]);
    const { connectors, isFetching: isFetchingConnectors, failure: failedConnectorsFetch } = useSelector(connectorList);
    const workflowTypesByConnector = useSelector(signingProfileSelectors.declaredWorkflowTypesByConnector);
    const isFetchingWorkflowTypes = useSelector(signingProfileSelectors.isFetchingDeclaredWorkflowTypes);
    const declarations = useSelector(signingProfileSelectors.signatureFormattingConnectorDeclarations);
    const isFetchingDeclarations = useSelector(signingProfileSelectors.isFetchingSignatureFormattingConnectorDeclarations);
    const failedDeclarationsFetch = useSelector(signingProfileSelectors.failedSignatureFormattingConnectorDeclarationsFetch);
    const levelEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.SignatureLevel));

    const { connectorUuid, familyCode, level } = value;
    const [connectorWithStaleFamily, setConnectorWithStaleFamily] = useState<string>();
    const [staleLevelChoice, setStaleLevelChoice] = useState<StaleLevelChoice>();
    if (connectorWithStaleFamily !== undefined && connectorWithStaleFamily !== connectorUuid) setConnectorWithStaleFamily(undefined);
    if (
        staleLevelChoice !== undefined &&
        (staleLevelChoice.connectorUuid !== connectorUuid || staleLevelChoice.familyCode !== familyCode)
    ) {
        setStaleLevelChoice(undefined);
    }

    useEffect(() => {
        if (!connectorUuid) return;
        dispatch(signingProfileActions.listSignatureFormattingConnectorDeclarations({ connectorUuid, signingProfileUuid }));
    }, [dispatch, connectorUuid, signingProfileUuid]);

    const connectorName = connectors.find((connector) => connector.uuid === connectorUuid)?.name ?? connectorUuid;
    const declarationsLoaded = connectorUuid !== undefined && declarations?.connectorUuid === connectorUuid;
    const connectorDeclarations = declarationsLoaded
        ? declarations.declarations.filter((declaration) => declaration.workflowType === workflowType)
        : [];
    const familyDeclaration = connectorDeclarations.find((declaration) => declaration.code === familyCode);

    const mayServeWorkflow = (uuid: string) => workflowTypesByConnector[uuid]?.includes(workflowType) ?? true;
    const connectorOptions = connectors
        .filter(({ uuid }) => uuid === connectorUuid || mayServeWorkflow(uuid))
        .map((connector) => ({ value: connector.uuid, label: connector.name }));
    if (connectorUuid && !connectors.some((connector) => connector.uuid === connectorUuid)) {
        connectorOptions.push({ value: connectorUuid, label: connectorUuid });
    }
    const isLoadingConnectors = isFetchingConnectors || isFetchingWorkflowTypes;
    const noConnectorMessage =
        isLoadingConnectors || failedConnectorsFetch ? undefined : `No connector declares ${workflowTypeLabels[workflowType]}.`;
    const familyOptions = connectorDeclarations.map((declaration) => ({ value: declaration.code, label: declaration.label }));
    const declaredLevels = familyDeclaration?.levels ?? [];
    const levelOptions = declaredLevels.map((declared) => ({
        value: declared.level,
        label: declared.name ?? getEnumLabel(levelEnum, declared.level),
    }));
    const soleFamilyCode = connectorDeclarations.length === 1 ? connectorDeclarations[0].code : undefined;
    const soleLevel = declaredLevels.length === 1 ? declaredLevels[0].level : undefined;

    useEffect(() => {
        if (!familyCode && soleFamilyCode) onChange({ connectorUuid, familyCode: soleFamilyCode });
        else if (familyDeclaration && !level && soleLevel) onChange({ connectorUuid, familyCode, level: soleLevel });
    }, [onChange, connectorUuid, familyCode, familyDeclaration, level, soleFamilyCode, soleLevel]);

    let declarationsError: string | undefined;
    if (connectorUuid && failedDeclarationsFetch?.connectorUuid === connectorUuid) {
        declarationsError = `The declarations of ${connectorName} could not be read. ${failedDeclarationsFetch.reason ?? ''}`.trim();
    } else if (declarationsLoaded && connectorDeclarations.length === 0) {
        declarationsError = `${connectorName} does not declare ${workflowTypeLabels[workflowType]}. Select the correct signing workflow.`;
    }
    const connectorErrors = [formattingConnectorListError(connectorLabel, failedConnectorsFetch), declarationsError].filter(Boolean);
    const connectorError = connectorErrors.length > 0 ? connectorErrors.join(' ') : undefined;
    const familyUndeclared = declarationsLoaded && familyCode !== undefined && !familyDeclaration;
    const levelUndeclared =
        level !== undefined && familyDeclaration !== undefined && !declaredLevels.some((declared) => declared.level === level);
    const familyError = familyUndeclared
        ? `${connectorName} no longer declares the ${workflowTypeLabels[workflowType]} family ${familyCode}.`
        : undefined;
    const levelError =
        levelUndeclared && familyDeclaration
            ? `${familyDeclaration.label} of ${connectorName} no longer declares the level ${getEnumLabel(levelEnum, level ?? '')}.`
            : undefined;
    const selectionError = familyError ?? levelError;
    const familyPickerShown = connectorDeclarations.length > 1 || familyUndeclared || connectorWithStaleFamily !== undefined;
    const levelPickerShown = declaredLevels.length > 1 || levelUndeclared || staleLevelChoice !== undefined;

    useEffect(() => {
        if (familyUndeclared && connectorUuid) setConnectorWithStaleFamily(connectorUuid);
    }, [familyUndeclared, connectorUuid]);

    useEffect(() => {
        if (levelUndeclared && connectorUuid && familyCode) setStaleLevelChoice({ connectorUuid, familyCode });
    }, [levelUndeclared, connectorUuid, familyCode]);

    useEffect(() => {
        onSelectionErrorChange?.(selectionError);
    }, [onSelectionErrorChange, selectionError]);

    const selectConnector = (selected: SelectEmission) => {
        const next = selectedCodeOrUndefined(selected);
        if (next === connectorUuid) return;
        onChange({ connectorUuid: next });
    };
    const selectFamily = (selected: SelectEmission) => {
        const next = selectedCodeOrUndefined(selected);
        if (next !== familyCode) onChange({ connectorUuid, familyCode: next });
    };
    const selectLevel = (selected: SelectEmission) => {
        const code = selectedCodeOrUndefined(selected);
        const next = declaredLevels.find((declared) => declared.level === code)?.level;
        if (next !== level) onChange({ connectorUuid, familyCode, level: next });
    };

    return (
        <div className="relative space-y-4">
            <Select
                id="contentSigningFormattingConnector"
                label={connectorLabel}
                required
                value={connectorUuid ?? clearedSelection}
                onChange={selectConnector}
                options={connectorOptions}
                placeholder="Select a connector…"
                noOptionsMessage={noConnectorMessage}
                isClearable
                isDisabled={isLoadingConnectors}
                placement="bottom"
                error={connectorError}
            />
            {familyPickerShown && (
                <Select
                    id="signatureFamily"
                    label="Signature Family"
                    required
                    value={familyCode ?? clearedSelection}
                    onChange={selectFamily}
                    options={familyOptions}
                    placeholder="Select a family…"
                    placement="bottom"
                    error={familyError}
                />
            )}
            {levelPickerShown && (
                <Select
                    id="signatureLevel"
                    label="Signature Level"
                    required
                    value={level ?? clearedSelection}
                    onChange={selectLevel}
                    options={levelOptions}
                    placeholder="Select a level…"
                    placement="bottom"
                    error={levelError}
                />
            )}
            <Spinner active={isFetchingDeclarations} />
        </div>
    );
}

type SelectEmission = OptionValue | { value: OptionValue } | null;

function selectedCodeOrUndefined(selected: SelectEmission): string | undefined {
    return typeof selected === 'string' && selected !== clearedSelection ? selected : undefined;
}
