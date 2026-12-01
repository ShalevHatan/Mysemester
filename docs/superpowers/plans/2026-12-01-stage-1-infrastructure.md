# שלב 1: תשתית — תוכנית מימוש

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**מטרה:** סטודנט נכנס עם Google בסביבה המקומית ורואה מעטפת ממשק בעברית. הנתונים שלו מופרדים בעזרת RLS, וכל הבדיקות רצות ב־CI.

**ארכיטקטורה:**
- Next.js (App Router) מדבר עם Supabase מקומי דרך `@supabase/ssr`, עם סשן בעוגיות. ה־proxy מרענן את הסשן וחוסם דפים מוגנים.
- הטבלה הראשונה היא `profiles`. היא מגיעה עם בדיקת RLS עם שני משתמשים, שתשמש תבנית לכל הטבלאות שיבואו אחריה.

**טכנולוגיות:** Next.js (הגרסה היציבה האחרונה), ‏TypeScript במצב strict, ‏Tailwind CSS v4, ‏Supabase CLI (כ־devDependency), ‏`@supabase/ssr`, ‏`@supabase/supabase-js`, ‏Vitest, ‏pgTAP, ‏Playwright ו־`@axe-core/playwright`.

**מסמך העיצוב:** [docs/superpowers/specs/2026-11-30-hasemester-design.md](../specs/2026-11-30-hasemester-design.md). האפיון: [docs/product-spec.md](../../product-spec.md).

## אילוצים גלובליים

- Node 22 ומעלה. בסביבה המקומית מותקן Node 26.
- לא כותבים `export const runtime = 'edge'`.
- ‏TypeScript במצב `strict: true`. נתיבים מקוצרים מתחילים ב־`@/` ומפנים ל־`src/`.
- ה־HTML הראשי הוא `<html lang="he" dir="rtl">`. הפונט IBM Plex Sans Hebrew. רקע לבן ואקסנט אחד לדחיפות.
- **תנועה:**
  - משוב לחיצה: `scale(0.97)` במשך 160ms. שינויי צבע במשך 150ms.
  - עקומות: `--ease-out: cubic-bezier(0.23,1,0.32,1)` ו־`--ease-in-out: cubic-bezier(0.77,0,0.175,1)`.
  - מאנמים רק `transform` ו־`opacity`. ריחוף רק תחת `@media (hover:hover) and (pointer:fine)`.
  - תחת `prefers-reduced-motion` מבטלים תנועה ומשאירים מעברי שקיפות.
- **נגישות:** ניגודיות של 4.5:1 לפחות, אזורי לחיצה של 44px לפחות, מוקד נראה, וקישור ״דלג לתוכן״.
- **RLS:** מופעל בכל טבלה ב־`public`. בכל טבלה התנאי הוא `(select auth.uid())`.
- **סודות:** רק במשתני סביבה. כל קבצי `.env*` מחוץ ל־git, חוץ מ־`.env.example`. בקוד האפליקציה בשלב 1 לא משתמשים במפתח הסודי של Supabase. רק הטסטים משתמשים בו.
- **לוגים:** לא כותבים ללוג טוקנים, עוגיות או כתובות iCal.
- **קומיטים:** כל הודעת קומיט מסתיימת בשורה `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **תיעוד:** כל החלטה ארכיטקטונית נכתבת כ־ADR ב־`docs/decisions/NNNN-שם.md`. המבנה: הקשר, אפשרויות, החלטה, השלכות.
- **גרסת Next.js:** לפני שכותבים קוד שתלוי בה, קוראים את התיעוד שמגיע עם החבילה ב־`node_modules/next/dist/docs/`, ובמיוחד את הדפים על `proxy` ו־`middleware`, ‏`cookies()` ו־Server Actions.

## מוקדי בדיקה

אלה מצבים שהאפיון רומז עליהם, ושבלי טסט ייעודי הם הסיכוי הגבוה ביותר לפגוע במשתמש. לכל אחד יש טסט במשימה שאחראית על הקוד שלו:

1. **ביטול באמצע הכניסה עם Google.** ה־callback מקבל `error=access_denied`. מצופה מעבר ל־`/login`, עם ההודעה ״ההתחברות בוטלה. אפשר לנסות שוב.״, בלי שגיאת 500. נבדק במשימה 3 (`resolveCallback`).
2. **הפניה פתוחה דרך `next`.** הכתובת `?next=//evil.example` מחזירה ל־`/`. נבדק במשימה 3 (`safeRedirectPath`).
3. **סשן שפג או נמחק בדף מוגן.** מצופה מעבר ל־`/login`, לא דף שגיאה. נבדק במשימה 5 (E2E).
4. **החלפת חשבון באותו דפדפן.** אחרי שסטודנט א׳ יוצא וסטודנט ב׳ נכנס, מוצג רק המייל של ב׳. נבדק במשימה 5 (E2E).
5. **מייל באנגלית בתוך ממשק בעברית.** המייל מוצג בתוך `<bdi>`, כדי שלא יתהפך. נבדק במשימה 5 (E2E).

