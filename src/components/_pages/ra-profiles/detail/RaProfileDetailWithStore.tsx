import { useState } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createObjectPermissionStore } from 'components/_pages/test-utils/objectPermissionStore';
import { PERMISSION_SCENARIOS, scenarioState } from 'components/_pages/test-utils/permissionScenarios';
import { slice as acmeProfilesSlice } from 'ducks/acme-profiles';
import { slice as approvalProfilesSlice } from 'ducks/approval-profiles';
import { slice as cmpProfilesSlice } from 'ducks/cmp-profiles';
import { initialState as complianceProfilesInitialState } from 'ducks/compliance-profiles';
import { slice as estProfilesSlice } from 'ducks/est-profiles';
import { initialState as raProfilesInitialState } from 'ducks/ra-profiles';
import { slice as scepProfilesSlice } from 'ducks/scep-profiles';
import { testInitialState } from 'ducks/test-reducers';
import { type CertificateType, Resource, ResourceAction } from 'types/openapi';
import type { RaProfileAcmeDetailResponseModel, RaProfileResponseModel } from 'types/ra-profiles';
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
    /** The route's authority segment, when it should differ from the loaded profile's authority. */
    authoritySegment?: string;
    /** The certificate types the authority of the RA profile issues; not yet answered when omitted. */
    certificateTypes?: CertificateType[];
    /** The protocols already active for the RA profile; none when omitted. */
    activeProtocols?: 'acme'[];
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

export default function RaProfileDetailWithStore({
    allowedActions = Object.values(ResourceAction),
    resourceGrants,
    objectAccess,
    scenario,
    withoutAuthority = false,
    authoritySegment,
    complianceProfiles = [],
    certificateTypes,
    activeProtocols = [],
}: Props) {
    const loaded = withoutAuthority ? { ...raProfile, authorityInstanceUuid: undefined, authorityInstanceName: undefined } : raProfile;
    const [store] = useState(() => {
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
                    certificateTypes: certificateTypes ? { [raProfile.uuid]: certificateTypes } : {},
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
            </MemoryRouter>
        </Provider>
    );
}
