# שלב 2: סנכרון Moodle — תוכנית מימוש

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**מטרה:** סטודנט מדביק פעם אחת את קישור ה־iCal של Moodle. מאותו רגע המטלות והבחנים שלו מסונכרנים: אוטומטית כל 3 שעות, וגם בכפתור ״רענן עכשיו״. בלי כפילויות, בלי לדרוס שדות שהסטודנט ממלא, ועם תיעוד גלוי של מועד העדכון האחרון.

**ארכיטקטורה:**
- הפרסר והממפה של iCal הם פונקציות טהורות.
- הקישור נשמר מוצפן ב־AES-256-GCM, בטבלה שאין עליה הרשאת קריאה למשתמש.
- המשיכה עוברת דרך שכבה שמגינה מ־SSRF.
- ההחלה על המסד נעשית בפונקציית Postgres אחת, בטרנזקציה אחת. היא מעדכנת רק עמודות ששייכות למקור.
- את ההרצה מתזמן `pg_cron`, שקורא לנתיב מוגן ב־Next.js.

**טכנולוגיות:** כמו בשלב 1. נוספים `node:crypto`, ‏`pg_cron` ו־`pg_net`. אין תלויות npm חדשות.

**מסמך העיצוב:** [docs/superpowers/specs/2026-11-30-hasemester-design.md](../specs/2026-11-30-hasemester-design.md). הסעיפים הרלוונטיים: 5, 6, 8 ו־9. האפיון: [docs/product-spec.md](../../product-spec.md), סעיף 4.

**עובדות שנבדקו:**
- הייצוא נמשך בהצלחה משרת ענן בארה״ב: 200, ‏`text/calendar`, 7 אירועים (ניסוי מ־1.12.2026).
- הקובץ האמיתי (`~/Downloads/icalexport.ics`, 8 אירועים) מכיל רק את השדות UID, ‏SUMMARY, ‏DESCRIPTION, ‏CLASS, ‏LAST-MODIFIED, ‏DTSTAMP, ‏DTSTART ו־DTEND. הזמנים ב־UTC עם `Z`, ו־`DTSTART` שווה ל־`DTEND`. אין URL.

## אילוצים גלובליים

