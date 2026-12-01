import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The E2E dev server (port 3100, test stack) sets NEXT_DIST_DIR so it builds into its own
  // directory and its own lockfile, next to a developer `next dev` on port 3000.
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
