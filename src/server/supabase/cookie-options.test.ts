import { describe, expect, it } from 'vitest';
import { hardenCookie } from './cookie-options';

describe('hardenCookie', () => {
  it('keeps what Supabase asked for and adds httpOnly, lax and secure on an https site', () => {
    expect(hardenCookie({ path: '/', maxAge: 100, httpOnly: false, sameSite: 'none' }, 'https://app.example')).toEqual({
      path: '/',
      maxAge: 100,
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
    });
  });
  it('is not secure on plain http (local development and tests), or the browser would drop it', () => {
    expect(hardenCookie({ path: '/' }, 'http://localhost:3000')).toMatchObject({ httpOnly: true, sameSite: 'lax', secure: false });
  });
  it('hardens a cookie that came without options', () => {
    expect(hardenCookie(undefined, 'https://app.example')).toEqual({ httpOnly: true, sameSite: 'lax', secure: true });
  });
});
