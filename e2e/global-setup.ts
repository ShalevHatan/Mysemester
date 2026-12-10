import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createTestUser, deleteDemoAccounts } from '../tests/integration/helpers/users';
import { applyTestEnv } from '../tests/test-env.mjs';
import { CREDENTIALS_PATH, type SeededUsers } from './credentials';

export default async function globalSetup() {
  // The keys of the separate test stack live in .env.test (never .env.local).
  applyTestEnv();
  // At most 5 demo accounts may exist; ones an interrupted run left behind would fill the places.
  await deleteDemoAccounts();

  const [a, b] = await Promise.all([createTestUser('e2e-a'), createTestUser('e2e-b')]);
  const users: SeededUsers = {
    a: { id: a.id, email: a.email, password: a.password },
    b: { id: b.id, email: b.email, password: b.password },
  };
  mkdirSync(dirname(CREDENTIALS_PATH), { recursive: true });
  writeFileSync(CREDENTIALS_PATH, JSON.stringify(users), { mode: 0o600 });
}
