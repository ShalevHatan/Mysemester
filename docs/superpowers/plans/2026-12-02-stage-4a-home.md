# שלב 4א: מסך הבית "הקורסים שלי" — תוכנית מימוש

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**מטרה:** מסך בית שמראה, במבט אחד, מה צריך לעשות עכשיו ואיך עומד כל קורס. המסך כולל:
- כרטיס "מה על הפרק", עם סימון השלמה בתיבה קטנה ואפשרות לבטל.
- כרטיס "המבחן הקרוב".
- טבלת "כל הקורסים", עם סינון לפי מצב ודפי תרגול.
- הוספה ידנית של מטלה או בוחן.

כל זה בשפת עיצוב בסגנון אפל, עם תנועה לפי עקרונות Emil Kowalski.

**ארכיטקטורה:**
- **חישובים:** כל חישוב של סטטוס, קבוצה ומצב קורס נמצא בפונקציות טהורות ב־`src/domain/`. השעה מתקבלת כפרמטר.
- **הרשאות:** כתיבות של המשתמש עוברות דרך RLS והרשאות ברמת עמודה (סטטוס ודפי תרגול), או דרך RPC עם security definer (פריט ידני).
- **בדיקות:** רצות על stack מקומי נפרד של Supabase, כדי שנתוני הפיתוח של המשתמש לא יימחקו.

**טכנולוגיות:** כמו בשלבים 1–3. תלות npm חדשה אחת: `sonner`, להודעות toast עם "בטל".

**מקורות:**
- האפיון: [docs/product-spec.md](../../product-spec.md), סעיפים 5 ו־6. ההחלטות למטה גוברות עליו.
- העיצוב: [docs/superpowers/specs/2026-11-30-hasemester-design.md](../specs/2026-11-30-hasemester-design.md).
- הסקילים `emil-design-eng` ו־`apple-design` (מתוך `~/Downloads/skills-main.zip`): העקרונות שלהם מסוכמים כאן, ואין צורך לקרוא אותם.

## החלטות המשתמש (1.12.2026, גוברות על האפיון)
- **אין הערכת זמן.** לכן "פער לפני הגשה" יוצא מגרסה 1. לא משתמשים ב־`est_remaining_minutes` בממשק.
- **השלמה מסמנים בתיבה קטנה** ליד המשימה, ויש "בטל".
- **דפי תרגול:** "סגרת x מתוך y" לצד "N ימים למבחן", בלי נוסחה.
- **רקע:** מעבר צבעים עדין, תכלת–טורקיז.
- **שני צבעי אזהרה, תמיד עם טקסט:** אדום ל"באיחור", כתום ל"מאחור בתרגולים".
- **טבלת הקורסים** עוברת לשלב הזה. מיון, חיפוש ורשומת קורס מלאה נשארים לשלב 6.

