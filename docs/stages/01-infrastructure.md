# שלב 1: תשתית

## מה נבנה

- **אפליקציית Next.js 16.4.6** עם App Router, TypeScript במצב `strict`, ו־`<html lang="he" dir="rtl">`. מעטפת עם ניווט שנהפך לכפתור ב־375px, קישור ״דלג לתוכן״ ופונט IBM Plex Sans Hebrew. הדף היחיד בתוכה, `/`, הוא דף placeholder עם הודעה שהחיבור למודל ולידיעון יתווסף בשלב הבא.
- **Supabase מקומי** (ב־Docker, ראו [ADR-0002](../decisions/0002-local-supabase.md)). קובץ ההגדרות הוא `supabase/config.jsonc`, כי גרסה 3.4.0 של ה־CLI מייצרת `.jsonc` ולא `config.toml`.
- **כניסה עם Google** דרך Supabase, עם סשן בעוגיות ([ADR-0003](../decisions/0003-auth.md)). טופס מייל וסיסמה קיים רק כש־`NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN=true`. זה מיועד לסביבה מקומית ול־CI, בשביל הטסטים. בפרודקשן ספק המייל יהיה כבוי.
- **`src/proxy.ts`** (השם החדש של middleware ב־Next 16) מרענן את הסשן ושומר על הנתיבים. נתיבים ציבוריים: `/login` ו־`/auth/callback`.
- **`src/lib/auth/`**: לוגיקה טהורה וניתנת לבדיקה. `safeRedirectPath` (מסנן את `next`), `resolveCallback` (מחליט מה לעשות עם הפרמטרים של ה־callback) ו־`loginErrorMessage` (שגיאה לטקסט בעברית).
- **`src/lib/env.ts`**: קריאה ואימות של משתני הסביבה הציבוריים. השגיאה מציינת שמות משתנים בלבד, בלי ערכים.
- **טבלת `profiles`** (`supabase/migrations/20261201000000_profiles.sql`) עם RLS, וטריגר `handle_new_user` שיוצר שורה לכל משתמש חדש.
- **ארבע שכבות טסטים** ו־CI ב־GitHub Actions (`.github/workflows/ci.yml`).
- **שלושה ADRs** ב־`docs/decisions/`.

## מסלול הסשן: מהכניסה עד ה־Server Component

```
דפדפן                 Next.js                          Supabase Auth      Google
  |  לחיצה על "כניסה עם Google"                              |               |
  |--- Server Action signInWithGoogle --->|                  |               |
  |                                       |-- signInWithOAuth (redirectTo=SITE_URL/auth/callback)
  |<------- redirect לכתובת של Google (דרך Supabase) --------|-------------->|
  |  המשתמש מאשר                                              |               |
  |<-------- redirect ל-/auth/callback?code=... -------------|               |
  |--- GET /auth/callback?code=... ------>|                  |               |
  |   (proxy: נתיב ציבורי, עובר)          |                  |               |
  |                                       |-- resolveCallback: error? code? next בטוח?
  |                                       |-- exchangeCodeForSession(code) ->|
  |                                       |<-- סשן (JWT + refresh) ----------|
  |<-- Set-Cookie (עוגיות סשן) + redirect ל-next (ברירת מחדל /)
  |--- GET / (עם עוגיות) ---------------->|
  |                  proxy.ts: getClaims() מאמת את ה-JWT, מרענן עוגיות אם צריך;
  |                  אין claims ונתיב לא ציבורי -> redirect ל-/login
  |                                       |
  |                  Server Component: createSupabaseServerClient() קורא את העוגיות
  |                  ושולח את ה-JWT ל-Supabase, ושם RLS מפעיל auth.uid()
  |<-- HTML --------------------------------|
```

הנקודות שכדאי להכיר:

