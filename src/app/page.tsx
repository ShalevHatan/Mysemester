import { Suspense } from 'react';
import { createSupabaseServerClient } from '@/server/supabase/server';

// Placeholder until Task 5 builds the app shell.
async function Who() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims.email === 'string' ? data.claims.email : null;
  return (
    <>
      {email ? (
        <p>
          <bdi>{email}</bdi>
        </p>
      ) : null}
      <form action="/auth/signout" method="post">
        <button type="submit" className="min-h-11 rounded-md border border-neutral-900 px-4">
          יציאה
        </button>
      </form>
    </>
  );
}

export default function Home() {
  return (
    <main className="flex flex-col gap-4 p-4">
      <h1>הסמסטר שלי</h1>
      <Suspense fallback={null}>
        <Who />
      </Suspense>
    </main>
  );
}
