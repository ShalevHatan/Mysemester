# 0015: מודל איומים והקשחה

**סטטוס:** התקבל (שלב 12, 2.12.2026)

## הקשר
האתר חי ומחזיק נתונים של סטודנט אמיתי. חלק משערי ה־deploy שתועדו בשלב 1 נשארו פתוחים בפריסה הראשונה. השלב הזה עובר על כל משטח התקיפה, ולא רק על הרשימה הישנה.

## נכסים
| נכס | איפה | מה קורה אם דולף |
|---|---|---|
| קישורי iCal (Moodle, ידיעון) | `calendar_source_secrets`, מוצפן | גישת קריאה ללוח של הסטודנט עד שיחליף קישור |
| מפתח ההצפנה ומפתח השירות (admin) | משתני סביבה ב־Vercel | קריאה וכתיבה של כל הנתונים |
| נתוני הסטודנט (מטלות, מערכת שעות, הערות) | Postgres, מאחורי RLS | פגיעה בפרטיות |
| הסשן | עוגיות | התחזות לסטודנט |
| `CRON_SECRET` ומפתח VAPID הפרטי | Vercel ו־Vault | הפעלת סנכרון או שליחת Push בשם האתר |

## תוקפים
1. **מבקר אנונימי,** כולל חשבון הדגמה (סשן אנונימי אמיתי מול ה־API של Supabase).
2. **משתמש מחובר זדוני,** שפונה ישירות ל־PostgREST עם ה־JWT שלו ועוקף את ה־Server Actions.
3. **אתר זר** שהסטודנט פותח בזמן שהוא מחובר (CSRF, clickjacking), או תוכן שמוזרק לדף (XSS).
4. **צד שלישי ברשת** או תלות שנפרצה.

## החלטות
- **המסד הוא קו ההגנה, לא האפליקציה.** כל כלל שה־Server Action אוכף קיים גם כ־RLS, הרשאה, CHECK או טריגר. תוקף 2 מדלג על האפליקציה.
- **Push: רשימת היתר של מארחים.** ה־endpoint מגיע מהלקוח, והשרת שולח אליו POST. לכן רק `fcm.googleapis.com`, ‏`updates.push.services.mozilla.com`, ‏`*.push.apple.com` ו־`*.notify.windows.com`. שלוש שכבות: `isPushServiceUrl` ב־Server Action, ‏CHECK במסד, ובדיקה חוזרת ב־`deliverReminders` לפני השליחה. סשן אנונימי לא יכול להירשם (מדיניות ה־insert), ויש תקרה של 10 מכשירים.
  - בסקירה זה לא סווג כפגיעות (התשובה לא חוזרת לתוקף, והגוף מוצפן), אבל זו הקשחה זולה.
- **הרשאות מינימום.** ל־`authenticated` יש רק מה שהאפליקציה משתמשת בו. `profiles`, ‏`sync_runs`: קריאה בלבד. `courses`: קריאה ועדכון `moodle_url`. `calendar_source_secrets`: כלום. בדיקת pgTAP ‏(023) קוראת את ה־catalog ונכשלת על כל הרשאת כתיבה שלא ברשימה מפורשת, כולל טבלה חדשה ששכחה `revoke all`.
- **תקרות לכל משתמש** בטריגר אחד (`enforce_row_cap`): 10 מינויי Push, ‏10 מקורות, 500 דפי תרגול, 500 פריטים ידניים, 500 חסימות, 2,000 הערות, שיבוצים, חריגים ומצבי תזכורת. פריטים מסונכרנים לא נספרים.
- **CSP עם nonce לכל בקשה** (`src/proxy.ts`, ‏`src/lib/security/csp.ts`): סקריפטים רק עם ה־nonce, ‏`frame-ancestors 'none'`, ‏`connect-src 'self'` (אין לקוח Supabase בדפדפן), ‏`form-action` לאתר, ל־Supabase ול־Google בלבד.
  - **המחיר: אין shell סטטי.** ‏shell שנבנה מראש לא מכיר את ה־nonce, והדפדפן חוסם את הסקריפטים שלו (נבדק בבנייה לייצור). לכן ה־layout הראשי ממתין לבקשה (`connection()` עם `instant = false`), וכל דף נבנה לכל בקשה. הדפים ממילא אישיים ומאחורי כניסה.
  - **`style-src 'unsafe-inline'`:** צבעי הקורסים הם מאפייני `style`, וספריית ההודעות מוסיפה `<style>`. סגנון לא מריץ קוד.
- **כותרות קבועות** (`next.config.ts`): ‏HSTS, ‏`Referrer-Policy`, ‏`nosniff`, ‏`X-Frame-Options: DENY`, ‏`Permissions-Policy`. בלי `X-Powered-By`.
- **עוגיות הסשן:** `httpOnly` (אין לקוח Supabase בדפדפן, אז אף סקריפט לא צריך אותן), ‏`SameSite=Lax`, ו־`Secure` כשהאתר ב־https.
- **יציאה:** `/auth/signout` דוחה ב־403 בקשה עם `Origin` זר. ל־Server Actions יש בדיקה מקבילה מובנית ב־Next, ואין `allowedOrigins`.
- **פעולות רגישות שואלות את שרת ה־Auth:** מחיקת חשבון וחיבור מקור משתמשות ב־`requireLiveUser()`, כי `getClaims` לבדו מקבל טוקן של סשן שכבר יצא, עד שעה.
- **כשלי כניסה נרשמים** דרך `logEvent`, עם קוד השגיאה בלבד. בלי מייל ובלי הודעת הספק.
- **כתובת האתר:** `NEXT_PUBLIC_SITE_URL` מנורמל ל־origin. ב־Preview של Vercel הכתובת היא `NEXT_PUBLIC_VERCEL_BRANCH_URL`, כדי שסבב ה־OAuth לא ינחת בייצור.

## סיכונים שהתקבלו
- **`pg_net` בסכמת `public`** (advisor): ‏Supabase לא תומך בהעברה שלו. ל־`anon` ול־`authenticated` אין הרשאה על הפונקציות שלו.
- **7 פונקציות `SECURITY DEFINER` שהמשתמש מריץ** (advisor): בכוונה. כל אחת בודקת `auth.uid()`, עם `search_path` ריק.
- **חשבון ההדגמה:** סשן אנונימי מוגבל ל־50 שורות בכל טבלה (מיגרציה `20261217000000`), ונמחק אחרי 24 שעות. הגבלת הקצב של GoTrue לכניסה אנונימית היא לפי IP, אבל `/demo` קורא מהשרת, אז היא לא חלה לכל מבקר. אין CAPTCHA; זה הצעד הפתוח ([בדיקת האבטחה](../security/pre-launch-review.md), M-1).
- **התור של `pg_net`** מחזיק את כותרת ה־Bearer של ה־cron עד השליחה (ADR-0004).
- **HSTS בלי `preload`:** הדומיין הוא תת־דומיין של `vercel.app`.

## מה נשאר בלוחות הבקרה
מפתחות JWT אסימטריים ומגבלות סשן ב־Supabase, ‏wildcard של Preview ב־Redirect URLs, ‏Deployment Protection ב־Vercel, ‏Dependabot ו־Push protection ברמת החשבון ב־GitHub (secret scanning ברמת הריפו לא זמין לריפו פרטי בחשבון אישי). ההוראות ב־[שלב 12](../stages/12-security.md).
