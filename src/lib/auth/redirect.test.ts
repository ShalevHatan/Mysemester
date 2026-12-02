import { describe, expect, it } from 'vitest';
import { safeRedirectPath } from './redirect';

describe('safeRedirectPath', () => {
  it.each([
    [null, '/'], [undefined, '/'], ['', '/'],
    ['/courses', '/courses'], ['/courses?x=1#a', '/courses?x=1#a'],
    ['//evil.example', '/'], ['/\\evil.example', '/'], ['https://evil.example', '/'],
    ['courses', '/'], ['https:', '/'], ['https:evil.example', '/'], ['https:/evil.example', '/'], ['javascript:alert(1)', '/'],
    ['//evil', '/'], ['/\\evil', '/'], ['///evil.example', '/'], ['/\\/evil.example', '/'], ['/x\\evil', '/'], [' //evil.example', '/'],
    ['/@evil.example', '/@evil.example'], ['/.evil.example', '/.evil.example'],
    ['/\t/evil.example', '/'], ['/\n/evil.example', '/'], ['/\r/evil.example', '/'], ['/%2F%2Fevil.example', '/%2F%2Fevil.example'],
  ])('safeRedirectPath(%j) → %j', (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected);
  });
});
