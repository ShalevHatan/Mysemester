import { connection } from "next/server";
import { Suspense } from "react";
import { createSupabaseServerClient } from "@/server/supabase/server";

// Reading the session is request-time work, so it sits inside Suspense.
async function Email() {
  // Opt out of prerendering first: token expiry checks read the current time.
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims.email === "string" ? data.claims.email : null;
  return email ? <bdi className="text-sm text-text-muted">{email}</bdi> : null;
}

export function Topbar() {
  return (
    <header className="flex min-h-14 items-center justify-between gap-4 border-b border-neutral-300 px-4">
      <Suspense fallback={null}>
        <Email />
      </Suspense>
      <form action="/auth/signout" method="post" className="ms-auto">
        <button
          type="submit"
          className="pressable min-h-11 rounded-md border border-neutral-900 px-4 font-medium"
        >
          יציאה
        </button>
      </form>
    </header>
  );
}