- כל האילוצים של שלב 1 בתוקף: RTL, נגישות, תנועה, RLS עם `(select auth.uid())`, קומיטים עם `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, ו־ADR לכל החלטה.
- **המפתח הסודי של Supabase:** משתמשים בו רק ב־`src/server/supabase/admin.ts`. רק `src/sync/**` ו־`src/app/api/cron/**` מייבאים אותו. כלל lint אוכף את זה.
- **אף פעם לא כותבים ללוג או לתוכן ממשק** את כתובת ה־iCal, את ה־`authtoken`, את ה־`userid` או את גוף הקובץ. ללוג נכתבים רק מזהים, קודי שגיאה ומספרים, דרך `logEvent`.
- **משתני סביבה חדשים:**
  - `ICAL_TOKEN_KEY`: ‏32 בתים ב־base64.
  - `CRON_SECRET`: מחרוזת אקראית.

  שניהם נכנסים ל־`.env.example`. ‏`npm run db:env` מייצר אותם ל־`.env.local` רק אם הם חסרים, ולא דורס ערך קיים.
- **השדות של הסטודנט:** הסנכרון לא נוגע ב־`status`, ‏`done_at`, ‏`weight`, ‏`est_remaining_minutes`, ‏`target_date` וההערות.
- **פריט שנעלם מהייצוא:**
  - אם המועד שלו בעתיד: מסמנים `missing_since`.
  - אם המועד שלו עבר: לא מסמנים כלום.
  - אף פעם לא מוחקים.
- **פתיחת בוחן:** פריט מסוג `quiz_open` שמור לצורך מידע בלבד, ואף פעם לא נחשב דדליין.

## מוקדי בדיקה

1. **טוקן לא תקף:** Moodle עונה בהפניה לדף הכניסה. מצופה ש־`fetchIcal` יחזיר `auth_or_moved`, ושהמסך יציג ״הקישור למודל כבר לא עובד. צור קישור חדש במודל והדבק אותו כאן.״ נבדק במשימות 3 ו־6.
2. **מועד שהשתנה:** נשמר `previous_due_at`, והסטטוס שהסטודנט קבע לא משתנה. נבדק במשימה 5.
3. **שני סנכרונים במקביל לאותו מקור:** לא נוצרות כפילויות, ואחת הריצות מדלגת בזכות הנעילה. נבדק במשימות 5 ו־6.
4. **קישור עוין או שגוי:** כולל רווחים, `http`, ‏`https://moodle27.braude.ac.il@evil.com/...`, פורט אחר, או נתיב אחר. מצופה שהקישור יידחה עם סיבה. נבדק במשימה 3.
5. **SUMMARY בתבנית לא מוכרת:** האירוע מדלג ונספר כ־`skipped`, ושום דבר לא קורס. נבדק במשימה 2.

---

### Task 1: תיקונים שנדחו מהשלב הקודם (proxy ודף שגיאה)

**קבצים:**
- לשנות: `src/server/supabase/proxy.ts`, ‏`e2e/shell.spec.ts` ו־`src/app/error.tsx`.

- [ ] **צעד 1:** ב־`e2e/shell.spec.ts`:
  - טסט ה־pass-through בודק סטטוס `400` מדויק במקום ״לא 303/307״.
  - מוסיפים טסט: `request.get('/', { headers: { 'next-action': 'x' }, maxRedirects: 0 })` מחזיר 307 עם `location` שמסתיים ב־`/login`.

  מריצים `npm run test:e2e` ומצפים שהטסט החדש ייכשל.
- [ ] **צעד 2:** ב־`proxy.ts` משנים את התנאי ל־`request.method === 'POST' && request.headers.has('next-action')`. מריצים שוב ומצפים שהטסט יעבור.
- [ ] **צעד 3:** ב־`error.tsx` מחליפים את `reset()` ב־`retry()`, אם הוא מתועד בגרסה המותקנת (`node_modules/next/dist/docs/.../error.md`). אם אין `retry`, משאירים את `reset()` ומסבירים בדוח למה.
- [ ] **צעד 4:** קומיט: `fix(proxy): next-action bypass only for POST; tighten e2e`.

### Task 2: פרסר iCal וממפה Moodle

**קבצים:**
- ליצור: `fixtures/moodle/2026-11-29.ics` (העתקה של `~/Downloads/icalexport.ics`).
- ליצור: `src/ical/parse.ts` ו־`parse.test.ts`.
- ליצור: `src/ical/moodle.ts` ו־`moodle.test.ts`.

**ממשקים:**
- מייצרת:
  - `parseICal(text: string): IcalEvent[]`
  - `type IcalEvent = { uid: string; summary: string; description: string; categories: string[]; start: string /* ISO UTC */; end: string | null; lastModified: string | null }`
  - `mapMoodleEvent(e: IcalEvent): MoodleItem | null`
  - `type MoodleItem = { sourceUid: string; kind: 'assignment' | 'quiz_close' | 'quiz_open'; title: string; dueAt: string; course: { code: string; rawCode: string; name: string } }`
  - `mapMoodleCalendar(text: string): { items: MoodleItem[]; skipped: number }`

- [ ] **צעד 1: טסטים לפרסר.**
  - שורה מקופלת: CRLF ואחריו רווח או טאב מתחברת לשורה הקודמת.
  - ביטול escape: `\,` ← `,`, ‏`\;` ← `;`, ‏`\n` ← שורה חדשה, ‏`\\` ← `\`.
  - `CATEGORIES:a\, b (x)` מחזיר `['a, b (x)']`.
  - `DTSTART:20261129T215900Z` מחזיר `'2026-11-29T21:59:00.000Z'`.
  - `DTSTART;TZID=...` ו־`VALUE=DATE` זורקים `UnsupportedDateError`. התמיכה בהם תגיע בשלב 3.
  - אירוע בלי UID מדולג.
  - קלט ריק מחזיר `[]`.
- [ ] **צעד 2: טסטים לממפה, מול ה־fixture.**
  - מתקבלים 8 אירועים: 0 מדולגים ו־8 פריטים.
  - UID ‏`497@moodle27.braude.ac.il` מתמפה ל־`{ kind: 'quiz_open', title: 'בוחן 4', dueAt: '2026-11-25T22:01:00.000Z', course: { code: '11129', rawCode: '2027_1_6_11129', name: 'טורים, התמרות ומשוואות דיפרנציאליות' } }`.
  - UID ‏`3437@moodle27.braude.ac.il` מתמפה ל־`{ kind: 'assignment', title: "מטלה מס' 1 - מושגי יסוד בקינמטיקה", dueAt: '2026-11-26T06:00:00.000Z', course: { code: '61181', … name: 'פיזיקה להנדסת תכנה' } }`.
  - `תאריך הגשה בוחן 3` מתמפה ל־`kind: 'quiz_close'` עם `title: 'בוחן 3'`.
  - SUMMARY ‏`משהו אחר` מחזיר `null`, ובקובץ שלם הוא נספר ב־`skipped`.
  - אירוע בלי CATEGORIES, או עם CATEGORIES שלא מתאימה לתבנית `^(.*) \((\d{4}_\d+_\d+_(\d+))\)$`, מחזיר `null`.
- [ ] **צעד 3:** מריצים `npm test` ומצפים לכישלון.
- [ ] **צעד 4:** מממשים. לתבניות של SUMMARY:
  - `^יש להגיש את '(.*)'$` ← assignment
  - `^תאריך הגשה (.+)$` ← quiz_close
  - `^נפתח ב (.+)$` ← quiz_open

  כל טקסט עובר `trim`.
- [ ] **צעד 5:** מריצים `npm test` ומצפים להצלחה.
- [ ] **צעד 6:** קומיט: `feat(ical): RFC 5545 subset parser and Moodle mapper with real fixture`.

### Task 3: הצפנה, בדיקת קישור, משיכה בטוחה ולוגר

**קבצים:**
- ליצור:
  - `src/server/crypto/secret-box.ts` עם טסט
  - `src/sync/source-url.ts` עם טסט
  - `src/sync/fetch-ical.ts` עם טסט
  - `src/server/log.ts` עם טסט
- לשנות: `scripts/local-env.mjs`, ‏`.env.example` ו־`.github/workflows/ci.yml` (ההרצה של `db:env` כבר מייצרת את המפתחות).

**ממשקים:**
- `encryptSecret(plain: string, key: Buffer, keyVersion: number): SealedSecret`, כאשר `SealedSecret = { ciphertext: string; iv: string; authTag: string; keyVersion: number }`. השדות ב־base64, ו־IV אקראי באורך 12 בתים.
- `decryptSecret(s: SealedSecret, key: Buffer): string`. זורקת שגיאה אם הנתונים שונו או שהמפתח שגוי.
- `loadTokenKey(): Buffer` קוראת את `ICAL_TOKEN_KEY` ובודקת שהאורך 32 בתים.
- `validateMoodleUrl(raw: string): { ok: true; url: URL; host: string } | { ok: false; reason: 'invalid' | 'not_https' | 'host_not_allowed' | 'path_not_allowed' | 'missing_params' }`
  - `MOODLE_HOSTS = ['moodle27.braude.ac.il'] as const`
  - נתיב: `/calendar/export_execute.php`
  - פרמטרים חובה: `userid`, ‏`authtoken`, ‏`preset_what`, ‏`preset_time`
  - נדחים: userinfo ופורט שאינו ברירת המחדל.
- `fetchIcal(url: URL, opts?: { fetchImpl?: typeof fetch; timeoutMs?: number; maxBytes?: number }): Promise<{ ok: true; body: string } | { ok: false; code: 'network' | 'timeout' | 'http_4xx' | 'http_5xx' | 'auth_or_moved' | 'too_large' | 'bad_content_type' | 'ssrf_reject' }>`
  - ברירות מחדל: 10000ms ו־1_000_000 בתים.
  - `redirect: 'manual'`. כל תשובה מסוג 3xx מחזירה `auth_or_moved`.
  - הפונקציה קוראת שוב ל־`validateMoodleUrl` לפני כל משיכה.
- `logEvent(name: string, fields: Partial<Record<'sourceId' | 'userId' | 'runId' | 'code' | 'status' | 'durationMs' | 'added' | 'updated' | 'dueChanged' | 'missingFlagged' | 'skipped', string | number>>)`. המפתחות האלה הם רשימת ההיתר: מפתח שלא נמצא ברשימה נשמט.

- [ ] **צעד 1: טסטים.**
  - **הצפנה:**
    - הצפנה ופענוח מחזירים את המקור.
    - שתי הצפנות של אותו טקסט נותנות IV שונה.
    - ‏ciphertext ששונה בבייט אחד זורק שגיאה.
    - מפתח אחר זורק שגיאה.
  - **בדיקת קישור:**
    - כתובת תקינה עם רווחים מסביב עוברת.
    - `http://` מחזיר `not_https`.
    - `https://moodle27.braude.ac.il@evil.com/calendar/export_execute.php?...` נדחה.
    - `:8443` נדחה.
    - נתיב אחר מחזיר `path_not_allowed`.
    - כתובת בלי `authtoken` מחזירה `missing_params`.
  - **משיכה:** עם `fetchImpl` מזויף:
    - 200 עם `text/calendar` מחזיר `ok`.
    - 303 מחזיר `auth_or_moved`.
    - 404 מחזיר `http_4xx`.
    - 503 מחזיר `http_5xx`.
    - `text/html` מחזיר `bad_content_type`.
    - גוף של 1_000_001 בתים מחזיר `too_large`.
    - abort מחזיר `timeout`.
    - שגיאת רשת מחזירה `network`.
  - **לוגר:** קריאה עם מפתח `url` לא מדפיסה את הערך שלו.