---

## משימה 0: דרישות מקדימות (פעולות שלך)

- [ ] **לבחור תיקיית פרויקט קבועה,** למשל `~/Documents/GitHub/hasemester`, ולהעביר אליה את הסשן. התיקייה הנוכחית היא תיקייה זמנית של הסשן ונמחקת איתו.
- [ ] **להתקין OrbStack,** או Docker Desktop, ולהפעיל אותו. כדי לוודא שהוא עובד, מריצים `docker info` ומצפים לסיום בלי שגיאה.
- [ ] **ליצור OAuth client ב־Google Cloud.** זה נדרש רק לבדיקה הידנית בסוף משימה 3.
  - ב־OAuth consent screen: ‏External, מצב Testing, עם הרשאות `email` ו־`profile` בלבד.
  - ב־Credentials יוצרים OAuth client ID מסוג Web.
  - ב־Authorized redirect URI מוסיפים `http://127.0.0.1:54321/auth/v1/callback`.
  - את ה־client ID וה־secret שומרים ב־`supabase/.env`, לפי `.env.example` שייווצר במשימה 2.

## משימה 1: שלד הפרויקט, בדיקות איכות ומשתני סביבה

**קבצים:**
- ליצור: הפרויקט כולו דרך `create-next-app`, ובנוסף `vitest.config.ts`, ‏`src/lib/env.ts`, ‏`src/lib/env.test.ts`, ‏`docs/decisions/0001-architecture.md`, ‏`docs/decisions/README.md`.
- לשנות: `package.json` (scripts), ‏`.gitignore`, ‏`tsconfig.json` (מצב strict).

**ממשקים:**
- מייצרת:
  - `parsePublicEnv(raw: Record<string, string | undefined>): PublicEnv`
  - `type PublicEnv = { supabaseUrl: string; supabasePublishableKey: string; siteUrl: string; enablePasswordLogin: boolean }`
  - `class EnvError extends Error { readonly missing: string[] }`
  - `publicEnv: PublicEnv`, שנבנה מקריאות סטטיות ל־`process.env.NEXT_PUBLIC_*`. Next מטמיע את הערכים בבנייה רק כשהמפתח כתוב במפורש בקוד.
- שמות המשתנים: `NEXT_PUBLIC_SUPABASE_URL`, ‏`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, ‏`NEXT_PUBLIC_SITE_URL`, ‏`NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN`.

- [ ] **צעד 1: ליצור את הפרויקט ואת הריפו.**
  - מריצים `npx create-next-app@latest . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --yes`. אם הפקודה מסרבת לרוץ כי בתיקייה כבר יש את `docs/`, יוצרים את הפרויקט בתיקייה זמנית ומעבירים את הקבצים פנימה.
  - מריצים `git init -b main`.
  - מתקינים כלי פיתוח: `npm i -D vitest vite-tsconfig-paths`.
- [ ] **צעד 2: להגדיר scripts ב־`package.json`.**
  - `"lint": "eslint ."`
  - `"typecheck": "tsc --noEmit"`
  - `"test": "vitest run --project unit"`
  - ב־`vitest.config.ts` מגדירים שני projects:
    - `unit`: הקבצים `src/**/*.test.ts`, בסביבת `node`.
    - `integration`: הקבצים `tests/integration/**/*.test.ts`.
  - מוסיפים את הפלאגין `vite-tsconfig-paths`.
  - מגדירים alias מ־`server-only` לקובץ ריק `tests/stubs/server-only.ts`. בלי זה, החבילה זורקת שגיאה מחוץ ל־React Server Components.
- [ ] **צעד 3: לכתוב טסט שנכשל, `src/lib/env.test.ts`.**

```ts
import { describe, it, expect } from 'vitest';
import { parsePublicEnv, EnvError } from './env';

const valid = {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x',
  NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
};

