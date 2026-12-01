# ממצאים שנדחו בשלב 1

הסקירה של כל הענף (29d845e..7322ef5) מצאה ממצאים. הפריטים F1 עד F10 תוקנו בגל התיקונים האחרון של השלב. מה שנשאר מפורט כאן, עם הסיבה לדחייה.

## תוקן בגל הזה

- F1: הפניות ה־proxy לבקשות שאינן GET הן 303. בקשות Server Action של משתמש לא מחובר עוברות הלאה. נוסף `requireUser()`.
- F2: תבנית ה־RLS הושלמה (מחיקה, עדכון עצמי, הרשאות anon), והשומר נכשל גם על טבלה בלי policy ועל view בלי `security_invoker`.
- F3: כלל lint אוסר קריאה של `SUPABASE_SECRET_KEY`, ו־ADR-0001 מדויק.
- F4: בדיקות לתווי בקרה ב־`safeRedirectPath`.
- F5: `import 'server-only'` ב־`src/server/supabase/proxy.ts`.
- F6: אנימציית הלחיצה לא רצה בהפעלה במקלדת.
- F7: טבעת המוקד ניטרלית, והמוקד הפרוגרמטי על `<main>` בלי מסגרת.
- F8: דפי `not-found` ו־`error` בעברית.
- F9: בדיקות E2E לביטול ב־callback ולתפריט הנייד.
- F10: תיעוד, כולל קובץ זה.

## תוקן בשלב 2

הפריטים שנדחו בשלב 1 וטופלו בשלב 2. הרשימה המקורית למטה נשארת כמו שהייתה, כדי לשמור על ההיסטוריה.

- **עקיפת ה־proxy עם `next-action` ב־GET** (קומיט `8c559ed`): המעקף חל רק על `POST` שמכיל את הכותרת, וטסט E2E מוודא שבקשת GET עם הכותרת מופנית ל־`/login`.
- **טענת ה־400 בטסט ה־E2E** של בקשת Server Action ללא סשן: הטסט `e2e/shell.spec.ts` בודק עכשיו `toBe(400)` מפורש: ה־proxy לא מפנה את הבקשה, והשגיאה היא של Next.
- **`retry()` ב־`src/app/error.tsx`:** הוחלף ה־`reset()` הישן ב־`retry()` של Next 16.
- **לוגר עם רשימת היתר** (`src/server/log.ts`): נכתבים רק `sourceId`, ‏`userId`, ‏`runId`, ‏`code`, ‏`status`, ‏`durationMs` ומספרים. מחרוזות שנראות כמו כתובת מוחלפות ב־`[redacted-url]`. נשאר פתוח: כשלי אימות בכניסה עדיין לא מדווחים דרכו (תוקן חלקית).
- **כלל lint ללקוח ה־admin:** `SUPABASE_SECRET_KEY` נקרא רק ב־`src/server/supabase/admin.ts`, והקובץ הזה מיובא רק מ־`src/sync/**` ומ־`src/app/api/cron/**`.
- **`PUBLIC_PATHS` ונתיבי cron:** `/api/cron/sync` נוסף לנתיבים הציבוריים ב־`src/server/supabase/proxy.ts` ומוגן ב־Bearer. `/sw.js`, ‏`/manifest.webmanifest` ו־`/robots.txt` עדיין לא (שלב ה־PWA).

### ממצאי שלב 2 שנדחו

הרשימה הנגזרת מה־ledger של שלב 2 תתווסף כאן על ידי הבקר. נקודות פתוחות ידועות כבר מתועדות ב־[`02-moodle-sync.md`](02-moodle-sync.md) תחת ״מה עדיין פתוח״: גודל החלון של `recentupcoming`, הגדרת ה־Vault ו־`maxDuration` לפני ה־deploy, ובדיקה ידנית מול Moodle אמיתי.

## נדחה לשלבים הבאים (עם סיבה)

