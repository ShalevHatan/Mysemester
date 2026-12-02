# הסמסטר שלי

CRM אישי לסמסטר, בעברית ומימין לשמאל, שבו הקורס הוא הרשומה. המערכת מושכת מטלות ובחנים מ־Moodle, ושיעורים ומבחנים מהידיעון של בראודה, ומציגה במקום אחד:
- מה צריך להגיש השבוע.
- מה כבר באיחור.
- איך מתקדמים בדפי התרגול.
- מתי המבחן הבא.

מבחן ההצלחה: להבין תוך שניות מה עושים השבוע, ולהגיע בלחיצה אחת למקום הנכון ב־Moodle.

הפרויקט משמש גם ככלי אמיתי במהלך הסמסטר וגם כפרויקט תיק עבודות לתפקידי Full-Stack ו־Backend. לכל החלטה ארכיטקטונית יש [ADR](docs/decisions/README.md).

![מסך הבית](docs/screenshots/home-desktop.png)

## מה יש בגרסה 1

| | |
|---|---|
| **השבוע שלי** | באיחור, היום, השבוע, הושלמו. שם המטלה מקשר ל־Moodle. סימון השלמה עם "בטל". תגיות "חדש" ו"המועד השתנה". הוספה ידנית של מטלה או בוחן. |
| **יומן** | שיעורים ומבחנים מהידיעון, זמני למידה, חסימות שבועיות עם חריגים, בדיקת חפיפות, וסיכום שעות יומי. |
| **קורסים** | טבלה עם חיפוש, מיון וסינון. רשומת קורס עם הלשוניות פעילות, מטלות ומבחנים, תרגולים והערות. |
| **מטלות** | לוח לפי סטטוס: גרירה בעכבר, או בחירת מצב בכל כרטיס. |
| **דוחות** | דוח קורס ודוח מסכם לסמסטר, להדפסה ולשמירה כ־PDF. |
| **תזכורות** | פעמון עם תזכורות על פיגור בלבד: דחה למחר, כבה סוג. Web Push כשהאפליקציה סגורה. |
| **פרטיות** | מדיניות פרטיות בעברית, ומחיקת חשבון מלאה. |
| **חשבון הדגמה** | `/demo`: סמסטר בדוי, בלי להתחבר, שנמחק אחרי 24 שעות. |

<table><tr>
<td><img src="docs/screenshots/calendar-desktop.png" alt="יומן שבועי" width="420"></td>
<td><img src="docs/screenshots/course-desktop.png" alt="רשומת קורס" width="420"></td>
</tr><tr>
<td><img src="docs/screenshots/reports-desktop.png" alt="דוח מסכם" width="420"></td>
<td><img src="docs/screenshots/home-phone.png" alt="מסך הבית בטלפון" width="200"> <img src="docs/screenshots/calendar-phone.png" alt="יומן בטלפון" width="200"></td>
</tr></table>

## ארכיטקטורה

```mermaid
flowchart LR
  subgraph Browser
    UI["React Server Components<br/>+ Server Actions"]
    SW["Service worker<br/>(Web Push)"]
  end
  subgraph Next["Next.js 16 (Vercel)"]
    RSC["Pages · src/app"]
    Domain["src/domain<br/>pure, tested"]
    Sync["src/sync<br/>fetch · parse · apply"]
    Cron["/api/cron/*<br/>sync · reminders · demo-cleanup"]
  end
  subgraph Supabase
    PG[("Postgres<br/>RLS on every table")]
    Auth["Auth<br/>Google · anonymous demo"]
    PgCron["pg_cron + pg_net<br/>secrets in Vault"]
  end
  Moodle["moodle27.braude.ac.il<br/>iCal export"]
  Yedion["info.braude.ac.il<br/>personal calendar"]
  Push["Browser push service"]

  UI -->|session cookie| RSC
  RSC --> Domain
  RSC -->|student's RLS client| PG
  PgCron -->|Bearer CRON_SECRET| Cron
  Cron --> Sync
  Sync -->|allowlisted fetch| Moodle
  Sync -->|allowlisted fetch| Yedion
  Sync -->|service role| PG
  Cron -->|VAPID| Push --> SW
  Auth --- PG
```