describe('parsePublicEnv', () => {
  it('parses a complete environment', () => {
    expect(parsePublicEnv(valid)).toEqual({
      supabaseUrl: 'http://127.0.0.1:54321',
      supabasePublishableKey: 'sb_publishable_x',
      siteUrl: 'http://localhost:3000',
      enablePasswordLogin: false,
    });
  });
  it('enables password login only for the exact string "true"', () => {
    expect(parsePublicEnv({ ...valid, NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN: 'true' }).enablePasswordLogin).toBe(true);
    expect(parsePublicEnv({ ...valid, NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN: '1' }).enablePasswordLogin).toBe(false);
  });
  it('lists every missing variable by name and never echoes values', () => {
    const run = () => parsePublicEnv({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'secret-looking-value' });
    expect(run).toThrow(EnvError);
    try { run(); } catch (e) {
      expect((e as EnvError).missing).toEqual(['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SITE_URL']);
      expect((e as Error).message).not.toContain('secret-looking-value');
    }
  });
  it('rejects a site URL that is not http(s)', () => {
    expect(() => parsePublicEnv({ ...valid, NEXT_PUBLIC_SITE_URL: 'javascript:alert(1)' })).toThrow(EnvError);
  });
});
```

- [ ] **צעד 4: להריץ את הטסט ולוודא שהוא נכשל.** הפקודה: `npm test`. התוצאה הצפויה: FAIL, כי `./env` עדיין לא קיים.
- [ ] **צעד 5: לממש את `src/lib/env.ts` לפי הממשקים שלמעלה.**
  - בלי ספריית ולידציה. זה רק כמה בדיקות פשוטות.
  - כתובת נבדקת עם `new URL()` ועם בדיקה שהפרוטוקול הוא `http:` או `https:`.
- [ ] **צעד 6: להריץ את כל בדיקות האיכות ולוודא שעוברות.**
  - הפקודה: `npm run lint && npm run typecheck && npm test`.
  - התוצאה הצפויה: הכול עובר, ו־4 טסטים ירוקים.
- [ ] **צעד 7: לכתוב את ADR-0001, ארכיטקטורה.** התוכן הוא סעיף 4 במסמך העיצוב: שלוש הגישות, מה כל אחת מציעה ומחירה, והסיבה שנבחרה גישה 1. ב־`docs/decisions/README.md` כותבים אינדקס של ה־ADRs.
- [ ] **צעד 8: לעדכן את `.gitignore` ולבצע קומיט.**
  - מוסיפים ל־`.gitignore`: ‏`.env*`, ‏`!.env.example`, ‏`supabase/.env`, ‏`playwright/.auth/`, ‏`test-results/`, ‏`playwright-report/`.
  - מבצעים קומיט עם ההודעה `chore: scaffold Next.js app with quality gates and typed public env`.

## משימה 2: Supabase מקומי, טבלת `profiles` ו־RLS

**קבצים:**
- ליצור:
  - `supabase/config.toml`, דרך `supabase init`
  - `supabase/migrations/20261201000000_profiles.sql`
  - `supabase/tests/database/001_rls_guard.test.sql`
  - `supabase/tests/database/002_profiles_rls.test.sql`
  - `scripts/local-env.mjs`
  - `.env.example`
  - `src/lib/supabase/database.types.ts`, קובץ שנוצר אוטומטית
  - `docs/decisions/0002-local-supabase.md`
- לשנות: `package.json`.

**ממשקים:**
- מייצרת:
  - טבלה `public.profiles(id uuid pk → auth.users on delete cascade, email text null, created_at timestamptz)`.
  - טריגר `on_auth_user_created`.
  - `type Database`, ב־`src/lib/supabase/database.types.ts`.
  - הפקודה `npm run db:env`, שכותבת את `.env.local`.

- [ ] **צעד 1: להתקין ולהפעיל את Supabase המקומי.**
  - מריצים `npm i -D supabase`, ואחר כך `npx supabase init`.
  - ב־`supabase/config.toml`:
    - `[auth] site_url = "http://localhost:3000"`
    - `additional_redirect_urls = ["http://localhost:3000/auth/callback"]`
    - `[auth.email] enable_signup = true`. זה תקף מקומית בלבד, ובפרויקט המתארח הספק הזה יהיה כבוי.
    - `[auth.external.google] enabled = true`, עם `client_id = "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID)"`, ‏`secret = "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET)"` ו־`skip_nonce_check = true`.
  - לפני שמניחים איזה קובץ `.env` ה־CLI טוען, בודקים בתיעוד של Supabase CLI.
  - מריצים `npx supabase start`. התוצאה הצפויה: מודפסות כתובת ה־API והמפתחות.
- [ ] **צעד 2: לכתוב את `scripts/local-env.mjs`.**
  - הסקריפט מריץ `npx supabase status -o json` וכותב `.env.local` עם:
    - `NEXT_PUBLIC_SUPABASE_URL` מתוך `API_URL`.
    - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` מתוך `PUBLISHABLE_KEY`, ואם הוא חסר, מתוך `ANON_KEY`.
    - `SUPABASE_SECRET_KEY` מתוך `SECRET_KEY`, ואם הוא חסר, מתוך `SERVICE_ROLE_KEY`.
    - `NEXT_PUBLIC_SITE_URL=http://localhost:3000`.
    - `NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN=true`.
  - הסקריפט לא מדפיס ערכים, רק את שמות המשתנים שנכתבו.
  - ב־`package.json`: ‏`"db:env": "node scripts/local-env.mjs"` ו־`"test:db": "supabase test db"`.
  - ב־`.env.example` כותבים את כל שמות המשתנים, בלי ערכים, ועם הערה ליד כל אחד.
