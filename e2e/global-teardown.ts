import { existsSync, rmSync } from 'node:fs';
import { deleteTestUser } from '../tests/integration/helpers/users';
import { CREDENTIALS_PATH, readUsers } from './credentials';

export default async function globalTeardown() {
  if (!existsSync(CREDENTIALS_PATH)) return;
  if (existsSync('.env.local')) process.loadEnvFile('.env.local');

  const { a, b, c } = readUsers();
  try {
    await Promise.all([a, b, c].filter(Boolean).map((u) => deleteTestUser(u.id)));
  } finally {
    rmSync(CREDENTIALS_PATH, { force: true });
  }
}