- [ ] **צעד 2:** מריצים ומצפים לכישלון. אחר כך מממשים ומריצים שוב, ומצפים להצלחה.
- [ ] **צעד 3:** `local-env.mjs` מוסיף `ICAL_TOKEN_KEY` (‏`randomBytes(32).toString('base64')`) ו־`CRON_SECRET` (‏`randomBytes(24).toString('hex')`), רק אם הם חסרים ב־`.env.local` הקיים. הסקריפט לא מדפיס את הערכים.
- [ ] **צעד 4:** כותבים את ADR-0005 על הצפנת הטוקנים: למה הצפנה באפליקציה ולא Supabase Vault, ואיך עובד `keyVersion` להחלפת מפתח.
- [ ] **צעד 5:** קומיט: `feat(sync): sealed secrets, Moodle URL allowlist, SSRF-safe fetch, allowlisted logger`.

### Task 4: סכמה ו־RLS לקורסים, מקורות, ריצות ומטלות

**קבצים:**
- ליצור:
  - `supabase/migrations/20261202000000_moodle_sync_schema.sql`
  - `supabase/tests/database/003_sync_tables_rls.test.sql`
- לשנות: `src/lib/supabase/database.types.ts`, שנוצר מחדש.

**הטבלאות, לפי סעיף 6 בעיצוב.** לכל טבלה `user_id uuid not null references profiles(id) on delete cascade`, ‏`created_at` ו־`updated_at` עם טריגר `set_updated_at`, ו־`unique (user_id, id)` כדי לאפשר מפתחות זרים מורכבים.
- **`courses`:**
  - `code text null`, ‏`raw_code text null`, ‏`name text not null`
  - `color text not null` (צבע דטרמיניסטי, ראו משימה 5)
  - `moodle_url text null`, ‏`archived_at timestamptz null`
  - אילוץ ייחודי `unique (user_id, code)`