- [ ] **צעד 3: לכתוב טסטי pgTAP שנכשלים.** בקובץ `001_rls_guard.test.sql`:

```sql
begin;
select plan(1);
select is_empty($$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
$$, 'every table in public has row level security enabled');
select * from finish();
rollback;
```

בקובץ `002_profiles_rls.test.sql`, שישה טסטים: `plan(6)`. משתמשים בשני משתמשים, A עם המזהה `00000000-0000-0000-0000-00000000000a` ו־B עם `…0b`. מכניסים אותם ישירות ל־`auth.users (id, email)`. אחר כך:
1. `is(count(profiles), 2)` — הטריגר יצר פרופיל לכל משתמש.
2. מתחזים ל־A:
   ```sql
   set local role authenticated;
   set local request.jwt.claims = '{"sub":"…0a","role":"authenticated"}';
   ```
   ובודקים: `results_eq('select email from public.profiles', $$values ('a@example.test'::text)$$)`.
3. `is_empty('select 1 from public.profiles where id = ''…0b''')` — ‏A לא רואה את B.
4. `throws_ok('insert into public.profiles (id) values (''…0a'')', '42501')` — אין הוספה ישירה.
5. `is_empty` על `update public.profiles set email = 'x' where id = '…0b' returning 1` — ‏A לא יכול לעדכן את B.
6. אחרי `reset role`, מוחקים את A מ־`auth.users`, ובודקים ש־`is(count(profiles where id = A), 0)` — הפרופיל נמחק ב־cascade.

- [ ] **צעד 4: להריץ ולוודא שנכשל.** הפקודה: `npm run test:db`. התוצאה הצפויה: FAIL, כי `relation "public.profiles" does not exist`.
- [ ] **צעד 5: לכתוב את המיגרציה `20261201000000_profiles.sql`.** הסיבה שכותבים את ה־SQL במלואו: זה קוד אבטחה, וכל שורה בו היא החלטה.

```sql
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text, -- nullable: anonymous demo users (stage 11) have no email
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon;

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
-- No insert/update/delete policies: rows are created by the trigger below
-- and removed only by the cascade from auth.users.

create function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email);
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
```

- [ ] **צעד 6: להחיל את המיגרציה, להריץ שוב ולוודא שעובר.**
  - הפקודה: `npx supabase db reset && npm run test:db`.
  - התוצאה הצפויה: `All tests successful`, ‏7 טסטים.
- [ ] **צעד 7: ליצור טיפוסים.**
  - מריצים `npx supabase gen types typescript --local > src/lib/supabase/database.types.ts`.
  - מוסיפים script בשם `"db:types"` עם אותה פקודה.
  - מריצים `npm run typecheck` ומצפים שיעבור.
- [ ] **צעד 8: לכתוב את ADR-0002, סביבה מקומית.**
  - הבעיה: בתוכנית החינמית כבר יש שני פרויקטים פעילים.
  - האפשרויות שנשקלו: השהיה של פרויקט קיים, ‏Pro, ושיתוף פרויקט קיים.
  - ההחלטה: Supabase מקומי ב־Docker לפיתוח ול־CI.
  - ההשלכות: צריך Docker, וההחלטה על פרויקט מתארח נדחית.
- [ ] **צעד 9: קומיט.** ההודעה: `feat(db): add profiles table with RLS and two-user pgTAP tests`.

