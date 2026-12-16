import type { Middleware } from '@reduxjs/toolkit';
import { useState } from 'react';
import { Provider, useDispatch } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createObjectPermissionStore } from 'components/_pages/test-utils/objectPermissionStore';
import { PERMISSION_SCENARIOS, scenarioState } from 'components/_pages/test-utils/permissionScenarios';
import { actions as acmeProfilesActions, slice as acmeProfilesSlice } from 'ducks/acme-profiles';
import { slice as approvalProfilesSlice } from 'ducks/approval-profiles';
import { slice as cmpProfilesSlice } from 'ducks/cmp-profiles';
import { initialState as complianceProfilesInitialState } from 'ducks/compliance-profiles';
import { slice as estProfilesSlice } from 'ducks/est-profiles';
import { actions as raProfilesActions, initialState as raProfilesInitialState, slice as raProfilesSlice } from 'ducks/ra-profiles';
import { slice as scepProfilesSlice } from 'ducks/scep-profiles';
import { testInitialState } from 'ducks/test-reducers';
import { type CertificateType, Resource, ResourceAction } from 'types/openapi';
import type {
    RaProfileAcmeDetailResponseModel,
    RaProfileCmpDetailResponseModel,
    RaProfileEstDetailResponseModel,
    RaProfileResponseModel,
    RaProfileScepDetailResponseModel,
} from 'types/ra-profiles';
import RaProfileDetail from './index';

type Props = Readonly<{
    /** What the allowed-actions endpoint answered for the RA profile; every action when omitted. */
    allowedActions?: ResourceAction[];
    /** Actions the user holds on whole resources; none when omitted. */
    resourceGrants?: { resource: Resource; actions: ResourceAction[] }[];
    /** Resources the user holds object access on; none when omitted. */
    objectAccess?: Resource[];
    /** A permission scenario by name, whose profile and answer replace the grant props above. */
    scenario?: string;
    /** Opens a profile that has no authority, under the route's `unknown` segment. */
    withoutAuthority?: boolean;
    /** Opens a disabled profile. */
    disabledProfile?: boolean;
    /** The route's authority segment, when it should differ from the loaded profile's authority. */
    authoritySegment?: string;
    /** The certificate types the authority of the RA profile issues; not yet answered when omitted. */
    certificateTypes?: CertificateType[];
    activeProtocols?: Protocol[];
    /** The certificate types the `answer-certificate-types` button delivers, as the lookup would once it answered. */
    answeredCertificateTypes?: CertificateType[];
    /** The ACME profiles the `answer-acme-profiles` button delivers, as the list lookup would once an activation dialog asked for it. */
    answeredAcmeProfiles?: { uuid: string; name: string }[];
    /** Called with every action the page dispatches. */
    onAction?: (action: { type: string; payload?: unknown }) => void;
    /** Compliance profiles in the list, each with the allowed-actions answer for it; none when omitted. */
    complianceProfiles?: { uuid: string; name: string; allowedActions: ResourceAction[]; associated?: boolean }[];
}>;

const raProfile = {
    uuid: 'ra-profile-1',
    name: 'Issuing RA profile',
    enabled: true,
    authorityInstanceUuid: 'authority-1',
    authorityInstanceName: 'Authority',
    attributes: [],
    certificateValidationSettings: { usePlatformSettings: true },
    renewalSettings: {
        windowEnabled: false,
        windowStartPercent: 67,
        windowEndPercent: 80,
        useAuthorityRenewalInfo: false,
        authorityRenewalInfoSupported: true,
        autoRenewalEnabled: true,
        autoRenewalMaxAttempts: 7,
    },
} as unknown as RaProfileResponseModel;

type Protocol = 'acme' | 'scep' | 'cmp' | 'est';

function AcmeProfilesAnswer({ acmeProfiles }: Readonly<{ acmeProfiles: { uuid: string; name: string }[] }>) {
    const dispatch = useDispatch();
    return (
        <button
            type="button"
            data-testid="answer-acme-profiles"
            onClick={() => dispatch(acmeProfilesActions.listAcmeProfilesSuccess({ acmeProfileList: acmeProfiles as never }))}
        >
            answer
        </button>
    );
}

