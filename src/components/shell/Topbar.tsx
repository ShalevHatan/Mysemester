import { Suspense } from "react";
import { Logo } from "@/components/shell/Logo";
import { ReminderCenter } from "@/components/reminders/ReminderCenter";
import { jerusalemDay } from "@/domain/jerusalem-day";
import { requireUser } from "@/server/auth/require-user";
import { loadReminders } from "@/server/reminders/load";
import { createSupabaseServerClient } from "@/server/supabase/server";

const hebrewDate = new Intl.DateTimeFormat("he-IL", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Asia/Jerusalem",
});

// Today (in Jerusalem) and the semester that contains it: request-time data, so inside Suspense.
async function Today() {
  await requireUser();
  const now = new Date();
  const today = jerusalemDay(now);
  const supabase = await createSupabaseServerClient();
  // Latest first, so overlapping terms resolve to the newest one, every time.
  const { data } = await supabase
    .from("terms")
    .select("label")
    .lte("starts_on", today)
    .gte("ends_on", today)
    .order("starts_on", { ascending: false })
    .limit(1);
  const term = data?.[0]?.label;
  return (
    // One line always: the date stays whole, a long semester name is cut with an ellipsis.
    <p className="flex min-w-0 items-baseline gap-x-2 text-sm">
      <time dateTime={today} className="shrink-0 font-medium">
        {hebrewDate.format(now)}
      </time>
      {term ? <bdi title={term} className="truncate text-text-muted">{term}</bdi> : null}
    </p>
  );
}

// The reminder count is request-time data too.
async function Reminders() {
  await requireUser();
  const supabase = await createSupabaseServerClient();
  const reminders = await loadReminders(supabase);
  return reminders ? <ReminderCenter reminders={reminders} /> : null;
}

/**
 * The bar above the signed-in pages: today's date with the semester, and the reminders. Each one
 * loads on its own (Suspense), so neither holds the page back. On a phone it starts with the logo,
 * the way home (from 768px the side panel has it). Left out of print.
 */
export function Topbar() {
  return (
    <header className="material-heavy flex min-h-12 items-center justify-between gap-3 rounded-[18px] px-4 py-0.5 max-md:ps-1.5 print:hidden">
      {/* A plain <a>, like the navigation's own links: a full load refreshes the reminder count (docs/stages/13-performance.md, "ניסוי 2"). */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- on purpose, see above */}
      <a href="/" className="pressable flex size-11 shrink-0 items-center justify-center rounded-[10px] md:hidden">
        <Logo className="size-8" label="הסמסטר שלי" />
      </a>
      <Suspense fallback={null}>
        <Today />
      </Suspense>
      <div className="ms-auto">
        <Suspense fallback={null}>
          <Reminders />
        </Suspense>
      </div>
    </header>
  );
}