## משימה 3: כניסה, יציאה ושמירה על הסשן

**קבצים:**
- ליצור:
  - `src/lib/auth/redirect.ts` וגם `redirect.test.ts`
  - `src/lib/auth/callback.ts` וגם `callback.test.ts`
  - `src/lib/auth/messages.ts`
  - `src/server/supabase/server.ts`
  - `src/server/supabase/proxy.ts`
  - `src/proxy.ts`. אם התיעוד של הגרסה המותקנת עדיין מתאר `middleware`, הקובץ הוא `src/middleware.ts`.
  - `src/app/login/page.tsx`, ‏`src/app/login/actions.ts`
  - `src/app/auth/callback/route.ts`, ‏`src/app/auth/signout/route.ts`
  - `docs/decisions/0003-auth.md`
- מתקינים: `npm i @supabase/ssr @supabase/supabase-js server-only`.

**ממשקים:**
- צורכת: `publicEnv` ממשימה 1, ו־`Database` ממשימה 2.
- מייצרת:
  - `safeRedirectPath(next: string | null | undefined): string`
  - `resolveCallback(params: URLSearchParams): { kind: 'error'; code: LoginErrorCode } | { kind: 'exchange'; authCode: string; next: string }`
  - `type LoginErrorCode = 'access_denied' | 'exchange_failed' | 'invalid_credentials' | 'unknown'`
  - `loginErrorMessage(code: string | null): string | null`
  - `createSupabaseServerClient(): Promise<SupabaseClient<Database>>`
  - `updateSession(request: NextRequest): Promise<NextResponse>`
  - `PUBLIC_PATHS = ['/login', '/auth/callback']`

- [ ] **צעד 1: לכתוב טסטים שנכשלים.** בקובץ `redirect.test.ts`:

```ts
it.each([
  [null, '/'], [undefined, '/'], ['', '/'],
  ['/courses', '/courses'], ['/courses?x=1#a', '/courses?x=1#a'],
  ['//evil.example', '/'], ['/\\evil.example', '/'], ['https://evil.example', '/'],
  ['courses', '/'], ['/%2F%2Fevil.example', '/%2F%2Fevil.example'],
])('safeRedirectPath(%j) → %j', (input, expected) => {
  expect(safeRedirectPath(input)).toBe(expected);
});
```

בקובץ `callback.test.ts`:
- `?error=access_denied&error_description=...` מחזיר `{ kind: 'error', code: 'access_denied' }`.
- `?error=server_error` מחזיר `{ kind: 'error', code: 'unknown' }`.
- `?code=abc&next=/courses` מחזיר `{ kind: 'exchange', authCode: 'abc', next: '/courses' }`.
- `?code=abc&next=//evil.example` מחזיר `next: '/'`.
- כשאין לא `code` ולא `error`, מוחזר `{ kind: 'error', code: 'exchange_failed' }`.

- [ ] **צעד 2: להריץ ולוודא שנכשל.** הפקודה: `npm test`. התוצאה הצפויה: FAIL, כי המודולים עדיין לא קיימים.
- [ ] **צעד 3: לממש את `redirect.ts`, ‏`callback.ts` ו־`messages.ts`.** ב־`messages.ts` הנוסח קבוע:
  - `access_denied`: ״ההתחברות בוטלה. אפשר לנסות שוב.״
  - `exchange_failed`: ״לא הצלחנו להשלים את ההתחברות. נסה שוב בעוד רגע.״
  - `invalid_credentials`: ״המייל או הסיסמה שגויים.״
  - `unknown`: ״משהו השתבש בהתחברות. נסה שוב, ואם זה חוזר, נסה דפדפן אחר.״
  - `null` מחזיר `null`.
- [ ] **צעד 4: להריץ ולוודא שעובר.** הפקודה: `npm test`. התוצאה הצפויה: PASS.
- [ ] **צעד 5: לממש את לקוחות Supabase ואת ה־proxy.**
  - `server.ts`: ‏`createServerClient` עם `cookies()` מתוך `next/headers`, עם `getAll` ו־`setAll`. ב־`setAll` עוטפים ב־try/catch, כי ב־Server Component אי אפשר לכתוב עוגיות.
  - `proxy.ts`: מרענן את הסשן לפי הדוגמה הרשמית של `@supabase/ssr`, עם `supabase.auth.getClaims()`.
    - משתמש לא מחובר בנתיב שאינו ב־`PUBLIC_PATHS` מועבר ל־`/login`.
    - משתמש מחובר שנכנס ל־`/login` מועבר ל־`/`.
    - ה־matcher לא כולל את `_next/static`, ‏`_next/image`, ‏`favicon.ico` וקבצי תמונה.
