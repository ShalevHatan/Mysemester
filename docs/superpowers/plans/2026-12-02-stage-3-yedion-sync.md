# שלב 3: סנכרון ידיעון והתאמת קורסים — תוכנית מימוש

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**מטרה:** הסטודנט מדביק פעם אחת את קישור היומן האישי מתחנת המידע. מאותו רגע השיעורים, המבחנים, החגים ותאריכי הסמסטר שלו מסונכרנים: אוטומטית כל 6 שעות, וגם ב״רענן עכשיו״. קורס מהידיעון מתחבר לקורס מ־Moodle לפי שם מנורמל. כשאין התאמה, הסטודנט מאשר אותה בעצמו או משאיר את הקורס נפרד.

**ארכיטקטורה:**
- אותה תשתית כמו ב־Moodle: קישור מוצפן, בדיקת SSRF, משיכה מוגבלת, נעילה ב־`claim_source_sync` ורישום ב־`sync_runs`.
- הפרסר מקבל תמיכה ב־`TZID=Asia/Jerusalem`.
- ממפה טהור, `src/ical/yedion.ts`, מחלק את האירועים לארבעה סוגים: שיעור, מבחן, חג וסימון סמסטר.
- פונקציית Postgres אחת, ‏`apply_yedion_sync`, כותבת הכול בטרנזקציה אחת.
- `runSourceSync` בוחר ממפה ופונקציית החלה לפי `kind`.

**טכנולוגיות:** כמו בשלבים 1–2. אין תלויות npm חדשות. ההמרה מאזור זמן נעשית עם `Intl.DateTimeFormat`, כי ה־CI רץ על Node 22 ואין בו `Temporal`.

**מסמך העיצוב:** [docs/superpowers/specs/2026-11-30-hasemester-design.md](../specs/2026-11-30-hasemester-design.md), סעיפים 5, 6, 8 (״ידיעון״) ו־9. האפיון: [docs/product-spec.md](../../product-spec.md), סעיפים 4 (״הידיעון״ ו״חיבור בין המקורות״) ו־11.

**עובדות שנבדקו (1.12.2026, הקובץ האמיתי של המשתמש):**
- **הקישור:** `https://info.braude.ac.il/yedion/fireflyweb.aspx?prgname=PublicHours&Google_InnerID=<ספרות>&Google_Token=<סוד>`. מתייחסים ל־`Google_InnerID` ול־`Google_Token` כאל סודות: הקישור כולו נשמר מוצפן, ואף אחד מהם לא נכתב ללוג, ל־fixture או למסמך.
- **הקובץ:** 215 אירועים, שורות עם LF בלבד, ו־332 שורות מקופלות אחרי הניקוי. כל הזמנים ב־`DTSTART;TZID=Asia/Jerusalem:YYYYMMDDTHHMMSS`. אין `VALUE=DATE`, אין `URL` ואין `CATEGORIES`. יש `REFRESH-INTERVAL;VALUE=DURATION:P6H`.
- **סוגי האירועים לפי `DESCRIPTION`:**
  - `חגי ישראל ומועדיו` הוא חג. 7 אירועים, 08:00–18:00, למשל `ערב חנוכה` ו־`חנוכה`.
  - `מועדי פתיחה וסיום סמסטרים במהלך השנה` הוא סימון סמסטר. יש 6 ימים של `שבוע תחילת סמסטר א` (1.11–6.11.2026) ויום אחד של `סיום סמסטר א` (1.2.2027).
  - `סוג מפגש: הרצאה …` ו־`סוג מפגש: תרגיל …` הם שיעורים. ‏`LOCATION` מכיל את החדר, למשל `702 L L בראודה`.
  - SUMMARY שמתחיל ב־`מבחן מועד` הוא מבחן. ‏`DESCRIPTION` כולל `רשום למבחן` או `לא רשום למבחן`. ‏`LOCATION` יכול להיות `טרם נקבע`.
- **SUMMARY של שיעור:** ‏`<קורס> <תואר> <שם מרצה>`. התארים שנמצאו: `גב'`, ‏`מר`, ‏`ד"ר`, ‏`פרופ'`, ‏`פרופ'ח`. שיעור מבוטל מסתיים ב־` ** השיעור מבוטל **`, וה־DESCRIPTION שלו מכיל `השיעור בוטל {{LessonCancelled}}`. יש גם `{{DifferentClassroom}}`.
- **SUMMARY של מבחן:** ‏`מבחן מועד <n> <סוג> - <תת־סוג> [<תואר> <מרצה>] <קורס>`.
  - `<סוג>` הוא `הרצאה` או `בחינות אמצע`.
  - `<תת־סוג>` הוא `בחינה רגילה` או `בחינה במעבדה`.
  - במבחני אמצע מופיע לפעמים שם המרצה לפני שם הקורס.
- **שמות קורסים:**
  - 4 קורסים זהים בשם ל־Moodle: ‏`טורים, התמרות ומשוואות דיפרנציאליות`, ‏`מבוא לבינה מלאכותית`, ‏`כריית נתונים ומערכות לומדות` ו־`טכנולוגיות אינטרנט מתקדמות (WEB)`.
  - `פיזיקה להנדסת תכנה ל'` בידיעון מול `פיזיקה להנדסת תכנה` ב־Moodle.
  - שני קורסים קיימים רק בידיעון: `אוטומטים וחישוביות` ו־`מבוא לפיזיקה אקדמית להנדסת תכנה`.
  - לכל קורס יש שני מרצים, אחד להרצאה ואחד לתרגול.
