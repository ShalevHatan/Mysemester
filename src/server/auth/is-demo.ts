import 'server-only';
import { requireUser } from './require-user';

/** Whether the signed-in user is an anonymous demo visitor (no sources, no push). */
export async function isDemoUser(): Promise<boolean> {
  const claims = await requireUser();
  return claims.is_anonymous === true;
}
