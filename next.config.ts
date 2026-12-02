import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./src/lib/security/csp";

const nextConfig: NextConfig = {
  // The E2E server (port 3300, test stack) and `npm run build:test` set NEXT_DIST_DIR=.next-test:
  // their own build directory and lockfile, so the developer's `next dev` on 3000 keeps running
  // and their .next never holds test-stack values.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  poweredByHeader: false,
  // Every response, static files included. The nonce-based Content-Security-Policy is added per
  // request by src/proxy.ts.
  async headers() {
    return [{ source: "/(.*)", headers: SECURITY_HEADERS }];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