- **Fixture:** ‏`fixtures/yedion/2026-12-01.ics`. שמות המרצים הוחלפו בשמות בדויים וה־UID־ים נוצרו מחדש. הזמנים, החדרים ושמות הקורסים נשמרו כמו במקור. הקובץ המקורי נשאר רק ב־`private/`, שנמצאת ב־`.gitignore`.

## אילוצים גלובליים

- כל האילוצים של שלבים 1–2 בתוקף:
  - RTL ועברית, נגישות ותנועה
  - RLS עם `(select auth.uid())` ומפתחות זרים מורכבים `(user_id, id)`
  - פונקציות security definer עם `search_path = ''`
  - `logEvent` בלבד
  - המפתח הסודי של Supabase רק ב־`src/sync/**` וב־`src/app/api/cron/**`
  - קומיטים עם `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  - ADR לכל החלטה
- **לעולם לא כותבים ללוג, ל־fixture, למסמך או לממשק** את קישור הידיעון, את `Google_Token` או את `Google_InnerID`.
- **המיגרציות של שלב 2 כבר מוזגו ל־main.** לכן שלב 3 מוסיף מיגרציות חדשות (`20261203…`) ולא עורך את הקיימות.
- **הסנכרון לא נוגע בנתוני הסטודנט:**
  - מטלות: סטטוס, משקל, הערכת זמן, יעד השלמה והערות.
  - קורסים: `moodle_url` וצבע שהסטודנט שינה.
- **שיעור עתידי שנעלם מהייצוא נמחק**, כי הוא לא נתון של הסטודנט (עיצוב, סעיף 8.5). **מבחן עתידי שנעלם** מקבל `missing_since` ואינו נמחק.
- **אין המצאות:** כל כלל פענוח נשען על דפוס שמופיע ב־fixture. ערך לא מוכר מדלג ונספר כ־`skipped`, ולא נוצר ממנו ניחוש.
- **מרווח הסנכרון:** ‏Moodle פעם ב־3 שעות, ידיעון פעם ב־6 שעות.

## מוקדי בדיקה

1. **הקישור משרת ענן לא מחזיר `text/calendar`**, למשל `application/octet-stream` עם קובץ מצורף. מצופה שרשימת סוגי התוכן המותרים לידיעון תיקבע לפי הניסוי במשימה 1, ושגוף שאינו לוח שנה ייכשל ב־`parse`. נבדק במשימות 1 ו־4.
2. **מעבר שעון:** שיעור ב־08:00 בשבוע שבו מתחיל או נגמר שעון הקיץ נשמר עם ההפרש הנכון מ־UTC. כשהשעה ״לא קיימת״, מזיזים קדימה. כשהשעה ״כפולה״, לוקחים את ההופעה הראשונה. נבדק במשימה 2.
3. **הסדר בין המקורות:** כשהידיעון מתחבר לפני Moodle, וגם כשהוא מתחבר אחריו, מתקבל אותו קורס אחד לכל שם זהה. נבדק במשימה 6.
4. **מבחן שאיבד את המיקום שלו או שהשעה שלו זזה:** השורה מתעדכנת ולא נוצרת כפילות. נבדק במשימה 6.
5. **איחוד קורסים אחרי שכבר נוספו נתונים אישיים:** הסטטוס של מטלה שהועברה נשמר, והקורס הישן נמחק. משתמש אחר לא יכול לאחד קורסים שאינם שלו. נבדק במשימה 5.

---

### Task 1: ניסוי — האם קישור הידיעון נמשך משרת ענן

**קבצים:**
- ליצור, בענף `spike/yedion-cloud-reachability` בלבד: ‏`.github/workflows/spike-yedion-reachability.yml`. הוא בנוי כמו `spike-moodle-reachability` מהקומיט `b95300f`, עם secret בשם `YEDION_ICAL_URL`. בנוסף הוא מדפיס את `content-disposition`, ‏`grep -c BEGIN:VEVENT` ואת שורת `PRODID`. **לא** מדפיסים את הקישור או את הגוף.
- לשנות: `docs/stages/03-yedion-sync.md` (חדש), בסעיף ״עובדות שנבדקו״.

- [ ] **צעד 1:** הבקר (ולא הסוכן) מבקש מהמשתמש לשמור את הקישור כ־repository secret בשם `YEDION_ICAL_URL`, ולאשר דחיפה של ענף הניסוי.
- [ ] **צעד 2:** דוחפים את הענף ורושמים את התוצאה:
  - קוד HTTP
  - `content_type`
  - מספר הבתים
  - מספר האירועים
  - האם הייתה הפניה

  אחר כך מוחקים את הענף מ־GitHub.
- [ ] **צעד 3:** כותבים את התוצאה ב־`docs/stages/03-yedion-sync.md`. אם המשיכה נכשלה (חסימה גאוגרפית או הפניה לכניסה), עוצרים ומדווחים לבקר. זה חוסם את כל השלב.
- [ ] **צעד 4:** קומיט: `docs(stage-3): record Yedion cloud reachability`.

### Task 2: פרסר — אזור זמן ו־LOCATION

**קבצים:**
- ליצור: `src/ical/zoned-time.ts` עם טסט.
- לשנות: `src/ical/parse.ts` ו־`parse.test.ts`.

**ממשקים:**
- `zonedLocalToUtc(local: { y: number; mo: number; d: number; h: number; mi: number; s: number }, timeZone: 'Asia/Jerusalem'): Date`
- ל־`IcalEvent` נוסף `location: string` (מחרוזת ריקה כשאין).
- `parseDate` מקבל `TZID=Asia/Jerusalem` עם ערך מקומי בלי `Z`. כל TZID אחר עדיין זורק `UnsupportedDateError`. גם `VALUE=DATE` עדיין זורק.

- [ ] **צעד 1: טסטים.**
  - `DTSTART;TZID=Asia/Jerusalem:20261204T080000` → `'2026-12-04T06:00:00.000Z'` (חורף, ‎+02).
  - `20270601T080000` → `'2027-06-01T05:00:00.000Z'` (קיץ, ‎+03).
  - שעה לא קיימת ביום תחילת שעון הקיץ 2027 (26.3.2027, ‏02:30) → `'2027-03-26T00:30:00.000Z'` (מזיזים קדימה).
  - שעה כפולה ביום סוף שעון הקיץ 2027 (31.10.2027, ‏01:30) → `'2027-10-30T22:30:00.000Z'` (ההופעה הראשונה, ‎+03).
  - `DTSTART;TZID=Europe/London:…` עדיין זורק `UnsupportedDateError`.
  - `LOCATION:702 L L בראודה` → `location: '702 L L בראודה'`.
  - fixture הידיעון: `parseICalDetailed` מחזיר 215 אירועים ו־`dropped: 0`.
- [ ] **צעד 2:** מריצים `npm test` ומצפים לכישלון.
- [ ] **צעד 3:** מממשים. ההיסט מחושב עם `Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', … })`:
  1. מנחשים UTC.
  2. מחשבים את ההיסט באותו רגע.
  3. מתקנים פעם אחת.

  כשהתוצאה לא חוזרת לשעה המקומית שביקשנו, זו שעה ״לא קיימת״ ומזיזים קדימה.