- **`calendar_sources`:**
  - `kind text check (kind in ('moodle','yedion'))`, ‏`url_host text not null`
  - `status text check (status in ('active','error','disabled')) default 'active'`
  - `connected_at timestamptz default now()`, ‏`last_attempt_at`, ‏`last_success_at`, ‏`last_error_code text`, ‏`consecutive_failures int default 0`, ‏`locked_until timestamptz`
  - אילוץ ייחודי `unique (user_id, kind, url_host)`
- **`calendar_source_secrets`:**
  - `source_id uuid primary key`, עם מפתח זר מורכב `(user_id, source_id) → calendar_sources(user_id, id) on delete cascade`
  - `ciphertext`, ‏`iv`, ‏`auth_tag text not null`, ‏`key_version int not null`
- **`sync_runs`:**
  - `source_id` עם מפתח זר מורכב, ‏`started_at`, ‏`finished_at`
  - `outcome text check (outcome in ('success','error','skipped_locked'))`
  - `counts jsonb not null default '{}'`, ‏`error_code text`
- **`assignments`:**
  - `course_id` עם מפתח זר מורכב
  - `source text check (source in ('moodle','manual'))`, ‏`source_uid text null`
  - `kind text check (kind in ('assignment','quiz_close','quiz_open'))`, ‏`title text not null`, ‏`due_at timestamptz not null`
  - `status text check (status in ('not_started','in_progress','done','not_relevant')) default 'not_started'`, ‏`done_at`
  - `weight numeric null`, ‏`est_remaining_minutes int null`, ‏`target_date date null`
  - `is_manual_date boolean not null default false`
  - `first_seen_at timestamptz default now()`, ‏`seen_at`, ‏`previous_due_at`, ‏`due_changed_at`, ‏`missing_since`, ‏`removed_at`
  - `pre_connection boolean not null default false`
  - `client_request_id uuid null`
  - אילוצים ייחודיים: `unique (user_id, source, source_uid)` ו־`unique (user_id, client_request_id)`

