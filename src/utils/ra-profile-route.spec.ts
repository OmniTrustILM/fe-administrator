import { describe, expect, test } from 'vitest';
import { raProfileDetailPath } from './ra-profile-route';

describe('raProfileDetailPath', () => {
    test('addresses the RA profile under its authority', () => {
        expect(raProfileDetailPath({ uuid: 'ra-1', authorityInstanceUuid: 'authority-1' })).toBe('raprofiles/detail/authority-1/ra-1');
    });

    test.each([undefined, ''])('uses the unknown segment when the authority is %j', (authorityInstanceUuid) => {
        expect(raProfileDetailPath({ uuid: 'ra-1', authorityInstanceUuid })).toBe('raprofiles/detail/unknown/ra-1');
    });
});