- [ ] **צעד 4:** מריצים `npm test`. הכול עובר, כולל טסטי Moodle.
- [ ] **צעד 5:** קומיט: `feat(ical): Asia/Jerusalem TZID and LOCATION`.

### Task 3: ממפה הידיעון ונרמול שמות קורסים

**קבצים:**
- ליצור:
  - `src/ical/yedion.ts` עם טסט
  - `src/domain/course-name.ts` עם טסט

**ממשקים:**
- `normalizeCourseName(name: string): string`:
  1. `trim`.
  2. מאחדים כל רצף רווחים לרווח אחד.
  3. מאחדים גרשיים: `׳` ו־`’` הופכים ל־`'`, ו־`״`, ‏`“` ו־`”` הופכים ל־`"`.
  4. מסירים סימני כיווניות: U+200E, ‏U+200F ו־U+202A–U+202E.
  5. אותיות לטיניות הופכות לקטנות.

  **לא** מסירים סיומות כמו `ל'`, כי המשמעות שלהן לא ידועה. במקרה כזה מטפל מסך ״אשר התאמה״.
- `splitLecturer(text: string): { course: string; lecturer: string | null }`: מפצלת לפי ההופעה **האחרונה** של ` (גב'|מר|ד"ר|פרופ'ח|פרופ') `. כשאין תואר: `{ course: text, lecturer: null }`.
- `mapYedionCalendar(text: string): YedionPayload`, כאשר:
  ```ts
  type YedionPayload = {
    sessions: { sourceUid: string; course: CourseRef; startsAt: string; endsAt: string; sessionType: 'lecture' | 'tutorial' | 'unknown'; lecturer: string | null; room: string | null; cancelled: boolean }[]
    exams: { sourceUid: string; course: CourseRef; kind: 'midterm' | 'moed_a' | 'moed_b' | 'other'; moed: number | null; startsAt: string; endsAt: string; location: string | null; registered: boolean | null }[]
    markers: { sourceUid: string; kind: 'holiday' | 'term_start' | 'term_end'; title: string; startsAt: string; endsAt: string }[]
    terms: { label: string; startsOn: string /* YYYY-MM-DD, local */; endsOn: string }[]
    skipped: number
  }
  type CourseRef = { name: string; nameKey: string /* normalizeCourseName(name) */ }
  ```

**כללי מיפוי:**

| מה | הכלל |
|---|---|
| חג | ‏`DESCRIPTION === 'חגי ישראל ומועדיו'` נותן `kind: 'holiday'`, עם `title` מתוך SUMMARY. |
| סימון סמסטר | ‏`DESCRIPTION === 'מועדי פתיחה וסיום סמסטרים במהלך השנה'`. SUMMARY ‏`^שבוע תחילת (.+)$` נותן `term_start`, ו־`^סיום (.+)$` נותן `term_end`. הקבוצה הראשונה היא ה־label, למשל `סמסטר א`. SUMMARY אחר מדלג. |
| סמסטר | נוצר רק כשיש לאותו label גם `term_start` וגם `term_end`. ‏`startsOn` הוא התאריך המקומי המוקדם ביותר של `term_start`, ו־`endsOn` הוא התאריך המקומי של `term_end`. |
| מבחן | SUMMARY ‏`^מבחן מועד (\d+) (הרצאה\|בחינות אמצע) - (בחינה [^ ]+) (.+)$`. ‏`בחינות אמצע` נותן `midterm`. אחרת מועד 1 נותן `moed_a`, מועד 2 נותן `moed_b`, וכל השאר `other`. מספר המועד נשמר ב־`moed`. ‏`LOCATION` ריק או `טרם נקבע` נשמר כ־`null`. ב־DESCRIPTION, ‏`לא רשום למבחן` נותן `false`, ‏`רשום למבחן` נותן `true`, ואחרת `null`. |
| שם הקורס של מבחן | השארית (קבוצה 4) מותאמת לשמות הקורסים שחולצו מהשיעורים **באותו קובץ**. אם היא מסתיימת באחד מהם, לוקחים את ההתאמה הארוכה ביותר. אחרת מפעילים `splitLecturer` ולוקחים את הקורס. אם גם אז אין תואר, השארית כולה היא שם הקורס. |
| שיעור | ‏DESCRIPTION מתחיל ב־`סוג מפגש: `. ‏`הרצאה` נותן `lecture`, ‏`תרגיל` נותן `tutorial`, וכל השאר `unknown`. מסירים מה־SUMMARY את הסיומת ` ** השיעור מבוטל **` ואז מפעילים `splitLecturer`. השיעור מבוטל כשהייתה הסיומת, או כש־DESCRIPTION מכיל `השיעור בוטל` או `{{LessonCancelled}}`. ‏`room` נלקח מ־LOCATION, וריק נשמר כ־`null`. |
| כל השאר | מדלג ונספר כ־`skipped`, יחד עם ה־`dropped` של הפרסר. |
| ניקוי | בכל טקסט שנשמר מסירים תבניות `\{\{[^}]*\}\}` ועושים `trim`. |