function CertificateTypesAnswer({ certificateTypes }: Readonly<{ certificateTypes: CertificateType[] }>) {
    const dispatch = useDispatch();
    return (
        <button
            type="button"
            data-testid="answer-certificate-types"
            onClick={() =>
                dispatch(
                    raProfilesActions.listCertificateTypesSuccess({
                        authorityUuid: raProfile.authorityInstanceUuid!,
                        uuid: raProfile.uuid,
                        certificateTypes,
                    }),
                )
            }
        >
            answer
        </button>
    );
}

export default function RaProfileDetailWithStore({
    allowedActions = Object.values(ResourceAction),
    resourceGrants,
    objectAccess,
    scenario,
    withoutAuthority = false,
    disabledProfile = false,
    authoritySegment,
    complianceProfiles = [],
    certificateTypes,
    activeProtocols = [],
    answeredCertificateTypes,
    answeredAcmeProfiles,
    onAction,
}: Props) {
    const placed = withoutAuthority ? { ...raProfile, authorityInstanceUuid: undefined, authorityInstanceName: undefined } : raProfile;
    const loaded = disabledProfile ? { ...placed, enabled: false } : placed;
    const [store] = useState(() => {
        const recordActions: Middleware = () => (next) => (action) => {
            onAction?.(action as { type: string; payload?: unknown });
            return next(action);
        };
        const permissions = scenario
            ? scenarioState(PERMISSION_SCENARIOS.find((candidate) => candidate.name === scenario)!, {
                  resource: Resource.RaProfiles,
                  uuid: raProfile.uuid,
              })
            : {};
        return createObjectPermissionStore({
            resource: Resource.RaProfiles,
            uuid: raProfile.uuid,
            allowedActions,
            resourceGrants,
            objectAccess,
            realSlices: [acmeProfilesSlice, approvalProfilesSlice, cmpProfilesSlice, estProfilesSlice, scepProfilesSlice],
            realActions: [{ slice: raProfilesSlice, actions: [raProfilesActions.listCertificateTypesSuccess] }],
            middleware: [recordActions],
            otherObjectAnswers: Object.fromEntries(
                complianceProfiles.map(({ uuid, allowedActions }) => [
                    `${Resource.ComplianceProfiles}/${uuid}`,
                    { status: 'loaded' as const, allowedActions },
                ]),
            ),
            preloadedState: {
                raprofiles: {
                    ...raProfilesInitialState,
                    ...testInitialState.raprofiles,
                    raProfile: loaded,
                    acmeDetails: activeProtocols.includes('acme')
                        ? ({ acmeAvailable: true } as RaProfileAcmeDetailResponseModel)
                        : undefined,
                    scepDetails: activeProtocols.includes('scep')
                        ? ({ scepAvailable: true } as RaProfileScepDetailResponseModel)
                        : undefined,
                    cmpDetails: activeProtocols.includes('cmp') ? ({ cmpAvailable: true } as RaProfileCmpDetailResponseModel) : undefined,
                    estDetails: activeProtocols.includes('est') ? ({ estAvailable: true } as RaProfileEstDetailResponseModel) : undefined,
                    certificateTypes: certificateTypes
                        ? { [raProfile.uuid]: { authorityUuid: raProfile.authorityInstanceUuid!, certificateTypes } }
                        : {},
                },
                complianceProfiles: {
                    ...complianceProfilesInitialState,
                    ...testInitialState.complianceProfiles,
                    complianceProfiles: complianceProfiles.map(({ uuid, name }) => ({ uuid, name })),
                    associatedComplianceProfiles: complianceProfiles
                        .filter(({ associated }) => associated)
                        .map(({ uuid, name }) => ({ uuid, name })),
                },
                ...permissions,
            },
        });
    });

    return (
        <Provider store={store}>
            <MemoryRouter
                initialEntries={[`/raprofiles/detail/${authoritySegment ?? loaded.authorityInstanceUuid ?? 'unknown'}/${loaded.uuid}`]}
            >
                <Routes>
                    <Route path="/raprofiles/detail/:authorityId/:id" element={<RaProfileDetail />} />
                </Routes>
                {answeredCertificateTypes && <CertificateTypesAnswer certificateTypes={answeredCertificateTypes} />}
                {answeredAcmeProfiles && <AcmeProfilesAnswer acmeProfiles={answeredAcmeProfiles} />}
            </MemoryRouter>
        </Provider>
    );
}
