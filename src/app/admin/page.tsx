import type { Metadata } from 'next';
import { CountUp } from '@/components/admin/CountUp';
import { Icon, type IconName } from '@/components/admin/icons';
import { LiveRefresh } from '@/components/admin/LiveRefresh';
import { StatGroup } from '@/components/admin/StatGroup';
import { UserList } from '@/components/admin/UserList';
import { VisitsChart } from '@/components/admin/VisitsChart';
import { requireOwner } from '@/server/admin/require-owner';
import { loadAdminStats, loadAdminUsers } from '@/server/admin/stats';
import './admin.css';

export const metadata: Metadata = { title: 'נתוני האפליקציה', robots: { index: false, follow: false } };

// Blocking on purpose: the owner check runs before any byte is sent, so a stranger gets a real 404
// status rather than a streamed shell that turns into "not found" later.
export const instant = false;

const SECTIONS: { id: string; label: string; icon: IconName }[] = [
  { id: 'today', label: 'היום', icon: 'today' },
  { id: 'users', label: 'משתמשים', icon: 'users' },
  { id: 'demo', label: 'דמו', icon: 'demo' },
  { id: 'usage', label: 'שימוש', icon: 'usage' },
  { id: 'health', label: 'בריאות', icon: 'health' },
];

const relative = new Intl.RelativeTimeFormat('he', { numeric: 'auto', style: 'short' });

/** "לפני 4 דק׳" style, from an ISO time; a dash when there is none. */
function ago(iso: string | null, now: number): string {
  if (!iso) return '—';
  const s = Math.round((Date.parse(iso) - now) / 1000);
  for (const [unit, size] of [['day', 86400], ['hour', 3600], ['minute', 60]] as const) {
    if (Math.abs(s) >= size) return relative.format(Math.round(s / size), unit);
  }
  return 'עכשיו';
}

function greeting(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Jerusalem' }).format(now));
  if (hour < 5) return 'לילה טוב';
  if (hour < 12) return 'בוקר טוב';
  if (hour < 18) return 'צהריים טובים';
  return 'ערב טוב';
}