- [ ] **צעד 1: טסטים ל־`normalizeCourseName` ול־`splitLecturer`.**
  - `"פיזיקה להנדסת תכנה ל' ד\"ר פרץ יוסי"` → `{ course: "פיזיקה להנדסת תכנה ל'", lecturer: 'ד"ר פרץ יוסי' }`.
  - `"מבוא לבינה מלאכותית פרופ'ח אברהם טל נועה"` → `lecturer: "פרופ'ח אברהם טל נועה"`.
  - `'טכנולוגיות אינטרנט מתקדמות (WEB) גב\' גבאי הילה'` → `course: 'טכנולוגיות אינטרנט מתקדמות (WEB)'`.
  - בלי תואר: `'סמינר'` → `{ course: 'סמינר', lecturer: null }`.
  - `normalizeCourseName('  מבוא  לבינה ‏מלאכותית ')` → `'מבוא לבינה מלאכותית'`.
  - `normalizeCourseName('(Web)')` שווה ל־`normalizeCourseName('(WEB)')`.
- [ ] **צעד 2: טסטים ל־`mapYedionCalendar` מול ה־fixture.**
  - 195 שיעורים (104 הרצאות ו־91 תרגולים), 6 מבחנים ו־14 סימונים (7 חגים ו־7 סימוני סמסטר). `skipped: 0`. בסך הכול 195 + 6 + 14 = 215.
  - **סמסטר:** `terms` שווה ל־`[{ label: 'סמסטר א', startsOn: '2026-11-01', endsOn: '2027-02-01' }]`.
  - **מבחן אמצע עם מרצה:** המבחן ב־18.12.2026 נותן `{ kind: 'midterm', moed: 1, course.name: 'כריית נתונים ומערכות לומדות', location: '218 M-M בראודה', registered: true, startsAt: '2026-12-18T07:00:00.000Z' }`.
  - **מועד ב׳ של מבחן אמצע:** המבחן ב־30.12.2026 נותן `{ kind: 'midterm', moed: 2, location: null, registered: false }`.
  - **מבחן במעבדה:** המבחן ב־23.2.2027 נותן `course.name: "פיזיקה להנדסת תכנה ל'"`.
  - **שיעור מבוטל:** השיעור ב־1.11.2026 ב־10:30 נותן `{ cancelled: true, sessionType: 'tutorial', course.name: 'טכנולוגיות אינטרנט מתקדמות (WEB)', lecturer: "גב' גבאי הילה" }`.
  - **ניקוי:** אין `{{` באף שדה של הפלט.
  - **קורסים:** הקבוצה של `course.nameKey` בכל הפלט מונה בדיוק 7 קורסים.
  - **אירוע לא מוכר:** אירוע שה־DESCRIPTION שלו `משהו אחר` נספר כ־`skipped: 1` ולא קורס.
- [ ] **צעד 3:** מריצים `npm test` ומצפים לכישלון. אחר כך מממשים ומריצים שוב, ומצפים להצלחה.
- [ ] **צעד 4:** קומיט: `feat(ical): Yedion mapper, lecturer split and course-name normalization`.

### Task 4: קישור הידיעון, סוגי תוכן והודעות לפי סוג מקור

**קבצים:**
- לשנות:
  - `src/sync/source-url.ts` עם טסט
  - `src/sync/fetch-ical.ts` עם טסט
  - `src/lib/sync/error-messages.ts` עם טסט
- **`MOODLE_HOSTS` נשאר.** מוסיפים `YEDION_HOSTS = ['info.braude.ac.il'] as const`.

**ממשקים:**
- `type SourceKind = 'moodle' | 'yedion'`
- `validateYedionUrl(raw: string): SourceUrlResult` (אותו טיפוס תוצאה כמו `MoodleUrlResult`, אחרי שינוי שם):
  - נתיב `/yedion/fireflyweb.aspx`
  - `prgname` חייב להיות בדיוק `PublicHours`. אחרת `path_not_allowed`.
  - `Google_InnerID` חייב להתאים ל־`^\d+$`.
  - `Google_Token` לא ריק.
  - שם פרמטר שמופיע פעמיים נדחה כ־`invalid`.
  - הקישור הקנוני נבנה מחדש עם שלושת הפרמטרים בלבד, בסדר `prgname`, ‏`Google_InnerID`, ‏`Google_Token`.