- משימה 1: `publicEnv` עצלני. משתנה חסר כבר מפיל את `next build` דרך ה־prerender של `/login`. בדיקות ה־env: להוסיף מקרים של שדה `invalid` כש־`siteUrl` יעבור נרמול. אין `engines` או `.nvmrc`. להוסיף `"engines": {"node": ">=22"}` לפני ה־deploy הראשון ל־Vercel (ה־CI מקבע 22). `"type": "module"` התקבל.
- משימה 2: טסטי pgTAP לא מבחינים בין policy חסרה להרשאה (grant) חסרה. לחזור לזה עם הרשאות מינימום (למטה). ב־`local-env.mjs` יש `catch` חשוף ומקרה קצה ב־`indexOf`, וזה נוגע לנוחות פיתוח בלבד. `database.types.ts` לא מפורמט. להוסיף בדיקת סטייה ב־CI (`npm run db:types && git diff --exit-code src/lib/supabase/database.types.ts`) ולהחריג אותו מהפורמטר.
- משימה 3: ‏`redirectTo` נבנה בשרשור מחרוזות ונשבר עם `NEXT_PUBLIC_SITE_URL` שמסתיים ב־`/` (GoTrue חוזר בשקט ל־`site_url`). לנרמל עם `new URL(v).origin` ב־`parsePublicEnv` (שער ל־deploy). כשלי אימות לא משאירים עקבות: להוסיף לוגר עם רשימת היתר (design §9) בשלב 2, לפני ה־deploy המתארח הראשון. **תוקן חלקית בשלב 2:** הלוגר עם רשימת ההיתר קיים (`src/server/log.ts`) ומשמש את הסנכרון, אבל כשלי אימות בכניסה עדיין לא נרשמים דרכו, וזה נשאר פתוח. ‏`PUBLIC_PATHS` ניתן לשינוי, ולהפוך ל־readonly כשיתווספו נתיבי cron. אזהרת workspace root בגלל `~/package-lock.json` (מקומית למכונה). ביטול טוקן שנכשל משאיר את ה־refresh token תקף (התקבל, לשקול timeout לחוסר פעילות בסשן המתארח). ל־Route Handler של היציאה אין בדיקת Origin (logout CSRF, השפעה נמוכה). לתקן עד שלב 9, כשהיציאה מבטלת גם Push.
- משימה 4: טסט ה־anon מתעלם מ־`error` (לבדוק 42501 כשמעתיקים את התבנית). טסט המחיקה בונה admin client משלו. ‏`allSettled` מסתיר כשלי ניקוי (להסיר את הקורבן מ־`created` אחרי המחיקה בטסט). ‏`loadEnv` מעתיק את כל ה־env. ‏`vite` מיובא בלי הצהרה (`npm i -D vite`).
- משימה 5: ה־global setup עלול להשאיר משתמש אם יצירה אחת נכשלת (מסד מקומי בלבד). ‏`readUsers()` ברמה העליונה של המודול שובר את `--list`. ‏`<a>` במקום `next/link`, ותפריט הנייד לא נסגר בלחיצה על קישור (שלבים 4 ו־6). גבול מקווקו שאינו בשימוש במצב הריק (שלב 4).
- משימה 6: שירותי Supabase מיותרים עולים ב־CI. דפדפני Playwright לא במטמון. ‏`next/font/google` דורש רשת בבנייה. שם ה־artifact.
- כל הענף: ה־E2E עלול להגיע למגבלת הקצב של GoTrue (`config.jsonc`, ‏`sign_in_sign_ups` 30 ל־5 דקות ל־IP) כשהסוויטות יגדלו. להיכנס פעם אחת ב־global setup ולהשתמש ב־`storageState`. הרשאות מינימום על `profiles`: ל־`authenticated` עדיין יש INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER. לבטל את מה שהתפקיד לא צריך, כבר בתבנית. נכסי scaffold ישנים נשארו ב־`public/`. ‏Axe רץ רק ברוחב שולחן עבודה, ולהוסיף הרצה ב־375px עם התפריט פתוח. שמירת הנתיב המבוקש במקור לאורך הכניסה (נדרש בשלב 9 לקישורים עמוקים של Push).

## שערים לפני ה־deploy הראשון

- **Supabase מתארח:** לכבות את ספק **המייל** (בפרויקטים חדשים הוא דלוק, וה־API הציבורי היה מאפשר הרשמה עם סיסמה בלי קשר לדגל באפליקציה). להגדיר `site_url` ורשימת כתובות החזרה מותרות (כולל כתובות preview אם משתמשים בהן). לקוח Google עם email ו־profile בלבד. מפתחות חתימת JWT אסימטריים, כדי ש־`getClaims` יאמת מקומית.
- **לעולם לא להריץ `supabase config push` עם `config.jsonc` הזה.** זה היה מפעיל הרשמה במייל, `site_url` של `localhost` ו־`skip_nonce_check`.
- **Vercel:** ‏`NEXT_PUBLIC_SITE_URL` נפרד לכל סביבה (אחרת סבב ה־OAuth של preview נוחת בייצור וה־PKCE נכשל). לנרמל סלאש מסיים. להגדיר `engines`. הקשחת עוגיות (`secure: true` בייצור, ולשקול `httpOnly` כל עוד אין לקוח Supabase בדפדפן), ולתעד ב־ADR-0003.
- כותרות אבטחה (`frame-ancestors`, `Referrer-Policy`). הלוגר עם רשימת ההיתר **תוקן חלקית בשלב 2**: הוא קיים ומשמש את הסנכרון, אבל רישום של כשלי אימות בכניסה עדיין פתוח.
- שלבים מאוחרים (עודכן בשלב 2: `/api/cron/sync` כבר ציבורי): ‏`PUBLIC_PATHS` וה־matcher שולחים כרגע את ‏`/sw.js`, ‏`/manifest.webmanifest` ו־`/robots.txt` אל `/login`. לשנות כשיגיעו שלבי ה־cron וה־PWA.

## לא אומת (נדחה על ידי הסוקר)

היקפי Google אמיתיים, ביטול והחלפת חשבון (דורש OAuth client של המחבר). ה־CI ופעולות `@v7` ב־GitHub (עדיין לא בוצע push).
