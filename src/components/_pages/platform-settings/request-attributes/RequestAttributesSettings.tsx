import Dialog from 'components/Dialog';
import ExternalCsrValidationRadio from 'components/RequestAttributes/ExternalCsrValidationRadio';
import Label from 'components/Label';
import RequestAttributeAuthoringEditor from 'components/RequestAttributes/RequestAttributeAuthoringEditor';
import { useKeyUsageOptions } from 'components/RequestAttributes/useKeyUsageOptions';
import { useOidMappingOptions } from 'components/RequestAttributes/useOidMappingOptions';
import Widget from 'components/Widget';
import { actions, selectors } from 'ducks/raProfileRequestAttributes';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import type { Availability } from 'utils/availability';
import { useRunOnFailedFinish } from 'utils/common-hooks';
import {
    buildPlatformDefaultUpdateDto,
    emptyAuthoringForm,
    parsePlatformDefaultDto,
    type RequestAttributeAuthoringFormValues,
} from 'utils/requestAttributeAuthoring';

const STRICT_CONFIRMATION =
    'Strict rejects every external CSR that requests anything outside the configured request attributes (other subject ' +
    'RDNs or SAN types, key usage or extended key usage, any other extension), that is missing a required attribute, or ' +
    "whose subject RDN or SAN values fail an attribute's constraints. It also rejects CSRs while the request attribute set cannot be loaded. " +
    'It applies to all external CSRs on every RA profile that uses the platform setting, so enrollment clients that send ' +
    'such CSRs will fail. While no request attributes are configured, Strict performs no request-attribute checks.';

/**
 * Platform-wide default request-attribute set editor. Reads/writes the `/platform`
 * `CertificateSettings.requestAttributes` sub-section through the duck (no bespoke endpoint,
 * no merge mode).
 */