- `validateSourceUrl(kind: SourceKind, raw: string): SourceUrlResult`
- `fetchIcal(url, { …, allowedMediaTypes?: readonly string[] })`. ברירת המחדל: `['text/calendar']`. הרשימה של הידיעון היא `YEDION_MEDIA_TYPES`, שנקבעת לפי הניסוי במשימה 1. אם הניסוי החזיר `text/calendar`, הרשימה היא `['text/calendar']` בלבד.
- `sourceErrorMessage(code: string, kind: SourceKind = 'moodle'): string`. כל הודעה שמזכירה ״המודל״ מקבלת גרסת ידיעון:
  - `הקישור לידיעון כבר לא עובד. העתק שוב את קישור היומן מתחנת המידע והדבק אותו כאן.`
  - `זה לא קישור היומן האישי מתחנת המידע. העתק את הקישור לסנכרון היומן מתחנת המידע.`
  - `תחנת המידע לא זמינה כרגע. ננסה שוב אוטומטית.`
  - `תחנת המידע עמוסה כרגע. ננסה שוב אוטומטית.`

- [ ] **צעד 1: טסטים לקישור.**
  - **מתקבל:** `https://info.braude.ac.il/yedion/fireflyweb.aspx?prgname=PublicHours&Google_InnerID=123&Google_Token=abc`.
  - **נדחים:** `http:` → `not_https`; ‏`https://info.braude.ac.il@evil.com/...` → `invalid`; פורט `:8443` → `invalid`; ‏`prgname=Other` → `path_not_allowed`; ‏`Google_InnerID=12a` → `missing_params`; ‏`Google_Token` ריק → `missing_params`; ‏`Google_Token` פעמיים → `invalid`; מארח אחר → `host_not_allowed`.
  - **ניקוי:** פרמטר נוסף `&x=1` ופרגמנט `#f` נעלמים מהקישור הקנוני.
  - **אין ערבוב:** קישור Moodle תקין דרך `validateSourceUrl('yedion', …)` → `host_not_allowed`. גם ההפך נכון.
- [ ] **צעד 2: טסטים ל־`fetchIcal`.** עם `allowedMediaTypes: ['application/octet-stream']` התשובה מתקבלת. בלי האפשרות, אותה תשובה נכשלת ב־`bad_content_type`.
- [ ] **צעד 3: טסטים להודעות.**
  - `sourceErrorMessage('auth_or_moved', 'yedion')` מחזירה את הודעת הידיעון.
  - אף הודעת ידיעון לא מכילה ״מודל״.
  - הודעות Moodle לא השתנו.
- [ ] **צעד 4:** מממשים ומריצים `npm test`.
- [ ] **צעד 5:** קומיט: `feat(sync): Yedion URL allowlist, per-kind media types and messages`.

### Task 5: סכמה, RLS, איחוד קורסים ואישור התאמה

**קבצים:**
- ליצור:
  - `supabase/migrations/20261203000000_yedion_schema.sql`
  - `supabase/migrations/20261203000100_course_match.sql`
  - `supabase/tests/database/008_yedion_tables_rls.test.sql`
  - `supabase/tests/database/009_merge_courses.test.sql`
- לעדכן: `src/lib/supabase/database.types.ts`, דרך `npm run db:types`.

**הסכמה (כל טבלה עם `user_id`, ‏`unique (user_id, id)`, מפתח זר מורכב ל־`courses (user_id, id)`, ‏`created_at`/`updated_at` וטריגר `set_updated_at`):**

| טבלה | עמודות |
|---|---|
| `terms` | ‏`label text not null`, ‏`starts_on date not null`, ‏`ends_on date not null`, ‏`check (ends_on >= starts_on)`, ‏`unique (user_id, label, starts_on)` |
| `courses` | + `term_id uuid null`, עם מפתח זר מורכב ל־`terms` ו־`on delete set null (term_id)` |
| `course_aliases` | ‏`course_id`, ‏`source text check (source in ('moodle','yedion'))`, ‏`raw_name text`, ‏`name_key text`, ‏`confirmed boolean not null default true`, ‏`unique (user_id, source, name_key)` |
| `class_sessions` | ‏`source_id uuid`, ‏`source_uid text`, ‏`course_id`, ‏`starts_at`, ‏`ends_at`, ‏`session_type text check (... in ('lecture','tutorial','unknown'))`, ‏`lecturer text`, ‏`room text`, ‏`cancelled boolean`, ‏`unique (user_id, source_uid)` |
| `exams` | ‏`source text check (source in ('yedion','manual'))`, ‏`source_uid text`, ‏`course_id`, ‏`kind text check (... in ('midterm','moed_a','moed_b','other'))`, ‏`moed int`, ‏`starts_at`, ‏`ends_at`, ‏`location text`, ‏`registered boolean`, ‏`missing_since timestamptz`, ‏`client_request_id uuid`, ‏`unique (user_id, source, source_uid)` |
| `calendar_markers` | ‏`source_uid`, ‏`kind text check (... in ('holiday','term_start','term_end'))`, ‏`title`, ‏`starts_at`, ‏`ends_at`, ‏`unique (user_id, source_uid)` |

**הרשאות:**
- למשתמש המחובר יש רק `select` על השורות שלו בכל הטבלאות החדשות.
- אין לו `insert`, ‏`update`, ‏`delete`, ‏`truncate`, ‏`references` או `trigger`.
- לתפקיד `anon` אין שום הרשאה.

