import AttributeEditor from 'components/Attributes/AttributeEditor';

import ProgressButton from 'components/ProgressButton';
import Widget from 'components/Widget';

import { actions as certificateActions, selectors as certificateSelectors } from 'ducks/certificates';
import { actions as connectorActions } from 'ducks/connectors';
import { selectors as cryptographyOperationSelectors } from 'ducks/cryptographic-operations';
import { actions as raProfileActions, selectors as raProfileSelectors } from 'ducks/ra-profiles';
import { actions as tokenProfileActions } from 'ducks/token-profiles';
import { actions as userActions, selectors as userSelectors } from 'ducks/users';
import { actions as certificateGroupActions, selectors as certificateGroupSelectors } from 'ducks/certificateGroups';
import type * as React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router';

import Button from 'components/Button';
import { Controller, FormProvider, useForm, type UseFormReturn, useWatch } from 'react-hook-form';

import { type AttributeDescriptorModel, isDataAttributeModel } from 'types/attributes';
import { splitAttributeValidationErrors } from 'utils/raProfileValidation';
import type { CertificateDetailResponseModel } from '../../../../types/certificate';
import { CVC_REQUEST_ATTRIBUTE_DESCRIPTORS } from './cvcRequestAttributes';
import { CertificateType, KeyAlgorithm, PlatformEnum, Resource } from '../../../../types/openapi';
import { isBlankUploadContent, issueRequestFormatFor } from 'utils/certificate';
import { requestAndKeyFields } from './requestAndKeyFields';
import { selectors as enumSelectors, getEnumLabel } from 'ducks/enums';
import { collectFormAttributes } from 'utils/attributes/attributes';
import { validateRegistrationChallenge } from 'utils/validators';
import { buildValidationRules } from 'utils/validators-helper';

import { actions as utilsActuatorActions, selectors as utilsActuatorSelectors } from 'ducks/utilsActuator';
import { ParseRequestRequestDtoParseTypeEnum } from 'types/openapi/utils';
import { actions as customAttributesActions, selectors as customAttributesSelectors } from '../../../../ducks/customAttributes';
import { transformParseRequestResponseDtoToCertificateResponseDetailModel } from '../../../../ducks/transform/utilsCertificateRequest';
import {
    actions as utilsCertificateRequestActions,
    selectors as utilsCertificateRequestSelectors,
} from '../../../../ducks/utilsCertificateRequest';

import CertificateAttributes from '../../../CertificateAttributes';
import ComplianceErrorsPanel from '../../../RequestAttributes/ComplianceErrorsPanel';
import FileUpload from '../../../Input/FileUpload/FileUpload';
import TabLayout from '../../../Layout/TabLayout';
import RenderRequestKey from './RenderRequestKey';
import RenderTokenProfile from 'components/_pages/certificates/form/RenderTokenProfile';
import Select from 'components/Select';
import Switch from 'components/Switch';
import Container from 'components/Container';
import Breadcrumb from 'components/Breadcrumb';
import RadioRow from 'components/RadioRow';
import TextInput from 'components/TextInput';

type CertificateFormValues = {
    raProfileUuid: string;
    certificateType?: CertificateType;
    requestType: 'issue' | 'register';
    uploadCsrSource?: 'external' | 'existing';
    includeAltKey: boolean;
    tokenProfileUuid?: string;
    altTokenProfileUuid?: string;
    keyUuid?: string;
    altKeyUuid?: string;
    authorizationSecret?: string;
    expiresAt?: string;
    ownerUuid?: string;
    groupUuids?: string[];
};

function useDescriptorState() {
    const [value, setValue] = useState<AttributeDescriptorModel[]>(() => []);
    return [value, setValue] as const;
}

function tabTitle(title: string, descriptors: AttributeDescriptorModel[] | undefined | null) {
    const hasRequired = descriptors?.some((d) => isDataAttributeModel(d) && d.properties.required);
    if (!hasRequired) return title;
    return (
        <span>
            {title}
            <span className="text-danger ml-0.5">*</span>
        </span>
    );
}

function renderRequestAttributesTabContent(params: {
    csrAttributeDescriptors: AttributeDescriptorModel[] | undefined | null;
    csrAttributesCallbackAttributes: AttributeDescriptorModel[];
    setCsrAttributesCallbackAttributes: React.Dispatch<React.SetStateAction<AttributeDescriptorModel[]>>;
    isFetchingCsrAttributes: boolean;
    selectedRaProfileUuid: string | undefined;
}) {
    const {
        csrAttributeDescriptors,
        csrAttributesCallbackAttributes,
        setCsrAttributesCallbackAttributes,
        isFetchingCsrAttributes,
        selectedRaProfileUuid,
    } = params;

    if ((csrAttributeDescriptors ?? []).length > 0) {
        return (
            <AttributeEditor
                id="csrAttributes"
                attributeDescriptors={csrAttributeDescriptors ?? []}
                groupAttributesCallbackAttributes={csrAttributesCallbackAttributes}
                setGroupAttributesCallbackAttributes={setCsrAttributesCallbackAttributes}
            />
        );
    }
    if (isFetchingCsrAttributes) {
        return (
            <span className="text-content-subtle" data-testid="csrAttributes-loading">
                Loading request attributes&hellip;
            </span>
        );
    }
    if (selectedRaProfileUuid) {
        return (
            <span className="text-content-subtle" data-testid="csrAttributes-empty">
                This RA Profile has no request attributes.
            </span>
        );
    }
    return (
        <span className="text-content-subtle" data-testid="csrAttributes-hint">
            Select an RA Profile to see its request attributes.
        </span>
    );
}