- [ ] **צעד 6: לממש את דף הכניסה ואת הנתיבים.**
  - `actions.ts`:
    - `signInWithGoogle()` קורא ל־`signInWithOAuth({ provider: 'google', options: { redirectTo: `${publicEnv.siteUrl}/auth/callback` } })` ואחר כך `redirect(data.url)`. כתובת החזרה נבנית מ־`siteUrl` ולא מהכותרת `Host`.
    - `signInWithPassword(prev, formData)` מחזיר `{ error: LoginErrorCode | null }`, ואם הכניסה הצליחה, מבצע `redirect('/')`.
  - `page.tsx`:
    - כותרת: ״הסמסטר שלי״.
    - כפתור ״כניסה עם Google״.
    - הודעת שגיאה לפי `searchParams.error`, ב־`role="alert"`.
    - טופס מייל וסיסמה, רק כש־`publicEnv.enablePasswordLogin` מופעל, תחת הכותרת ״כניסה לבדיקות (סביבה מקומית בלבד)״.
  - `callback/route.ts`: ‏`resolveCallback`, אחר כך `exchangeCodeForSession`.
    - אם ההחלפה נכשלה: מעבר ל־`/login?error=exchange_failed`.
    - אם הצליחה: מעבר ל־`next`.
  - `signout/route.ts`: ‏POST שקורא ל־`signOut()` ומעביר ל־`/login` עם סטטוס 303.
- [ ] **צעד 7: בדיקה ידנית עם Google.** דורשת את משימה 0.
  - מריצים `npm run db:env && npm run dev` ונכנסים עם Google.
  - צפוי: מסך כלשהו בכתובת `/`. המעטפת עצמה נבנית במשימה 5.
  - בודקים ביטול באמצע: צפוי מעבר ל־`/login` עם ההודעה ״ההתחברות בוטלה. אפשר לנסות שוב.״
  - במסך ההסכמה של Google, מוודאים שמבוקשות רק הרשאות email ו־profile.
  - יוצאים ונכנסים עם חשבון Google אחר. צפוי שיוצג רק המייל של החשבון השני.
  - נכנסים עם החשבון הראשון מדפדפן נוסף. צפוי שיוצג אותו מייל, כלומר זה אותו חשבון.
- [ ] **צעד 8: לכתוב את ADR-0003, כניסה.**
  - Google דרך Supabase, ב־PKCE עם עוגיות.
  - כניסה עם סיסמה קיימת רק מקומית וב־CI, לטסטים. היא מוגנת פעמיים: הדגל `NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN`, והספק כבוי בפרויקט המתארח.
  - כתובת החזרה נבנית מ־`siteUrl`.
- [ ] **צעד 9: קומיט.** ההודעה: `feat(auth): Google sign-in via Supabase with session proxy and safe redirects`.

## משימה 4: בדיקת RLS עם שני חשבונות דרך ה־API

**קבצים:**
- ליצור: `tests/integration/helpers/users.ts`, ‏`tests/integration/profiles-rls.test.ts`.
- לשנות: `package.json`, ולהוסיף `"test:integration": "vitest run --project integration"`.

**ממשקים:**
- מייצרת:
  - `createTestUser(label: string): Promise<{ id: string; email: string; password: string; client: SupabaseClient<Database> }>` — יוצר משתמש עם סיסמה אקראית חדשה בכל ריצה, דרך `auth.admin.createUser({ email_confirm: true })`. הסיסמה לא מודפסת ולא נכתבת ללוג. מוחזר לקוח שכבר מחובר. בטסטי E2E שומרים את הסיסמה רק בקובץ שמחוץ ל־git.
  - `deleteTestUser(id: string): Promise<void>`
- הטסטים בשלבים הבאים ישתמשו בהם.

- [ ] **צעד 1: לכתוב את הטסט.** הטסטים בקובץ:
  - ״a signed-in student reads exactly one profile, their own״
  - ״a student gets no row when selecting another student's profile by id״
  - ״an anonymous client reads no profiles״
  - ״deleting a user removes their profile״, דרך הלקוח של ה־admin.
  - ב־`afterAll` מוחקים את המשתמשים.
