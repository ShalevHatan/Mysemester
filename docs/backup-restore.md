# גיבוי ושחזור של מסד הנתונים

התוכנית החינמית של Supabase לא כוללת גיבויים. לכן יש גיבוי משלנו, בריפו פרטי נפרד: [`mysemester-backup`](https://github.com/ShalevHatan/mysemester-backup).
הוא נפרד כדי שקבצי הגיבוי יישארו פרטיים גם כשריפו הקוד ציבורי. כל לילה הוא מוריד את המסד של הייצור, מצפין אותו, ושומר אותו כ־artifact של הריצה ב־GitHub למשך 14 יום.

## מה נשמר

קובץ אחד, `mysemester-<זמן>.tar.gz.enc`, מוצפן ב־AES-256 עם סיסמת הגיבוי. בתוכו שלושה קבצים:

| קובץ | מה יש בו |
|---|---|
| `data.sql` | כל השורות של הסכמות `public` ו־`auth`: הנתונים של הסטודנטים וחשבונות הכניסה שלהם |
| `schema.sql` | מבנה הטבלאות, לעיון. בשחזור המבנה מגיע מהמיגרציות שבריפו |
| `roles.sql` | תפקידים שנוספו למסד, אם יש |

קישורי המודל והידיעון נשמרים במסד מוצפנים במפתח של האפליקציה (`ICAL_TOKEN_KEY` ב־Vercel), וכך הם גם בגיבוי.
**גיבוי בלי המפתח הזה משחזר הכול חוץ מהקישורים.** המפתח לא נמצא בגיבוי ולא ב־GitHub; צריך לשמור אותו בנפרד.

מה לא בגיבוי: הסודות שב־Vault של Supabase (כתובות ה־cron והסוד שלהן) והגדרות לוח הבקרה. אותם מגדירים מחדש ביד.

## הפעלה (פעם אחת)

1. **סיסמת גיבוי.** ליצור סיסמה ארוכה ולשמור אותה במנהל הסיסמאות. בלי הסיסמה הזאת אי אפשר לפתוח אף גיבוי.

   ```bash
   openssl rand -base64 32
   ```

2. **כתובת המסד.** בלוח הבקרה של Supabase: Connect ← Session pooler. לא Direct connection: היא עובדת רק ב־IPv6,
   והמכונות של GitHub לא מדברות IPv6. הכתובת נראית כך, עם סיסמת המסד בפנים:

   ```text
   postgresql://postgres.<project-ref>:<password>@aws-0-eu-central-1.pooler.supabase.com:5432/postgres
   ```

3. **שני סודות ב־GitHub.** כל פקודה שואלת על הערך ולא מציגה אותו:

   ```bash
   gh secret set BACKUP_PASSPHRASE -R ShalevHatan/mysemester-backup
   ```

   ```bash
   gh secret set BACKUP_DB_URL -R ShalevHatan/mysemester-backup
   ```

4. **ריצה ראשונה ביד**, כדי לא לחכות ללילה:

   ```bash
   gh workflow run backup.yml -R ShalevHatan/mysemester-backup
   ```

## איך יודעים שזה עובד

- ריצה שנכשלת שולחת את המייל הרגיל של GitHub על ריצה שנכשלה.
- הסקריפט נכשל בעצמו אם חסרות בגיבוי הטבלאות `auth.users` או `public.profiles`, או אם קובץ יצא ריק.
- שורת הסיום בלוג של הריצה כותבת את גודל הקובץ ואת מספר השורות ב־`data.sql`. ירידה חדה מיום ליום היא סימן לבדוק.

מגבלה: הגיבוי הוא פעם ביום. מה שנכתב אחרי הגיבוי האחרון לא ישוחזר.

## שחזור

נבדק ב־8.12.2026 מול מסד מקומי: המסד אופס מהמיגרציות, `data.sql` נטען לתוכו, ומספרי השורות והתוכן של המטלות
יצאו זהים למקור.

1. **להוריד את הגיבוי.** `<run-id>` מופיע ברשימת הריצות:

   ```bash
   gh run list --workflow backup.yml --limit 14 -R ShalevHatan/mysemester-backup
   ```

   ```bash
   gh run download <run-id> --dir restore -R ShalevHatan/mysemester-backup
   ```

2. **לפתוח את ההצפנה.** הפקודה שואלת על סיסמת הגיבוי:

   ```bash
   openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -in restore/*/*.tar.gz.enc | tar -xzf - -C restore
   ```

3. **מסד ריק עם המבנה.** בפרויקט Supabase חדש (או אחרי איפוס של הקיים), להחיל את המיגרציות מהריפו:

   ```bash
   npx supabase db push --remote="<כתובת המסד החדש>"
   ```

4. **לטעון את הנתונים**, בטרנזקציה אחת, כך שכישלון באמצע לא משאיר חצי מסד:

   ```bash
   psql --single-transaction --variable ON_ERROR_STOP=1 --command 'SET session_replication_role = replica' --file restore/data.sql --dbname "<כתובת המסד החדש>"
   ```

5. **אם זה פרויקט חדש**, לחבר אליו את האפליקציה:
   - ב־Vercel: `NEXT_PUBLIC_SUPABASE_URL`, ‏`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, ‏`SUPABASE_SECRET_KEY`. המפתח `ICAL_TOKEN_KEY` נשאר כמו שהיה.
   - ב־Supabase: כניסה עם Google (אותו client), כתובות ההפניה, והסודות ב־Vault: ‏`cron_sync_url`, ‏`cron_reminders_url`, ‏`cron_demo_cleanup_url` ו־`cron_secret`.
   - ב־GitHub, בריפו `mysemester-backup`: לעדכן את `BACKUP_DB_URL` למסד החדש.

6. **לבדוק:** להיכנס לאתר, לראות את הנתונים, ולוודא ש־`/api/health` עונה `ok` אחרי הסנכרון המתוזמן הבא.

## פרטיות

הגיבוי מכיל נתונים אישיים, ולכן הוא מוצפן לפני שהוא עוזב את המכונה שיצרה אותו, ונשמר רק בריפו הפרטי `mysemester-backup`. חשבון שנמחק נשאר
בגיבויים שכבר נוצרו עד שהם פוקעים, לכל היותר 14 יום. זה כתוב בדף הפרטיות.