export default async function AdminPage() {
  // Before anything renders: anyone but the owner gets the plain 404.
  await requireOwner();
  const [s, users] = await Promise.all([loadAdminStats(), loadAdminUsers()]);
  const generated = new Date(s.generated_at);
  const now = generated.getTime();
  const diff = s.today.active - s.today.active_yesterday;
  const successRate = s.health.syncs_24h ? Math.round((s.health.success_24h / s.health.syncs_24h) * 100) : null;
  // "X מתוך Y" in words: a slash between two numbers flips around in right-to-left text.
  const of = (n: number) => `${n} מתוך ${s.users.total}`;
  // No sync in 24 hours is a problem, not a quiet "all good".
  const noSyncs = s.health.syncs_24h === 0;
  // The one line the owner opens the page for: is anything broken? Empty when nothing is.
  const problems = [
    noSyncs && 'אין סנכרונים ב-24 ש׳',
    s.health.errors_24h > 0 && `${s.health.errors_24h} סנכרונים נכשלו`,
    s.health.failing_sources > 0 && `${s.health.failing_sources} מקורות נכשלים`,
  ].filter(Boolean);

  return (
    <div className="adm" dir="rtl">
      <div aria-hidden="true" className="adm-blob -top-24 -left-20 size-[22rem] bg-lime-300" />
      <div aria-hidden="true" className="adm-blob top-1/2 right-[8%] size-80 bg-emerald-300 [animation-duration:24s]" />
      <div aria-hidden="true" className="adm-blob bottom-[-6rem] left-1/3 size-72 bg-teal-200 [animation-duration:30s]" />

      <div className="mx-auto flex max-w-6xl flex-col gap-6 p-4 md:flex-row md:p-6">
        <nav aria-label="חלקי הדף" className="adm-glass sticky top-3 z-10 shrink-0 p-2 md:top-6 md:h-fit md:w-56 md:p-4">
          <p className="hidden px-2 pb-3 text-sm font-medium text-[var(--adm-green-text)] md:block">הסמסטר שלי · נתונים</p>
          <ul className="flex justify-between overflow-x-auto md:flex-col md:justify-start md:gap-1">
            {SECTIONS.map((sec) => (
              <li key={sec.id}>
                <a
                  href={`#${sec.id}`}
                  className="flex min-h-11 items-center gap-1 whitespace-nowrap rounded-xl px-1.5 text-[13px] md:gap-2 md:px-3 md:text-sm text-[var(--adm-muted)] transition-colors duration-200 hover:bg-white/50 hover:text-[var(--adm-text)] focus-visible:outline-2 focus-visible:outline-[var(--adm-users)]"
                >
                  <Icon name={sec.icon} />
                  {sec.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-4 hidden rounded-xl bg-[var(--adm-grid)] p-3 text-sm md:block">
            <p className="text-[var(--adm-muted)]">דמו פעיל עכשיו</p>
            <p className="text-lg font-medium tabular-nums">
              {s.demo.active_now} מתוך {s.demo.capacity}
            </p>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--adm-grid)]" aria-hidden="true">
              <div className="h-full rounded-full bg-[var(--adm-demo)]" style={{ width: `${(s.demo.active_now / s.demo.capacity) * 100}%` }} />
            </div>
          </div>
        </nav>

        <main id="main" tabIndex={-1} className="flex min-w-0 flex-1 flex-col gap-6 outline-none">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold">{greeting(generated)}</h1>
              {problems.length ? (
                <a href="#health" className="inline-flex min-h-6 items-center gap-1.5 font-medium text-[var(--adm-danger)] underline-offset-4 hover:underline">
                  <Icon name="alert" className="size-4" />
                  {problems.join(' · ')}
                </a>
              ) : (
                <p className="inline-flex items-center gap-1.5 font-medium text-[var(--adm-green-text)]">
                  <Icon name="health" className="size-4" />
                  הכל תקין
                </p>
              )}
            </div>
            <LiveRefresh generatedAt={s.generated_at} />
          </header>

          <section id="today" aria-labelledby="today-title" className="adm-glass scroll-mt-24 p-6">
            <h2 id="today-title" className="text-sm text-[var(--adm-muted)]">
              נכנסו היום
            </h2>
            <div className="mt-1 flex flex-wrap items-end gap-x-10 gap-y-4">
              <p className="text-5xl leading-none font-medium tabular-nums">
                <CountUp value={s.today.active} />
              </p>
              <dl className="flex gap-5 tabular-nums sm:gap-8">
                {[
                  ['שונים ב-7 ימים', s.today.active_7d],
                  ['שונים ב-30 ימים', s.today.active_30d],
                ].map(([label, value]) => (
                  <div key={label} className="flex flex-col">
                    <dt className="text-[13px] whitespace-nowrap text-[var(--adm-muted)] sm:text-sm">{label}</dt>
                    <dd className="text-2xl font-medium">{value}</dd>
                  </div>
                ))}
                <div className="flex flex-col">
                  <dt className="text-[13px] whitespace-nowrap text-[var(--adm-muted)] sm:text-sm">מול אתמול</dt>
                  <dd className={`text-2xl font-medium ${diff > 0 ? 'text-[var(--adm-green-text)]' : diff < 0 ? 'text-[var(--adm-danger)]' : ''}`}>
                    {/* ltr: in right-to-left text the minus sign would land after the number. */}
                    <span dir="ltr">{diff > 0 ? `+${diff}` : diff}</span>
                  </dd>
                </div>
              </dl>
            </div>
            <p className="mt-3 text-xs text-[var(--adm-faint)]">
              <bdi className="font-mono text-[11px]">daily_visits</bdi> · יום לפי שעון ישראל
            </p>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <StatGroup
              id="users"
              title="משתמשים"
              icon="users"
              stats={[
                { label: 'רשומים', value: s.users.total, source: 'auth.users' },
                { label: 'נרשמו השבוע', value: s.users.new_7d },
                { label: 'נרשמו החודש', value: s.users.new_30d },
                { label: 'התחברות אחרונה', value: ago(s.users.last_sign_in_at, now), source: 'last_sign_in_at' },
              ]}
            />
            <StatGroup
              id="demo"
              title="דמו"
              icon="demo"
              accent="demo"
              stats={[
                { label: 'כניסות היום', value: s.demo.today, source: 'demo_daily' },
                { label: 'פעילים עכשיו', value: `${s.demo.active_now} מתוך ${s.demo.capacity}` },
                { label: 'כניסות ב-7 ימים', value: s.demo.last_7d },
                { label: 'כניסות ב-30 ימים', value: s.demo.last_30d },
              ]}
            />
            <StatGroup
              id="usage"
              title="שימוש"
              icon="usage"
              stats={[
                { label: 'חיברו Moodle', value: of(s.usage.moodle), source: 'calendar_sources' },
                { label: 'חיברו ידיעון', value: of(s.usage.yedion) },
                { label: 'התראות פעילות', value: of(s.usage.push_users), source: 'push_subscriptions' },
                { label: 'התראות שנשלחו ב-7 ימים', value: s.usage.push_sent_7d, source: 'push_deliveries' },
              ]}
            />
            <StatGroup
              id="health"
              title="בריאות"
              icon="health"
              stats={[
                { label: 'סנכרונים ב-24 ש׳', value: s.health.syncs_24h, source: 'sync_runs' },
                {
                  label: 'הצליחו',
                  value: successRate === null ? '—' : `${successRate}%`,
                  tone: successRate === null ? undefined : successRate < 90 ? 'bad' : 'good',
                  note: s.health.skipped_24h ? `${s.health.skipped_24h} דולגו (cooldown)` : undefined,
                },
                {
                  label: 'נכשלו',
                  value: s.health.errors_24h,
                  tone: s.health.errors_24h ? 'bad' : undefined,
                  note: s.health.errors_24h ? (
                    <span className="inline-flex items-center gap-1 text-[var(--adm-danger)]">
                      <Icon name="alert" className="size-3.5" />
                      הכי נפוץ: <span dir="ltr">{s.health.top_error ?? '—'}</span>
                    </span>
                  ) : undefined,
                },
                {
                  label: 'סנכרון מוצלח אחרון',
                  value: ago(s.health.last_success_at, now),
                  tone: noSyncs || !s.health.last_success_at ? 'bad' : undefined,
                  note: noSyncs
                    ? 'אין סנכרונים ב-24 ש׳'
                    : s.health.failing_sources
                      ? `${s.health.failing_sources} מקורות נכשלים`
                      : 'כל המקורות תקינים',
                },
              ]}
            />
          </div>

          <UserList users={users} now={s.generated_at} />

          <VisitsChart series={s.series} since={s.tracking_since} />
        </main>
      </div>
    </div>
  );
}
