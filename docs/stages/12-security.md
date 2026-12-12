# שלב 12: אבטחה

המודל וההחלטות ב־[ADR-0015](../decisions/0015-threat-model-and-hardening.md).

## סקירה (לפני התיקונים)
- `npm audit --omit=dev`: ‏0 ממצאים.
- Supabase advisors בייצור: `pg_net` ב־`public`, ו־6 פונקציות `SECURITY DEFINER` שבודקות `auth.uid()`. שניהם סיכון מקובל.
- סקירת קוד: אין ממצאים בביטחון גבוה. ה־SSRF דרך Push נפסל כפגיעות ובוצע כהקשחה.

## מה נבנה
| נושא | שינוי | בדיקה |
|---|---|---|
| Push | רשימת היתר של מארחים ב־Server Action, ‏CHECK במסד ובדיקה חוזרת לפני שליחה. חסימת סשן אנונימי במדיניות. תקרה של 10. | `endpoint.test.ts`, ‏`deliver.test.ts`, ‏pgTAP 022, ‏`tests/integration/security.test.ts` |
| CSP | nonce לכל בקשה ב־`src/proxy.ts`. ה־layout הראשי ממתין לבקשה, כי shell סטטי נחסם. | `csp.test.ts`, ‏`e2e/security.spec.ts` (כל הדפים, בלי הפרות) |
| כותרות | HSTS, ‏Referrer-Policy, ‏nosniff, ‏X-Frame-Options, ‏Permissions-Policy ב־`next.config.ts`. | `e2e/security.spec.ts` |
| עוגיות | `httpOnly`, ‏`SameSite=Lax`, ‏`Secure` ב־https. | `cookie-options.test.ts`, ‏e2e |
| יציאה | 403 ל־`Origin` זר. | `origin.test.ts`, ‏`signout/route.test.ts`, ‏e2e |
| כשלי כניסה | `logEvent` עם קוד בלבד, ב־callback, בכניסה עם סיסמה ובתחילת הכניסה עם Google. | `callback/route.test.ts`, ‏`login/actions.test.ts` |
| Open redirect | נבדק שוב, בלי שינוי בקוד. נוספו מקרים (`https:`, ‏`///`, ‏`/\`). | `redirect.test.ts` |
| כתובת האתר | נרמול ל־origin. ב־Preview: ‏`NEXT_PUBLIC_VERCEL_BRANCH_URL`. | `env.test.ts` |
| הרשאות | מיגרציה `20261211000000_security.sql`: הרשאות מינימום על `profiles`, ‏`courses`, ‏`sync_runs`, ‏`calendar_source_secrets`, ‏`calendar_sources`. | pgTAP 023 (דרך ה־catalog), 002, 003 |
| תקרות | טריגר `enforce_row_cap` על 9 טבלאות. | pgTAP 024 |
| Node | `engines: node >=22`. | |

## שים לב
- **אין יותר shell סטטי.** כל הדפים נבנים לכל בקשה (`ƒ` בפלט הבנייה). זה המחיר של CSP עם nonce. בדיקת ה־CSP חייבת לרוץ מול בנייה לייצור (`CI=true`), כי ב־dev הכול דינמי והבעיה לא נראית. (עדכון 7.12: בפלט הבנייה `/courses/[id]` ו־`/reports/[courseId]` מסומנים היום `◐`. גם הם מקבלים nonce בכל בקשה, ובדיקת ה־CSP ב־e2e עוברת עליהם.)
- **שגיאה `54000`** מהמסד פירושה שהמשתמש הגיע לתקרה.
- **טבלה חדשה** צריכה `revoke all` והרשאות מפורשות, ושורה ברשימות של pgTAP 023. אחרת הבדיקה נכשלת.

## צעדים בלוחות הבקרה (המשתמש)
**Supabase** (פרויקט `ddadvuzyuouxtbmmuojr`):
1. **מפתחות JWT אסימטריים:** Project Settings ← JWT Keys ← ‏Migrate JWT secret, ואז Rotate keys כדי שהמפתח האסימטרי (ES256) יהיה הפעיל. `getClaims` יאמת אז מקומית, בלי פנייה לשרת ה־Auth. לא לבטל (Revoke) את המפתח הישן לפני שעבר זמן התפוגה של הטוקנים הקיימים (שעה).
2. **מגבלות סשן:** Authentication ← Sessions: ‏Time-box user sessions (למשל 30 יום), ‏Inactivity timeout (למשל 7 ימים). דורש תוכנית Pro.
3. **Redirect URLs:** ‏Authentication ← URL Configuration: רק `https://mysemester-iota.vercel.app/auth/callback`, וכתובות `localhost` לפיתוח. **בלי wildcard של Preview** (הוסר ב־11.12.2026): כל מי שיש לו חשבון Vercel יכול לפרוס פרויקט בשם שמתאים לתבנית, ולקבל אליו את קוד הכניסה של משתמש. בדיקת כניסה ב־Preview נעשית בהוספה זמנית של כתובת הענף המדויקת. לוודא ש־Site URL הוא `https://mysemester-iota.vercel.app`.
4. **הגדרות Auth שצריכות להישאר כך** (בדיקת אבטחה 11.12.2026): Confirm email פעיל; ספק Email כבוי (כניסה רק עם Google או דמו); Manual linking כבוי; Secure email change פעיל; Phone כבוי.

**Vercel:**
1. Settings ← Deployment Protection ← Vercel Authentication: פעיל, על Standard Protection (כל ה־Preview).
2. אופציונלי: להסיר את `NEXT_PUBLIC_SITE_URL` מסביבת Preview. הקוד כבר מעדיף שם את כתובת הענף. לוודא ש־"Automatically expose System Environment Variables" פעיל.

**GitHub** (Settings ← Advanced Security):
1. Dependabot alerts ו־Dependabot security updates.
2. Secret scanning ו־Push protection ברמת הריפו **לא זמינים כאן**: הריפו פרטי ובחשבון אישי, ו־GitHub מציע אותם בחינם רק לריפו ציבורי (לריפו פרטי זה מוצר בתשלום לארגונים). במקומם: בהגדרות החשבון (לא הריפו) ← Code security ← ‏Push protection for yourself, פעיל. זה חוסם push עם סוד בכל ריפו. סריקה של ההיסטוריה הקיימת אין, וזה סיכון מקובל: קובצי ה־`.env` לא נכנסו לריפו.

## אימות בייצור (אחרי המיזוג)
- `curl -sI https://mysemester-iota.vercel.app/login` מראה את הכותרות.
- אין שגיאות CSP בקונסול: בית, יומן, דוחות, דמו.
- כניסה עם Google ו־`/demo` עובדים.
- קריאת cron עם הסוד מחזירה 200, ובלי הסוד 401.
- שמירת endpoint זר נדחית, ב־REST ודרך האתר.
- advisors נקיים, חוץ מהסיכונים המקובלים.