- [ ] **צעד 2: להריץ.**
  - הפקודה: `npx supabase start && npm run db:env && npm run test:integration`.
  - התוצאה הצפויה: PASS, ‏4 טסטים. ה־RLS כבר קיים ממשימה 2, ולכן הטסט הזה מאמת את הנתיב האמיתי דרך PostgREST. אם הוא נכשל, זה באג במשימה 2.
- [ ] **צעד 3: קומיט.** ההודעה: `test(rls): verify profile isolation with two accounts through the API`.

## משימה 5: מעטפת ממשק בעברית, RTL ומובייל

**קבצים:**
- ליצור:
  - `src/app/(app)/layout.tsx`, ‏`src/app/(app)/page.tsx`
  - `src/components/shell/nav-items.ts`, ‏`Sidebar.tsx`, ‏`Topbar.tsx`, ‏`SkipLink.tsx`
  - `playwright.config.ts`, ‏`e2e/global-setup.ts`, ‏`e2e/shell.spec.ts`
- לשנות: `src/app/layout.tsx`, ‏`src/app/globals.css`. מוחקים את `src/app/page.tsx` שהגיע עם התבנית.
- מתקינים: `npm i -D @playwright/test @axe-core/playwright`, ואחר כך `npx playwright install chromium`.

**ממשקים:**
- צורכת: `createSupabaseServerClient` ממשימה 3, ו־`createTestUser` ממשימה 4. ב־global setup עושים בו שימוש חוזר ושומרים את פרטי הכניסה ב־`playwright/.auth/users.json`, שנמצא מחוץ ל־git.
- מייצרת:
  - `NAV_ITEMS: ReadonlyArray<{ label: string; href: string; available: boolean }>`, עם התוויות ״לוח בקרה״ (`/`, זמין), ״קורסים״, ״מטלות״, ״מבחנים״, ״דוחות״ ו״פעילות אחרונה״. כל השאר `available: false`, ומוצגים כטקסט עם ״(בקרוב)״, לא כקישור.
  - משתני CSS ב־`globals.css`: ‏`--ease-out`, ‏`--ease-in-out`, ‏`--color-accent` ו־`--color-text-muted`.
  - מחלקת `.pressable`, שמממשת את משוב הלחיצה כפי שמוגדר באילוצים הגלובליים.

- [ ] **צעד 1: לכתוב טסטי E2E שנכשלים, `e2e/shell.spec.ts`.**
  - ״an anonymous visit to / lands on /login״: מצופה `page` בכתובת `/login`.
  - ״login page is Hebrew RTL with a skip link and a Google button״: ‏`html[lang=he][dir=rtl]`, קישור ״דלג לתוכן״, וכפתור עם השם ״כניסה עם Google״.
  - ״a student signs in and sees their email isolated in bdi״: כניסה עם סיסמה, ואז `page.locator('bdi', { hasText: userA.email })` נראה.
  - ״switching accounts shows only the second account״: נכנסים כ־A, יוצאים, נכנסים כ־B. מצופה שהמייל של B נראה ושהמייל של A לא נמצא בדף.
  - ״clearing cookies on a protected page returns to /login״: ‏`context.clearCookies()`, ואחר כך `page.goto('/')` מוביל ל־`/login`.
  - ״on a 375px viewport the nav is behind a toggle״: הכפתור ״תפריט״ עם `aria-expanded="false"`. אחרי לחיצה הוא `"true"`, והקישור ״לוח בקרה״ נראה.
  - ״login and home have no axe violations״: ‏`new AxeBuilder({ page }).analyze()`, ואז `violations` הוא `[]`.
- [ ] **צעד 2: להריץ ולוודא שנכשל.** הפקודה: `npm run test:e2e`, כש־`playwright.config.ts` מגדיר `webServer: npm run dev` ו־`baseURL` ל־`http://localhost:3000`. התוצאה הצפויה: הטסטים שתלויים במעטפת נכשלים.
- [ ] **צעד 3: לממש.**
  - ב־`layout.tsx` הראשי: ‏`lang="he" dir="rtl"`, והפונט IBM Plex Sans Hebrew דרך `next/font/google` במשקלים 400, 500 ו־600.
  - ב־`(app)/layout.tsx`:
    - ‏SkipLink שמוביל ל־`#main`.
    - ‏Sidebar. בטלפון הוא נפתח בכפתור ״תפריט״, עם `aria-controls` ו־`aria-expanded`.
    - ‏Topbar, עם המייל בתוך `<bdi>` וטופס יציאה שמפנה ל־`/auth/signout`, עם הכפתור ״יציאה״.
    - ‏`<main id="main" tabIndex={-1}>`.
  - ב־`(app)/page.tsx`: כותרת ״השבוע שלי״, ומתחתיה מצב ריק עם הטקסט ״עוד לא חיברת את המודל ואת הידיעון. החיבור יתווסף בשלב הבא.״
  - כל הריווחים בתכונות לוגיות של Tailwind: `ms-*`, ‏`me-*`, ‏`ps-*`, ‏`pe-*`.
