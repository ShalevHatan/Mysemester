import { readFileSync } from 'node:fs';

export const CREDENTIALS_PATH = 'playwright/.auth/users.json';

export type Credentials = { id: string; email: string; password: string };
export type SeededUsers = { a: Credentials; b: Credentials };

/** The seeded users' credentials, read from the file the global setup wrote. */
export function readUsers(): SeededUsers {
  return JSON.parse(readFileSync(CREDENTIALS_PATH, 'utf8')) as SeededUsers;
}