**שינויים בטבלאות קיימות:**
- `calendar_sources`: מוסיפים check ‏`(kind = 'moodle' and url_host = 'moodle27.braude.ac.il') or (kind = 'yedion' and url_host = 'info.braude.ac.il')`.
- `claim_source_sync`: התקרה לכל מארח סופרת מקורות **מאותו `kind` שיש לתבוע**, במקום `kind = 'moodle'` הקבוע. משנים עם `create or replace` במיגרציה החדשה. הנימוק: שורת זבל תופסת מקום רק כשהמערכת עצמה תובעת אותה, כי למשתמש אין `update` על `locked_until`.

**פונקציות (security definer, ‏`search_path = ''`, ‏`execute` רק ל־`authenticated`):**
- **`merge_courses(p_from uuid, p_into uuid)`:**
  - בודקת ששני הקורסים שייכים ל־`(select auth.uid())` ושהם שונים. אחרת: `raise exception … using errcode = '42501'`.
  - בטרנזקציה אחת היא מעבירה ל־`p_into` את `assignments`, ‏`exams`, ‏`class_sessions` ו־`course_aliases` (ומסמנת את הכינויים `confirmed = true`).
  - אם ל־`p_into` אין `code` ול־`p_from` יש, היא מעבירה את `code` ואת `raw_code`.
  - אם ל־`p_into` אין `moodle_url`, היא מעבירה גם אותו.
  - בסוף היא מוחקת את `p_from`.
  - **הערה ב־ADR:** כל טבלה עתידית שתלויה בקורס (דפי תרגול, הקצאות, הערות, פעילות) חייבת להיכנס לכאן.
- **`confirm_course_separate(p_course_id uuid)`:** מסמנת `confirmed = true` בכל הכינויים של הקורס. גם היא בודקת בעלות.

**צעדים:**
- [ ] **צעד 1: pgTAP.**
  - לכל טבלה חדשה: RLS עם שני משתמשים (A לא רואה את השורות של B). ‏A לא יכול להוסיף, לעדכן או למחוק, וזה מחזיר `42501` או 0 שורות. ‏`table_privs_are` ל־`anon`.
  - שומר ה־RLS ב־`001` עובר בלי שינוי.
  - ה־check של `calendar_sources` דוחה `('yedion', 'moodle27.braude.ac.il')`.
  - התקרה של `claim_source_sync` לידיעון: התביעה השלישית במקביל על `info.braude.ac.il` מחזירה `host_busy`. שתי תביעות של Moodle לא חוסמות ידיעון.
  - `merge_courses`:
    - מעבירה מטלה ושומרת את `status = 'done'`.
    - מעבירה מבחן ושיעור.
    - מעבירה `code` כשחסר.
    - מוחקת את קורס המקור.
    - A שמנסה לאחד קורס של B מקבל `42501`.
    - `p_from = p_into` מחזירה `42501`.
  - `confirm_course_separate` מסמנת `confirmed`, ו־A לא יכול להפעיל אותה על קורס של B.
- [ ] **צעד 2:** מריצים `npm run test:db` ומצפים לכישלון. אחר כך כותבים את המיגרציות ומריצים `npx supabase db reset && npm run test:db`. הכול עובר.
- [ ] **צעד 3:** מריצים `npm run db:types && npm run typecheck`.
- [ ] **צעד 4:** קומיט: `feat(db): Yedion tables, course aliases, merge and confirm RPCs`.

### Task 6: ‏`apply_yedion_sync`, כינויים ב־Moodle וסנכרון לפי סוג

**קבצים:**
- ליצור:
  - `supabase/migrations/20261203000200_apply_yedion_sync.sql`
  - `supabase/tests/database/010_apply_yedion_sync.test.sql`
  - `tests/integration/yedion-sync.test.ts`
- לשנות:
  - `src/sync/run-source-sync.ts` ו־`src/sync/due-sources.ts`
  - `tests/integration/cron-sync.test.ts` ו־`tests/integration/helpers/sources.ts`
  - `apply_moodle_sync`, עם `create or replace` במיגרציה החדשה

**ממשקים:**
- `apply_yedion_sync(p_source_id uuid, p_payload jsonb, p_skipped int) returns jsonb`:
  - Security invoker, ו־`execute` רק ל־`service_role`, כמו `apply_moodle_sync`.
  - **מחזירה:** ‏`{ seen, sessions, exams, markers, terms, coursesCreated, coursesMatched, examsMissingFlagged, sessionsDeleted, skipped }`.
- `apply_moodle_sync`: כל פריט כולל עכשיו גם `course.nameKey`. כשלא נמצא קורס לפי `code`:
  1. מחפשים קורס בלי `code` שיש לו כינוי `yedion` עם אותו `name_key`.
  2. אם נמצא, הקורס מאמץ את `code` ואת `raw_code`.
  3. בכל מקרה נרשם כינוי `moodle` (‏`confirmed = true`).
- `runSourceSync`: בוחר לפי `kind` את הבדיקה (`validateSourceUrl`), את סוגי התוכן, את הממפה ואת ה־RPC. החתימה לא משתנה. ‏`COUNT_KEYS` נקבעים לפי `kind`.
- `selectDueSources(db, now)`: מחזירה מקורות `moodle` שהניסיון האחרון שלהם היה לפני יותר מ־3 שעות, וגם מקורות `yedion` שהניסיון האחרון שלהם היה לפני יותר מ־6 שעות. הכול ברשימה אחת: הוותיק ביותר ראשון, ולכל היותר `CRON_BATCH`.

**מה `apply_yedion_sync` עושה, בטרנזקציה אחת:**