function renderRegisterAttributesTabContent(params: {
    registerAttributeDescriptors: AttributeDescriptorModel[] | undefined | null;
    registerAttributesCallbackAttributes: AttributeDescriptorModel[];
    setRegisterAttributesCallbackAttributes: React.Dispatch<React.SetStateAction<AttributeDescriptorModel[]>>;
    isFetchingRegisterAttributes: boolean;
    selectedRaProfileUuid: string | undefined;
    callbackParentUuid: string | undefined;
}) {
    const {
        registerAttributeDescriptors,
        registerAttributesCallbackAttributes,
        setRegisterAttributesCallbackAttributes,
        isFetchingRegisterAttributes,
        selectedRaProfileUuid,
        callbackParentUuid,
    } = params;

    if ((registerAttributeDescriptors ?? []).length > 0) {
        return (
            <AttributeEditor
                id="register_attributes"
                attributeDescriptors={registerAttributeDescriptors ?? []}
                callbackParentUuid={callbackParentUuid}
                callbackResource={Resource.Certificates}
                groupAttributesCallbackAttributes={registerAttributesCallbackAttributes}
                setGroupAttributesCallbackAttributes={setRegisterAttributesCallbackAttributes}
            />
        );
    }
    if (isFetchingRegisterAttributes) {
        return (
            <span className="text-content-subtle" data-testid="register_attributes-loading">
                Loading connector attributes&hellip;
            </span>
        );
    }
    if (selectedRaProfileUuid) {
        return (
            <span className="text-content-subtle" data-testid="register_attributes-empty">
                This RA Profile has no connector attributes.
            </span>
        );
    }
    return (
        <span className="text-content-subtle" data-testid="register_attributes-hint">
            Select an RA Profile to see its connector attributes.
        </span>
    );
}

// A CVC request is signed with RSA or ECDSA only.
const CVC_KEY_ALGORITHMS: readonly KeyAlgorithm[] = [KeyAlgorithm.Rsa, KeyAlgorithm.Ecdsa];

function missingRequestMessage(requestMissing: boolean, isCvcRequest: boolean): string | undefined {
    if (!requestMissing) return undefined;
    return `A ${isCvcRequest ? 'CV request' : 'CSR'} is required`;
}

/** A CV request has one key, so a CVC leaves the alternative key chosen for another type. */
function useNoAlternativeKeyForCvc(isCvcRequest: boolean, { setValue }: UseFormReturn<CertificateFormValues>) {
    useEffect(() => {
        if (!isCvcRequest) return;
        setValue('includeAltKey', false);
        setValue('altTokenProfileUuid', undefined);
        setValue('altKeyUuid', undefined);
    }, [isCvcRequest, setValue]);
}

function useDropRequestWithItsUpload(uploadShown: boolean, dropRequest: () => void) {
    useEffect(() => {
        if (!uploadShown) dropRequest();
    }, [uploadShown, dropRequest]);
}

/** What the upload field of the request reports: the content it drops and the content it holds once loaded. */
function useRequestUploadHandlers(
    dropRequest: () => void,
    setFileContent: (content: string) => void,
    setRequestMissing: (missing: boolean) => void,
    previewedRequest: React.RefObject<boolean>,
    health: unknown,
) {
    const dispatch = useDispatch();

    const onContentChange = useCallback(() => {
        // The previous CSR goes with its content, so that only a newly loaded one is submitted.
        dropRequest();
        dispatch(certificateActions.clearIssueErrors());
    }, [dropRequest, dispatch]);

    const onFileContentLoaded = useCallback(
        (uploadedContent: string) => {
            setFileContent(uploadedContent);
            if (!isBlankUploadContent(uploadedContent)) setRequestMissing(false);
            dispatch(certificateActions.clearIssueErrors());
            // The type may have changed while the file was being read.
            if (health && previewedRequest.current) {
                dispatch(
                    utilsCertificateRequestActions.parseCertificateRequest({
                        content: uploadedContent,
                        requestParseType: ParseRequestRequestDtoParseTypeEnum.Basic,
                    }),
                );
            }
        },
        [setFileContent, setRequestMissing, previewedRequest, health, dispatch],
    );

    return { onContentChange, onFileContentLoaded };
}

function resolveCertificateTypes(params: {
    selectedRaProfileUuid: string | undefined;
    supportedCertificateTypes: Partial<Record<string, CertificateType[]>> | undefined;
    fetchingSupportedCertificateTypes: Partial<Record<string, boolean>> | undefined;
    isRegister: boolean;
    chosenCertificateType: CertificateType | undefined;
    requestedCsrAttributeDescriptors: AttributeDescriptorModel[] | undefined;
}) {
    const { selectedRaProfileUuid, isRegister, chosenCertificateType } = params;
    const raProfileCertificateTypes = selectedRaProfileUuid ? params.supportedCertificateTypes?.[selectedRaProfileUuid] : undefined;
    const issuesCvcOnly = raProfileCertificateTypes?.length === 1 && raProfileCertificateTypes[0] === CertificateType.Cvc;

    // A registration describes an X.509 identity, but Core answers with the fixed set of a type when the RA profile issues
    // only that type, so that set is not offered for a registration.
    const registersForCvcOnly = isRegister && issuesCvcOnly;
    // The attributes of a CVC are fixed, so an RA profile that issues other types as well, and so answers with those of
    // X.509, does not decide them.
    let csrAttributeDescriptors = params.requestedCsrAttributeDescriptors;
    if (registersForCvcOnly) {
        csrAttributeDescriptors = [];
    } else if (chosenCertificateType === CertificateType.Cvc && !isRegister) {
        csrAttributeDescriptors = CVC_REQUEST_ATTRIBUTE_DESCRIPTORS;
    }

    // Until the types of the chosen RA profile are known, an issue request would name no type and be taken for X.509, and a
    // registration could be sent with the fixed set of a CVC-only profile.
    const isFetchingCertificateTypes = !!selectedRaProfileUuid && !!params.fetchingSupportedCertificateTypes?.[selectedRaProfileUuid];
    // The preview parses a PKCS#10 request, the request of an X.509 certificate and of a request that names no type
    // because its RA profile reports none. While the types are loading, or are known and none is chosen yet, the
    // request may still turn out to be of another type, so nothing is previewed.
    const namesNoType = !chosenCertificateType && !raProfileCertificateTypes?.length;
    const previewsRequest = !isFetchingCertificateTypes && (chosenCertificateType === CertificateType.X509 || namesNoType);

    return {
        raProfileCertificateTypes,
        registersForCvcOnly,
        preRegisterUnavailable: issuesCvcOnly,
        csrAttributeDescriptors,
        isFetchingCertificateTypes,
        previewsRequest,
    };
}

interface CertificateFormProps {
    onCancel?: () => void;
}