export default function RequestAttributesSettings({ requires }: Readonly<{ requires?: Availability }>) {
    const dispatch = useDispatch();

    const defaultSet = useSelector(selectors.defaultSet);
    const isFetching = useSelector(selectors.isFetchingDefaultSet);
    const isUpdating = useSelector(selectors.isUpdatingDefaultSet);
    const updateSucceeded = useSelector(selectors.updateDefaultSetSucceeded);
    const updateError = useSelector(selectors.updateDefaultSetError);
    const {
        rdnOptions,
        extensionOptions,
        extendedKeyUsageOptions,
        rdnOptionsError,
        extensionOptionsError,
        extendedKeyUsageOptionsError,
        rdnOptionsLoaded,
        extensionOptionsLoaded,
        extendedKeyUsageOptionsLoaded,
    } = useOidMappingOptions();
    const keyUsageOptions = useKeyUsageOptions();

    const [form, setForm] = useState<RequestAttributeAuthoringFormValues>(emptyAuthoringForm());
    const [loaded, setLoaded] = useState(false);
    const [isStrictConfirmOpen, setIsStrictConfirmOpen] = useState(false);
    const validationModeRef = useRef<HTMLDivElement>(null);
    const denied = !!requires && !requires.available;

    useEffect(() => {
        dispatch(actions.getPlatformDefaultRequestAttributes());
    }, [dispatch]);

    const formFromDefaultSet = useCallback(
        (): RequestAttributeAuthoringFormValues => ({
            ...emptyAuthoringForm(),
            attributes: parsePlatformDefaultDto(defaultSet),
            externalCsrValidationStrict: defaultSet?.externalCsrValidationStrict,
        }),
        [defaultSet],
    );

    // Seed the form once, on the undefined → defined transition of the fetched set. Re-seeding on
    // every `defaultSet` reference change would clobber in-progress edits when a late fetch resolves.
    useEffect(() => {
        if (defaultSet !== undefined && !loaded) {
            setForm(formFromDefaultSet());
            setLoaded(true);
        }
    }, [defaultSet, loaded, formFromDefaultSet]);

    // A rejected save persisted nothing, so drop the optimistic edit: `defaultSet` is only replaced on
    // success, which makes it the authoritative rollback target.
    const revertToPersisted = useCallback(() => setForm(formFromDefaultSet()), [formFromDefaultSet]);
    useRunOnFailedFinish(isUpdating, updateSucceeded, revertToPersisted);

    // Persist on every editor mutation (add / edit / remove) so the attribute dialog's own Save is the
    // only click a user needs — there is no separate form-level Save to confirm the change again.
    const onChange = useCallback(
        (next: RequestAttributeAuthoringFormValues) => {
            setForm(next);
            // Guard against saving before the fetch has seeded the form, which would PUT
            // requestAttributes: [] and wipe the platform default set (the epic's read-merge only
            // preserves the sibling externalCsrValidationStrict, not the array). The editor is disabled
            // while `isUpdating`, so mutations can't overlap an in-flight write.
            if (!loaded) return;
            dispatch(
                actions.updatePlatformDefaultRequestAttributes({
                    data: buildPlatformDefaultUpdateDto(next.attributes, next.externalCsrValidationStrict),
                }),
            );
        },
        [dispatch, loaded],
    );

    const onValidationModeChange = useCallback(
        (strict: boolean) => {
            if (strict) {
                setIsStrictConfirmOpen(true);
                return;
            }
            onChange({ ...form, externalCsrValidationStrict: false });
        },
        [form, onChange],
    );

    const closeStrictConfirm = useCallback(() => setIsStrictConfirmOpen(false), []);

    const returnFocusToValidationMode = useCallback((event: Event) => {
        event.preventDefault();
        validationModeRef.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus();
    }, []);

    const onStrictConfirmed = useCallback(() => {
        setIsStrictConfirmOpen(false);
        onChange({ ...form, externalCsrValidationStrict: true });
    }, [form, onChange]);

    const editor = useMemo(
        // Platform default set: no merge mode and no value-source bindings (not in the platform DTO).
        () => (
            <RequestAttributeAuthoringEditor
                value={form}
                onChange={onChange}
                showBindings={false}
                disabled={isUpdating || !loaded || denied}
                persist={{ pending: isUpdating, error: updateError }}
                rdnOptions={rdnOptions}
                extensionOptions={extensionOptions}
                extendedKeyUsageOptions={extendedKeyUsageOptions}
                keyUsageOptions={keyUsageOptions}
                rdnOptionsError={rdnOptionsError}
                extensionOptionsError={extensionOptionsError}
                extendedKeyUsageOptionsError={extendedKeyUsageOptionsError}
                rdnOptionsLoaded={rdnOptionsLoaded}
                extensionOptionsLoaded={extensionOptionsLoaded}
                extendedKeyUsageOptionsLoaded={extendedKeyUsageOptionsLoaded}
            />
        ),
        [
            form,
            onChange,
            isUpdating,
            denied,
            updateError,
            loaded,
            rdnOptions,
            extensionOptions,
            extendedKeyUsageOptions,
            keyUsageOptions,
            rdnOptionsError,
            extensionOptionsError,
            extendedKeyUsageOptionsError,
            rdnOptionsLoaded,
            extensionOptionsLoaded,
            extendedKeyUsageOptionsLoaded,
        ],
    );

    return (
        <Widget title="Default Request Attributes" titleSize="large" busy={isFetching} enableBusyOverlay noBorder>
            <div className="space-y-4">
                <p className="text-sm text-content-subtle">
                    The platform default request-attribute set is the terminal fallback used when an RA Profile does not define its own set.
                    Changes are saved automatically.
                </p>
                {updateError && (
                    <div
                        className="rounded-lg border border-danger bg-danger-surface p-3 text-sm text-danger"
                        data-testid="request-attributes-update-error"
                        role="alert"
                    >
                        {`The change was rejected and has not been saved: ${updateError}`}
                    </div>
                )}
                <div className="space-y-2" ref={validationModeRef}>
                    <Label className="!text-base">Request validation</Label>
                    <ExternalCsrValidationRadio
                        strict={form.externalCsrValidationStrict ?? false}
                        onChange={onValidationModeChange}
                        disabled={isUpdating || !loaded || denied}
                    />
                </div>
                {editor}
                {denied && requires.reason && <p className="text-sm text-content-muted">{requires.reason}</p>}
            </div>
            <Dialog
                isOpen={isStrictConfirmOpen}
                toggle={closeStrictConfirm}
                onCloseAutoFocus={returnFocusToValidationMode}
                caption="Use Strict validation?"
                icon="warning"
                dataTestId="request-validation-strict-confirm"
                body={STRICT_CONFIRMATION}
                buttons={[
                    { color: 'warning', body: 'Use Strict', onClick: onStrictConfirmed },
                    { color: 'secondary', variant: 'outline', body: 'Cancel', onClick: closeStrictConfirm },
                ]}
            />
        </Widget>
    );
}
