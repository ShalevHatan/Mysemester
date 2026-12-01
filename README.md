# הסמסטר שלי

CRM אישי לסטודנטים, בעברית מימין לשמאל. הוא יסנכרן אירועים ממקורות iCal (Moodle וידיעון), יחשב דחיפות ותזכורות ויציג אותם במקום אחד. נבנה ב־Next.js 16 וב־Supabase, גם ככלי אמיתי וגם כפרויקט תיק עבודות.

מצב נוכחי: שלב 2 (סנכרון Moodle) גמור. אפשר להדביק קישור ייצוא של לוח השנה ב־`/settings/sources`, והמטלות מסונכרנות לפי בקשה וגם ברקע דרך `pg_cron` ([פרטים](docs/decisions/0004-sync-pipeline.md)). עדיין אין חישוב דחיפות או תזכורות.

## דרישות

- Node 22 ומעלה.
- Docker או OrbStack. Supabase המקומי רץ בקונטיינרים.

## הרצה מקומית

```bash
npm ci
npx supabase start
npm run db:env
npm run dev
```

האפליקציה עולה ב־http://localhost:3000. `npm run db:env` כותב את המפתחות של ה־Supabase המקומי ל־`.env.local`. `npm run db:env` מייצר גם את `ICAL_TOKEN_KEY` (מפתח ההצפנה של קישורי ה־iCal) ואת `CRON_SECRET` (הסוד של נתיב הסנכרון), רק אם הם חסרים, ולא דורס ערך קיים. אל תחליפו את `ICAL_TOKEN_KEY` כשיש קישורים שמורים. משתני הסביבה מתוארים ב־`.env.example`.

חיבור Moodle: אחרי הכניסה, `/settings/sources`. הסנכרון המתוזמן לא עושה כלום מקומית כל עוד ה־Vault ריק.

## בדיקות רצות על מסד נפרד

הטסטים לא נוגעים ב־Supabase של הפיתוח (פורטים 54321–54323, `.env.local`). הם רצים על stack שני, `Mysemester-test`, בפורטים 55320–55324, עם `.env.test` משלו:

```bash
npm run db:test:start   # supabase-test/: עותק של התצורה, migrations ו־tests דרך symlink
npm run db:test:env     # כותב .env.test עם מפתחות וסודות משלו; לא נוגע ב־.env.local
npm run test:db && npm run test:integration && npm run test:e2e
```

‏`npm run test:e2e` מעלה שרת Next משלו בפורט 3300, עם הסביבה של `.env.test` ותיקיית בנייה נפרדת (`.next-test`), כך שהוא רץ לצד `npm run dev` בפורט 3000. אם 3300 תפוס, `E2E_PORT=3310 npm run test:e2e`. ‏`npm run db:test:reset` מאפס רק את מסד הבדיקות. לעולם לא מריצים `supabase db reset` על stack הפיתוח. הפרטים ב־[docs/stages/01-infrastructure.md](docs/stages/01-infrastructure.md).

כניסה עם Google דורשת OAuth client משלך. הפרטים ב־[docs/stages/01-infrastructure.md](docs/stages/01-infrastructure.md).

## סקריפטים

| פקודה | מה היא עושה |
|---|---|
| `npm run dev` | שרת פיתוח של Next.js |
| `npm run build` | בנייה לפרודקשן |
| `npm run start` | הרצת הבנייה |
| `npm run lint` | ESLint על כל הפרויקט |
| `npm run typecheck` | יצירת טיפוסי Next ואז `tsc --noEmit` |
| `npm test` | טסטי יחידה (Vitest, פרויקט `unit`) |
| `npm run test:integration` | טסטי אינטגרציה מול stack הבדיקות (Vitest, פרויקט `integration`, ‏`.env.test`) |
| `npm run test:db` | טסטי pgTAP על מסד הבדיקות (`supabase test db --workdir supabase-test`) |
| `npm run test:e2e` | טסטי דפדפן עם Playwright, מול שרת בפורט 3300 ו־stack הבדיקות |
| `npm run db:env` | כתיבת כתובת ומפתחות ה־Supabase המקומי ל־`.env.local` |
| `npm run db:test:start` | הפעלת stack הבדיקות הנפרד (`Mysemester-test`, פורטים 55320–55324) |
| `npm run db:test:env` | כתיבת `.env.test` מ־stack הבדיקות |
| `npm run db:test:reset` | איפוס מסד הבדיקות בלבד |
| `npm run db:test:stop` | עצירת stack הבדיקות |
| `npm run build:test` | בנייה עם הסביבה של `.env.test` לתוך `.next-test` (ב־CI, לפני `test:e2e`) |
| `npm run db:types` | יצירת `src/lib/supabase/database.types.ts` מהסכמה המקומית |

## תיעוד

- [אפיון המוצר](docs/product-spec.md)
- [מסמך העיצוב](docs/superpowers/specs/2026-11-30-hasemester-design.md)
- [החלטות ארכיטקטורה (ADR)](docs/decisions/README.md)
- [סיכום שלב 1](docs/stages/01-infrastructure.md)
- [סיכום שלב 2](docs/stages/02-moodle-sync.md)

README מלא עם צילומי מסך יגיע בשלב הליטוש.
