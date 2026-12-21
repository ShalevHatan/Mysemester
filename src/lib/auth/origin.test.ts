import { describe, expect, it } from 'vitest';
import { isSameOriginRequest } from './origin';

const SITE = 'https://app.example';
/** Headers, in short. */
const h = (init: Record<string, string>) => new Headers(init);

describe('isSameOriginRequest', () => {
  it('accepts the configured site origin', () => {
    expect(isSameOriginRequest(h({ origin: 'https://app.example' }), SITE)).toBe(true);
  });
  it("accepts the request's own host (a deployment URL other than the configured one)", () => {
    expect(isSameOriginRequest(h({ origin: 'https://app-git-x.vercel.app', host: 'internal', 'x-forwarded-host': 'app-git-x.vercel.app' }), SITE)).toBe(true);
    expect(isSameOriginRequest(h({ origin: 'http://localhost:3300', host: 'localhost:3300' }), SITE)).toBe(true);
  });
  it.each([
    ['another site', { origin: 'https://evil.example', host: 'app.example' }],
    ['a lookalike host', { origin: 'https://app.example.evil.example', host: 'app.example' }],
    ['another port', { origin: 'https://app.example:8443', host: 'app.example' }],
    ['an opaque origin (sandboxed frame, data: URL)', { origin: 'null', host: 'app.example' }],
    ['a malformed origin', { origin: 'app.example', host: 'app.example' }],
    ['a cross-site fetch without Origin', { 'sec-fetch-site': 'cross-site', host: 'app.example' }],
    ['a same-site sibling without Origin', { 'sec-fetch-site': 'same-site', host: 'app.example' }],
  ])('rejects %s', (_name, headers) => {
    expect(isSameOriginRequest(h(headers), SITE)).toBe(false);
  });
  it('accepts a request with neither header: not a browser, so not a forged cross-site request', () => {
    expect(isSameOriginRequest(h({ host: 'app.example' }), SITE)).toBe(true);
    expect(isSameOriginRequest(h({ 'sec-fetch-site': 'same-origin' }), SITE)).toBe(true);
  });
});