**מדיניות RLS:**
- `courses`, ‏`calendar_sources` ו־`assignments`: מדיניות select, insert, update ו־delete, כולן עם `user_id = (select auth.uid())`.
- `calendar_source_secrets`: ‏insert, ‏update ו־delete בלבד, **בלי select**.
- `sync_runs`: ‏select בלבד. כותב אליה רק הקוד שרץ עם service role.
- `revoke all ... from anon` על כל הטבלאות.

- [ ] **צעד 1: טסטים ב־pgTAP עם שני משתמשים, לכל טבלה ולכל פעולה.** משתמש A לא יכול לבצע select, ‏update או delete על שורה של B, ולא יכול לבצע insert עם `user_id` של B. בנוסף:
  - A לא יכול לבצע select על הסוד של עצמו ב־`calendar_source_secrets`.
  - A לא יכול לקשר `assignment` לקורס של B, בגלל המפתח הזר המורכב. מצופה `throws_ok`.
  - `anon` בלי הרשאות על אף אחת מהטבלאות.
  - טסט השמירה מ־`001` ממשיך לעבור.
- [ ] **צעד 2:** מריצים ומצפים לכישלון. אחר כך כותבים את המיגרציה ומריצים `npx supabase db reset && npm run test:db`, ומצפים להצלחה.
- [ ] **צעד 3:** מריצים `npm run db:types` ו־`npm run typecheck`.
- [ ] **צעד 4:** קומיט: `feat(db): courses, sources, sealed secrets, sync runs and assignments with RLS`.

### Task 5: פונקציית החלה ‏`apply_moodle_sync` ושירות הסנכרון

**קבצים:**
- ליצור:
  - `supabase/migrations/20261202000100_apply_moodle_sync.sql`
  - `supabase/tests/database/004_apply_moodle_sync.test.sql`
  - `src/server/supabase/admin.ts`
  - `src/sync/course-color.ts` עם טסט
  - `src/sync/run-source-sync.ts`
  - `tests/integration/run-source-sync.test.ts`
- לשנות: `eslint.config.mjs`, להוספת `no-restricted-imports` של `@/server/supabase/admin` מחוץ ל־`src/sync/**` ול־`src/app/api/cron/**`.

**ממשקים:**
- SQL:
  ```sql
  apply_moodle_sync(p_source_id uuid, p_items jsonb, p_skipped int) returns jsonb
  -- returns {added, updated, dueChanged, missingFlagged, skipped}
  ```
  - `security invoker`. הרשאת `execute` ניתנת ל־`service_role` בלבד ונשללת מ־`public`, ‏`anon` ו־`authenticated`.
  - הפונקציה גוזרת את `user_id` מהמקור.
  - קורס: upsert לפי `(user_id, code)`. הפונקציה מעדכנת רק את `name` ו־`raw_code`. לקורס חדש נקבע `color` מתוך `p_items[*].course.color`.
  - מטלה: upsert לפי `(user_id, 'moodle', source_uid)`. **מתעדכנים רק** `title`, ‏`kind`, ‏`due_at` ו־`course_id`, ובנוסף מתנקה `missing_since`.
  - כשה־`due_at` משתנה, נשמר `previous_due_at`, ו־`due_changed_at` מקבל `now()`.
  - פריט חדש שה־`due_at` שלו לפני `connected_at` של המקור מקבל `pre_connection = true`.
  - פריט קיים של המקור, שה־`due_at` שלו אחרי `now()`, שאין לו `removed_at` ושחסר בקלט, מקבל `missing_since = coalesce(missing_since, now())`.
