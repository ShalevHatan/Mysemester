import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      // The real package throws outside React Server Components.
      'server-only': fileURLToPath(new URL('./tests/stubs/server-only.ts', import.meta.url)),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'unit', environment: 'node', include: ['src/**/*.test.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          environment: 'node',
          include: ['tests/integration/**/*.test.ts'],
          // One file at a time: the per-host sync cap and the cron batch see every
          // source in the shared local database, so parallel files would interfere.
          fileParallelism: false,
          // Only this project loads .env.test (the separate test stack, never .env.local), in
          // its setup file, so unit tests and their CI job never need it.
          setupFiles: ['./tests/integration/setup-env.ts'],
        },
      },
    ],
  },
});
