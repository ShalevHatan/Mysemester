import type { Metadata } from 'next';
import { CountUp } from '@/components/admin/CountUp';
import { Icon, type IconName } from '@/components/admin/icons';
import { LiveRefresh } from '@/components/admin/LiveRefresh';
import { Logo } from '@/components/shell/Logo';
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
    // The app's own frame (src/app/(app)/layout.tsx): the canvas, a glass side panel, white cards.
    <div className="adm app-canvas flex min-h-screen flex-col md:flex-row md:gap-3 md:p-3">
        <nav
          aria-label="חלקי הדף"
          className="material-heavy sticky top-0 z-10 border-x-0 border-t-0 p-2 md:top-3 md:h-[calc(100vh-1.5rem)] md:w-60 md:shrink-0 md:rounded-[22px] md:border md:p-3"
        >
          <p className="hidden items-center gap-2.5 px-2 pt-1 pb-3 font-semibold md:flex">
            <Logo className="size-11" />
            הסמסטר שלי · נתונים
          </p>
          <ul className="flex justify-between overflow-x-auto md:flex-col md:justify-start md:gap-1">
            {SECTIONS.map((sec) => (
              <li key={sec.id}>
                <a
                  href={`#${sec.id}`}
                  className="pressable flex min-h-11 items-center gap-1 whitespace-nowrap rounded-xl px-1.5 text-[13px] font-medium md:gap-2 md:px-3 md:text-base"
                >
                  <Icon name={sec.icon} />
                  {sec.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-4 hidden rounded-xl bg-[var(--glass-fill-strong)] p-3 text-sm md:block">
            <p className="text-text-muted">דמו פעיל עכשיו</p>
            <p className="text-lg font-semibold tabular-nums">
              {s.demo.active_now} מתוך {s.demo.capacity}
            </p>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-fill-strong" aria-hidden="true">
              <div className="h-full rounded-full bg-[var(--adm-demo)]" style={{ width: `${(s.demo.active_now / s.demo.capacity) * 100}%` }} />
            </div>
          </div>
        </nav>

        <main id="main" tabIndex={-1} className="flex min-w-0 flex-1 flex-col gap-4 p-3 outline-none md:p-0">
          <header className="material-heavy flex flex-wrap items-end justify-between gap-x-6 gap-y-2 rounded-[22px] px-5 py-4 max-lg:px-4">
            <div className="flex items-center gap-4">
              <Logo className="size-16 md:size-20" />
              <div className="flex flex-col gap-1">
                <p className="text-sm font-medium text-text-muted">{greeting(generated)}</p>
                <h1 className="text-page">נתוני האפליקציה</h1>
                {problems.length ? (
                  <a href="#health" className="inline-flex w-fit items-center gap-1.5 rounded-full bg-danger-bg px-2.5 py-0.5 text-sm font-medium text-danger underline-offset-4 hover:underline">
                    <Icon name="alert" className="size-4" />
                    {problems.join(' · ')}
                  </a>
                ) : (
                  <p className="inline-flex w-fit items-center gap-1.5 rounded-full bg-accent-bg px-2.5 py-0.5 text-sm font-medium text-accent">
                    <Icon name="health" className="size-4" />
                    הכל תקין
                  </p>
                )}
              </div>
            </div>
            <LiveRefresh generatedAt={s.generated_at} />
          </header>

          <section id="today" aria-labelledby="today-title" className="material scroll-mt-24 p-5 md:p-6">
            <h2 id="today-title" className="text-card">
              נכנסו היום
            </h2>
            <div className="mt-1 flex flex-wrap items-end gap-x-10 gap-y-4">
              <p className="text-hero tabular-nums">
                <CountUp value={s.today.active} />
              </p>
              <dl className="flex gap-5 tabular-nums sm:gap-8">
                {[
                  ['שונים ב-7 ימים', s.today.active_7d],
                  ['שונים ב-30 ימים', s.today.active_30d],
                ].map(([label, value]) => (
                  <div key={label} className="flex flex-col">
                    <dt className="text-[13px] whitespace-nowrap text-text-muted sm:text-sm">{label}</dt>
                    <dd className="text-3xl font-semibold">{value}</dd>
                  </div>
                ))}
                <div className="flex flex-col">
                  <dt className="text-[13px] whitespace-nowrap text-text-muted sm:text-sm">מול אתמול</dt>
                  <dd className={`text-3xl font-semibold ${diff > 0 ? 'text-accent' : diff < 0 ? 'text-danger' : ''}`}>
                    {/* ltr: in right-to-left text the minus sign would land after the number. */}
                    <span dir="ltr">{diff > 0 ? `+${diff}` : diff}</span>
                  </dd>
                </div>
              </dl>
            </div>
            <p className="mt-3 text-xs text-text-muted">
              <bdi className="font-mono text-[11px]">daily_visits</bdi> · יום לפי שעון ישראל
            </p>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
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
                    <span className="inline-flex items-center gap-1 text-danger">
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
  );
}
