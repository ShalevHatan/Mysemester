import { timingSafeEqual } from 'node:crypto';
import { cleanupDemoAccounts } from '@/server/demo/seed-demo';
import { logEvent } from '@/server/log';

/** Whether the Authorization header is `Bearer <CRON_SECRET>`, compared in constant time. With no secret set, nobody gets in. */
function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Hourly: demo accounts older than 2 hours are deleted. Answers with a number only. */
export async function POST(request: Request): Promise<Response> {
  if (!authorized(request.headers.get('authorization'))) return new Response(null, { status: 401 });
  const { deleted } = await cleanupDemoAccounts();
  logEvent('cron.demo', { status: 'success', success: deleted });
  return Response.json({ deleted });
}