- `courseColor(code: string): string`: מיפוי דטרמיניסטי מקוד הקורס לאחד מ־8 צבעים בפלטה. הצבעים נבחרים כך שהניגודיות שלהם מול לבן היא לפחות 3:1, כי הם משמשים כנקודה צבעונית.
- `runSourceSync(sourceId: string, deps?: { fetchImpl?: typeof fetch; now?: () => Date }): Promise<{ outcome: 'success' | 'error' | 'skipped_locked'; code?: string; counts?: Record<string, number> }>`. סדר הפעולות:
  1. נעילה אטומית: `update calendar_sources set locked_until = now() + interval '2 minutes' where id = $1 and (locked_until is null or locked_until < now()) returning ...`. אם לא חזרה שורה, הפונקציה מחזירה `skipped_locked`.
  2. פענוח הקישור.
  3. `fetchIcal`.
  4. `mapMoodleCalendar`.
  5. קריאת RPC ל־`apply_moodle_sync`.
  6. עדכון המקור. בהצלחה: `last_success_at`, איפוס `consecutive_failures` ו־`status='active'`. בשגיאה: `last_error_code` והגדלת `consecutive_failures`. אחרי 5 כישלונות רצופים: `status='error'`.
  7. רשומה ב־`sync_runs`, שחרור הנעילה ו־`logEvent`.

- [ ] **צעד 1: טסטים ב־pgTAP.**
  - קלט של 2 פריטים נותן `added=2`.
  - הרצה שנייה עם אותו קלט נותנת `added=0` ו־`updated=0`, ולא נוצרות כפילויות.
  - אחרי שהסטודנט עדכן `status='done'` ו־`est_remaining_minutes=90`, הרצה עם `due_at` חדש משאירה את השדות שלו כמו שהם, ומעדכנת את `previous_due_at` ואת `dueChanged=1`.
  - פריט עתידי שחסר בקלט מקבל `missing_since`, ופריט שהמועד שלו עבר וחסר נשאר בלי סימון.
  - פריט שחוזר לקלט מקבל `missing_since = null`.
  - `pre_connection` מסומן רק בפריט חדש שהמועד שלו לפני `connected_at`.
  - `authenticated` לא יכול להריץ את הפונקציה (`throws_ok 42501`).
- [ ] **צעד 2: טסטי אינטגרציה** מול Supabase מקומי. הקישור נשמר מוצפן דרך הלקוח של ה־admin, ו־`fetchImpl` מחזיר את ה־fixture.
  - ריצה ראשונה מחזירה `success`, עם 8 שורות ב־`assignments` ו־4 קורסים.
  - שתי ריצות במקביל עם `Promise.all`: אחת מחזירה `success` והשנייה `skipped_locked`, ועדיין יש בדיוק 8 שורות.
  - `fetchImpl` שמחזיר 303 גורם ל־`error/auth_or_moved` ול־`consecutive_failures=1`.
  - הלוג שנלכד לא מכיל את `authtoken`.
- [ ] **צעד 3:** מריצים ומצפים לכישלון. מממשים ומריצים שוב, ומצפים להצלחה. אחר כך `npm run lint`. מוודאים שהכלל חוסם ייבוא של `admin.ts` מתוך `src/app/page.tsx`: מוסיפים ייבוא זמני, רואים שגיאה, ומחזירים.
- [ ] **צעד 4:** קומיט: `feat(sync): transactional apply_moodle_sync and locked runSourceSync`.

### Task 6: חיבור המקור בממשק, ״רענן עכשיו״ ונתיב ה־cron

