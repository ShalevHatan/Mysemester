import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { requireLiveUser } from '@/server/auth/require-user';

/**
 * The owner's pages (ADR-0019) exist only for the one account whose id is OWNER_USER_ID. Anyone
 * else, and everyone while the variable is unset, gets the ordinary 404: the page does not admit
 * it is there. By id, not email: an email could be signed up with a password by someone else.
 * Cached per request, so the page and each loader can all check without asking the Auth server again.
 */
export const requireOwner = cache(async () => {
  const claims = await requireLiveUser();
  const owner = process.env.OWNER_USER_ID;
  if (!owner || claims.sub !== owner) notFound();
  return claims;
});
