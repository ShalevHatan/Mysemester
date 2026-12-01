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
| `npm run test:integration` | טסטי אינטגרציה מול ה־Supabase המקומי (Vitest, פרויקט `integration`) |
| `npm run test:db` | טסטי pgTAP על מסד הנתונים (`supabase test db`) |
| `npm run test:e2e` | טסטי דפדפן עם Playwright |
| `npm run db:env` | כתיבת כתובת ומפתחות ה־Supabase המקומי ל־`.env.local` |
| `npm run db:types` | יצירת `src/lib/supabase/database.types.ts` מהסכמה המקומית |

## תיעוד

- [אפיון המוצר](docs/product-spec.md)
- [מסמך העיצוב](docs/superpowers/specs/2026-11-30-hasemester-design.md)
- [החלטות ארכיטקטורה (ADR)](docs/decisions/README.md)
- [סיכום שלב 1](docs/stages/01-infrastructure.md)
- [סיכום שלב 2](docs/stages/02-moodle-sync.md)

README מלא עם צילומי מסך יגיע בשלב הליטוש.
