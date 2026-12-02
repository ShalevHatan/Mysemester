import { describe, expect, it } from 'vitest';
import { isPushServiceUrl } from './endpoint';

describe('isPushServiceUrl', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://db5p.notify.windows.com/w/?token=abc',
    'https://wns2-by3p.notify.windows.com/w/?token=abc',
  ])('accepts %s', (url) => {
    expect(isPushServiceUrl(url)).toBe(true);
  });

  it.each([
    ['another host', 'https://push.example/abc'],
    ['http', 'http://fcm.googleapis.com/fcm/send/abc'],
    ['a lookalike suffix', 'https://fcm.googleapis.com.evil.example/abc'],
    ['a lookalike prefix', 'https://evilfcm.googleapis.com/abc'],
    ['the bare wildcard parent', 'https://push.apple.com/abc'],
    ['a suffix without the dot', 'https://evilpush.apple.com/abc'],
    ['userinfo', 'https://fcm.googleapis.com@evil.example/abc'],
    ['credentials', 'https://user:pass@fcm.googleapis.com/abc'],
    ['another port', 'https://fcm.googleapis.com:8443/abc'],
    ['an internal address', 'https://169.254.169.254/latest/meta-data'],
    ['localhost', 'https://localhost/abc'],
    ['not a URL', 'fcm.googleapis.com/abc'],
    ['too long', `https://fcm.googleapis.com/${'a'.repeat(2000)}`],
    ['not a string', 42],
    ['null', null],
  ])('rejects %s', (_name, url) => {
    expect(isPushServiceUrl(url)).toBe(false);
  });
});