- **הכול ב־TypeScript, בריפו אחד.** ‏Supabase מחזיק את הנתונים, את ההתחברות ואת התזמון ([ADR-0001](docs/decisions/0001-architecture.md)).
- **כל קריאה וכתיבה של הסטודנט עוברת דרך הלקוח של Supabase עם החיבור שלו**, ולכן RLS נאכף בכל פעם. מפתח השירות מותר רק בארבעה מקומות: הסנכרון, נתיבי cron, מחיקת חשבון וחשבון ההדגמה. כלל ESLint אוכף את זה.
- **החישובים** (סטטוס, קבוצות, מצב קורס, יומן, תזכורות, דוחות) הם פונקציות טהורות ב־`src/domain`. השעה מתקבלת כפרמטר, וכל פונקציה נבדקת ב־TDD.
- **זמן:** כל "יום" ו"השבוע" מחושבים לפי שעון ירושלים, והשבוע מתחיל ביום ראשון. חסימות שבועיות נשמרות כשעה מקומית, ולכן הן לא זזות במעבר שעון ([ADR-0009](docs/decisions/0009-calendar-local-time-and-overlaps.md)).

## פרטיות ואבטחה

- **איסוף מינימלי:** מייל מ־Google, מה שמגיע מהקישורים, ומה שהסטודנט הזין. בלי מעקב. ([מדיניות הפרטיות](src/app/privacy/page.tsx))
- **RLS בכל טבלה,** ומפתחות זרים מורכבים `(user_id, …)`. כך המסד עצמו מונע קישור לשורה של משתמש אחר, גם אם מדיניות RLS שגויה.
  - בדיקות pgTAP עם שני משתמשים לכל טבלה.
  - בדיקה על ה־catalog נכשלת אם יש טבלה עם `user_id` בלי RLS, או בלי מחיקה במפל.
- **הרשאות ברמת עמודה:** הסטודנט מעדכן רק את מה ששלו, למשל `status`. הסנכרון לא דורס שדה של הסטודנט.
- **הצפנת הקישורים:** AES-256-GCM באפליקציה. למשתמש המחובר אין הרשאת קריאה על הטבלה המוצפנת ([ADR-0005](docs/decisions/0005-token-encryption.md)).
- **הרשאות מינימום:** בדיקה על ה־catalog נכשלת על כל הרשאת כתיבה שלא ברשימה מפורשת, ולכל משתמש יש תקרת שורות בכל טבלה שהוא כותב אליה ([ADR-0015](docs/decisions/0015-threat-model-and-hardening.md)).
- **הגנה מ־SSRF:** רק https, רק המארחים המותרים, בלי מעקב אחרי הפניות, זמן קצוב וגודל מקסימלי. גם כתובות Push מוגבלות לשירותי ה־Push של הדפדפנים, באפליקציה ובמסד.
- **בדפדפן:** CSP עם nonce לכל בקשה (בלי סקריפטים inline), ‏HSTS, ‏`frame-ancestors 'none'`. עוגיות הסשן הן `httpOnly`, ‏`Secure` ו־`SameSite=Lax`, והיציאה בודקת `Origin`.
- **מודל איומים** כתוב: נכסים, תוקפים, מה מגן על כל נכס ואילו סיכונים התקבלו ([ADR-0015](docs/decisions/0015-threat-model-and-hardening.md)).
- **לוגים** דרך רשימת מפתחות מותרת. כתובות וטוקנים לא מגיעים ללוג. כשלי כניסה נרשמים עם קוד בלבד, בלי מייל.
- **ציר פעילות** שנכתב רק בטריגרים. הסטודנט יכול לקרוא אותו, אבל לא לכתוב אליו ([ADR-0011](docs/decisions/0011-activity-log-by-triggers.md)).
- **מחיקת חשבון** היא קריאה אחת ומחיקה במפל, ובדיקה מוודאת שלא נשארה אף שורה ([ADR-0013](docs/decisions/0013-account-deletion-and-privacy.md)).
- **Push:** במסך הנעילה מופיעה הודעה כללית בלבד. אין שליחה כפולה, גם כשהעבודה רצה פעמיים ([ADR-0012](docs/decisions/0012-reminders-and-web-push.md)).

## בדיקות

| שכבה | כלי | מה נבדק |
|---|---|---|
| חישובים ופרסרים | Vitest, ‏TDD | `src/domain`, ‏`src/ical`, אזורי זמן ומעבר שעון, SSRF, הצפנה, לוגים |
| מסד הנתונים | pgTAP | RLS עם שני משתמשים, אילוצים, הרשאות עמודה, טריגרים, מחיקה במפל |
| אינטגרציה | Vitest מול Supabase מקומי | סנכרון מלא מ־fixture, מסירת Push, מחיקת חשבון, חשבון הדגמה |
| קבלה | Playwright ו־axe | תרחישי הקבלה 2–10 ו־12 מהאפיון, ‏axe ברוחב שולחן עבודה ובטלפון |

