import { readFileSync } from 'node:fs';

export const CREDENTIALS_PATH = 'playwright/.auth/users.json';

export type Credentials = { id: string; email: string; password: string };
export type SeededUsers = { a: Credentials; b: Credentials; c: Credentials };

export function readUsers(): SeededUsers {
  return JSON.parse(readFileSync(CREDENTIALS_PATH, 'utf8')) as SeededUsers;
}
