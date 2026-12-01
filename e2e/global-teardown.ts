import { existsSync, rmSync } from 'node:fs';
import { deleteTestUser } from '../tests/integration/helpers/users';
import { applyTestEnv } from '../tests/test-env.mjs';
import { CREDENTIALS_PATH, readUsers } from './credentials';

export default async function globalTeardown() {
  if (!existsSync(CREDENTIALS_PATH)) return;
  applyTestEnv();

  const { a, b, c } = readUsers();
  try {
    await Promise.all([a, b, c].filter(Boolean).map((u) => deleteTestUser(u.id)));
  } finally {
    rmSync(CREDENTIALS_PATH, { force: true });
  }
}