## אילוצים גלובליים
- כל האילוצים של שלבים 1–3:
  - RTL, עברית ונגישות. מוקד נראה, ואזור לחיצה של 44px לפחות.
  - RLS עם `(select auth.uid())`, ומפתחות זרים מורכבים.
  - Security definer תמיד עם `search_path=''`.
  - כל Server Action קורא ל־`requireUser()`, ובודק את ה־UUID שהוא מקבל.
  - לוגים רק דרך `logEvent`.
  - commit עם `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - ADR לכל החלטה.
  - מיגרציות חדשות בלבד: לא עורכים את `20261202*` ואת `20261203*`.
- **סטטוס לעולם לא מוצג בצבע בלבד.** תמיד יש גם טקסט.
- **תאריכים** מוצגים דרך `formatDue`. כל "יום", "היום" ו"השבוע" מחושבים בשעון ישראל. השבוע מתחיל ביום ראשון.
- **סטטוסים** של מטלה: `לא התחלתי`, `בעבודה`, `סומנה כהושלמה`. ‏`עבר המועד, לא סומנה` מחושב ואינו נשמר. המונח "הוגשה ב־Moodle" לא מופיע בממשק.
- **`quiz_open`** הוא מידע בלבד, ואף פעם לא נחשב דדליין.
- **`pre_connection = true`** לא מופיע כ"באיחור" ולא נספר במצב הקורס. הוא מופיע רק ברשימה "לפני שחיברת".
- **פריט ש־`removed_at` שלו מלא** לא מוצג.
- **בדיקות לא נוגעות במסד הפיתוח** (`.env.local`, הפורטים ‎54321–54323) **בשום מצב, ואף פעם לא מריצות עליו `db reset`.**

## שפת העיצוב (ערכים מחייבים)
**רקע**
- `linear-gradient(160deg, #e8f1fb 0%, #e6f4f4 55%, #e3f2ee 100%)`, מקובע (`background-attachment: fixed`).
- ב־`prefers-contrast: more`: לבן.

**חומר: כרטיס, ‏`.material`**
- `background: rgba(255,255,255,.72)` ו־`backdrop-filter: blur(20px) saturate(180%)`.
- `border: 1px solid rgba(255,255,255,.6)` ו־`border-radius: 16px`.
- `box-shadow: 0 1px 2px rgba(16,40,48,.06), 0 8px 24px rgba(16,40,48,.06)`.
- ב־`prefers-reduced-transparency: reduce`: רקע `#fff`, בלי blur.
- ב־`prefers-contrast: more`: ‏`border: 1px solid #17313a`.
- אין חומר שקוף בתוך חומר שקוף. אלמנטים בתוך כרטיס מקבלים רקע אטום עדין או שורות עם קו מפריד.

**סרגל הצד**
- חומר כבד יותר: `rgba(255,255,255,.55)` ו־`blur(24px)`.

**צבעים**
| תפקיד | ערך |
|---|---|
| טקסט | `#10232b` |
| טקסט משני | `#4a5e66` (ניגודיות 4.5:1 מול הכרטיס) |
| אקסנט: קישורים ומצב נבחר | `#0f5f63` |
| `--color-danger` | `#b42318` |
| `--color-danger-bg` | `#fde8e6` |
| `--color-warning` | `#9a4a00` |
| `--color-warning-bg` | `#fdf0dd` |

כל זוג צבעים נבדק ב־axe.

**טיפוגרפיה**
- IBM Plex Sans Hebrew נשאר.
- כותרת העמוד: `2.25rem`, ‏`line-height 1.1`, ‏`letter-spacing -0.02em`, משקל 600.
- כותרת כרטיס: `1.125rem`, משקל 600.
- גוף: `1rem`, ‏`line-height 1.5`.
- משני: `0.875rem`.
- המספר הגדול בכרטיס המבחן: `3.5rem`, ‏`line-height 1`, ‏`letter-spacing -0.03em`.
- `tabular-nums` לתאריכים ולמספרים. כל הגדלים ב־rem.

**תנועה (Emil)**
- `--ease-out: cubic-bezier(0.23,1,0.32,1)` ו־`--ease-in-out: cubic-bezier(0.77,0,0.175,1)`, שקיימים, ובנוסף `--ease-drawer: cubic-bezier(0.32,0.72,0,1)`.
- משכים: `--dur-press: 160ms`, ‏`--dur-ui: 200ms`, ‏`--dur-sheet: 300ms`.
- **לחיצה:** `scale(0.97)` ב־`:active:not(:focus-visible)`. ריחוף רק תחת `@media (hover:hover) and (pointer:fine)`.
- **מותר להנפיש רק** `transform` ו־`opacity`, רק עם transitions (לא keyframes). אין `transition: all`, ואף פעם לא מתחילים מ־`scale(0)`. מצב התחלתי הוא `scale(0.95)` יחד עם `opacity 0`.
- **Popover:** ‏`transform-origin` בכיוון הכפתור שפתח אותו. 200ms ב־`--ease-out`, וסגירה ב־150ms.
- **Dialog:** ממורכז, `scale(0.96)` ו־opacity, 200ms.
- **Sheet בטלפון** (מתחת ל־768px): ‏`translateY(100%)` אל 0, ב־`--dur-sheet` וב־`--ease-drawer`.
- **סימון ✓:** ה־V מופיע ב־160ms. השורה עוברת להושלמו עם דהייה של 200ms.
- **בלי אנימציה לפעולה מהמקלדת:** אם הסימון הגיע מהמקלדת (`event.detail === 0` או מקש), המעבר מיידי.
- **כניסת העמוד:** stagger של 0, 40, 70 ו־90ms על ארבעה האזורים הראשיים, רק בטעינה. לא בעדכונים ולא בפעולות.
- **reduced-motion גלובלי:** משאירים רק opacity, ומבטלים כל transform. לא רק `.pressable`.
- **Toast:** ‏`sonner` עם ברירות המחדל שלו (400ms ‏ease), ‏`dir="rtl"`, ‏`position="bottom-center"`, ו־`duration={5000}`.

## מוקדי בדיקה
1. **חצות בשעון ישראל:** מטלה ב־23:59 שייכת ל"היום". ב־00:00 של מחר כבר אינה "היום". מטלה בשבת שייכת ל"השבוע", ומטלה ביום ראשון שאחריו אינה בשבוע הזה. נבדק במשימה 3.
2. **לחיצה כפולה מהירה על התיבה:** אין מצב לא עקבי. הלחיצה האחרונה קובעת, ושורה אחת מתעדכנת. נבדק במשימה 5.
3. **פריט מ־Moodle:** אי אפשר לשנות לו כותרת או מועד, גם דרך ה־API ישירות. נבדק במשימה 4.
4. **שמירה כפולה של פריט ידני** (רשת איטית, לחיצה כפולה): נוצרת שורה אחת, בזכות `client_request_id`. נבדק במשימות 4 ו־7.
5. **סטודנט בלי שום מקור ובלי פריטים:** רואה את מסך ההתחלה, לא מסך ריק. נבדק במשימה 5.

---

### Task 1: מסד בדיקות נפרד

**קבצים:**
- ליצור:
  - `supabase-test/supabase/config.toml` או `.jsonc`: עותק של `supabase/config.jsonc` עם `project_id = "Mysemester-test"` ופורטים: api 55321, db 55322, shadow 55320, studio כבוי, inbucket 55324.
  - `supabase-test/supabase/migrations`: symlink אל `../../supabase/migrations`.
  - `supabase-test/supabase/tests`: symlink אל `../../supabase/tests`.
- לשנות:
  - `scripts/local-env.mjs`: מקבל `--target test`. אז הוא מריץ `supabase status --workdir supabase-test` וכותב `.env.test`, עם `NEXT_PUBLIC_SITE_URL=http://localhost:3100` ומפתחות משלו, ואף פעם לא נוגע ב־`.env.local`.
  - `vitest.config.ts`: פרויקט האינטגרציה טוען את `.env.test`.
  - `e2e/global-setup.ts`, ‏`e2e/global-teardown.ts`: טוענים את `.env.test`.
  - `playwright.config.ts`: ‏`baseURL http://localhost:3100`. ‏`webServer.command`: ‏`next dev -p 3100` מקומית (`next start -p 3100` ב־CI), עם הסביבה מ־`.env.test`. ‏`reuseExistingServer: false`.
  - `package.json`, סקריפטים חדשים:
    - `db:test:start`: ‏`supabase start --workdir supabase-test -x studio,imgproxy,vector,logflare,edge-runtime,supavisor`
    - `db:test:reset`: ‏`supabase db reset --workdir supabase-test`
    - `db:test:env`: ‏`node scripts/local-env.mjs --target test`
    - `test:db` מריץ את pgTAP מול stack הבדיקות.
  - `.gitignore`: מוסיפים `.env.test`.
  - `.github/workflows/ci.yml`: ב־CI יש stack אחד. אפשר להריץ שם את `db:test:start` במקום `supabase start`, כך שאותם סקריפטים עובדים. התוצאה הנדרשת: CI ירוק.
  - `docs/stages/01-infrastructure.md` או README: סעיף "בדיקות רצות על מסד נפרד".

**ממשקים:**
- מייצרת: `npm run db:test:start`, ‏`db:test:env`, ‏`db:test:reset`. כל אחד מהסקריפטים `test:db`, ‏`test:integration` ו־`test:e2e` פונה למסד הבדיקות בלבד.

**צעדים:**
- [ ] **צעד 1:** מריצים `npm run db:test:start && npm run db:test:env`. ‏`.env.test` נוצר, ו־`.env.local` לא השתנה (משווים hash לפני ואחרי).
- [ ] **צעד 2:** מריצים `npm run test:db && npm run test:integration && npm run test:e2e`. הכול ירוק.
- [ ] **צעד 3:** בדיקת שימור. סופרים את `auth.users` ואת `calendar_sources` במסד הפיתוח (פורט 54322) לפני ואחרי צעד 2. המספרים זהים.
- [ ] **צעד 4:** commit: `test: run all tests against a separate local Supabase stack`.

### Task 2: שפת עיצוב ורכיבי בסיס

**קבצים:**
- לשנות:
  - `src/app/globals.css`: כל הערכים מ"שפת העיצוב".
  - `src/components/shell/{Sidebar,Topbar}.tsx`: עוברים לחומר.
  - `src/app/(app)/layout.tsx`: הרקע.
- ליצור, בתוך `src/components/ui/`:
  - `Card.tsx`: ‏`<section>` עם `.material`, ‏`title`, ‏`action` אופציונלי.
  - `Button.tsx`: וריאנטים `primary` (אקסנט מלא), ‏`secondary`, ‏`ghost`. גובה 44px.
  - `Checkbox.tsx`: תיבה של 20px עם אזור לחיצה של 44px. מקבל `label` נגיש ו־`onCheckedChange(checked, viaKeyboard)`.
  - `Tag.tsx`: ‏`tone = 'neutral' | 'danger' | 'warning' | 'accent'`.
  - `Popover.tsx`: ‏`<dialog>` או popover API. מודע לנקודת הלחיצה. Esc סוגר ומחזיר את המוקד.
  - `Dialog.tsx`: מודאל ממורכז, שבטלפון הופך ל־sheet. יש מלכודת מוקד, Esc ו־scrim.
  - `Toaster.tsx`: עוטף את `sonner`.
- `npm i sonner`.

**ממשקים:**
- מייצרת את הרכיבים שלמעלה. משימות 5–7 משתמשות בהם בלבד, ואין עיצוב ישיר בדפים.

**צעדים:**
- [ ] **צעד 1:** טסט יחידה ל־`Checkbox`, ברינדור לשרת: ‏`role=checkbox`, ‏`aria-checked`, ותווית נגישה.
- [ ] **צעד 2:** E2E של axe על `/` ועל `/settings/sources`, ברוחב 1280 וברוחב 375 (עם התפריט פתוח): אפס הפרות. הטסטים הקיימים נשארים ירוקים.
- [ ] **צעד 3:** בדיקת CSS בטסט: אין `transition: all` ב־`globals.css` ובמודולי ה־UI (grep בטסט יחידה).
- [ ] **צעד 4:** commit: `feat(ui): Apple-style material design tokens and base components`.

### Task 3: חישובי בית (domain)

**קבצים:**
- ליצור, עם טסט לכל קובץ:
  - `src/domain/jerusalem-day.ts`
  - `src/domain/assignment-status.ts`
  - `src/domain/course-state.ts`
- לשנות: `src/components/home/UpcomingExams.tsx`, שיעבור להשתמש ב־`jerusalem-day`. הטסטים שלו נשארים ירוקים.

**ממשקים:**
- `jerusalemDay(iso: string | Date): string`: מחזיר `YYYY-MM-DD` לפי שעון ישראל.
- `weekStart(day: string): string`: יום ראשון של אותו שבוע.
- `daysBetween(a: string, b: string): number`
- `type HomeItem = { id; course_id; title; kind; due_at; status; pre_connection; missing_since; source; is_manual_date }`
- `displayStatus(item, now): 'לא התחלתי' | 'בעבודה' | 'סומנה כהושלמה' | 'עבר המועד, לא סומנה'`
- `homeGroups(items, now): { overdue: HomeItem[]; today: HomeItem[]; week: HomeItem[]; done: HomeItem[]; preConnection: HomeItem[] }`. הכללים:
  - `quiz_open` לא נכלל באף קבוצה.
  - `done` הוא status `done` או `not_relevant`.
  - `overdue` הוא מטלה פתוחה שמועדה עבר, בלי `pre_connection`.
  - `preConnection` היא מטלה פתוחה שמועדה עבר, עם `pre_connection`.
  - `today` הוא היום של המועד = היום.
  - `week` הוא אחרי היום ועד שבת של השבוע הזה.
  - כל קבוצה ממוינת לפי `due_at`.
- `courseState({ items, sheets, now }): 'דורש תשומת לב' | 'מאחור בתרגולים' | 'בקצב'`, לפי הסדר: הגשה היום או `overdue` → דורש תשומת לב; שלושה דפים פתוחים או יותר → מאחור; אחרת בקצב. דף פתוח: `done_at` ריק ו־`available_from` עד היום.
- `nextDue(items, now): HomeItem | null`: המטלה הפתוחה הבאה, לא `quiz_open`.
- `sheetProgress(sheets): { done: number; total: number }`
- `nearestExam(exams, now): { exam; days: number } | null`

**צעדים:**
- [ ] **צעד 1:** טסטים:
  - חצות.
  - 23:59.
  - מעבר שעון (27.3.2026 ו־25.10.2026).
  - שבת נכללת בשבוע, ראשון שאחריה לא.
  - `pre_connection` מחוץ ל־overdue.
  - `quiz_open` לא נכלל.
  - `not_relevant` נחשב done.
  - `courseState`, כל הענפים.
  - `daysBetween` ביום של מעבר שעון.
- [ ] **צעד 2:** RED, ואחר כך GREEN.
- [ ] **צעד 3:** commit: `feat(domain): home groups, course state and Jerusalem day helpers`.

### Task 4: מיגרציה: דפי תרגול, הרשאות מטלות ופריט ידני

**קבצים:**
- ליצור:
  - `supabase/migrations/20261204000000_stage4_home.sql`
  - `supabase/tests/database/013_practice_sheets_rls.test.sql`
  - `supabase/tests/database/014_assignment_grants.test.sql`
  - `supabase/tests/database/015_manual_items.test.sql`
- לעדכן: `src/lib/supabase/database.types.ts`, ו־`009_merge_courses.test.sql` (הוספת המקרה של דפי תרגול).

**ממשקים:**
- **`practice_sheets`:**
  - עמודות: `id`, ‏`user_id`, ‏`course_id` (FK מורכב), ‏`label text not null check (length(btrim(label)) between 1 and 120)`, ‏`sort int not null default 0`, ‏`done_at timestamptz`, ‏`available_from date not null default (now() at time zone 'Asia/Jerusalem')::date`, ‏`client_request_id uuid`, ‏`created_at`, ‏`updated_at`.
  - אילוצים: `unique(user_id, id)`, ‏`unique(user_id, client_request_id)`. טריגר `set_updated_at`.
  - RLS: select, insert, update ו־delete רק על השורות של המשתמש.
  - הרשאות: `revoke all from anon, authenticated`, ואז:
    - `grant select, delete to authenticated`
    - `grant insert (course_id, label, sort, available_from, client_request_id)`
    - `grant update (label, sort, done_at)`
  - `user_id` נקבע בברירת מחדל `auth.uid()`, או בטריגר `before insert`.
- **`assignments`:**
  - `revoke insert, update, delete, truncate, references, trigger on public.assignments from authenticated`, ואז `grant update (status) on public.assignments to authenticated`.
  - טריגר `before update of status`: ‏`done_at = case when new.status in ('done','not_relevant') then coalesce(old.done_at, now()) else null end`.
- **RPC** (security definer, ‏`search_path=''`, ‏`execute` רק ל־`authenticated`; בעלות על הקורס, אחרת 42501; ולידציה, אחרת 22023):
  - `create_manual_item(p_course_id uuid, p_kind text, p_title text, p_due_at timestamptz, p_client_request_id uuid) returns uuid`:
    - `p_kind` הוא `assignment` או `quiz_close`. הכותרת באורך 1–200 אחרי `btrim`.
    - יוצר שורה עם `source = 'manual'`, ‏`is_manual_date = true`, ‏`source_uid = null`.
    - idempotent: אם אותו `client_request_id` כבר קיים, מחזיר את ה־id הקיים.
  - `update_manual_item(p_id uuid, p_course_id uuid, p_kind text, p_title text, p_due_at timestamptz) returns void`: רק כש־`source = 'manual'`, אחרת 42501.
  - `delete_manual_item(p_id uuid) returns void`: רק כש־`source = 'manual'`.
- **`merge_courses`:** ‏`create or replace`, ומעביר גם את `practice_sheets`. נלקח מהגרסה של `20261203000400`, עם אותן הרשאות.

**צעדים:**
- [ ] **צעד 1: pgTAP, עם שני חשבונות.**
  - A מוסיף, מעדכן ומוחק דף משלו.
  - B לא רואה ולא משנה את הדף של A.
  - הוספה עם `user_id` של B נכשלת.
  - A לא יכול לעדכן `title`, ‏`due_at` או `source` של מטלה מ־Moodle (42501).
  - A יכול לעדכן `status`. ‏`done_at` מתמלא כשהסטטוס נהיה done ומתאפס כשהוא מוחזר.
  - RPC על קורס של B מחזיר 42501.
  - קריאה כפולה עם אותו `client_request_id` יוצרת שורה אחת.
  - `update_manual_item` על פריט מ־Moodle מחזיר 42501.
  - `merge_courses` מעביר את הדפים.
  - הטסט `001` עובר.
- [ ] **צעד 2:** מריצים `npm run db:test:reset && npm run test:db`. הכול ירוק. אחר כך `db:types` מול מסד הבדיקות (`supabase gen types --local --workdir supabase-test`, או `--db-url` של הבדיקות), ואחריו `typecheck`.
- [ ] **צעד 3:** commit: `feat(db): practice sheets, status-only assignment updates, manual item RPCs`.

### Task 5: עמוד הבית: כותרת, "מה על הפרק", "המבחן הקרוב"

**קבצים:**
- לשנות: `src/app/(app)/page.tsx`.
- ליצור:
  - `src/app/(app)/actions.ts`: ‏`setAssignmentStatus(id, status)`.
  - `src/components/home/{PageHeader,TasksCard,TaskRow,NearestExamCard,PreConnectionList,Onboarding}.tsx`.
- למחוק: `HomeList.tsx` והטסט שלו. מה שעדיין רלוונטי בטסטים שלו עובר לטסטים החדשים.
- לשנות: `src/components/shell/nav-items.ts`. ‏"/" נקרא "הקורסים שלי".

**ממשקים:**
- משתמשת ב: `homeGroups`, ‏`displayStatus`, ‏`nearestExam` (משימה 3); ‏`Card`, ‏`Checkbox`, ‏`Tag`, ‏`Popover`, ‏`Toaster` (משימה 2); ‏`formatDue`, ‏`isStale`, ‏`examLabel` (קיימים).
- `setAssignmentStatus(id: string, status: 'not_started'|'in_progress'|'done'): Promise<{ error: boolean }>`: ‏`requireUser`, בדיקת UUID ושל ה־status, update דרך לקוח ה־RLS, ‏`revalidatePath('/')`.

**טקסטים מחייבים:**
| מקום | טקסט |
|---|---|
| כותרת העמוד | `הקורסים שלי` |
| מעל הכותרת | `<label של הסמסטר הנוכחי>`, או לא כלום |
| כותרת הכרטיס | `מה על הפרק` |
| קבוצות | `באיחור`, ‏`היום`, ‏`השבוע` |
| כפתור הושלמו | `הושלמו (N)` |
| תגיות | `באיחור`, ‏`מועד ידני`, ‏`לא הופיע בייצוא האחרון` |
| Toast | `סומנה כהושלמה` עם הפעולה `בטל` |
| Popover של שורה | `לא התחלתי` / `בעבודה` (בחירה), ‏`פתח את הקורס ב־Moodle` (רק כשיש `moodle_url`, עם הטקסט `ייתכן שתתבקש להתחבר למודל`) |
| לפני שחיברת | `לפני שחיברת: N מטלות שמועדן עבר. סמן מה כבר הגשת.` |
| כרטיס המבחן | כותרת `המבחן הקרוב`, ‏`N ימים` (או `היום` / `מחר`), שם הקורס, `examLabel · formatDue`, מיקום או `מיקום טרם נקבע`, קישור `להתקדמות בתרגולים` אל `#courses?filter=…` |
| קישור לתכנון | `לתכנון השבוע (בקרוב)`, לא פעיל |
| מסך התחלה | כותרת `נתחיל לבנות את הסמסטר`, צעד 1 `חבר את המודל`, צעד 2 `חבר את הידיעון` (קישורים ל־`/settings/sources`) |

**התנהגות:**
- **עדכון אופטימי** (`useOptimistic`): הסימון קובע מיד.
- **לחיצות מהירות:** תור לכל פריט. רק הערך האחרון נשלח.
- **כישלון:** החזרת המצב הקודם, ו־toast `לא הצלחנו לשמור. נסה שוב.`.

**צעדים:**
- [ ] **צעד 1:** E2E ‏`e2e/home.spec.ts`, עם seed של Moodle ופריטים יחסיים ל־now:
  - שלוש הקבוצות מוצגות.
  - סימון מעביר להושלמו. "בטל" מחזיר.
  - רווח על התיבה מסמן.
  - `pre_connection` מופיע ברשימה הנפרדת ולא באיחור.
  - משתמש בלי מקורות רואה `נתחיל לבנות את הסמסטר`.
  - axe ברוחב 1280 וברוחב 375.
- [ ] **צעד 2:** טסטי יחידה לרכיבים, ברינדור לשרת (טקסטים ותגיות).
- [ ] **צעד 3:** מממשים. כל הבדיקות ירוקות.
- [ ] **צעד 4:** commit: `feat(home): what's due card, nearest exam, onboarding`.

### Task 6: טבלת "כל הקורסים" ודפי תרגול

**קבצים:**
- ליצור:
  - `src/components/home/{CoursesTable,CourseFilters,PracticePopover}.tsx`
  - `src/app/(app)/practice-actions.ts`
- לשנות: `src/app/(app)/page.tsx`.

**ממשקים:**
- `addSheet(courseId, label, clientRequestId)`, ‏`toggleSheet(id, done)`, ‏`deleteSheet(id)`. כולם עם `requireUser`, בדיקת UUID ושל הכותרת, ו־revalidate.
- הסינון נשמר ב־`?filter=all|attention|behind|ontrack|exam-month`, כדי שקישור מכרטיס המבחן יעבוד.
- "מבחן בחודש הקרוב": יש לקורס מבחן בתוך 30 ימים.

**טקסטים:**
- כותרת: `כל הקורסים` עם המספר.
- צ'יפים: `הכול`, ‏`דורש תשומת לב`, ‏`מאחור בתרגולים`, ‏`בקצב`, ‏`מבחן בחודש הקרוב`, כל אחד עם מונה.
- עמודות: `קורס`, ‏`מצב`, ‏`ההגשה הבאה`, ‏`תרגולים`.
- כשאין הגשה פתוחה: `אין הגשות פתוחות`.
- Popover: `דפי תרגול · <קורס>`, שדה `שם הדף` (placeholder `דף 5`), כפתור `הוסף`, רשימה עם תיבות סימון ו־`מחק`. ‏`aria-label` לכל שורה.

**התנהגות:**
- צבע המצב: דורש תשומת לב באדום, מאחור בתרגולים בכתום, בקצב ניטרלי. תמיד יחד עם הטקסט.
- הצ'יפים בנויים כ־`role="radiogroup"`, עם ניווט בחיצים.
- בטלפון כל שורה הופכת לכרטיס, עם `<table>` שמשנה תצוגה או עם רשימה עם כותרות.
- קורס בלי `code`: לא מוצג מספר.
- הפס מציג `x/y`, ובקורא מסך: `סגרת x מתוך y דפים`.

**צעדים:**
- [ ] **צעד 1:** E2E:
  - הצ'יפ `מאחור בתרגולים` מסנן נכון, והמונים נכונים.
  - הוספת דף משנה את x/y. סימון דף משנה את x.
  - `?filter=exam-month` מסנן.
  - axe.
- [ ] **צעד 2:** מממשים. ירוק.
- [ ] **צעד 3:** commit: `feat(home): courses table with status filters and practice sheets`.

### Task 7: "+ פריט חדש" ועריכה של פריט ידני

**קבצים:**
- ליצור:
  - `src/components/home/NewItemDialog.tsx`
  - `src/app/(app)/manual-actions.ts`: ‏`createManualItem`, ‏`updateManualItem`, ‏`deleteManualItem`, כולם דרך ה־RPC.
- לשנות: `TaskRow`. פריט ידני מקבל "ערוך" ב־popover.

**טקסטים:**
- כותרת: `פריט חדש`, או בעריכה `עריכת פריט`.
- שדות: `סוג` (`מטלה` / `בוחן`), ‏`שם`, ‏`קורס` (select), ‏`תאריך` ו־`שעה` (ברירת מחדל 23:59).
- כפתורים: `שמור`, ‏`ביטול`.
- שגיאות בשדה עצמו: `צריך שם`, ‏`בחר קורס`, ‏`בחר תאריך`.
- שגיאה כללית: `לא הצלחנו לשמור. הפרטים נשארו, נסה שוב.`
- אחרי שמירה: toast ‏`הפריט נוסף`.

**התנהגות:**
- התאריך והשעה מומרים ל־ISO לפי שעון ישראל, דרך `zonedLocalToUtc` מ־`src/ical/zoned-time.ts`.
- `client_request_id` נוצר בפתיחת הטופס.
- בטלפון: sheet.
- אחרי שמירה המוקד חוזר לכפתור `+ פריט חדש`.

**צעדים:**
- [ ] **צעד 1:** E2E:
  - יצירת פריט עם מועד מחר מציגה אותו בקבוצה "השבוע", או "היום" אם המועד היום, עם התגית `מועד ידני`.
  - עריכת הכותרת.
  - מחיקה.
  - שמירה כפולה (לחיצה כפולה) יוצרת שורה אחת.
  - שגיאות בשדות.
  - axe בדיאלוג.
- [ ] **צעד 2:** מממשים. ירוק.
- [ ] **צעד 3:** commit: `feat(home): add and edit manual items`.

### Task 8: תיעוד וסיום

**קבצים:**
- ליצור:
  - `docs/decisions/0007-home-design-language-and-assignment-writes.md`
  - `docs/stages/04a-home.md`
- לשנות:
  - `docs/decisions/README.md`
  - `docs/product-spec.md`: הערת עדכון על כל אחת מההחלטות של 1.12.2026, בלי למחוק את המקור. מסמנים "עודכן".
  - `docs/superpowers/specs/2026-11-30-hasemester-design.md`: סדר השלבים. הטבלה עוברת לשלב 4, ו"פער לפני הגשה" יוצא.
  - `docs/stages/01-deferred-findings.md`: הסעיף "ממצאי שלב 4א שנדחו".

**צעדים:**
- [ ] **צעד 1:** ADR-0007:
  - חומר ו־gradient (מקור: apple-design).
  - תנועה (מקור: emil-design-eng).
  - שני צבעי אזהרה.
  - `sonner`.
  - `assignments`: עדכון `status` בלבד, ופריט ידני דרך RPC.
  - מסד בדיקות נפרד.
  - ביטול הערכת הזמן.
- [ ] **צעד 2:** אימות מלא, על מסד הבדיקות:

  ```bash
  npm run db:test:reset && npm run db:test:env && npm run test:db && npm run lint && npm run typecheck && npm test && npm run test:integration && npm run build && npm run test:e2e
  ```

  הכול ירוק, ומסד הפיתוח לא השתנה.
- [ ] **צעד 3:** commit: `docs(stage-4a): ADR-0007, stage doc, spec updates`.