**בדיקות ידניות:** תרחיש 1 (כניסה עם Google משני מכשירים) ותרחיש 13 (Push אמיתי). רשימת הבדיקה ב־[docs/stages/09-reports-reminders.md](docs/stages/09-reports-reminders.md).

**ביצועים:** מסך הבית נטען עם שלושה סמסטרים של נתונים, ברוחב 390px, ‏slow 4G, ‏CPU מואט פי 4 ובלי מטמון. התוצאה: LCP של כ־0.2 שניות מול שרת ומסד מקומיים (`PERF=1 CI=true npx playwright test e2e/perf.spec.ts` אחרי `npm run build:test`). מדידת Lighthouse מול הפריסה המתארחת עוד לא נעשתה.

## הרצה מקומית

דרישות: Node 22 ומעלה, ו־Docker או OrbStack.

```bash
npm ci
npx supabase start
npm run db:env
npm run dev
```

- **כתובת:** האפליקציה עולה ב־http://localhost:3000.
- **`npm run db:env`:** כותב את המפתחות ל־`.env.local`. הוא מייצר את `ICAL_TOKEN_KEY`, ‏`CRON_SECRET` ומפתחות VAPID רק אם הם חסרים. אל תחליפו אותם אחרי שנשמרו נתונים.
- **בלי Google OAuth:** אפשר להיכנס ב־`/demo`.

### בדיקות על מסד נפרד

הבדיקות לא נוגעות ב־Supabase של הפיתוח. הן רצות על stack שני, בפורטים 55320–55324, עם `.env.test` משלו:

```bash
npm run db:test:start
npm run db:test:env
npm run test:db && npm test && npm run test:integration && npm run test:e2e
```

## סקריפטים

| פקודה | מה היא עושה |
|---|---|
| `npm run dev` / `build` / `start` | פיתוח, בנייה והרצה |
| `npm run lint` / `typecheck` | ESLint, ו־`tsc` עם הטיפוסים של Next |
| `npm test` | בדיקות יחידה |
| `npm run test:integration` | בדיקות אינטגרציה מול stack הבדיקות |
| `npm run test:db` | בדיקות pgTAP |
| `npm run test:e2e` | בדיקות Playwright מול שרת בפורט 3300 |
| `npm run db:env` / `db:test:env` | כתיבת `.env.local` / ‏`.env.test` |
| `npm run db:test:start` / `stop` / `reset` | ניהול stack הבדיקות |
| `npm run db:types` | יצירת `database.types.ts` |

## איך השתמשתי ב־AI בפיתוח

- **כל הקוד נכתב בשיתוף עם Claude Code.** האפיון, ההחלטות והקבלה היו שלי. התהליך:
  1. האפיון והדרישות נכתבו קודם ב־[product-spec](docs/product-spec.md), ומהם נגזר [מסמך העיצוב](docs/superpowers/specs/2026-11-30-hasemester-design.md).
  2. לכל שלב נכתבה תוכנית קצרה ב־`docs/superpowers/plans`, ורק אחר כך נכתב קוד.
  3. חישובים נכתבו ב־TDD: קודם בדיקה שנכשלת, ואז מימוש.
- **כל החלטה שנויה במחלוקת קיבלה ADR,** עם האפשרויות שנשקלו. למשל: ספריית גרירה מול select נגיש, או קישורי Moodle שנגזרים מה־UID.
- **ביקורת עיצוב** נעשתה עם סקיל ייעודי (`impeccable`): שני סוכנים נפרדים, אחד לסקירה ואחד לגלאי אוטומטי. הממצאים תוקנו בשלב 4.
- **מה לא סמכתי עליו בלי לבדוק:** התנהגות של Moodle והידיעון (נבדקה מול קבצים אמיתיים), RLS (נבדק ב־pgTAP עם שני משתמשים), ונגישות (axe בכל עמוד).

## תיעוד

- [אפיון המוצר](docs/product-spec.md) · [מסמך העיצוב](docs/superpowers/specs/2026-11-30-hasemester-design.md) · [החלטות ארכיטקטורה](docs/decisions/README.md)
- סיכומי שלבים: [1](docs/stages/01-infrastructure.md) · [2](docs/stages/02-moodle-sync.md) · [3](docs/stages/03-yedion-sync.md) · [4](docs/stages/04a-home.md) · [5](docs/stages/05-calendar.md) · [6](docs/stages/06-courses.md) · [7](docs/stages/07-board.md) · [8](docs/stages/08-activity.md) · [9](docs/stages/09-reports-reminders.md) · [10](docs/stages/10-privacy.md) · [11](docs/stages/11-polish.md)
