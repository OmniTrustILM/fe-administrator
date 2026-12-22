import Button from 'components/Button';
import Callout from 'components/Callout';
import ProgressButton from 'components/ProgressButton';
import { actions as alertActions } from 'ducks/alerts';
import { actions as customAttributesActions, selectors as customAttributesSelectors } from 'ducks/customAttributes';
import { actions as tokenKeysActions, selectors as tokenKeysSelectors } from 'ducks/token-keys';
import { actions as tokenProfilesActions, selectors as tokenProfilesSelectors } from 'ducks/token-profiles';
import { transformAttributeRequestModelToDto } from 'ducks/transform/attributes';
import { type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { type FieldValues, FormProvider, useForm } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import { isOnboarded } from 'ducks/transform/token-keys';
import { Resource, type TokenKeyOnboardingResultDto, type TokenProfileDto } from 'types/openapi';
import { collectFormAttributes } from 'utils/attributes/attributes';
import { formatKeyCount } from 'utils/keyCount';
import ResultsStep from './ResultsStep';
import ReviewStep, { KEY_CUSTOM_ATTRIBUTES_ID } from './ReviewStep';
import SelectKeysStep from './SelectKeysStep';
import {
    captionOf,
    clashingNames,
    isBlocked,
    MAX_KEYS_PER_ONBOARDING,
    type AddressableKey,
    type Selection,
    type SelectionsByHandle,
    selectionOf,
    toSelectionDto,
    withName,
    withOnboardingResults,
    withRelisted,
} from './selection';
import StepIndicator from './StepIndicator';
import TokenProfileStep from './TokenProfileStep';

enum Step {
    TokenProfile,
    SelectKeys,
    Review,
    Results,
}

const STEPS = [Step.TokenProfile, Step.SelectKeys, Step.Review, Step.Results] as const;

const STEP_TITLES: Readonly<Record<Step, string>> = {
    [Step.TokenProfile]: 'Token profile',
    [Step.SelectKeys]: 'Select keys',
    [Step.Review]: 'Review',
    [Step.Results]: 'Results',
};

const ORDERED_STEP_TITLES = STEPS.map((step) => STEP_TITLES[step]);

const FIRST_PAGE = 1;

type Props = Readonly<{
    onCancel: () => void;
    onDone: () => void;
}>;

/** Onboards keys the key storage of a token already holds. */
export default function OnboardFromToken({ onCancel, onDone }: Props) {
    const dispatch = useDispatch();
    const keyListableProfiles = useSelector(tokenProfilesSelectors.keyListableTokenProfiles);
    const profiles = useMemo(() => keyListableProfiles.filter((each) => each.enabled), [keyListableProfiles]);
    const profilesListed = useSelector(tokenProfilesSelectors.isKeyListableTokenProfilesListed);
    const profilesError = useSelector(tokenProfilesSelectors.keyListableTokenProfilesError);
    const tokenKeys = useSelector(tokenKeysSelectors.tokenKeys);
    const listingError = useSelector(tokenKeysSelectors.tokenKeysError);
    const isListing = useSelector(tokenKeysSelectors.isListingTokenKeys);
    const isOnboarding = useSelector(tokenKeysSelectors.isOnboardingTokenKeys);
    const finishedResults = useSelector(tokenKeysSelectors.tokenKeyOnboardingResults);
    const onboardingError = useSelector(tokenKeysSelectors.tokenKeyOnboardingError);
    const keyCustomAttributeDescriptors = useSelector(customAttributesSelectors.resourceCustomAttributes);
    const keyCustomAttributesError = useSelector(customAttributesSelectors.resourceCustomAttributesError);
    const keyCustomAttributesErrorStatus = useSelector(customAttributesSelectors.resourceCustomAttributesErrorStatus);
    const isListingKeyCustomAttributes = useSelector(customAttributesSelectors.isFetchingResourceCustomAttributes);
    const methods = useForm({ mode: 'onChange' });

    const [step, setStep] = useState(Step.TokenProfile);
    const [profile, setProfile] = useState<TokenProfileDto>();
    const [page, setPage] = useState(FIRST_PAGE);
    const [pageSize, setPageSize] = useState(10);
    const [selections, setSelections] = useState<SelectionsByHandle>(new Map());
    const [submitted, setSubmitted] = useState<readonly Selection[]>([]);
    const [results, setResults] = useState<readonly TokenKeyOnboardingResultDto[]>([]);
    const [inventoryChanged, setInventoryChanged] = useState(false);
    const [profilesRequested, setProfilesRequested] = useState(false);
    const [hasChangedStep, setHasChangedStep] = useState(false);
    const top = useRef<HTMLDivElement>(null);

    const listProfiles = useCallback(() => {
        dispatch(tokenProfilesActions.listKeyListableTokenProfiles());
        setProfilesRequested(true);
    }, [dispatch]);

    const profilesListedThisVisit = profilesRequested && profilesListed;

    const [keyCustomAttributesRequested, setKeyCustomAttributesRequested] = useState(false);
    const listKeyCustomAttributes = useCallback(() => {
        dispatch(customAttributesActions.listResourceCustomAttributes(Resource.Keys));
        setKeyCustomAttributesRequested(true);
    }, [dispatch]);

    useEffect(() => {
        listProfiles();
    }, [listProfiles]);

    useEffect(() => {
        listKeyCustomAttributes();
    }, [listKeyCustomAttributes]);

    // The listing raises no toast for a 403, which leaves a user who may not onboard nothing to see until Review.
    // Only a listing this wizard started counts: the store can still hold a refusal from an earlier one.
    const keyCustomAttributesRefused =
        keyCustomAttributesRequested && !isListingKeyCustomAttributes && keyCustomAttributesErrorStatus === 403 && keyCustomAttributesError;
    useEffect(() => {
        if (keyCustomAttributesRefused) dispatch(alertActions.error(keyCustomAttributesRefused));
    }, [dispatch, keyCustomAttributesRefused]);

    useEffect(
        () => () => {
            dispatch(tokenKeysActions.clearTokenKeys());
        },
        [dispatch],
    );

    const listPage = useCallback(() => {
        if (!profile) return;
        dispatch(
            tokenKeysActions.listTokenKeys({
                tokenInstanceUuid: profile.tokenInstanceUuid,
                tokenProfileUuid: profile.uuid,
                pageNumber: page,
                itemsPerPage: pageSize,
            }),
        );
    }, [dispatch, profile, page, pageSize]);

    useEffect(() => {
        listPage();
    }, [listPage]);

    const listedKeys = useMemo(() => tokenKeys?.items ?? [], [tokenKeys]);

    useEffect(() => {
        setSelections((current) => withRelisted(current, listedKeys));
    }, [listedKeys]);

    const chooseProfile = useCallback(
        (chosen: TokenProfileDto) => {
            if (chosen.uuid === profile?.uuid) return;
            // The previous profile's listing would show under the new one until its own arrives.
            dispatch(tokenKeysActions.clearTokenKeys());
            setProfile(chosen);
            setPage(FIRST_PAGE);
            setSelections(new Map());
            setSubmitted([]);
            setResults([]);
        },
        [dispatch, profile],
    );

    useEffect(() => {
        if (profilesListedThisVisit && !profile && profiles.length === 1) chooseProfile(profiles[0]);
    }, [profilesListedThisVisit, profile, profiles, chooseProfile]);

    const goTo = useCallback((next: Step) => {
        setStep(next);
        setHasChangedStep(true);
        top.current?.scrollIntoView({ block: 'nearest' });
    }, []);

    const toggle = useCallback((key: AddressableKey) => {
        setSelections((current) => {
            const picked = selectionOf(key);
            const next = new Map(current);
            if (next.has(picked.handle)) next.delete(picked.handle);
            else next.set(picked.handle, picked);
            return next;
        });
    }, []);

    const setPageSelection = useCallback((keys: readonly AddressableKey[], checked: boolean) => {
        setSelections((current) => {
            const next = new Map(current);
            for (const picked of keys.map(selectionOf)) {
                if (!checked) next.delete(picked.handle);
                else if (!next.has(picked.handle)) next.set(picked.handle, picked);
            }
            return next;
        });
    }, []);

    const clear = useCallback(() => setSelections(new Map()), []);

    const rename = useCallback((handle: string, name: string) => {
        setSelections((current) => {
            const selection = current.get(handle);
            return selection ? new Map(current).set(handle, withName(selection, name)) : current;
        });
    }, []);

    const remove = useCallback((handle: string) => {
        setSelections((current) => {
            const next = new Map(current);
            next.delete(handle);
            return next;
        });
    }, []);

    const selected = useMemo(() => [...selections.values()], [selections]);
    const clashes = useMemo(() => clashingNames(selected), [selected]);
    const anyBlocked = selected.some(isBlocked);

    const onboard = useCallback(
        (values: FieldValues) => {
            if (!profile) return;
            const customAttributes = collectFormAttributes(KEY_CUSTOM_ATTRIBUTES_ID, keyCustomAttributeDescriptors, values).map(
                transformAttributeRequestModelToDto,
            );
            setSubmitted(selected);
            dispatch(
                tokenKeysActions.onboardTokenKeys({
                    tokenInstanceUuid: profile.tokenInstanceUuid,
                    tokenProfileUuid: profile.uuid,
                    keys: selected.map(toSelectionDto),
                    captions: Object.fromEntries(selected.map((selection) => [selection.handle, captionOf(selection.listed)])),
                    customAttributes,
                }),
            );
        },
        [dispatch, profile, selected, keyCustomAttributeDescriptors],
    );

    const onOnboardingFinished = useEffectEvent((finished: TokenKeyOnboardingResultDto[]) => {
        setResults(finished);
        if (finished.some(isOnboarded)) setInventoryChanged(true);
        setSelections((current) => withOnboardingResults(current, finished));
        goTo(Step.Results);
        listPage();
    });

    useEffect(() => {
        if (finishedResults) onOnboardingFinished(finishedResults);
    }, [finishedResults]);

    // The first step is shown on opening, where the dialog decides the focus.
    const entered = (target: Step) => hasChangedStep && step === target;

    const canGoBackToStep = (target: Step) =>
        STEPS.indexOf(target) < STEPS.indexOf(step) && !isOnboarding && (target !== Step.Review || selected.length > 0);

    // A failed listing leaves required custom attributes unasked. Onboarding waits until it succeeds.
    const keyCustomAttributesReady = !isListingKeyCustomAttributes && !keyCustomAttributesError;
    const canOnboard =
        selected.length > 0 &&
        selected.length <= MAX_KEYS_PER_ONBOARDING &&
        !anyBlocked &&
        clashes.size === 0 &&
        !isOnboarding &&
        keyCustomAttributesReady;

    // The caller refreshes the inventory only after a change, even one made under an earlier profile.
    const finish = inventoryChanged ? onDone : onCancel;

    const cancel = (
        <Button variant="outline" type="button" disabled={isOnboarding} onClick={onCancel}>
            Cancel
        </Button>
    );

    const back = (to: Step) => (
        <Button variant="outline" type="button" disabled={isOnboarding} onClick={() => goTo(to)}>
            Back
        </Button>
    );

    let footer: ReactNode;
    switch (step) {
        case Step.TokenProfile:
            footer = (
                <StepFooter
                    leading={null}
                    trailing={
                        <>
                            {cancel}
                            <Button color="primary" type="button" disabled={!profile} onClick={() => goTo(Step.SelectKeys)}>
                                Next
                            </Button>
                        </>
                    }
                />
            );
            break;
        case Step.SelectKeys:
            footer = (
                <StepFooter
                    leading={back(Step.TokenProfile)}
                    trailing={
                        <>
                            {cancel}
                            <Button color="primary" type="button" disabled={selected.length === 0} onClick={() => goTo(Step.Review)}>
                                {`Review ${formatKeyCount(selected.length)}`}
                            </Button>
                        </>
                    }
                />
            );
            break;
        case Step.Review:
            footer = (
                <StepFooter
                    leading={back(Step.SelectKeys)}
                    trailing={
                        <>
                            {cancel}
                            <ProgressButton
                                type="button"
                                title={`Onboard ${formatKeyCount(selected.length)}`}
                                inProgressTitle="Onboarding..."
                                inProgress={isOnboarding}
                                disabled={!canOnboard}
                                onClick={methods.handleSubmit(onboard)}
                            />
                        </>
                    }
                />
            );
            break;
        case Step.Results:
            footer = (
                <StepFooter
                    leading={
                        <>
                            {selected.length > 0 && (
                                <Button variant="outline" type="button" onClick={() => goTo(Step.Review)}>
                                    Back to review
                                </Button>
                            )}
                            <Button variant="outline" type="button" onClick={() => goTo(Step.SelectKeys)}>
                                Select more keys
                            </Button>
                        </>
                    }
                    trailing={
                        <Button color="primary" type="button" onClick={finish}>
                            Done
                        </Button>
                    }
                />
            );
            break;
    }

    return (
        <FormProvider {...methods}>
            <div ref={top} className="space-y-6">
                <StepIndicator
                    titles={ORDERED_STEP_TITLES}
                    current={STEPS.indexOf(step)}
                    canGoBackTo={(position) => canGoBackToStep(STEPS[position])}
                    onGoBack={(position) => goTo(STEPS[position])}
                />

                {/* The profile, selection and review steps stay mounted while hidden, so going back finds their fields as they were. */}
                <div hidden={step !== Step.TokenProfile}>
                    <TokenProfileStep
                        profiles={profiles}
                        profilesListedThisVisit={profilesListedThisVisit}
                        profilesError={profilesError}
                        onRetryProfiles={listProfiles}
                        profile={profile}
                        onProfileChange={chooseProfile}
                        focusTitle={entered(Step.TokenProfile)}
                    />
                </div>
                <div hidden={step !== Step.SelectKeys}>
                    <SelectKeysStep
                        keys={listedKeys}
                        selections={selections}
                        onToggle={toggle}
                        onSetPageSelection={setPageSelection}
                        onClear={clear}
                        isListing={isListing}
                        listingError={listingError}
                        onRetryListing={listPage}
                        pagination={{ page, pageSize, totalItems: tokenKeys?.totalItems ?? 0, totalPages: tokenKeys?.totalPages ?? 0 }}
                        focusTitle={entered(Step.SelectKeys)}
                        onPageChanged={setPage}
                        onPageSizeChanged={setPageSize}
                    />
                </div>
                <div hidden={step !== Step.Review}>
                    <ReviewStep
                        selections={selected}
                        clashes={clashes}
                        onRename={rename}
                        onRemove={remove}
                        isOnboarding={isOnboarding}
                        focusTitle={entered(Step.Review)}
                        keyCustomAttributeDescriptors={keyCustomAttributeDescriptors}
                        keyCustomAttributesError={keyCustomAttributesError}
                        onRetryKeyCustomAttributes={listKeyCustomAttributes}
                    />
                </div>
                {step === Step.Results && <ResultsStep submitted={submitted} results={results} />}

                {step === Step.Review && onboardingError && (
                    <Callout severity="danger" role="alert">
                        {onboardingError}
                    </Callout>
                )}

                {footer}
            </div>
        </FormProvider>
    );
}

type StepFooterProps = Readonly<{ leading: ReactNode; trailing: ReactNode }>;

/** The footer sticks to the bottom of the dialog's scrolling body. Its actions then stay in view on a short viewport. */
function StepFooter({ leading, trailing }: StepFooterProps) {
    return (
        <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center justify-between gap-2 border-t border-divider bg-surface-raised px-1 py-4">
            <span className="flex flex-wrap gap-2">{leading}</span>
            <span className="flex flex-wrap gap-2">{trailing}</span>
        </div>
    );
}