- [ ] **צעד 4: להריץ ולוודא שעובר.** הפקודה: `npm run test:e2e`. התוצאה הצפויה: PASS, ‏7 טסטים. אם axe מדווח על ניגודיות, מתקנים את ערכי הצבע ולא את הטסט.
- [ ] **צעד 5: קומיט.** ההודעה: `feat(ui): Hebrew RTL app shell with responsive nav, skip link and e2e coverage`.

## משימה 6: CI ב־GitHub Actions

**קבצים:**
- ליצור: `.github/workflows/ci.yml`.

**ממשקים:**
- צורכת את הפקודות האלה מ־`package.json`: ‏`lint`, ‏`typecheck`, ‏`test`, ‏`test:db`, ‏`db:env`, ‏`test:integration`, ‏`test:e2e`.

- [ ] **צעד 1: לכתוב את ה־workflow.**
  - הוא רץ על `push` ועל `pull_request`.
  - **job ראשון, `checks`:** ‏`actions/setup-node`, גרסה 22, עם מטמון npm. אחר כך `npm ci`, ‏`npm run lint`, ‏`npm run typecheck` ו־`npm test`.
  - **job שני, `database-and-e2e`, שרץ אחרי `checks`:**
    1. `npm ci`
    2. `npx supabase start -x studio,imgproxy,vector,logflare,edge-runtime,supabase-pooler`, כש־`SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` ו־`SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` מוגדרים לערך `ci-placeholder`. ה־CLI דורש ערך, ו־Google לא נבדק ב־CI.
    3. `npm run test:db`
    4. `npm run db:env`
    5. `npm run test:integration`
    6. `npx playwright install --with-deps chromium`
    7. `npm run build`
    8. `npm run test:e2e`, כש־`CI=true`. במצב הזה `webServer` מריץ `npm run start` במקום `npm run dev`.
  - אם הטסטים נכשלים, מעלים את `playwright-report` כ־artifact.
- [ ] **צעד 2: לוודא מקומית שכל הפקודות עוברות ברצף.**
  - הפקודה: `npm run lint && npm run typecheck && npm test && npm run test:db && npm run test:integration && npm run test:e2e`.
  - התוצאה הצפויה: הכול ירוק.
- [ ] **צעד 3: קומיט.** ההודעה: `ci: run lint, types, unit, pgTAP, integration and e2e on every push`.
- [ ] **צעד 4: לפתוח ריפו ב־GitHub ולדחוף, רק אחרי שאישרת במפורש.** כדאי שהריפו יהיה פרטי עד שלב הליטוש. אחרי הדחיפה, מצופה שהריצה הראשונה של ה־CI תהיה ירוקה.

## משימה 7: סיכום השלב והדגמה

**קבצים:**
- ליצור: `README.md` (קצר: מה זה, איך מריצים מקומית ואילו פקודות קיימות), ו־`docs/stages/01-infrastructure.md`.

- [ ] **צעד 1: לכתוב את `docs/stages/01-infrastructure.md`.** הקובץ כולל:
  - מה נבנה.
  - איך עובר סשן מהכניסה, דרך ה־proxy, אל ה־Server Component.
  - למה RLS הוא שכבת האבטחה ולא הסינון בקוד.
  - מה בודק כל סוג טסט.
  - שלוש שאלות ראיון שהשלב הזה עונה עליהן, עם תשובה קצרה לכל אחת.
- [ ] **צעד 2: להדגים לפי Definition of Done.**
  - CI ירוק.
  - ‏RLS נבדק עם שני חשבונות, גם ב־pgTAP וגם דרך ה־API.
  - הממשק עובד ב־RTL וב־375px.
  - חיפוש עם `git grep -nE "(sb_secret|service_role|authtoken)"` לא מוצא שום דבר מחוץ ל־`.env.example` ולתיעוד.
  - יש שלושה ADRs.
- [ ] **צעד 3: קומיט.** ההודעה: `docs: stage 1 summary and README`.
