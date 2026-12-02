import { describe, expect, it } from 'vitest';
import robots from './robots';

describe('robots', () => {
  it('lets crawlers read the public pages and nothing else', () => {
    expect(robots()).toEqual({
      rules: { userAgent: '*', allow: ['/login', '/demo', '/privacy'], disallow: '/' },
    });
  });
});
