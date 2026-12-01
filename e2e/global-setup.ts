import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createTestUser } from '../tests/integration/helpers/users';
import { CREDENTIALS_PATH, type SeededUsers } from './credentials';

export default async function globalSetup() {
  // Locally the keys live in .env.local; in CI they come from the environment.
  if (existsSync('.env.local')) process.loadEnvFile('.env.local');

  const [a, b, c] = await Promise.all([createTestUser('e2e-a'), createTestUser('e2e-b'), createTestUser('e2e-c')]);
  const users: SeededUsers = {
    a: { id: a.id, email: a.email, password: a.password },
    b: { id: b.id, email: b.email, password: b.password },
    // Moodle and Yedion both connected (e2e/yedion.spec.ts).
    c: { id: c.id, email: c.email, password: c.password },
  };
  mkdirSync(dirname(CREDENTIALS_PATH), { recursive: true });
  writeFileSync(CREDENTIALS_PATH, JSON.stringify(users), { mode: 0o600 });
}