- **ה־proxy רץ לפני כל בקשה** (חוץ מקבצים סטטיים, לפי ה־`matcher`). הוא קורא `supabase.auth.getClaims()`, שמאמת את ה־JWT ומרענן את העוגיות. בין יצירת הלקוח ל־`getClaims()` אסור להריץ קוד אחר.
- **משתמש מחובר שמגיע ל־`/login`** מופנה ל־`/`. **משתמש לא מחובר בנתיב לא ציבורי** מופנה ל־`/login`. גם בהפניה נשמרות עוגיות שהתרעננו.
- **Server Component לא יכול לכתוב עוגיות.** לכן ב־`setAll` של `src/server/supabase/server.ts` יש `try/catch` שבולע את הכשל. הרענון נעשה ב־proxy.
- **ה־callback מחזיר תמיד הפניה, לא 500.** ביטול ב־Google (`error=access_denied`) מוביל ל־`/login?error=access_denied`, וההודעה בעברית. כשל בהחלפת הקוד מוביל ל־`exchange_failed`.
- **`next` עובר דרך `safeRedirectPath`.** רק נתיב שמתחיל ב־`/` ולא ב־`//`, בלי `\` ובלי תווי בקרה. כל השאר חוזר ל־`/`. כך `?next=//evil.example` לא הופך להפניה פתוחה.
- **כתובות ההפניה נבנות מ־`NEXT_PUBLIC_SITE_URL`** ולא מכותרת ה־Host.
- **יציאה** (`POST /auth/signout`) היא `signOut({ scope: 'local' })`: היא מוחקת את הסשן במכשיר הזה בלבד ולא מנתקת מכשירים אחרים. אם נזרקת שגיאה, המשתמש מופנה ל־`/login?error=unknown` במקום להסתיר אותה.

## למה RLS הוא שכבת האבטחה ולא הסינון בקוד

הסיכון הגדול של המוצר הוא דליפת נתונים בין סטודנטים ([ADR-0001](../decisions/0001-architecture.md)). אם ההגנה היא `where user_id = ...` בכל שאילתה בקוד, כל שאילתה חדשה, כל שכחה וכל באג בנתיב אחד פותחים דליפה. הגנה כזאת צריך לזכור בכל מקום.

ב־RLS הכלל חי במסד הנתונים ומוחל על כל גישה, בלי קשר לקוד ששלח את השאילתה:

- ב־`profiles` יש `enable row level security` ומדיניות אחת: `profiles_select_own`, עם התנאי `id = (select auth.uid())`. העטיפה ב־`select` גורמת לפוסטגרס לחשב את הערך פעם אחת לשאילתה ולא לכל שורה.
- אין מדיניות insert, update או delete. שורות נוצרות רק בטריגר (`security definer`, עם `search_path = ''`, וההרשאה להריץ אותו נשללה מכולם), ונמחקות רק ב־cascade מ־`auth.users`.
- ל־`anon` נשללו כל ההרשאות על הטבלה.
- טסט `001_rls_guard` נכשל אם מישהו יוסיף טבלה ב־`public` בלי RLS. הכלל נאכף אוטומטית גם לטבלאות עתידיות.
- באפליקציה בשלב 1 לא משתמשים במפתח הסודי של Supabase, שעוקף RLS. רק הטסטים משתמשים בו.

לסינון בקוד עדיין יש מקום לביצועים ולנוחות, אבל הוא לא שכבת האבטחה.

## מה בודק כל סוג טסט