**קבצים:**
- ליצור:
  - `src/app/(app)/settings/sources/page.tsx` ו־`actions.ts`
  - `src/components/sources/MoodleSourceCard.tsx`
  - `src/lib/sync/error-messages.ts` עם טסט
  - `src/app/api/cron/sync/route.ts`
  - `src/domain/format-due.ts` עם טסט
  - `e2e/sources.spec.ts`
- לשנות:
  - `src/components/shell/nav-items.ts`: מוסיפים ״הגדרות״ עם `/settings/sources` וזמין.
  - `src/app/(app)/page.tsx`: רשימה זמנית של הפריטים, מקובצים לפי קורס.

**ממשקים:**
- **Server Actions.** כולן קוראות ל־`requireUser()`:
  - `connectMoodleSource(prev, formData): Promise<{ error: SourceErrorCode | null }>`. הפעולה מריצה `validateMoodleUrl`, מצפינה את הקישור, יוצרת את המקור ואת הסוד דרך הלקוח של המשתמש (RLS), ואז מריצה `runSourceSync` מיד. מקור שכבר קיים מתעדכן לקישור החדש.
  - `refreshSources(): Promise<{ results: Array<{ sourceId: string; outcome: string; code?: string }> }>`. מקור שהיה לו ניסיון ב־2 הדקות האחרונות מחזיר `rate_limited` בלי ריצה.
  - `disconnectSource(sourceId)` מוחקת את המקור ואת הסוד, ומשאירה את הקורסים ואת המטלות.
- `sourceErrorMessage(code): string`. הנוסח קבוע:
  - `auth_or_moved`: ״הקישור למודל כבר לא עובד. צור קישור חדש במודל והדבק אותו כאן.״
  - `not_https`, ‏`host_not_allowed`, ‏`path_not_allowed`, ‏`missing_params` ו־`invalid`: ״זה לא קישור ייצוא של לוח השנה במודל. העתק את הקישור מ״ייצוא לוח שנה״ ← ״קבל כתובת לוח שנה״.״
  - `network`, ‏`timeout` ו־`http_5xx`: ״המודל לא זמין כרגע. ננסה שוב אוטומטית.״
  - `rate_limited`: ״רוענן ממש עכשיו. אפשר לרענן שוב בעוד כמה דקות.״
  - כל קוד אחר: ״הסנכרון נכשל. ננסה שוב אוטומטית.״
- `formatDue(iso: string): string`. מחזיר טקסט כמו ״רביעי 2.12, 23:59״ באזור הזמן `Asia/Jerusalem`. הטסטים:
  - `'2026-11-29T21:59:00Z'` ← ״ראשון 29.11, 23:59״ (חורף, UTC+2)
  - `'2026-11-25T22:01:00Z'` ← ״חמישי 26.11, 00:01״ (חציית חצות)
  - `'2027-04-01T20:59:00Z'` ← ״חמישי 1.4, 23:59״ (קיץ, UTC+3)
- **`POST /api/cron/sync`:**
  - דורש `Authorization: Bearer ${CRON_SECRET}`, בהשוואה בזמן קבוע (`timingSafeEqual`). בלי ההרשאה מוחזר 401 בלי גוף.
  - הנתיב בוחר עד 20 מקורות מסוג moodle, ב־`status <> 'disabled'`, שה־`last_attempt_at` שלהם ריק או ישן מ־3 שעות, ומריץ את `runSourceSync` על כל אחד ברצף.
  - מחזיר JSON עם מספרים בלבד.
  - ב־`PUBLIC_PATHS` מוסיפים `/api/cron/sync`.
- **מסך המקורות:**
  - **לא מחובר:** הוראות מציאת הקישור:
    1. לוח שנה
    2. ייצוא לוח שנה
    3. ״כל האירועים״ + ״אירועים אחרונים וקרובים״
    4. קבל כתובת לוח שנה

    לצד ההוראות, הערה ״יש לאמת את שמות התפריטים מול המודל״. מתחתיהן שדה ״קישור לוח השנה מהמודל״ וכפתור ״חבר״.
  - **מחובר:** ״מחובר · moodle27.braude.ac.il״, ״עודכן לאחרונה: <formatDue>״, והודעת שגיאה אם יש. כפתורים: ״רענן עכשיו״ ו״נתק״.
  - **מידע מיושן:** אם הניסיון האחרון נכשל, או אם `last_success_at` ישן מ־6 שעות, מוצגת שורה ״המידע עשוי להיות מיושן״.
  - הקישור עצמו לא מוצג אף פעם.

