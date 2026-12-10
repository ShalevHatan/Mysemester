# בדיקת אבטחה לפני השקה

**תאריך:** 2.12.2026 · **ענף:** `fix/practice-labels` (‏`3992647`) · **גרסאות:** Next.js 16.4.6, ‏Supabase

מעבר שני ובלתי תלוי אחרי [שלב 12](../stages/12-security.md) ו־[ADR-0015](../decisions/0015-threat-model-and-hardening.md), לפי רשימות הבדיקה של 14 סקילים מ־Claude-BugHunter. הסקילים שימשו כרשימות בדיקה בלבד; שום קוד מהארכיון לא הורץ.

## סיכום

**אין ממצא קריטי או גבוה.** M-1, ‏L-1 ו־L-2 תוקנו באותו יום (3.12.2026); ל־M-1 נשאר צעד אחד בלוח הבקרה (CAPTCHA). L-3 ורוב ההקשחות תוקנו גם הם; הסטטוס ליד כל ממצא.

| חומרה | מספר | ממצאים |
|---|---|---|
| קריטי / גבוה | 0 | |
| בינוני | 1 | M-1: חשבון הדמו מאפשר למלא את מסד הנתונים (**תוקן**: תקרת שורות ועד 5 חשבונות דמו. CAPTCHA אופציונלי) |
| נמוך | 3 | L-1: ‏ReDoS במפענח הידיעון (**תוקן**) · L-2: דפים בלי CSP בנתיב שנגמר בסיומת תמונה (**תוקן**) · L-3: טוקן תקף עד שעה אחרי יציאה (**תוקן בפעולות הרגישות**) |
| הקשחה | 10 | I-1 עד I-10 |

בידוד הנתונים בין משתמשים, שהוא הסיכון המרכזי באתר כזה, החזיק בכל בדיקה: 370 ניסיונות גישה לנתוני משתמש אחר, ישירות מול ה־API, נחסמו כולם.

## איך נבדק

- **קוד:** קריאת ה־proxy, ‏12 קובצי ה־Server Actions ‏(32 פעולות), 5 ה־Route Handlers, מסלול הסנכרון, ההצפנה, המפענחים ו־`public/sw.js`.
- **מסד:** שאילתות על ה־catalog של מסד הבדיקה אחרי כל המיגרציות: 54 מדיניות RLS, הרשאות טבלה ועמודה, מפתחות זרים, אילוצי CHECK ו־27 פונקציות.
- **חי:** סקריפטים מול הסביבה המקומית בלבד (בנייה לייצור על `localhost:3300`, ‏Supabase של `supabase-test/`): שלושה תוקפים (משתמש רשום, סשן דמו, בלי סשן) מול PostgREST, ‏curl מול האתר, ודפדפן Playwright מחובר.
- **ייצור, קריאה בלבד:** כותרות של `/login`, ‏Supabase advisors, ונקודת ההגדרות הציבורית של ה־Auth.

