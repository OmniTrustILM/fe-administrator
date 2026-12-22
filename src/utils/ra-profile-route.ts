type RaProfileRef = { uuid: string; authorityInstanceUuid?: string };

/**
 * The RA profile detail route is addressed by authority. An RA profile that has lost its authority goes under the
 * `unknown` segment, which the detail page loads without one.
 */
export const raProfileDetailPath = (raProfile: RaProfileRef) =>
    `raprofiles/detail/${raProfile.authorityInstanceUuid || 'unknown'}/${raProfile.uuid}`;
