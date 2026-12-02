import type { MetadataRoute } from 'next';

/**
 * Crawlers may read the three public pages. Everything else is behind a sign-in and only
 * redirects to /login, so there is nothing there to index.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: ['/login', '/demo', '/privacy'], disallow: '/' },
  };
}