לא נבדק: ראה [בסוף](#לא-נבדק).

---

## ממצאים

### M-1 · חשבון הדמו מאפשר למלא את מסד הנתונים (בינוני)

**סקילים:** hunt-race-condition, ‏hunt-api-misconfig · **מיקום:** `src/app/demo/actions.ts:9`, ‏`supabase/migrations/20261211000000_security.sql:42`

**מה קורה.** כל מבקר יכול לפתוח סשן דמו בלי הזדהות ובלי CAPTCHA. הסשן הוא משתמש `authenticated` רגיל, וכל מדיניות הכתיבה חלה עליו (חוץ מ־Push). התקרות לכל משתמש נדיבות: 2,000 הערות של עד 5,000 תווים.

**הוכחה (חי, מקומי).** סשן אנונימי עם קורס אחד, כמו שהדמו יוצר:

```
demo session stored 2000 notes x 5000 chars = ~10.0 MB of text in 712 ms, in 4 requests
2001st note -> 500 {"code":"54000","message":"row cap reached"}
```

התקרה עובדת, אבל היא גבוהה מדי לחשבון חד־פעמי: כ־50 סשני דמו ממלאים מסד של 500MB. חשבונות דמו נמחקים רק אחרי 24 שעות.

**למה הגבלת הקצב לא עוצרת את זה.** ADR-0015 קיבל את הסיכון בהנחה ש־GoTrue מגביל כניסה אנונימית לפי IP. ההנחה נכונה רק חלקית:
- `startDemo` קורא ל־`signInAnonymously` מהשרת, כך ש־GoTrue רואה את כתובת ה־IP של Vercel ולא את של המבקר. ההגבלה לא חלה לכל מבקר.
- בסביבה המקומית 40 כניסות אנונימיות ברצף עברו בלי 429 אחד. את הערך בייצור אי אפשר לאמת מהקוד.
- בייצור כניסה אנונימית פעילה (`external.anonymous_users = true` בנקודת ההגדרות הציבורית).

**השפעה.** מסד מלא עובר לקריאה בלבד, והאתר מושבת לכל המשתמשים. התוקף לא צריך חשבון.

**תיקון מוצע**, לפי סדר התועלת:
1. **CAPTCHA (Turnstile) על כניסה אנונימית** ב־Supabase Auth. זה חוסם גם קריאה ישירה ל־API וגם את `/demo`.
2. **תקרות קטנות לסשן אנונימי** ב־`enforce_row_cap`: למשל 20 הערות ו־20 פריטים כש־`auth.jwt() ->> 'is_anonymous'` הוא true. דמו לא צריך יותר.
3. הגבלת קצב ב־Vercel Firewall על `POST /demo`.

**סטטוס: תוקן בקוד.** מיגרציה `20261217000000_demo_row_caps.sql`: סשן עם `is_anonymous` מוגבל ל־50 שורות בכל טבלה (במקום 500 עד 2,000). הזריעה של הדמו רצה עם מפתח השירות ולא מוגבלת, וסטודנט רשום לא מושפע. בדיקה: pgTAP 028. אותה בדיקה חיה אחרי התיקון: 0MB נשמרו, כל בקשה של 500 שורות נדחתה ב־`54000`. **נשאר לעשות:** להחיל את המיגרציה בייצור, ולהפעיל CAPTCHA על כניסה אנונימית (סעיף 1), כי מספר חשבונות הדמו עצמו עדיין לא מוגבל לכל מבקר.

**עדכון 10.12.2026: מספר חשבונות הדמו מוגבל.** מיגרציה `20261221000000_demo_cap.sql`: לכל היותר 5 חשבונות דמו בכל רגע, והם נמחקים אחרי שעתיים. כך כל הדמו יחד לא יכול לשמור יותר מ־5 פעמים התקרה של 50 שורות לטבלה. בדיקות: pgTAP 034, ובדיקת אינטגרציה מול שרת ה־Auth. CAPTCHA עדיין שימושי, אבל רק כדי שבוט לא יתפוס את 5 המקומות ויסגור את הדמו למבקרים אמיתיים.

**CAPTCHA: הקוד מוכן, כבוי עד שיוגדר.** הטופס ב־`/demo` מציג את Cloudflare Turnstile ומעביר את האסימון ל־`signInAnonymously` כשמוגדר `NEXT_PUBLIC_TURNSTILE_SITE_KEY`; בלי המשתנה הכול כמו קודם. ה־CSP מתיר את ה־frame של Cloudflare רק ב־`/demo`. סדר ההפעלה: (1) widget ב־Cloudflare Turnstile למארח של האתר; (2) ה־Site Key כמשתנה סביבה ב־Vercel, ופריסה; (3) רק אז, ב־Supabase ← Authentication ← Attack Protection: להפעיל CAPTCHA, לבחור Turnstile ולהדביק את ה־Secret Key. הפעלה ב־Supabase לפני שלב 2 שוברת את הדמו. נבדק מקומית עם מפתח הבדיקה הציבורי של Cloudflare; האימות בצד Supabase לא נבדק, כי הסביבה המקומית רצה בלי CAPTCHA.

משתמש Google רשום יכול לאחסן כמות דומה, אבל צריך חשבון Google לכל 10MB, ולכן זה לא נספר כממצא נפרד.

---

### L-1 · ReDoS במפענח הידיעון (נמוך)

**סקיל:** hunt-nodejs · **מיקום:** `src/ical/yedion.ts:43`

```ts
const TEMPLATE_RE = /\{\{[^}]*\}\}/g
```

על קלט עם הרבה `{{` בלי `}}`, כל נקודת התחלה סורקת עד סוף המחרוזת. הזמן ריבועי.

**הוכחה (חי).** `mapYedionCalendar` על אירוע אחד שה־SUMMARY שלו הוא רצף `{{`:

| גודל | זמן |
|---|---|
| 10KB | 142 ms |
| 20KB | 565 ms |
| 40KB | 2,265 ms |
| 80KB | 9,060 ms |

פי 4 על כל הכפלה. גוף התשובה מוגבל ל־1MB, שזה כ־20 דקות CPU לפי אותו קצב, הרבה מעבר ל־`maxDuration = 300`. שאר 11 הקלטים העוינים של 1MB (לוכסנים, פסיקים, שורות מקופלות, 12,000 אירועים) נגמרו בפחות מ־80 ms בשני המפענחים.

**תנאי מוקדם.** התוכן מגיע רק מ־`info.braude.ac.il` ב־https. צריך שרת מכללה פרוץ, או שדה בידיעון שמאפשר להזין את הרצף. לכן נמוך.

**השפעה.** הפונקציה נהרגת לפני ש־`runSourceSync` רושם כישלון, כך ש־`consecutive_failures` לא עולה והמקור לא מושבת לבד. ה־cron מריץ מקורות אחד אחרי השני, ולכן מקורות שאחריו באותה ריצה לא יסונכרנו. את ההשפעה על ה־cron לא שחזרתי בפועל.

**תיקון:** `/\{\{[^{}]*\}\}/g`. הסריקה נעצרת ב־`{` הבא, והזמן ליניארי.

**סטטוס: תוקן.** שתי בדיקות חדשות ב־`yedion.test.ts`: קלט של 800KB נגמר בפחות משנייה (לפני התיקון: 355 שניות), ותבנית אמיתית עדיין מוסרת.

---

### L-2 · דפים מוגנים בלי CSP בנתיב שנגמר בסיומת תמונה (נמוך)

**סקילים:** hunt-nextjs, ‏hunt-auth-bypass · **מיקום:** `src/proxy.ts:20`

```ts
matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)']
```

ה־matcher מדלג על כל נתיב שנגמר בסיומת תמונה, גם כשזה דף. בנתיבים דינמיים (`/courses/[id]`, ‏`/reports/[courseId]`) המקטע האחרון חופשי, אז `/courses/x.png` מגיע לדף בלי לעבור ב־proxy.

**הוכחה (חי).**

```
/courses                       307 -> /login   csp=1
/courses/x.png                 200             csp=0   len=22790
/reports/x.svg                 200             csp=0   len=23228
```

**מה לא קורה: אין עקיפת אימות.** כל דף תחת `(app)` שמציג נתונים קורא ל־`requireUser()` בעצמו. מבקר לא מחובר מקבל את שלד האפליקציה (תפריט, "טוען…") ו־`NEXT_REDIRECT` ל־`/login`, בלי שום נתון. גם Server Action שנשלח לנתיב כזה בלי עוגייה מופנה לכניסה.

**מה כן קורה.** משתמש מחובר שנכנס ל־`/courses/<id>.png` מקבל דף בלי `Content-Security-Policy`, והסקריפטים שבו רצים בלי nonce. `X-Frame-Options` ושאר הכותרות הקבועות עדיין נשלחות. זה מבטל שכבת הגנה ולא פותח חור בעצמו: צריך XSS קיים כדי לנצל, ולא מצאתי כזה.

**תיקון:** לצמצם את החריגה לקבצים שבאמת קיימים. חמשת ה־svg ב־`public/` (‏`file`, ‏`globe`, ‏`next`, ‏`vercel`, ‏`window`) הם שאריות של `create-next-app` ואף קובץ ב־`src` לא מפנה אליהם; אפשר למחוק אותם ולהשאיר ב־matcher רק `_next/static`, ‏`_next/image` ו־`favicon.ico`. 

**סטטוס: תוקן.** ה־matcher הוא עכשיו `/((?!_next/static/|_next/image|favicon\\.ico$).*)`, חמשת ה־svg נמחקו, ובדיקה חדשה ב־`e2e/security.spec.ts` מוודאת ש־`/courses/x.png`, ‏`/reports/x.svg` ודומיהם מחזירים 307 ל־`/login` עם CSP.

---

### L-3 · הטוקן תקף עד שעה אחרי יציאה (נמוך)

**סקיל:** hunt-session · **מיקום:** `src/app/auth/signout/route.ts:15`, ‏`src/server/auth/require-user.ts:8`

**הוכחה (חי).** אחרי יציאה תקינה:

```
PASS  sign-out clears the auth cookie       sb-…-auth-token=; Max-Age=0; HttpOnly; SameSite=lax
PASS  refresh token is dead after sign-out  400 refresh_token_not_found
FAIL  replaying the old cookie              status=200
FAIL  old access token against the API      status=200 rows=1 (expires in 59 min)
```

ה־refresh token מבוטל מיד, אבל ה־access token הוא JWT חתום (ES256) ש־`getClaims` מאמת מקומית, בלי לשאול את שרת ה־Auth אם הסשן עדיין קיים. מי שהעתיק את העוגייה לפני היציאה יכול להשתמש בה עד שעה. אותו דבר אחרי מחיקת חשבון, אלא ששם כבר אין נתונים.

**חומרה.** העוגייה `httpOnly`, אז צריך גישה למכשיר או לתעבורה. זו התנהגות רגילה של JWT ב־Supabase ולא באג בקוד.

**אפשרויות:** לקצר את תוקף ה־JWT בהגדרות Supabase (למשל 15 דקות), או לקרוא ל־`getUser()` (פנייה לשרת) בפעולות הרגישות בלבד: `deleteAccount` ו־`connectSource`. בנוסף, היציאה היא `scope: 'local'`, כלומר מכשירים אחרים נשארים מחוברים. זה מכוון, אבל אין כרגע כפתור "יציאה מכל המכשירים".

---

**סטטוס: תוקן בפעולות הרגישות.** `requireLiveUser()` ב־`require-user.ts` שואל את שרת ה־Auth (`getUser`), ו־`deleteAccount` ו־`connectSource` משתמשות בו. בדיקת אינטגרציה מוודאת את ההתנהגות שעליה זה נשען: טוקן של סשן שיצא עדיין חתום כראוי, ושרת ה־Auth דוחה אותו. שאר הדפים והפעולות עדיין מקבלים טוקן כזה עד שעה; קיצור תוקף ה־JWT הוא הגדרה בלוח הבקרה.

### הקשחות (I)

**סטטוס:** I-1, ‏I-2, ‏I-4, ‏I-5, ‏I-6, ‏I-7 ו־I-9 תוקנו (מיגרציה `20261217000100_review_hardening.sql`, ‏pgTAP 029). I-3 נשאר בכוונה: ההערה בקוד מסבירה שקישור שנשמר מחדש מסונכרן מיד כדי שתיקון של קישור שגוי לא יחכה 2 דקות. I-8 הוא הגדרה בלוח הבקרה. I-10 לא דורש שינוי ב־Vercel.

| # | נושא | מיקום | פירוט | תיקון |
|---|---|---|---|---|
| I-1 | צבע קורס בלי אילוץ פורמט | `courses.color` | ה־SSR כותב את הערך כמו שהוא ל־`style`. ערך `red;background:url(//evil.example/x)` שהוזן עם מפתח השירות גרם לדפדפן לנסות לטעון את הכתובת (נחסם ב־`img-src`). היום רק הסנכרון כותב לעמודה, מתוך לוח צבעים קבוע. | `CHECK (color ~ '^#[0-9a-f]{6}$')` |
| I-2 | `sw.js` מקבל `//host` | `public/sw.js:17` | `startsWith('/')` מאשר גם `//evil.example`, ו־`openWindow` יפתח אתר זר. רק מי שמחזיק את מפתח ה־VAPID יכול לשלוח הודעה, והשרת שולח נתיב קבוע. | לדרוש `/` שאחריו לא `/` ולא `\` |
| I-3 | `connectSource` בלי מרווח מינימלי | `settings/sources/actions.ts:79` | כל קריאה מפעילה משיכה משרת המכללה. `refreshSources` מוגבל ל־2 דקות, `connectSource` לא. דמו חסום; רק משתמש רשום. | להעביר `minInterval` גם כאן |
| I-4 | דפים בלי `requireUser` | `settings/page.tsx`, ‏`settings/account/page.tsx`, ‏`(app)/layout.tsx` | נשענים על ה־proxy בלבד. אין בהם נתונים אישיים. | להוסיף לשם עקביות |
| I-5 | `moodle_url` בלי אורך מרבי | `courses_moodle_url_check` | ה־regex בודק מארח ותווים, לא אורך. המשתמש כותב רק לשורות שלו. | `length(moodle_url) <= 2000` |
| I-6 | סטיית תיעוד | ADR-0015 | כתוב "6 פונקציות `SECURITY DEFINER`"; יש 7 (נוספה `mark_welcome_seen`). כולן בודקות `auth.uid()`. ההנחה על הגבלת הקצב של הדמו לא מדויקת (M-1). | לעדכן |
| I-7 | Actions ב־CI לפי תג | `.github/workflows/ci.yml` | `actions/checkout@v7` וכו' ולא לפי SHA. ה־`permissions` כבר `contents: read`. | הצמדה ל־SHA |
| I-8 | מפתח anon ישן עדיין פעיל | Supabase, ייצור | האפליקציה משתמשת במפתח ה־publishable. מפתח ה־JWT הישן (`anon`) לא מושבת. | להשבית אחרי וידוא שאין לו שימוש |
| I-9 | ניקוי הדמו מדלג | `src/server/demo/seed-demo.ts:84` | מוחק תוך כדי דפדוף, אז חלק מהמשתמשים נדחים לריצה הבאה; וסורק עד 10,000 משתמשים. | לאסוף מזהים ואז למחוק |
| I-10 | אמון ב־`X-Forwarded-Host` | `src/lib/auth/origin.ts:22`, ו־Next עצמו | בקשה עם `Origin` זר ו־`X-Forwarded-Host` תואם התקבלה (יציאה ו־Server Action). דפדפן לא יכול לשלוח את הכותרת הזו חוצה־אתרים, ו־Vercel דורס אותה. רלוונטי רק באירוח עצמי בלי proxy. | אין צורך ב־Vercel |

---

## נבדק ותקין

### hunt-idor · hunt-api-misconfig (370/370)

`probes/idor.mjs`: משתמש רשום A, סשן דמו ובלי סשן, מול הנתונים של משתמש B ב־21 טבלאות.

| בדיקה | תוצאה |
|---|---|
| קריאה, עדכון ומחיקה של שורות של B, בכל טבלה, לכל שלושת התוקפים | 0 שורות או 401/403 |
| הכנסה עם `user_id` של B, או שורה של A שמצביעה על קורס/מטלה/חסימה של B | 403, או 409 ממפתח זר מורכב `(user_id, …)` |
| mass assignment על שורות של A עצמו: `user_id`, ‏`source`, ‏`title`, ‏`course_id`, ‏`archived_at`, ‏`url_host`, ‏`profiles.email` | 403 (הרשאות ברמת עמודה) |
| `courses.moodle_url`: ‏`javascript:`, מארח אחר, `@evil`, סיומת מארח, שורה חדשה | 400 (CHECK) |
| 17 קריאות RPC עם מזהים של B, כולל פונקציות פנימיות ושל שירות | 401/403/404 |
| סכמות `auth`, ‏`vault`, ‏`net`, ‏`cron`, ‏`storage` דרך `Accept-Profile`; ‏GraphQL | 406; ‏GraphQL כבוי |
| הנתונים של B אחרי הכול | זהים בכל 21 הטבלאות |

מה שמחזיק את זה: RLS של `user_id = auth.uid()` על כל טבלה, מפתחות זרים מורכבים שמונעים הצלבה בין משתמשים, והרשאות כתיבה ברמת עמודה. 7 הפונקציות שהמשתמש מריץ בודקות בעלות לפני כל פעולה, עם `search_path` ריק.

### hunt-auth-bypass · hunt-nextjs

| בדיקה | תוצאה |
|---|---|
| `x-middleware-subrequest` (CVE-2025-29927), שלוש צורות | 307 ל־`/login` |
| `/demo/../calendar`, ‏`%2e%2e`, ‏`%2f`, ‏`//calendar`, ‏`/CALENDAR`, בקשות RSC ו־prefetch, ‏`/_next/data/…` | אין גישה |
| 4 Server Actions בלי עוגייה, כולל מנתיב ציבורי ומנתיב `.png` | `x-action-redirect: /login`, בלי שינוי |
| `requireUser()` הוא השורה הראשונה בכל 29 הפעולות המוגנות | כן |
| שלושת נתיבי ה־cron: בלי סוד, סוד שגוי, GET, תת־נתיב | 401 / 405 / 404; השוואה בזמן קבוע |
| `/_next/image` עם כתובת חיצונית או metadata | 400 |
| קובצי `.map` בבנייה; ארבעת הסודות ושמותיהם ב־chunks של הלקוח | 0 |
| נתיבי debug של Next | לא קיימים בבנייה לייצור |

### hunt-ssrf

| בדיקה | תוצאה |
|---|---|
| 13 עקיפות מול `validateMoodleUrl` / `validateYedionUrl`: נקודה בסוף, `\@`, ‏`%2e`, פורט, `..`, ‏IDN, הומוגליף, fragment | נדחו, או נורמלו למארח המותר בלבד |
| הכתובת שנמשכת | נבנית מחדש מארבעה פרמטרים; `redirect: 'manual'`; ‏10 שניות; 1MB; ‏`text/calendar` בלבד |
| מסלול ה־cron | הכתובת מפוענחת (AES-256-GCM עם AAD של `userId:sourceId`) ונבדקת שוב לפני המשיכה |
| סשן דמו שמכניס מקור ישירות ב־PostgREST | אין לו את מפתח ההצפנה, אז הפענוח נכשל ואין משיכה |
| 10 עקיפות מול רשימת ההיתר של Push | נדחו בשרת או ב־CHECK |

### hunt-xss

`probes/browser.mjs`: מטען עם `<img onerror>`, ‏`<svg onload>`, ‏`<script>` ותבניות, בכ־15 שדות (שם קורס, כותרות, הערה, דף תרגול, נושא, חסימה, מיקום, סמן, כינוי קורס), ואז מעבר על 14 דפים בדפדפן מחובר.

- אף סקריפט לא רץ, אף אלמנט לא הוזרק, ואין הפרת `script-src` באף דף.
- אין `dangerouslySetInnerHTML`, ‏`innerHTML` או `eval` בקוד.
- כל `href` מנתונים הוא קישור Moodle, שמוגן ב־CHECK במסד וב־`safeMoodleUrl`.
- פרמטרים ב־`/login` לא משתקפים כ־HTML.

### hunt-csrf · hunt-cors

| בדיקה | תוצאה |
|---|---|
| `POST /auth/signout`: ‏`Origin` זר, `Origin: null`, ‏`Sec-Fetch-Site: cross-site` / `same-site`, פורט אחר | 403, הסשן נשאר |
| `GET /auth/signout` | 405 |
| Server Action עם `Origin` זר, `null`, או `Host` מזויף | 500, לא בוצע |
| טופס חוצה־אתרים למחיקת חשבון | החשבון נשאר |
| `Access-Control-Allow-Origin` באתר | לא נשלח באף נתיב |
| ה־API של Supabase | `*` בלי credentials; עובד עם Bearer, והטוקן בעוגיית `httpOnly` שדף זר לא יכול לקרוא |

### hunt-session · hunt-oauth · hunt-open-redirect · hunt-jwt-crypto

| בדיקה | תוצאה |
|---|---|
| עוגיית הסשן | `httpOnly`, ‏`SameSite=Lax`, לא נראית ל־`document.cookie` |
| `next` ב־`/auth/callback`: ‏11 וריאציות (`//`, ‏`/\`, ‏`%2F%2F`, טאב, `javascript:`) | תמיד נשאר באתר |
| החלפת קוד OAuth | PKCE; ‏`redirectTo` מכתובת האתר המוגדרת, לא מכותרת `Host` |
| JWT עם `alg: none`, מטען ערוך, חתימה מוסרת | 401 ב־API; ‏307 באתר |
| ייצור | ספקים פעילים: Google ואנונימי בלבד; מפתחות ES256 מפורסמים ב־JWKS |

### hunt-race-condition · hunt-sqli · hunt-nodejs

| בדיקה | תוצאה |
|---|---|
| 40 הכנסות מקבילות מול תקרה של 10 | 10 שורות |
| 40 יצירות מקבילות מול תקרה של 500 | 500 בדיוק |
| אותו `client_request_id` ב־30 קריאות מקבילות | שורה אחת |
| 16 מיזוגים הפוכים במקביל | קורס אחד נשאר, שתי ההערות נשמרו |
| SQL דינמי | רק ב־`enforce_row_cap`, עם `%I` ופרמטר, ושם הטבלה מגיע מהטריגר |
| `.or()` של supabase-js | רק עם תאריכים שהשרת מחשב |
| מיזוג אובייקטים מקלט, `child_process`, ‏`eval` | אין |

### לא רלוונטי
- **hunt-nosqli:** אין MongoDB, ‏CouchDB או Redis.
- מהסקילים: SAML, ‏GraphQL, העלאת קבצים, תשלומים, ISR.

### ייצור (קריאה בלבד)
- כותרות `/login`: ‏CSP עם nonce, ‏HSTS, ‏`X-Frame-Options: DENY`, ‏`nosniff`, ‏`Referrer-Policy`, ‏`Permissions-Policy`. בלי `X-Powered-By`.
- Supabase advisors: ‏`pg_net` ב־`public` ו־7 פונקציות definer (סיכונים שהתקבלו), מדיניות שחלה על אנונימיים (ראה M-1), ו"leaked password protection" כבוי (לא רלוונטי: ספק הסיסמה כבוי).
- `npm audit`: ‏0 ממצאים, כולל תלויות פיתוח.
- היסטוריית git: אין קובץ `.env` ואין מחרוזת בצורת מפתח.

---

## לא נבדק

| מה | למה |
|---|---|
| מגבלות סשן ו־Redirect URLs ב־Supabase; ‏Deployment Protection ב־Vercel; ‏Dependabot ו־Push protection ב־GitHub | הגדרות בלוחות בקרה, לא בקוד. הרשימה ב־[שלב 12](../stages/12-security.md). |
| הגבלת הקצב של כניסה אנונימית בייצור, והאם יש CAPTCHA | הגדרת לוח בקרה. לא ניסיתי להציף את הייצור. |
| סבב OAuth מלא מול Google | הסביבה המקומית רצה עם client מדומה. |
| התנהגות `X-Forwarded-Host` ב־Vercel (I-10) | נבדק רק מקומית. |
| שרתי המכללה (Moodle, ידיעון) | מחוץ לתחום. |
| ההשפעה של L-1 על ה־cron בפועל | נמדד רק זמן הפענוח. |
| עומס ו־DoS ברמת הרשת | מחוץ לתחום. |

## שחזור

**מאז:** בדיקת ה־IDOR ובדיקות המרוצים נכנסו לריפו כבדיקות אינטגרציה שרצות ב־CI: `tests/integration/access-matrix.test.ts` (135 בדיקות; נכשלת גם כשנוספת טבלה או פונקציה שלא נמצאת במטריצה) ו־`tests/integration/concurrency.test.ts`.

סקריפטי הבדיקה (`idor.mjs`, ‏`browser.mjs`, ‏`session.mjs`, ‏`race.mjs`, ‏`storage.mjs`, ‏`redos.test.ts`) לא נכנסו לריפו. כולם מסרבים לרוץ מול כל יעד שאינו `127.0.0.1:55321` ו־`localhost:3300`. הממצאים ניתנים לשחזור גם בלעדיהם:

```bash
# L-2
npm run db:test:start && npm run db:test:env && npm run build:test
NEXT_DIST_DIR=.next-test node scripts/with-test-env.mjs next start -p 3300
curl -s -o /dev/null -D - http://localhost:3300/courses/x.png | grep -ci content-security-policy   # 0
```

```ts
// L-1, בתוך src/ical/yedion.test.ts
const text = `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nDTSTART:20270101T100000Z\r\nSUMMARY:${'{{'.repeat(40_000)}\r\nEND:VEVENT\r\nEND:VCALENDAR`
mapYedionCalendar(text) // כ־9 שניות
```

M-1: סשן אנונימי (`POST /auth/v1/signup` עם גוף `{}`), קורס אחד, ואז ארבע בקשות `POST /rest/v1/notes` עם 500 שורות של 5,000 תווים כל אחת.
