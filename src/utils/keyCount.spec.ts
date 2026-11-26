import { formatKeyCount } from './keyCount';

describe('formatKeyCount', () => {
    test.each([
        [1, '1 key'],
        [2, '2 keys'],
    ])('counts %i as "%s"', (count, expected) => {
        expect(formatKeyCount(count)).toBe(expected);
    });
});
