import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
  supabaseUrl: 'http://localhost:55321',
  supabasePublishableKey: 'test-key',
  siteUrl: 'http://localhost:3000',
  enablePasswordLogin: false,
}));
vi.mock('@/lib/env', () => ({ publicEnv: env }));
// The visitor and the database, set by each test. Signed out unless a test signs someone in.
const db = vi.hoisted(() => ({
  claims: null as { sub: string } | null,
  course: { data: null as { id: string } | null, error: null as { message: string } | null },
  courseLookups: [] as string[],
}));
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: { getClaims: async () => ({ data: db.claims ? { claims: db.claims } : null }) },
    rpc: async () => ({ error: null }),
    from: (table: string) => ({
      select: () => ({
        eq: (_column: string, id: string) => ({
          is: () => ({
            maybeSingle: async () => {
              if (table === 'courses') db.courseLookups.push(id);
              return db.course;
            },
          }),
        }),
      }),
    }),
  }),
}));

const { updateSession } = await import('./proxy');

/** Sends a request for `path` through the proxy. */
const visit = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) => updateSession(new NextRequest(`http://localhost:3000${path}`, init));
/** Where the proxy sends the request inside the app, when not to the page asked for. */
const rewrittenTo = (response: Response) => response.headers.get('x-middleware-rewrite');

beforeEach(() => {
  env.enablePasswordLogin = false;
  db.claims = null;
  db.course = { data: null, error: null };
  db.courseLookups = [];
});

describe('updateSession: the tests\' password sign-in page', () => {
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

describe('updateSession: a course page and a course report, for a course that is not there', () => {
  const ID = '54ec1723-76bb-4ba5-8795-fdcba3093e6e';
  beforeEach(() => {
    db.claims = { sub: 'student' };
  });

  it.each(['/courses', '/reports'])('%s/<id> is a 404 when the id is not a UUID, with no database call', async (base) => {
    const response = await visit(`${base}/x.png`);
    expect(response.status).toBe(404);
    expect(db.courseLookups).toEqual([]);
  });

  it.each(['/courses', '/reports'])('%s/<id> is a 404 when the student has no such course', async (base) => {
    const response = await visit(`${base}/${ID}`);
    expect(response.status).toBe(404);
    expect(rewrittenTo(response)).not.toContain(ID);
    expect(db.courseLookups).toEqual([ID]);
  });

  it.each(['/courses', '/reports'])('%s/<id> is served when the course is there', async (base) => {
    db.course = { data: { id: ID }, error: null };
    const response = await visit(`${base}/${ID}`);
    expect(response.status).toBe(200);
    expect(rewrittenTo(response)).toBeNull();
  });

  it('lets the page load when the lookup fails: the page says so itself', async () => {
    db.course = { data: null, error: { message: 'down' } };
    const response = await visit(`/courses/${ID}`);
    expect(response.status).toBe(200);
  });

  it('asks the database on a page load only: not for the router\'s own fetches, nor for a Server Action', async () => {
    const fetched = await visit(`/courses/${ID}`, { headers: { 'sec-fetch-dest': 'empty' } });
    const action = await visit(`/courses/${ID}`, { method: 'POST', headers: { 'next-action': 'abc' } });
    expect(fetched.status).toBe(200);
    expect(action.status).toBe(200);
    expect(db.courseLookups).toEqual([]);
  });

  it('/courses, the list itself, is left alone', async () => {
    const response = await visit('/courses');
    expect(response.status).toBe(200);
    expect(db.courseLookups).toEqual([]);
  });
});