export default function CertificateForm({ onCancel }: CertificateFormProps = {}) {
    const dispatch = useDispatch();
    const navigate = useNavigate();

    const raProfiles = useSelector(raProfileSelectors.raProfiles);
    const users = useSelector(userSelectors.users);
    const certificateGroups = useSelector(certificateGroupSelectors.certificateGroups);
    const issuanceAttributeDescriptors = useSelector(certificateSelectors.issuanceAttributes);
    const registerAttributeDescriptors = useSelector(certificateSelectors.registerAttributes);
    const supportedCertificateTypes = useSelector(certificateSelectors.supportedCertificateTypes);
    const fetchingSupportedCertificateTypes = useSelector(certificateSelectors.isFetchingSupportedCertificateTypes);
    const certificateTypeEnum = useSelector(enumSelectors.platformEnum(PlatformEnum.CertificateType));
    const isFetchingRegisterAttributes = useSelector(certificateSelectors.isFetchingRegisterAttributes);
    const resourceCustomAttributes = useSelector(customAttributesSelectors.resourceCustomAttributes);
    const isFetchingResourceCustomAttributes = useSelector(customAttributesSelectors.isFetchingResourceCustomAttributes);
    const requestedCsrAttributeDescriptors = useSelector(certificateSelectors.csrAttributeDescriptors);
    const isFetchingCsrAttributes = useSelector(certificateSelectors.isFetchingCsrAttributes);
    const signatureAttributeDescriptors = useSelector(cryptographyOperationSelectors.signatureAttributeDescriptors);
    const altSignatureAttributeDescriptors = useSelector(cryptographyOperationSelectors.altSignatureAttributeDescriptors);
    const signatureAttributeFields = useSelector(cryptographyOperationSelectors.signatureAttributeFields);
    const altSignatureAttributeFields = useSelector(cryptographyOperationSelectors.altSignatureAttributeFields);

    const isIssuing = useSelector(certificateSelectors.isIssuing);
    const isRegistering = useSelector(certificateSelectors.isRegistering);
    // Register and issue are distinct, non-idempotent flows tracked by separate flags; the form must
    // treat either as busy so widgets/Cancel/Create disable and duplicate submits are prevented.
    const issuingCertificate = isIssuing || isRegistering;
    const issueValidationErrors = useSelector(certificateSelectors.issueValidationErrors);
    const issueWarnings = useSelector(certificateSelectors.issueWarnings);
    const parsedCertificateRequest = useSelector(utilsCertificateRequestSelectors.parsedCertificateRequest);
    const parseError = useSelector(utilsCertificateRequestSelectors.parseError);
    const health = useSelector(utilsActuatorSelectors.health);

    const [groupAttributesCallbackAttributes, setGroupAttributesCallbackAttributes] = useDescriptorState();
    const [csrAttributesCallbackAttributes, setCsrAttributesCallbackAttributes] = useDescriptorState();
    const [signatureAttributesCallbackAttributes, setSignatureAttributesCallbackAttributes] = useDescriptorState();
    const [altSignatureAttributesCallbackAttributes, setAltSignatureAttributesCallbackAttributes] = useDescriptorState();
    const [registerAttributesCallbackAttributes, setRegisterAttributesCallbackAttributes] = useDescriptorState();
    const [fileContent, setFileContent] = useState<string>('');
    const [requestMissing, setRequestMissing] = useState(false);
    const [certificate, setCertificate] = useState<CertificateDetailResponseModel | undefined>();
    const [activeRequestTabKey, setActiveRequestTabKey] = useState<string>('request-attributes');

    const [attributeValuesMap] = useState<Record<string, Record<string, unknown>>>({});
    const attributeValuesRef = useRef<Record<string, unknown>>({});

    const methods = useForm<CertificateFormValues>({
        mode: 'onChange',
        defaultValues: {
            raProfileUuid: '',
            requestType: 'issue',
            includeAltKey: false,
        },
    });

    const { control, handleSubmit, getValues, setValue, setError, clearErrors, formState } = methods;

    const selectedRaProfileUuid = useWatch({ control, name: 'raProfileUuid' });
    const requestType = useWatch({ control, name: 'requestType' });
    const chosenCertificateType = useWatch({ control, name: 'certificateType' });
    const isRegister = requestType === 'register';
    const {
        raProfileCertificateTypes,
        registersForCvcOnly,
        preRegisterUnavailable,
        csrAttributeDescriptors,
        isFetchingCertificateTypes,
        previewsRequest,
    } = resolveCertificateTypes({
        selectedRaProfileUuid,
        supportedCertificateTypes,
        fetchingSupportedCertificateTypes,
        isRegister,
        chosenCertificateType,
        requestedCsrAttributeDescriptors,
    });

    // A registration needs an X.509 identity, which an RA profile that issues only CVC has none to give.
    useEffect(() => {
        if (registersForCvcOnly) setValue('requestType', 'issue');
    }, [registersForCvcOnly, setValue]);

    // Attribute-level backend errors (`Extension value of attribute <label>: ...`) are attributed by
    // label to the request-attribute field they belong to; only what cannot be matched stays in the
    // generic panel below the tabs.
    const attributeErrorTargets = useMemo(
        () =>
            (csrAttributeDescriptors ?? [])
                .filter(isDataAttributeModel)
                .filter((d) => d.properties?.visible !== false)
                .map((d) => ({ name: d.name, label: d.properties?.label ?? d.name })),
        [csrAttributeDescriptors],
    );
    const splitValidationErrors = useMemo(
        () => (issueValidationErrors?.length ? splitAttributeValidationErrors(issueValidationErrors, attributeErrorTargets) : undefined),
        [issueValidationErrors, attributeErrorTargets],
    );
    const unattributedValidationErrors = splitValidationErrors ? splitValidationErrors.unattributed : issueValidationErrors;
    // Applied paths are remembered so a new validation result (or none at all, e.g. after an RA
    // profile switch or a retry) first clears the previous request's field errors — otherwise a
    // stale message could stick to a same-named attribute of the next profile.
    const appliedAttributeErrorPathsRef = useRef<Parameters<typeof setError>[0][]>([]);
    useEffect(() => {
        for (const path of appliedAttributeErrorPathsRef.current) {
            clearErrors(path);
        }
        appliedAttributeErrorPathsRef.current = [];
        if (!splitValidationErrors) return;
        for (const [attributeName, messages] of splitValidationErrors.byAttributeName) {
            const path = `__attributes__csrAttributes__.${attributeName}` as Parameters<typeof setError>[0];
            setError(path, { type: 'server', message: messages.join('; ') });
            appliedAttributeErrorPathsRef.current.push(path);
        }
    }, [splitValidationErrors, setError, clearErrors]);

    const combinedAttributeValues = useMemo(
        () =>
            Object.values(attributeValuesMap).reduce<Record<string, unknown>>((acc, current) => {
                return { ...acc, ...current };
            }, {}),
        [attributeValuesMap],
    );

    useEffect(() => {
        attributeValuesRef.current = combinedAttributeValues;
    }, [combinedAttributeValues]);

    useEffect(() => {
        dispatch(customAttributesActions.listResourceCustomAttributes(Resource.Certificates));
        dispatch(raProfileActions.listRaProfiles());
        dispatch(tokenProfileActions.listTokenProfiles({ enabled: true }));
        dispatch(connectorActions.clearCallbackData());
        dispatch(utilsCertificateRequestActions.reset());
        dispatch(utilsActuatorActions.health());
        dispatch(certificateActions.clearIssueErrors());
        // Edits do not clear an accepted request, so a stale result cannot survive into the next visit.
        dispatch(certificateActions.clearIssueWarnings());
        // Request attributes are resolved per RA profile; start from a clean slate so descriptors left in
        // the shared store by a prior visit (or the Complete/Rekey dialogs) don't render before selection.
        dispatch(certificateActions.clearCsrAttributes());
    }, [dispatch]);

    useEffect(() => {
        setCertificate(
            parsedCertificateRequest
                ? transformParseRequestResponseDtoToCertificateResponseDetailModel(parsedCertificateRequest)
                : undefined,
        );
    }, [parsedCertificateRequest]);

    const selectedRaProfile = useMemo(
        () => raProfiles.find((profile) => profile.uuid === selectedRaProfileUuid),
        [raProfiles, selectedRaProfileUuid],
    );
    const uploadCsrSource = useWatch({ control, name: 'uploadCsrSource' });
    const includeAltKey = useWatch({ control, name: 'includeAltKey' });
    const tokenProfileUuid = useWatch({ control, name: 'tokenProfileUuid' });
    const altTokenProfileUuid = useWatch({ control, name: 'altTokenProfileUuid' });
    const authorizationSecret = useWatch({ control, name: 'authorizationSecret' });
    // Core decides with String.isBlank(), so an all-whitespace value creates no authorization row —
    // treat it as unchallenged here too, or the operator would see a challenge-gated form for a
    // pre-registration Core leaves open.
    const hasChallenge = !!authorizationSecret?.trim();

    const certificateTypeOptions = useMemo(
        () => (raProfileCertificateTypes ?? []).map((type) => ({ value: type, label: getEnumLabel(certificateTypeEnum, type) })),
        [raProfileCertificateTypes, certificateTypeEnum],
    );

    useEffect(() => {
        const chosen = getValues('certificateType');
        if (!raProfileCertificateTypes) {
            setValue('certificateType', undefined);
        } else if (chosen && raProfileCertificateTypes.includes(chosen)) {
            return;
        } else if (raProfileCertificateTypes.length === 1) {
            setValue('certificateType', raProfileCertificateTypes[0], { shouldValidate: true });
        } else if (raProfileCertificateTypes.includes(CertificateType.X509)) {
            setValue('certificateType', CertificateType.X509, { shouldValidate: true });
        } else {
            setValue('certificateType', undefined);
        }
    }, [raProfileCertificateTypes, selectedRaProfileUuid, getValues, setValue]);

    useEffect(() => {
        if (!selectedRaProfileUuid) {
            setValue('tokenProfileUuid', undefined);
            setValue('keyUuid', undefined);
            setValue('includeAltKey', false);
            setValue('altTokenProfileUuid', undefined);
            setValue('altKeyUuid', undefined);
        }
    }, [selectedRaProfileUuid, setValue]);

    useEffect(() => {
        setValue('keyUuid', undefined);
    }, [tokenProfileUuid, setValue]);

    useEffect(() => {
        setValue('altKeyUuid', undefined);
    }, [altTokenProfileUuid, setValue]);

    useEffect(() => {
        // Fields belonging to the other mode must not linger and keep the form stuck invalid.
        if (isRegister) {
            setValue('uploadCsrSource', undefined);
            setValue('tokenProfileUuid', undefined);
            setValue('keyUuid', undefined);
            setValue('includeAltKey', false);
            setValue('altTokenProfileUuid', undefined);
            setValue('altKeyUuid', undefined);
        } else {
            setValue('authorizationSecret', undefined);
            setValue('expiresAt', undefined);
            setValue('ownerUuid', undefined);
            setValue('groupUuids', undefined);
        }
    }, [isRegister, setValue]);

    useEffect(() => {
        // An issuance window is only meaningful for a challenge-gated pre-registration, so a value
        // entered and then abandoned must not survive clearing the challenge.
        if (!hasChallenge) {
            setValue('expiresAt', undefined);
            // RHF skips validation for a disabled field, so an error from a date picked earlier would
            // otherwise sit under the now-empty, unreachable input.
            clearErrors('expiresAt');
        }
    }, [hasChallenge, setValue, clearErrors]);

    useEffect(() => {
        // Owner/Groups options are only needed by the Pre-register Ownership tab; fetch them when that
        // mode is entered rather than on every Create Certificate mount.
        if (isRegister) {
            dispatch(userActions.list());
            dispatch(certificateGroupActions.listGroups());
        }
    }, [isRegister, dispatch]);

    const onRaProfileChange = useCallback(
        (raProfileUuid: string) => {
            // Validation errors belong to the previous profile's request — drop them on any change.
            dispatch(certificateActions.clearIssueErrors());
            if (raProfileUuid) {
                dispatch(certificateActions.getCsrAttributes({ raProfileUuid }));
            } else {
                dispatch(certificateActions.clearCsrAttributes());
            }
            // Callback-produced request-attribute fields belong to the previous profile — reset them on every
            // change (the issuance branch does the same below via setGroupAttributesCallbackAttributes).
            setCsrAttributesCallbackAttributes([]);
            const profile = raProfiles.find((p) => p.uuid === raProfileUuid);
            if (!profile?.authorityInstanceUuid) return;
            dispatch(connectorActions.clearCallbackData());
            setGroupAttributesCallbackAttributes([]);
            setRegisterAttributesCallbackAttributes([]);
            dispatch(
                certificateActions.getIssuanceAttributes({
                    raProfileUuid: profile.uuid,
                    authorityUuid: profile.authorityInstanceUuid,
                }),
            );
            dispatch(
                certificateActions.getRegisterAttributes({
                    raProfileUuid: profile.uuid,
                    authorityUuid: profile.authorityInstanceUuid,
                }),
            );
        },
        [
            dispatch,
            raProfiles,
            setGroupAttributesCallbackAttributes,
            setCsrAttributesCallbackAttributes,
            setRegisterAttributesCallbackAttributes,
        ],
    );

    // The types are looked up for a request made now, which names one, and for a registration, which does not take the fixed
    // set of a CVC-only RA profile; a lookup still pending when the profile changes is dropped with its outcome.
    const selectedAuthorityUuid = selectedRaProfile?.authorityInstanceUuid;
    useEffect(() => {
        if (!selectedRaProfileUuid || !selectedAuthorityUuid) return;
        dispatch(
            certificateActions.listSupportedCertificateTypes({
                raProfileUuid: selectedRaProfileUuid,
                authorityUuid: selectedAuthorityUuid,
            }),
        );
        return () => {
            dispatch(certificateActions.cancelListSupportedCertificateTypes({ raProfileUuid: selectedRaProfileUuid }));
        };
    }, [dispatch, selectedRaProfileUuid, selectedAuthorityUuid]);

    const raProfileOptions = useMemo(
        () =>
            raProfiles
                .filter((profile) => profile.enabled && profile.authorityInstanceUuid)
                .map((profile) => ({
                    label: profile.name,
                    value: profile.uuid,
                })),
        [raProfiles],
    );

    const ownerOptions = useMemo(
        () =>
            users.map((user) => ({
                label: `${user.firstName ? user.firstName + ' ' : ''}${user.lastName ? user.lastName + ' ' : ''}(${user.username})`,
                value: user.uuid,
            })),
        [users],
    );

    const groupOptions = useMemo(() => certificateGroups.map((group) => ({ label: group.name, value: group.uuid })), [certificateGroups]);

    const isCvcRequest = chosenCertificateType === CertificateType.Cvc;
    const keySourceOptions = [
        { label: 'External', value: 'external' },
        { label: 'Existing Key', value: 'existing' },
    ];

    useNoAlternativeKeyForCvc(isCvcRequest, methods);

    const isExternalSource = uploadCsrSource === 'external';
    const needsUploadedRequest = !isRegister && isExternalSource && !!selectedRaProfile;

    const dropRequest = useCallback(() => {
        setFileContent('');
        setRequestMissing(false);
        dispatch(utilsCertificateRequestActions.reset());
    }, [dispatch]);
    useDropRequestWithItsUpload(needsUploadedRequest, dropRequest);

    // A preview and a parse error belong to the type they were made for, so both go when the request stops or starts being previewed.
    const previewedRequest = useRef(previewsRequest);
    const { onContentChange, onFileContentLoaded } = useRequestUploadHandlers(
        dropRequest,
        setFileContent,
        setRequestMissing,
        previewedRequest,
        health,
    );
    useEffect(() => {
        if (previewedRequest.current === previewsRequest) return;
        previewedRequest.current = previewsRequest;
        dispatch(utilsCertificateRequestActions.reset());
        if (previewsRequest && fileContent && health) {
            dispatch(
                utilsCertificateRequestActions.parseCertificateRequest({
                    content: fileContent,
                    requestParseType: ParseRequestRequestDtoParseTypeEnum.Basic,
                }),
            );
        }
    }, [dispatch, previewsRequest, fileContent, health]);
    const isExistingKeySource = uploadCsrSource === 'existing';

    // A single Request Properties tab strip serves both modes; tabs are shown/hidden per mode so the
    // Custom Attributes editor stays mounted across an Issue<->Pre-register switch (remounting it would
    // wipe entered values). Register: Request Attributes | Custom Attributes | Ownership. Issue-now:
    // Request Attributes (existing key) | Signature | [Alt Signature] | Custom Attributes | Connector.
    const showRequestAttributesTab = isRegister || (isExistingKeySource && !!tokenProfileUuid);
    const showSignatureTab = !isRegister && isExistingKeySource && !!tokenProfileUuid;
    const showAltSignatureTab = !isRegister && includeAltKey && !!altTokenProfileUuid;
    const showConnectorTab = !isRegister;
    const showOwnershipTab = isRegister;
    // Shown for the whole Pre-register mode (mirrors the Issue-mode Connector Attributes tab), even when
    // the CA defines no register attributes — the tab then renders an empty editor rather than vanishing.
    const showRegisterConnectorTab = isRegister;

    // Submitting before the descriptors land would collect an empty attribute set and silently drop
    // required connector/CSR attributes, so block submission while either fetch is in flight.
    const isFetchingRequestAttributes = isFetchingCsrAttributes || (isRegister && isFetchingRegisterAttributes);

    const submitCallback = useCallback(
        (formValues: CertificateFormValues) => {
            const profile = raProfiles.find((p) => p.uuid === formValues.raProfileUuid);
            if (!profile?.authorityInstanceUuid) return;

            const combinedValues = {
                ...formValues,
                ...attributeValuesRef.current,
            };

            if (formValues.requestType === 'register') {
                const csrAttrs = collectFormAttributes('csrAttributes', csrAttributeDescriptors, combinedValues, undefined, {
                    omitEmptyContent: true,
                });
                const customAttrs = collectFormAttributes('customCertificate', resourceCustomAttributes, combinedValues);
                const registerAttrs = collectFormAttributes(
                    'register_attributes',
                    [...(registerAttributeDescriptors[profile.uuid] ?? []), ...registerAttributesCallbackAttributes],
                    combinedValues,
                );

                dispatch(
                    certificateActions.registerCertificate({
                        raProfileUuid: profile.uuid,
                        authorityUuid: profile.authorityInstanceUuid,
                        registerRequest: {
                            // Blank is "unchallenged" to Core (String.isBlank), so never ship a
                            // whitespace-only secret that would silently create no authorization row.
                            authorizationSecret: formValues.authorizationSecret?.trim() ? formValues.authorizationSecret : undefined,
                            expiresAt: formValues.expiresAt ? new Date(formValues.expiresAt).toISOString() : undefined,
                            csrAttributes: csrAttrs,
                            customAttributes: customAttrs,
                            attributes: registerAttrs,
                            ownerUuid: formValues.ownerUuid || undefined,
                            groupUuids: formValues.groupUuids?.length ? formValues.groupUuids : undefined,
                        },
                    }),
                );
                return;
            }

            const issuanceAttributes = collectFormAttributes(
                'issuance_attributes',
                [...(issuanceAttributeDescriptors[profile.uuid] ?? []), ...groupAttributesCallbackAttributes],
                combinedValues,
            );

            const csrAttrs = collectFormAttributes('csrAttributes', csrAttributeDescriptors, combinedValues, undefined, {
                omitEmptyContent: true,
            });
            const customAttrs = collectFormAttributes('customCertificate', resourceCustomAttributes, combinedValues);

            const payload: Parameters<typeof certificateActions.issueCertificate>[0]['signRequest'] = {
                format: issueRequestFormatFor(formValues.certificateType),
                certificateType: formValues.certificateType,
                attributes: issuanceAttributes,
                csrAttributes: csrAttrs,
                ...requestAndKeyFields(formValues, combinedValues, fileContent, signatureAttributeFields, altSignatureAttributeFields),
                keyUuid: formValues.keyUuid,
                tokenProfileUuid: formValues.tokenProfileUuid,
                customAttributes: customAttrs,
            };

            dispatch(
                certificateActions.issueCertificate({
                    raProfileUuid: profile.uuid,
                    authorityUuid: profile.authorityInstanceUuid,
                    signRequest: payload,
                }),
            );
        },
        [
            altSignatureAttributeFields,
            csrAttributeDescriptors,
            dispatch,
            fileContent,
            groupAttributesCallbackAttributes,
            issuanceAttributeDescriptors,
            raProfiles,
            registerAttributeDescriptors,
            registerAttributesCallbackAttributes,
            resourceCustomAttributes,
            signatureAttributeFields,
        ],
    );

    const onSubmit = useCallback(
        (values: CertificateFormValues) => {
            submitCallback(values);
        },
        [submitCallback],
    );

    const submitHandler = useCallback(
        (event: React.SyntheticEvent<HTMLFormElement>) => {
            event.preventDefault();
            // Enter in a field would still submit once the request was accepted and Create is gone.
            if (isFetchingRequestAttributes || isFetchingCertificateTypes || issueWarnings) {
                return;
            }
            // The upload lives outside the form state and the form skips native validation, so a missing request is caught here
            if (needsUploadedRequest && isBlankUploadContent(fileContent)) {
                setRequestMissing(true);
                return;
            }
            void handleSubmit(onSubmit)(event);
        },
        [handleSubmit, isFetchingRequestAttributes, isFetchingCertificateTypes, issueWarnings, onSubmit, needsUploadedRequest, fileContent],
    );

    return (
        <div>
            <Breadcrumb
                items={[
                    { label: 'Certificates', href: '/certificates/list' },
                    { label: 'Create Certificate', href: '' },
                ]}
            />
            <FormProvider {...methods}>
                <form onSubmit={submitHandler} noValidate>
                    <div className="space-y-4">
                        <Widget title="Create Certificate" busy={issuingCertificate || isFetchingResourceCustomAttributes}>
                            <div className="space-y-4">
                                <Controller
                                    control={control}
                                    name="requestType"
                                    render={({ field }) => (
                                        <div className="space-y-2">
                                            <RadioRow
                                                checked={field.value === 'issue'}
                                                onSelect={() => {
                                                    field.onChange('issue');
                                                    // Stale validation/compliance errors from the other mode must not linger.
                                                    dispatch(certificateActions.clearIssueErrors());
                                                }}
                                            >
                                                <span className="font-medium text-content" data-testid="requestType-issue">
                                                    Request now
                                                </span>
                                                <span className="text-content-subtle">
                                                    Submit a certificate request to the authority immediately.
                                                </span>
                                            </RadioRow>
                                            <RadioRow
                                                checked={field.value === 'register'}
                                                disabled={preRegisterUnavailable}
                                                onSelect={() => {
                                                    field.onChange('register');
                                                    // Stale validation/compliance errors from the other mode must not linger.
                                                    dispatch(certificateActions.clearIssueErrors());
                                                }}
                                            >
                                                <span className="font-medium text-content" data-testid="requestType-register">
                                                    Pre-register
                                                </span>
                                                <span className="text-content-subtle">
                                                    {preRegisterUnavailable
                                                        ? 'Not available for an RA profile that issues only CVC certificates.'
                                                        : 'Register a certificate to be issued later using a challenge secret.'}
                                                </span>
                                            </RadioRow>
                                        </div>
                                    )}
                                />

                                <Controller
                                    control={control}
                                    name="raProfileUuid"
                                    rules={{ required: true }}
                                    render={({ field: { value, onChange }, fieldState: { error } }) => (
                                        <Select
                                            id="raProfile"
                                            options={raProfileOptions}
                                            placeholder="Select RA Profile"
                                            value={value ?? ''}
                                            label="RA Profile"
                                            required
                                            onChange={(selected) => {
                                                const uuid = (selected ?? '') as string;
                                                onChange(uuid);
                                                onRaProfileChange(uuid);
                                                setValue('certificateType', undefined);
                                                setValue('tokenProfileUuid', undefined);
                                                setValue('keyUuid', undefined);
                                                setValue('includeAltKey', false);
                                                setValue('altTokenProfileUuid', undefined);
                                                setValue('altKeyUuid', undefined);
                                            }}
                                            error={error && 'RA Profile is required'}
                                        />
                                    )}
                                />

                                {!isRegister && certificateTypeOptions.length > 0 && (
                                    <Controller
                                        control={control}
                                        name="certificateType"
                                        rules={{ required: true }}
                                        render={({ field: { value, onChange }, fieldState: { error } }) => (
                                            <Select
                                                id="certificateType"
                                                dataTestId="certificateType"
                                                options={certificateTypeOptions}
                                                placeholder="Select Certificate Type"
                                                value={value ?? ''}
                                                label="Certificate Type"
                                                required
                                                isDisabled={certificateTypeOptions.length === 1}
                                                onChange={(selected) => {
                                                    onChange((selected || undefined) as CertificateType | undefined);
                                                    // Stale validation errors from the other type must not linger.
                                                    dispatch(certificateActions.clearIssueErrors());
                                                }}
                                                error={error && 'Certificate Type is required'}
                                            />
                                        )}
                                    />
                                )}

                                {!isRegister && (
                                    <output className={isFetchingCertificateTypes ? 'block text-sm text-content-subtle' : 'sr-only'}>
                                        {isFetchingCertificateTypes ? 'Loading the certificate types of the RA profile…' : ''}
                                    </output>
                                )}

                                {!isRegister && (
                                    <Controller
                                        control={control}
                                        name="uploadCsrSource"
                                        rules={{ required: !isRegister }}
                                        render={({ field: { value, onChange }, fieldState: { error } }) => (
                                            <Select
                                                id="uploadCsr"
                                                dataTestId="keySource"
                                                options={keySourceOptions}
                                                placeholder="Select Key Source"
                                                value={value ?? ''}
                                                label="Key Source"
                                                required
                                                onChange={(selected) => {
                                                    const source = (selected ?? '') as 'external' | 'existing';
                                                    onChange(source);
                                                    // Stale validation errors from the other source must not linger.
                                                    dispatch(certificateActions.clearIssueErrors());
                                                    if (source === 'external') {
                                                        setValue('tokenProfileUuid', undefined);
                                                        setValue('keyUuid', undefined);
                                                        setValue('includeAltKey', false);
                                                        setValue('altTokenProfileUuid', undefined);
                                                        setValue('altKeyUuid', undefined);
                                                    }
                                                }}
                                                error={error && 'Key Source is required'}
                                            />
                                        )}
                                    />
                                )}
                            </div>
                        </Widget>

                        <Widget title="Request Properties" busy={issuingCertificate || isFetchingResourceCustomAttributes}>
                            {needsUploadedRequest ? (
                                <div className="mb-4">
                                    <FileUpload
                                        editable
                                        required
                                        fileType={isCvcRequest ? 'CV request' : 'CSR'}
                                        error={parseError ?? missingRequestMessage(requestMissing, isCvcRequest)}
                                        onContentChange={onContentChange}
                                        onFileContentLoaded={onFileContentLoaded}
                                    />

                                    {certificate && <CertificateAttributes csr certificate={certificate} />}
                                </div>
                            ) : null}

                            {!isRegister && isExistingKeySource && selectedRaProfile ? (
                                <div className="space-y-4 mb-4">
                                    <RenderTokenProfile type="normal" name="tokenProfileUuid" />
                                    <RenderRequestKey
                                        type="normal"
                                        name="keyUuid"
                                        tokenProfileField="tokenProfileUuid"
                                        allowedAlgorithms={isCvcRequest ? CVC_KEY_ALGORITHMS : undefined}
                                    />

                                    {tokenProfileUuid && !isCvcRequest ? (
                                        <Controller
                                            control={control}
                                            name="includeAltKey"
                                            render={({ field: { value, onChange } }) => (
                                                <Switch
                                                    id="includeAltKey"
                                                    label="Include Alternative Key"
                                                    checked={value ?? false}
                                                    onChange={(checked) => {
                                                        onChange(checked);
                                                        if (!checked) {
                                                            setValue('altTokenProfileUuid', undefined);
                                                            setValue('altKeyUuid', undefined);
                                                        }
                                                    }}
                                                />
                                            )}
                                        />
                                    ) : null}

                                    {includeAltKey ? (
                                        <>
                                            <RenderTokenProfile type="alt" name="altTokenProfileUuid" />
                                            <RenderRequestKey type="alt" name="altKeyUuid" tokenProfileField="altTokenProfileUuid" />
                                        </>
                                    ) : null}
                                </div>
                            ) : null}

                            {isRegister && (
                                <div className="space-y-4 mb-4">
                                    <Controller
                                        control={control}
                                        name="authorizationSecret"
                                        // Optional: Core creates the authorization row only when a secret is
                                        // supplied, so an empty value is a valid unchallenged pre-registration.
                                        rules={buildValidationRules([validateRegistrationChallenge()])}
                                        render={({ field: { value, onChange }, fieldState }) => (
                                            <TextInput
                                                id="authorizationSecret"
                                                dataTestId="authorizationSecret"
                                                type="password"
                                                label="Challenge (optional)"
                                                labelTooltip="Leave empty to pre-register without a challenge — completion will not require a secret"
                                                value={value ?? ''}
                                                onChange={onChange}
                                                invalid={!!fieldState.error}
                                                error={fieldState.error?.message}
                                            />
                                        )}
                                    />
                                    <Controller
                                        control={control}
                                        name="expiresAt"
                                        // Core rejects expiresAt supplied without a challenge. Disabling on the
                                        // Controller (not just the input) keeps the field out of validation so it
                                        // can never leave the form stuck invalid while unreachable.
                                        disabled={!hasChallenge}
                                        rules={{
                                            // The Core contract marks expiresAt @Future; reject past/today dates the
                                            // native date picker would otherwise permit before Core rejects them.
                                            validate: (value) =>
                                                !value || new Date(value) > new Date() || 'Issuance window must be a future date',
                                        }}
                                        render={({ field: { value, onChange }, fieldState }) => (
                                            <TextInput
                                                id="expiresAt"
                                                dataTestId="expiresAt"
                                                type="date"
                                                label="Issuance window (optional)"
                                                labelTooltip={hasChallenge ? undefined : 'Requires a challenge'}
                                                disabled={!hasChallenge}
                                                value={value ?? ''}
                                                onChange={onChange}
                                                invalid={!!fieldState.error}
                                                error={fieldState.error?.message}
                                            />
                                        )}
                                    />
                                </div>
                            )}

                            <TabLayout
                                selectedTabKey={activeRequestTabKey}
                                onTabKeyChange={setActiveRequestTabKey}
                                onlyActiveTabContent={false}
                                tabs={[
                                    {
                                        tabKey: 'request-attributes',
                                        title: tabTitle('Request Attributes', csrAttributeDescriptors),
                                        hidden: !showRequestAttributesTab,
                                        content: renderRequestAttributesTabContent({
                                            csrAttributeDescriptors,
                                            csrAttributesCallbackAttributes,
                                            setCsrAttributesCallbackAttributes,
                                            isFetchingCsrAttributes,
                                            selectedRaProfileUuid,
                                        }),
                                    },
                                    {
                                        tabKey: 'signature-attributes',
                                        title: tabTitle('Signature Attributes', signatureAttributeDescriptors),
                                        hidden: !showSignatureTab,
                                        content: (
                                            <AttributeEditor
                                                id="signatureAttributes"
                                                attributeDescriptors={signatureAttributeDescriptors ?? []}
                                                groupAttributesCallbackAttributes={signatureAttributesCallbackAttributes}
                                                setGroupAttributesCallbackAttributes={setSignatureAttributesCallbackAttributes}
                                            />
                                        ),
                                    },
                                    {
                                        tabKey: 'alt-signature-attributes',
                                        title: tabTitle('Alternative Signature Attributes', altSignatureAttributeDescriptors),
                                        hidden: !showAltSignatureTab,
                                        content: (
                                            <AttributeEditor
                                                id="altSignatureAttributes"
                                                attributeDescriptors={altSignatureAttributeDescriptors ?? []}
                                                groupAttributesCallbackAttributes={altSignatureAttributesCallbackAttributes}
                                                setGroupAttributesCallbackAttributes={setAltSignatureAttributesCallbackAttributes}
                                            />
                                        ),
                                    },
                                    {
                                        // Never hidden: kept mounted in both modes so a mode switch can't remount and
                                        // clear entered custom-attribute values.
                                        tabKey: 'custom-attributes',
                                        title: tabTitle('Custom Attributes', resourceCustomAttributes),
                                        content: (
                                            <AttributeEditor
                                                id="customCertificate"
                                                attributeDescriptors={resourceCustomAttributes}
                                                attributes={selectedRaProfile?.customAttributes}
                                            />
                                        ),
                                    },
                                    {
                                        tabKey: 'ownership',
                                        title: 'Ownership',
                                        hidden: !showOwnershipTab,
                                        content: (
                                            <div className="space-y-4">
                                                <Controller
                                                    control={control}
                                                    name="ownerUuid"
                                                    render={({ field: { value, onChange } }) => (
                                                        <Select
                                                            id="registerOwner"
                                                            options={ownerOptions}
                                                            placeholder="Select Owner"
                                                            value={value ?? ''}
                                                            label="Owner"
                                                            isClearable
                                                            onChange={(selected) => onChange((selected ?? undefined) as string | undefined)}
                                                        />
                                                    )}
                                                />
                                                <Controller
                                                    control={control}
                                                    name="groupUuids"
                                                    render={({ field: { value, onChange } }) => (
                                                        <Select
                                                            id="registerGroups"
                                                            isMulti
                                                            options={groupOptions}
                                                            placeholder="Select Groups"
                                                            value={groupOptions.filter((option) => value?.includes(option.value))}
                                                            label="Groups"
                                                            onChange={(selected) =>
                                                                onChange((selected ?? []).map((option) => option.value as string))
                                                            }
                                                        />
                                                    )}
                                                />
                                            </div>
                                        ),
                                    },
                                    {
                                        // Issue-only: this tab's descriptors come from getIssuanceAttributes, which is
                                        // unrelated to the register-mode Connector Attributes tab below. Both tabs share
                                        // the same display title, so they need distinct keys to stay distinct subtrees.
                                        tabKey: 'issuance-connector-attributes',
                                        title: tabTitle('Connector Attributes', issuanceAttributeDescriptors[selectedRaProfileUuid || '']),
                                        hidden: !showConnectorTab,
                                        content: (
                                            <AttributeEditor
                                                id="issuance_attributes"
                                                attributeDescriptors={issuanceAttributeDescriptors[selectedRaProfileUuid || ''] || []}
                                                callbackParentUuid={selectedRaProfile?.uuid}
                                                callbackResource={Resource.Certificates}
                                                groupAttributesCallbackAttributes={groupAttributesCallbackAttributes}
                                                setGroupAttributesCallbackAttributes={setGroupAttributesCallbackAttributes}
                                            />
                                        ),
                                    },
                                    {
                                        tabKey: 'register-connector-attributes',
                                        title: tabTitle('Connector Attributes', registerAttributeDescriptors[selectedRaProfileUuid || '']),
                                        hidden: !showRegisterConnectorTab,
                                        content: renderRegisterAttributesTabContent({
                                            registerAttributeDescriptors: registerAttributeDescriptors[selectedRaProfileUuid || ''],
                                            registerAttributesCallbackAttributes,
                                            setRegisterAttributesCallbackAttributes,
                                            isFetchingRegisterAttributes,
                                            selectedRaProfileUuid,
                                            callbackParentUuid: selectedRaProfile?.uuid,
                                        }),
                                    },
                                ]}
                            />

                            {/* Compliance/validation errors apply to any issuance mode, not just external CSR.
                                Attribute-level messages are shown at their field instead; only the rest land here. */}
                            {selectedRaProfile && unattributedValidationErrors?.length ? (
                                <div className="mt-4">
                                    <ComplianceErrorsPanel messages={unattributedValidationErrors} />
                                </div>
                            ) : null}
                            {issueWarnings ? (
                                <div className="mt-4">
                                    <ComplianceErrorsPanel
                                        messages={issueWarnings.messages}
                                        severity="warning"
                                        title="Certificate request accepted with warnings"
                                        description="The request was accepted and passed to the authority. Lenient validation let the CSR through, but it does not comply with the RA Profile's request attributes:"
                                    />
                                </div>
                            ) : null}
                        </Widget>

                        <Container className="flex-row justify-end modal-footer" gap={4}>
                            <div className="flex gap-2">
                                <Button
                                    variant="outline"
                                    onClick={onCancel || (() => navigate(-1))}
                                    disabled={!issueWarnings && issuingCertificate}
                                    type="button"
                                >
                                    {issueWarnings ? 'Close' : 'Cancel'}
                                </Button>
                                {issueWarnings ? (
                                    <Button
                                        color="primary"
                                        onClick={() => navigate(`/certificates/detail/${issueWarnings.certificateUuid}`)}
                                        type="button"
                                    >
                                        Open certificate
                                    </Button>
                                ) : (
                                    <ProgressButton
                                        title="Create"
                                        inProgressTitle="Creating"
                                        inProgress={issuingCertificate}
                                        disabled={!formState.isValid || isFetchingRequestAttributes || isFetchingCertificateTypes}
                                    />
                                )}
                            </div>
                        </Container>
                    </div>
                </form>
            </FormProvider>
        </div>
    );
}
