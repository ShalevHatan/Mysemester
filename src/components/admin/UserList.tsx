import type { AdminUser } from '@/server/admin/stats';

/** An instant as an Israeli date ("1.12.26"), and as an Israel day ("YYYY-MM-DD"). */
const date = (iso: string) => new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit', timeZone: 'Asia/Jerusalem' }).format(new Date(iso));
const dayOf = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(iso));

/** "היום", "אתמול" or a date, for an Israel day (YYYY-MM-DD); today is taken from the stats' own clock. */
function visit(day: string | null, now: string): string {
  if (!day) return 'עוד לא';
  const today = dayOf(now);
  const yesterday = dayOf(new Date(Date.parse(now) - 86_400_000).toISOString());
  if (day === today) return 'היום';
  if (day === yesterday) return 'אתמול';
  return date(`${day}T12:00:00Z`);
}

/** Who is registered: name, email, when they joined, their last visit and how many sources they connected. */
export function UserList({ users, now }: { users: AdminUser[]; now: string }) {
  return (
    <section id="people" aria-labelledby="people-title" className="material scroll-mt-24 p-5 md:p-6">
      <h2 id="people-title" className="text-card">
        מי רשום ({users.length})
      </h2>
      <p className="font-mono text-[11px] text-text-muted">
        <bdi>auth.users, daily_visits, calendar_sources</bdi>
      </p>
      {users.length === 0 ? (
        <p className="mt-3 text-sm text-text-muted">עוד אין משתמשים רשומים.</p>
      ) : (
        <ul className="mt-3 divide-y divide-separator">
          {users.map((u) => (
            <li key={`${u.email}-${u.created_at}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{u.name ?? 'בלי שם'}</p>
                <p className="truncate text-sm text-text-muted">
                  <bdi>{u.email ?? '—'}</bdi>
                </p>
              </div>
              <dl className="flex gap-5 text-sm tabular-nums">
                <div>
                  <dt className="text-[13px] text-text-muted">ביקור אחרון</dt>
                  <dd className="font-semibold">{visit(u.last_visit, now)}</dd>
                </div>
                <div>
                  <dt className="text-[13px] text-text-muted">נרשם</dt>
                  <dd className="font-semibold">{date(u.created_at)}</dd>
                </div>
                <div>
                  <dt className="text-[13px] text-text-muted">מקורות</dt>
                  <dd className="font-semibold">{u.sources}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
