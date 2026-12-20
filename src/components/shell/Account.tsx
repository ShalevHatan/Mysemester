import { Suspense } from "react";
import { SignOutForm } from "@/components/shell/SignOutForm";
import { requireUser } from "@/server/auth/require-user";

// Reading the session is request-time work, so it sits inside Suspense.
async function Email() {
  const claims = await requireUser();
  const email = typeof claims.email === "string" ? claims.email : null;
  return email ? <bdi className="block truncate px-3 text-sm text-text-muted">{email}</bdi> : null;
}

/** Who is signed in, and "יציאה": the foot of the sidebar. */
export function Account() {
  return (
    <div className="flex flex-col gap-2">
      <Suspense fallback={null}>
        <Email />
      </Suspense>
      <SignOutForm />
    </div>
  );
}
