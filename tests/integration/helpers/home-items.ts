// No Vitest imports on purpose: Playwright specs load this file too.
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { daysBetween, jerusalemDay, weekStart } from '@/domain/jerusalem-day';
import type { Database } from '@/lib/supabase/database.types';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** The variable, or an error that says how to start the test stack. */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}. Run: npm run db:test:start && npm run db:test:env`);
  return value;
}

/** A client with the secret key: it bypasses row security, to seed rows and read them back. */
function admin() {
  return createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('SUPABASE_SECRET_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** The instant of hh:mm on a Jerusalem day (YYYY-MM-DD), found by trying both Israeli offsets. */
function jerusalemInstant(day: string, hhmm: string): Date {
  for (const offset of ['+02:00', '+03:00']) {
    const at = new Date(`${day}T${hhmm}:00${offset}`);
    if (jerusalemDay(at) === day && at.toLocaleTimeString('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' }) === hhmm) {
      return at;
    }
  }
  throw new Error(`no instant for ${day} ${hhmm}`);
}

export type SeededHomeItems = {
  overdue: string;
  today: string | null;
  week: string | null;
  done: string;
  preConnection: string;
  quizOpen: string;
  tagged: string;
};

/**
 * Seeds assignments relative to `now` for `userId` in their first course (seed a Moodle source
 * first), as admin. Returns the titles. `today` is null after 23:00 in Jerusalem (no room left
 * today) and `week` is null on Saturday (the week ends today).
 */
export async function seedHomeItems(userId: string, now: Date = new Date()): Promise<SeededHomeItems> {
  const db = admin();
  const course = await db.from('courses').select('id').eq('user_id', userId).order('name').limit(1).single();
  if (course.error || !course.data) throw new Error(`seed home items: no course (${course.error?.message})`);

  const today = jerusalemDay(now);
  const saturday = new Date(Date.parse(`${weekStart(today)}T00:00:00Z`) + 6 * DAY_MS).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
  const todayLate = jerusalemInstant(today, '23:59');
  const hasToday = todayLate.getTime() - now.getTime() > HOUR_MS;
  const hasWeek = daysBetween(today, saturday) > 0;
  const tag = randomUUID().slice(0, 6);

  const titles: SeededHomeItems = {
    overdue: `מאחרת ${tag}`,
    today: hasToday ? `להיום ${tag}` : null,
    week: hasWeek ? `לשבוע ${tag}` : null,
    done: `הושלמה ${tag}`,
    preConnection: `לפני החיבור ${tag}`,
    quizOpen: `פתיחת בוחן ${tag}`,
    tagged: `ידנית ${tag}`,
  };
  const weekDay = hasWeek ? jerusalemInstant(tomorrow, '12:00') : null;
  type Row = Database['public']['Tables']['assignments']['Insert'];
  const row = (title: string, due: Date, over: Partial<Row> = {}): Row => ({
    user_id: userId,
    course_id: course.data.id,
    source: 'moodle',
    source_uid: `seed-home-${randomUUID()}`,
    kind: 'assignment',
    title,
    due_at: due.toISOString(),
    // Every row names every column: a bulk insert sends the union of keys, missing ones as null.
    status: 'not_started',
    pre_connection: false,
    is_manual_date: false,
    missing_since: null,
    ...over,
  });

  const rows: Row[] = [
    row(titles.overdue, new Date(now.getTime() - 2 * HOUR_MS)),
    row(titles.done, new Date(now.getTime() + 3 * HOUR_MS), { status: 'done' }),
    row(titles.preConnection, new Date(now.getTime() - 5 * DAY_MS), { pre_connection: true }),
    row(titles.quizOpen, new Date(now.getTime() + 30 * 60 * 1000), { kind: 'quiz_open' }),
    // A tagged item, due in the same group as the overdue one so it is always visible.
    row(titles.tagged, new Date(now.getTime() - 3 * HOUR_MS), {
      is_manual_date: true,
      missing_since: now.toISOString(),
    }),
  ];
  if (titles.today) rows.push(row(titles.today, todayLate));
  if (titles.week && weekDay) rows.push(row(titles.week, weekDay));

  const inserted = await db.from('assignments').insert(rows);
  if (inserted.error) throw new Error(`seed home items failed: ${inserted.error.message}`);
  return titles;
}