1. **מוצאת קורס לכל `nameKey`:**
   1. כינוי `yedion` קיים.
   2. אחרת, כינוי `moodle` עם אותו `name_key`. במקרה הזה נרשם כינוי `yedion` עם `confirmed = true`, ו־`coursesMatched` עולה ב־1.
   3. אחרת נוצר קורס חדש: `code null`, ‏`name`, וצבע לפי `courseColor('y:' + nameKey)`, כאשר הצבע מחושב ב־TS ונשלח ב־payload. נרשם כינוי `yedion` עם `confirmed = false`, ו־`coursesCreated` עולה ב־1.
2. **סמסטרים:** upsert לפי `(user_id, label, starts_on)`, ומעדכנים את `ends_on`.
3. **שיעורים:** upsert לפי `source_uid`. שיעור **עתידי** של אותו מקור שלא הופיע נמחק, ונספר ב־`sessionsDeleted`.
4. **מבחנים:** upsert לפי `('yedion', source_uid)`. כשמבחן מופיע שוב, `missing_since` מתאפס. מבחן **עתידי** שלא הופיע מקבל `missing_since = now()` (אם עוד אין לו), ונספר ב־`examsMissingFlagged`.
5. **סימונים:** מוחקים את כל הסימונים של המשתמש שמקורם בידיעון ומכניסים מחדש.
6. **שיוך קורס לסמסטר:** לכל קורס של המשתמש, `term_id` הוא הסמסטר שבטווח התאריכים שלו נמצאים רוב השיעורים, המבחנים והמטלות של הקורס, לפי התאריך המקומי. קורס בלי אף מועד בטווח של סמסטר נשאר עם `term_id null`.
7. **קישור למקור:** `class_sessions.source_id` הוא `p_source_id`. המחיקה בשלב 3 מוגבלת למקור הזה.

**צעדים:**
- [ ] **צעד 1: pgTAP ב־`010`.** קורא ל־`apply_yedion_sync` עם payload קטן ובודק:
  - קורס עם אותו `nameKey` כמו כינוי Moodle קיים מתחבר אליו ולא נוצר כפול.
  - קורס חדש נוצר עם כינוי `confirmed = false`.
  - הרצה שנייה זהה לא משנה מספרי שורות. כל הערכים בה הם 0 חוץ מ־`seen`.
  - שינוי שעה ומיקום של מבחן מעדכן את אותה שורה.
  - מבחן עתידי שנעלם מקבל `missing_since`. מבחן שעבר ונעלם לא מסומן.
  - שיעור עתידי שנעלם נמחק. שיעור שעבר ונעלם נשאר.
  - `term_id` משויך לפי הרוב.
  - `apply_moodle_sync` אחרי הידיעון: קורס ידיעון בלי `code` מאמץ את הקוד, ולא נוצר קורס כפול. זה מוקד הבדיקה 3.
- [ ] **צעד 2: אינטגרציה ב־`yedion-sync.test.ts`.** משתמשים ב־`fetchImpl` שמחזיר את ה־fixture, עם סוג התוכן מ־`YEDION_MEDIA_TYPES`, ובודקים:
  - חיבור אמיתי דרך לקוח המשתמש → `put_source_secret` → ‏`runSourceSync` מחזיר `success`, עם `sessions: 195`, ‏`exams: 6`, ‏`terms: 1`.
  - אחרי סנכרון Moodle מה־fixture של Moodle וסנכרון ידיעון, יש בדיוק 8 קורסים: 4 מותאמים לפי שם, `פיזיקה להנדסת תכנה` ו־`פיזיקה להנדסת תכנה ל'` נפרדים (הקורס של הידיעון עם `confirmed = false`), ושני קורסים של ידיעון בלבד. אם ה־fixture של Moodle מכיל קורסים אחרים מהנתונים האמיתיים, המספרים בטסט מחושבים מה־fixtures עצמם ולא מקודדים.
  - גוף שאינו לוח שנה מחזיר `parse`, ואין שום כתיבה.
- [ ] **צעד 3: `cron-sync.test.ts`.** מקור ידיעון שהניסיון האחרון שלו היה לפני 4 שעות **לא** נבחר. מקור כזה מלפני 7 שעות נבחר.
- [ ] **צעד 4:** מממשים ומריצים `npm run test:db && npm run test:integration`.
- [ ] **צעד 5:** קומיט: `feat(sync): transactional Yedion apply, cross-source course matching, per-kind cadence`.

### Task 7: ממשק — חיבור הידיעון, אישור התאמה ומבחנים קרובים

**קבצים:**
- לשנות:
  - `src/app/(app)/settings/sources/actions.ts` ו־`page.tsx`
  - `src/components/sources/*`: הכרטיס והטופס מקבלים `kind`
  - `src/app/(app)/page.tsx`
- ליצור:
  - `src/components/sources/CourseMatchList.tsx`
  - `src/components/home/UpcomingExams.tsx` עם טסט
  - `e2e/yedion.spec.ts`
  - seed לבדיקות: הרחבה של `tests/integration/helpers/sources.ts`, ושל ה־seed של ה־E2E אם קיים, כך שיכיל מקור ידיעון שסונכרן מה־fixture

**ממשקים:**
- `connectSource(kind: SourceKind)` מחזירה action לטופס, במקום `connectMoodleSource`. השם הישן נשאר כ־wrapper או מוחלף בכל השימושים.
- `refreshSources()` מרעננת את כל המקורות הפעילים, מכל הסוגים.
- `mergeCourse(fromId: string, intoId: string)` ו־`keepCourseSeparate(courseId: string)`: ‏Server Actions עם `requireUser`, בדיקת UUID, קריאה ל־RPC ו־revalidate.

