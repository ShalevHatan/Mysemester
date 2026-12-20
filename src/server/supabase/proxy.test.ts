import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
  supabaseUrl: 'http://localhost:55321',
  supabasePublishableKey: 'test-key',
  siteUrl: 'http://localhost:3000',
  enablePasswordLogin: false,
}));
vi.mock('@/lib/env', () => ({ publicEnv: env }));
// A visitor who is not signed in.
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: { getClaims: async () => ({ data: null }) }, rpc: vi.fn() }) }));

const { updateSession } = await import('./proxy');

const visit = (path: string) => updateSession(new NextRequest(`http://localhost:3000${path}`));
/** Where the proxy sends the request inside the app, when not to the page asked for. */
const rewrittenTo = (response: Response) => response.headers.get('x-middleware-rewrite');

describe('updateSession: the tests\' password sign-in page', () => {
  beforeEach(() => {
    env.enablePasswordLogin = false;
  });

  // The page calls notFound() too, but by then the 200 is sent: the status is decided here.
  it('is a 404 where password sign-in is switched off', async () => {
    const response = await visit('/login/password');
    expect(response.status).toBe(404);
    expect(rewrittenTo(response)).not.toContain('/login/password');
  });

  it('is served where password sign-in is switched on', async () => {
    env.enablePasswordLogin = true;
    const response = await visit('/login/password');
    expect(response.status).toBe(200);
    expect(rewrittenTo(response)).toBeNull();
  });

  it('leaves the sign-in page itself alone', async () => {
    const response = await visit('/login');
    expect(response.status).toBe(200);
    expect(rewrittenTo(response)).toBeNull();
  });
});
