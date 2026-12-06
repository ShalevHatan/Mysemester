import { describe, expect, it } from 'vitest';
import { isUuid } from './uuid';

describe('isUuid', () => {
  it('accepts a UUID in either case', () => {
    expect(isUuid('00000000-0000-4000-8000-000000000001')).toBe(true);
    expect(isUuid('ABCDEF12-3456-7890-ABCD-EF1234567890')).toBe(true);
  });

  it.each(['', 'abc', '1; drop table', '00000000-0000-4000-8000-00000000000', ' 00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001\n'])(
    'refuses the text %o',
    (value) => {
      expect(isUuid(value)).toBe(false);
    },
  );

  it.each([null, undefined, 42, {}, ['00000000-0000-4000-8000-000000000001']])('refuses %o, which is not text', (value) => {
    expect(isUuid(value)).toBe(false);
  });
});