**מסך מקורות:**
- **כרטיס ״ידיעון (תחנת המידע)״** מתחת לכרטיס Moodle, באותו מבנה: מצב, ״עודכן לאחרונה״, רענון וניתוק עם אישור.
  - **הוראות במצב ריק:** ״בתחנת המידע, העתק את הקישור לסנכרון היומן האישי (הקישור שמוסיפים ליומן Google) והדבק אותו כאן.״
  - **אחרי סנכרון:** ״X שיעורים, Y מבחנים״, מתוך `counts` של הריצה המוצלחת האחרונה.
- **רשימה ״קורסים לאישור התאמה״:** מופיעה רק כשיש כינוי `confirmed = false`. כל שורה מכילה:
  - שם הקורס מהידיעון.
  - `<select>` עם תווית נגישה ״זה אותו קורס כמו…״, ובו הקורסים שיש להם `code`.
  - כפתור ״חבר״.
  - כפתור ״קורס נפרד״.

  אחרי פעולה, המיקוד עובר לכותרת הרשימה, ו־`role="status"` מכריז ״הקורסים חוברו״ או ״הקורס נשמר כנפרד״.

**מסך הבית:**
- נוסף אזור ״מבחנים קרובים״: מבחנים מהיום ועד 60 יום קדימה, לפי סדר, בלי מבחנים עם `missing_since`. כל שורה מכילה:
  - שם הקורס.
  - סוג המבחן: ״בוחן אמצע״, ״מועד א׳״, ״מועד ב׳״ או ״מבחן״. מבחן אמצע עם `moed = 2` מוצג ״בוחן אמצע — מועד ב׳״.
  - מועד מלא, דרך `formatDue`.
  - מיקום, או ״מיקום טרם נקבע״.
  - התג ״לא רשום״ כטקסט, כש־`registered = false`.
- כשאין מבחנים, האזור לא מוצג.

**צעדים:**
- [ ] **צעד 1: טסט יחידה ל־`UpcomingExams`.** פונקציה טהורה `examLabel({ kind, moed })` מכסה את כל הצירופים, כולל midterm עם moed 2. גם הסינון של 60 יום ו־`missing_since` מכוסה.
- [ ] **צעד 2: E2E ב־`e2e/yedion.spec.ts`.**
  - חיבור קישור ידיעון לא תקין (`http://…`) מציג `role="alert"` עם הודעת הידיעון.
  - משתמש עם seed של ידיעון רואה את הכרטיס ״ידיעון״ עם ״195 שיעורים, 6 מבחנים״.
  - ״קורסים לאישור התאמה״ מציג את `פיזיקה להנדסת תכנה ל'`. ״חבר״ ל־`פיזיקה להנדסת תכנה` מעלים את השורה.
  - בית: ״מבחנים קרובים״ מציג ״מיקום טרם נקבע״ ו״לא רשום״. השעון של הבדיקה קבוע, או שה־seed מזיז תאריכים יחסית ל־`now`.
  - axe: אפס הפרות בשני המסכים.
- [ ] **צעד 3:** מממשים ומריצים `npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`.
- [ ] **צעד 4:** קומיט: `feat(ui): connect Yedion, confirm course matches, upcoming exams`.

### Task 8: תיעוד וסיכום השלב

**קבצים:**
- ליצור: `docs/decisions/0006-yedion-sync-and-course-matching.md`.
- לשנות:
  - `docs/decisions/README.md`
  - `docs/stages/03-yedion-sync.md`
  - `docs/stages/01-deferred-findings.md`
  - `docs/superpowers/specs/2026-11-30-hasemester-design.md`, סעיפים 2 ו־13: סוגרים את ה־TODO של מבנה הקישור ומעדכנים את מארח הידיעון.

- [ ] **צעד 1: ADR-0006.** מתעד את ההחלטות:
  - הקישור כולו סוד, כולל `Google_InnerID`.
  - `Intl` במקום הנתונים מ־VTIMEZONE: מה־VTIMEZONE בקובץ מתעלמים, ומסתמכים על מסד אזורי הזמן של IANA.
  - אין הסרה של `ל'` בנרמול.
  - שם הקורס של מבחן מותאם לשמות מהשיעורים.
  - שיעורים עתידיים נמחקים, מבחנים מסומנים.
  - `merge_courses` ורשימת הטבלאות שחייבות להצטרף אליה.
  - תקרת מארח לפי `kind`.
  - מרווח של 6 שעות.
- [ ] **צעד 2: `03-yedion-sync.md`.**
  - מה נבנה.
  - איך מדגימים: חיבור, ״רענן עכשיו״, אישור התאמה ומבחנים בבית.
  - העובדות שנבדקו, כולל תוצאת הניסוי ממשימה 1.
  - שערי פריסה: ‏`info.braude.ac.il` ברשימת המארחים בסביבה המתארחת; אותו `ICAL_TOKEN_KEY`; קצב התפוקה עם שני מקורות למשתמש.
- [ ] **צעד 3:** ב־`01-deferred-findings.md` מוסיפים את הסעיף ״ממצאי שלב 3 שנדחו״. בינתיים ריק, ומתמלא בסקירה הסופית.
- [ ] **צעד 4: אימות מלא.** מריצים:

  ```bash
  npx supabase db reset && npm run db:env && npm run test:db && npm run db:types && npm run lint && npm run typecheck && npm test && npm run test:integration && npm run build && npm run test:e2e
  ```

  הכול ירוק.
- [ ] **צעד 5:** קומיט: `docs(stage-3): ADR-0006, stage doc, design TODOs closed`.
