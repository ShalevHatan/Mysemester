import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The E2E server (port 3300, test stack) and `npm run build:test` set NEXT_DIST_DIR=.next-test:
  // their own build directory and lockfile, so the developer's `next dev` on 3000 keeps running
  // and their .next never holds test-stack values.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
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
