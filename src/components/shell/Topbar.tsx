import { connection } from "next/server";
import { Suspense } from "react";
import { Button } from "@/components/ui/Button";
import { requireUser } from "@/server/auth/require-user";

// Reading the session is request-time work, so it sits inside Suspense.
async function Email() {
  // Opt out of prerendering first: token expiry checks read the current time.
  await connection();
  const claims = await requireUser();
  const email = typeof claims.email === "string" ? claims.email : null;
  return email ? <bdi className="truncate text-sm text-text-muted">{email}</bdi> : null;
}

export function Topbar() {
  return (
    <header className="material flex min-h-14 items-center justify-between gap-4 px-4 py-1.5">
      <Suspense fallback={null}>
        <Email />
      </Suspense>
      <form action="/auth/signout" method="post" className="ms-auto">
        <Button type="submit" variant="secondary">
          יציאה
        </Button>
      </form>
    </header>
  );
}
