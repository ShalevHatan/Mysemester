import { existsSync, rmSync } from 'node:fs';
import { deleteDemoAccounts, deleteTestUser } from '../tests/integration/helpers/users';
import { applyTestEnv } from '../tests/test-env.mjs';
import { CREDENTIALS_PATH, readUsers } from './credentials';

export default async function globalTeardown() {
  applyTestEnv();
  // The tests that enter through /demo each leave a demo account with a seeded semester.
  await deleteDemoAccounts();
  if (!existsSync(CREDENTIALS_PATH)) return;

  const { a, b } = readUsers();
  try {
    await Promise.all([a, b].filter(Boolean).map((u) => deleteTestUser(u.id)));
  } finally {
    rmSync(CREDENTIALS_PATH, { force: true });
  }
}