| סוג | פקודה | איפה | מה הוא בודק |
|---|---|---|---|
| יחידה | `npm test` | `src/**/*.test.ts` | לוגיקה טהורה בלי רשת: `safeRedirectPath` (כולל `//evil.example` ו־`\`), `resolveCallback` (ביטול, שגיאה אחרת, חילוף קוד, `next` לא בטוח), `loginErrorMessage`, ואימות משתני הסביבה |
| pgTAP | `npm run test:db` | `supabase/tests/database/` | מסד הנתונים עצמו: ש־RLS מופעל בכל טבלה ב־`public`, שהטריגר יוצר פרופיל, שמשתמש א׳ רואה רק את שלו, שאי אפשר insert ישיר, ושא׳ לא יכול לעדכן את הפרופיל של ב׳ |
| אינטגרציה | `npm run test:integration` | `tests/integration/` | אותה בדיקת RLS אבל דרך ה־API האמיתי של Supabase עם לקוחות מחוברים: סטודנט קורא רק את שלו, בקשה לפי מזהה של אחר מחזירה ריק, לקוח אנונימי לא קורא כלום, ומחיקת משתמש מוחקת את הפרופיל שלו |
| E2E | `npm run test:e2e` | `e2e/` | דפדפן אמיתי (Playwright) מול האפליקציה: ביקור אנונימי מגיע ל־`/login`, דף הכניסה בעברית RTL עם קישור דילוג וכפתור Google, כניסה שמציגה את המייל ב־`<bdi>`, החלפת חשבון באותו דפדפן, מחיקת עוגיות בדף מוגן שמחזירה ל־`/login`, ניווט מתקפל ב־375px, ובדיקות נגישות עם axe |

pgTAP ואינטגרציה בודקים את אותו כלל משתי זוויות. הראשון מוכיח שהמסד נכון, והשני מוכיח שהמסלול דרך ה־API והלקוח נשאר נכון. ה־CI מריץ הכול ב־`.github/workflows/ci.yml` בשני ג'ובים: lint, טיפוסים ויחידה; ואחריהם Supabase מקומי עם pgTAP, אינטגרציה, בנייה ו־E2E.

## שלוש שאלות ראיון

**1. איך מבטיחים שסטודנט אחד לא יראה את הנתונים של אחר?**
בכלל ב־RLS במסד, לא בקוד. ל־`profiles` יש מדיניות `id = (select auth.uid())`, ו־`auth.uid()` נגזר מה־JWT של הבקשה. הקוד לא יכול לשכוח סינון כי הסינון לא בקוד. הכלל נבדק גם ב־pgTAP (עם התחזות לשני משתמשים) וגם דרך ה־API, ויש טסט שנכשל אם נוספת טבלה בלי RLS.

**2. למה ה־proxy משתמש ב־`getClaims()` ולא ב־`getSession()`?**
`getSession()` קורא את הסשן מהעוגיות בלי לאמת אותו, ועוגיה היא קלט מהלקוח. זה לא נראה בקוד של הפרויקט אלא נאמר בתיעוד של Supabase: בהערת ה־JSDoc של `getSession()` ב־`node_modules/@supabase/auth-js/src/GoTrueClient.ts` כתוב שכשהאחסון מבוסס על עוגיות הערכים "may not be authentic". `getClaims()` מאמת את חתימת ה־JWT ומרענן אותו כשצריך, ולכן הוא בסיס אמין להחלטה על הפניה. את הרענון עושים ב־proxy כי Server Component לא יכול לכתוב עוגיות.

**3. איך מונעים הפניה פתוחה אחרי כניסה?**
ה־callback מקבל `next` מהכתובת, שהיא קלט לא מהימן. `safeRedirectPath` מחזירה אותו רק אם הוא נתיב מקומי: מתחיל ב־`/`, לא ב־`//`, בלי `\` ובלי תווי בקרה (שדפדפנים מסירים). אחרת הוא חוזר ל־`/`. יש לזה טסטי יחידה, וההפניה עצמה נבנית מ־`NEXT_PUBLIC_SITE_URL` ולא מכותרת ה־Host.

## הרצה מקומית עם Google

1. ב־Google Cloud יוצרים OAuth client עם redirect URI בכתובת `http://127.0.0.1:54321/auth/v1/callback`.
2. שמים את ה־client ID וה־secret ב־`supabase/.env` (קובץ שמחוץ ל־git), תחת `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` ו־`SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`.
3. אחרי כל שינוי בקובץ הזה מפעילים מחדש: `npx supabase stop --no-backup && npx supabase start`. בלי זה הערכים הישנים נשארים.

   **אזהרה:** `--no-backup` מוחק את נתוני מסד הנתונים המקומי. אלה נתוני בדיקות בלבד, אבל אחרי ההפעלה מחדש צריך להריץ שוב `npm run db:env`.

Docker נדרש. המחבר משתמש ב־OrbStack.

## בדיקות רצות על מסד נפרד

בשלב 4a התברר שהרצת אימות עם `supabase db reset` על ה־stack המקומי מחקה את הנתונים האמיתיים של המפתח: הכניסה עם Google וחיבורי Moodle והידיעון. מאז כל טסט פונה ל־stack שני בלבד.

- ‏`supabase-test/supabase/config.jsonc` הוא עותק של `supabase/config.jsonc`. ההבדלים: `project_id = "Mysemester-test"`, פורטים 55321 (API), ‏55322 (db), ‏55320 (shadow), ‏55324 (דואר), Studio כבוי, וכתובות האתר על 3300. שאר ההגדרות, כולל כניסה עם סיסמה, זהות, ויש לשמור אותן מסונכרנות.
- ‏`migrations` ו־`tests` שם הם symlinks אל `supabase/`. ה־CLI עוקב אחריהם (`db:test:start` מריץ את כל ה־migrations, ו־`test:db` מוצא את קבצי ה־pgTAP).
- ‏`npm run db:test:env` כותב `.env.test` עם `NEXT_PUBLIC_SITE_URL=http://localhost:3300` ועם `ICAL_TOKEN_KEY` ו־`CRON_SECRET` משלו. הוא לא קורא ולא כותב את `.env.local`.
- ‏`tests/test-env.mjs` טוען את `.env.test` לפרויקט האינטגרציה של Vitest, ל־Playwright ול־global setup/teardown. הבדיקה נכשלת בצד הבטוח: אם `NEXT_PUBLIC_SUPABASE_URL` חסר, או שאינו `localhost`/`127.0.0.1` בפורט 55321, הוא זורק שגיאה. Vitest טוען אותו רק בפרויקט האינטגרציה (`tests/integration/setup-env.ts`), כך שטסטי היחידה לא צריכים את `.env.test`.
- ‏Playwright מעלה `next dev -p 3300` (ב־CI: ‏`next start -p 3300` אחרי `npm run build:test`, שבונה לתוך `.next-test` ולא דורס את `.next` של המפתח). השרת מקבל את משתני `.env.test` מהסביבה, ו־Next נותן להם עדיפות על פני `.env.local` שהוא קורא מהדיסק. אם ב־`.env.local` יש מפתח שחסר ב־`.env.test`, ‏`playwright.config.ts` נעצר מיד ומדפיס את שמות המפתחות בלבד, כדי ש־Next לא ישלים ערך של הפיתוח. ‏`NEXT_DIST_DIR=.next-test` נותן לו תיקיית בנייה ו־lockfile משלו, כך ש־`npm run dev` בפורט 3000 ממשיך לרוץ. ‏`reuseExistingServer: false`, כדי לא להיצמד לשרת אחר שכבר יושב על הפורט. ‏`E2E_PORT` מחליף את הפורט כש־3300 תפוס, וגם מעביר אליו את `NEXT_PUBLIC_SITE_URL`.
- ‏pgTAP ‏007 (תזמון הסנכרון) לא צריך זרע ב־Vault: הטסט בודק את ה־job ואת `trigger_sync` כשה־Vault ריק.
- ב־CI יש stack אחד, והוא מופעל באותם סקריפטים (`db:test:start`, ‏`db:test:env`, ‏`build:test`).

## מה עדיין פתוח

דברים שממתינים למחבר, ולא בוצעו:

- **בדיקת כניסה עם Google ידנית.** דורשת OAuth client ב־Google Cloud עם ה־redirect URI שלמעלה.
- **יצירת ריפו ב־GitHub ו־push**, כדי ש־CI ירוץ שם. עד אז ה־CI לא רץ בפועל, והטסטים הורצו מקומית בלבד.
- **בחירת פרויקט Supabase מאוחסן.**

רשימת הממצאים שנדחו נמצאת ב־`docs/stages/01-deferred-findings.md`.
