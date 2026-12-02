import { connection } from "next/server";
import { Suspense } from "react";
import { SignOutForm } from "@/components/shell/SignOutForm";
import { ReminderCenter } from "@/components/reminders/ReminderCenter";
import { requireUser } from "@/server/auth/require-user";
import { loadReminders } from "@/server/reminders/load";
import { createSupabaseServerClient } from "@/server/supabase/server";

// Reading the session is request-time work, so it sits inside Suspense.
async function Email() {
  // Opt out of prerendering first: token expiry checks read the current time.
  await connection();
  const claims = await requireUser();
  const email = typeof claims.email === "string" ? claims.email : null;
  return email ? <bdi className="truncate text-sm text-text-muted">{email}</bdi> : null;
}

// The reminder count is request-time data too.
async function Reminders() {
  await connection();
  await requireUser();
  const supabase = await createSupabaseServerClient();
  const reminders = await loadReminders(supabase);
  return reminders ? <ReminderCenter reminders={reminders} /> : null;
}

export function Topbar() {
  return (
    <header className="material-heavy flex min-h-14 rounded-[22px] print:hidden items-center justify-between gap-4 px-4 py-1.5">
      <Suspense fallback={null}>
        <Email />
      </Suspense>
      <div className="ms-auto">
        <Suspense fallback={null}>
          <Reminders />
        </Suspense>
      </div>
      <SignOutForm />
    </header>
  );
}