- [ ] **צעד 1:** טסטים ל־`formatDue` ול־`sourceErrorMessage`. מריצים, מצפים לכישלון, מממשים ומצפים להצלחה.
- [ ] **צעד 2: טסטי E2E** ב־`e2e/sources.spec.ts`:
  - הדבקה של `https://example.com/x` מציגה את הודעת הקישור הלא תקין, ושום מקור לא נשמר.
  - כשהמשתמש A מחובר והמקור והפריטים שלו נזרעו דרך helper של אינטגרציה (‏`seedMoodleSource(userId)` שמריץ `apply_moodle_sync` עם ה־fixture), מסך הבית מציג את ״פיזיקה להנדסת תכנה״ ואת ״מטלה מס' 1 - מושגי יסוד בקינמטיקה״ עם המועד ״חמישי 26.11, 08:00״, ומסך המקורות מציג ״מחובר״.
  - `request.post('/api/cron/sync')` בלי Bearer מחזיר 401.
  - axe על `/settings/sources` לא מוצא הפרות.
- [ ] **צעד 3:** מממשים ומריצים את `npm run test:e2e`, ומצפים להצלחה.
- [ ] **צעד 4:** קומיט: `feat(sync): connect Moodle source, refresh now, cron route and due formatting`.

### Task 7: תזמון עם `pg_cron`, תיעוד וסיכום השלב

**קבצים:**
- ליצור:
  - `supabase/migrations/20261202000200_schedule_sync.sql`
  - `supabase/tests/database/005_schedule_sync.test.sql`
  - `docs/decisions/0004-sync-pipeline.md`
  - `docs/stages/02-moodle-sync.md`
- לשנות: `docs/stages/01-deferred-findings.md` (מסמנים את מה שתוקן), ‏`README.md` (המשתנים החדשים).

- [ ] **צעד 1: מיגרציה.**
  - `create extension if not exists pg_cron` ו־`pg_net`.
  - פונקציה `public.trigger_sync()`, ב־`security definer` עם `search_path=''`, שקוראת מ־`vault.decrypted_secrets` את `cron_sync_url` ואת `cron_secret`.
    - אם אחד מהם חסר, היא לא עושה כלום ומחזירה `false`.
    - אחרת היא מריצה `net.http_post` עם ה־Bearer ומחזירה `true`.
  - `cron.schedule('moodle-sync', '*/15 * * * *', 'select public.trigger_sync()')`.
  - `revoke execute` מכולם חוץ מ־`postgres`.

  מקומית ה־Vault ריק, ולכן העבודה רצה כל 15 דקות ולא עושה כלום. זה מכוון.
- [ ] **צעד 2: טסטים ב־pgTAP.**
  - העבודה `moodle-sync` קיימת ב־`cron.job`.
  - `trigger_sync()` מחזירה `false` כשה־Vault ריק.
  - `authenticated` לא יכול להריץ אותה.
- [ ] **צעד 3:** כותבים את ADR-0004 על צינור הסנכרון:
  - למה `pg_cron` ו־`pg_net` שקוראים ל־Vercel, ולא Vercel Cron או Edge Functions.
  - הנעילה.
  - שימור השדות של הסטודנט.
  - כלל ״פריט עתידי חסר מסומן ולא נמחק״.
  - **[TODO]** גודל החלון של `recentupcoming` עדיין לא ידוע.

  בנוסף כותבים את `02-moodle-sync.md` באותו מבנה כמו בשלב 1: מה נבנה, דיאגרמת זרימה, טבלת טסטים, שלוש שאלות ראיון ומה פתוח.
- [ ] **צעד 4:** מריצים את כל הבדיקות:
  ```
  npm run lint && npm run typecheck && npm test && npm run test:db && npm run test:integration && npm run test:e2e
  ```
  מצפים שהכול יעבור.
- [ ] **צעד 5:** קומיט: `feat(sync): pg_cron schedule via Vault-configured trigger; stage 2 docs`.
