import { connection } from 'next/server';
import { isDemoUser } from '@/server/auth/is-demo';

/** A fixed bar for demo visitors: the data is made up and goes away after 24 hours. */
export async function DemoBanner() {
  await connection();
  if (!(await isDemoUser())) return null;
  return (
    <div role="note" className="sticky top-0 z-20 bg-accent px-4 py-2 text-center text-sm font-medium text-white print:hidden">
      חשבון הדגמה: הנתונים בדויים ויימחקו תוך 24 שעות.
    </div>
  );
}
