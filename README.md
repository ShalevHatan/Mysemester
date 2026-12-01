# הסמסטר שלי

CRM אישי לסטודנטים, בעברית מימין לשמאל. הוא יסנכרן אירועים ממקורות iCal (Moodle וידיעון), יחשב דחיפות ותזכורות ויציג אותם במקום אחד. נבנה ב־Next.js 16 וב־Supabase, גם ככלי אמיתי וגם כפרויקט תיק עבודות.

מצב נוכחי: שלב 1 (תשתית) גמור. יש כניסה עם Google, סשן בעוגיות, טבלת `profiles` מוגנת ב־RLS, וטסטים בכל השכבות. עדיין אין פיצ'רים של מוצר.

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

האפליקציה עולה ב־http://localhost:3000. `npm run db:env` כותב את המפתחות של ה־Supabase המקומי ל־`.env.local`. משתני הסביבה מתוארים ב־`.env.example`.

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

README מלא עם צילומי מסך יגיע בשלב הליטוש.
