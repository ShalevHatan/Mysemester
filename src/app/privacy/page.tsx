import type { Metadata } from 'next';
import Link from 'next/link';
import { publicEnv } from '@/lib/env';

export const metadata: Metadata = { title: 'מדיניות פרטיות' };

/** The privacy policy (design §9, Israeli Privacy Protection Law, amendment 13). Public. */
export default function PrivacyPage() {
  return (
    <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-prose flex-col gap-6 px-4 py-12 leading-7">
      <h1 className="text-page">מדיניות פרטיות</h1>
      <p className="text-text-muted">עודכן: 12.12.2026</p>

      <section className="flex flex-col gap-2">
        <h2 className="text-card">מה נאסף ולמה</h2>
        <ul className="list-disc ps-6">
          <li>
            כתובת המייל, השם, תמונת הפרופיל והמזהה מחשבון Google שבו התחברת: כדי לזהות אותך ולהציג לך את הנתונים שלך בלבד. Google מעבירה אותם בכניסה,
            והם נשמרים במערכת ההתחברות.
          </li>
          <li>
            הקישורים לייצוא לוח השנה מהמודל ומהידיעון: כדי למשוך משם מטלות, בחנים, שיעורים ומבחנים. הקישורים מכילים מזהה סודי, ולכן הם נשמרים מוצפנים
            (AES-256-GCM) ואינם מוצגים שוב בשום מקום.
          </li>
          <li>מה שמגיע מהקישורים: שמות קורסים, שמות ומועדים של מטלות ומבחנים, סטטוס ההרשמה למבחנים, ושיעורים, מיקומם ושמות המרצים.</li>
          <li>מה שהזנת בעצמך: סטטוסים, דפי תרגול, זמני למידה, חסימות, הערות, יעדים אישיים והגדרות תזכורות.</li>
          <li>
            אם הפעלת התראות: כתובת המינוי של הדפדפן במכשיר, ורישום של התראות שכבר נשלחו כדי לא לשלוח אותן פעמיים. בלי מיקום, בלי אנשי קשר ובלי מעקב
            פרסומי.
          </li>
          <li>היסטוריית סנכרון: מתי כל מקור סונכרן, אם הצליח, וכמה פריטים עודכנו. בלי תוכן הפריטים.</li>
          <li>הימים שבהם נכנסת לאתר (תאריך בלבד, בלי שעה ובלי מה עשית): כדי לדעת כמה משתמשים בו.</li>
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-card">מי רואה</h2>
        <p>
          מפתח האתר רואה, בדף פרטי שרק הוא יכול לפתוח, רשימה של המשתמשים הרשומים: שם, מייל, תאריך ההרשמה, היום האחרון שבו נכנסו ומספר המקורות
          שחוברו. הוא לא רואה שם את הקורסים, המטלות, ההערות או הקישורים שלך.
        </p>
        <p>
          עם זאת, כמי שמפעיל את מסד הנתונים ומחזיק את מפתח ההצפנה, יש למפתח גישה טכנית לכל המידע, כולל ההערות והקישורים. הוא לא משתמש בה כדי לעיין
          בנתונים של משתמשים.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-card">חשבון הדגמה</h2>
        <p>
          בחשבון ההדגמה כל הנתונים בדויים, ואין בו מייל, שם או קישור למודל ולידיעון. מה שתשנה בו נשמר רק בו, והחשבון כולו נמחק אוטומטית
          אחרי שעתיים.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-card">כמה זמן</h2>
        <p>הנתונים נשמרים כל עוד החשבון קיים. מחיקת החשבון מוחקת את כולם מיד. עותק גיבוי יומי, מוצפן, נשמר עד 14 יום ואז נמחק גם הוא. יומני השרת כוללים רק מזהים טכניים ומספרים, בלי תוכן לימודי ובלי הקישורים.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-card">איך מוחקים</h2>
        <p>
          ב״הגדרות ← חשבון ופרטיות ← מחיקת החשבון״. אפשר גם לנתק מקור בודד ב״הגדרות ← מקורות״, ולבטל התראות במכשיר ב״הגדרות ← תזכורות והתראות״ או ביציאה
          מהחשבון.
        </p>
        <p>
          ניתוק מקור מוחק את הקישור המוצפן ומפסיק את הסנכרון. הקורסים, המטלות והמבחנים שכבר יובאו נשארים, ונמחקים רק במחיקת החשבון. שיעורי הידיעון
          נמחקים יחד עם המקור.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-card">מי מעבד את הנתונים</h2>
        <ul className="list-disc ps-6">
          <li>Supabase: מסד הנתונים וההתחברות, באזור eu-central-1 (פרנקפורט).</li>
          <li>Vercel: הרצת האתר.</li>
          <li>GitHub: אחסון עותק הגיבוי היומי, במאגר פרטי. משימה אוטומטית בשרתים של GitHub מעתיקה את מסד הנתונים, מצפינה אותו שם, ושומרת רק את העותק המוצפן.</li>
          <li>Google: ההתחברות בלבד.</li>
          {publicEnv.turnstileSiteKey !== null && (
            <li>Cloudflare: בדיקת ה־CAPTCHA בכניסה לחשבון ההדגמה בלבד. היא רואה את כתובת ה־IP ופרטים טכניים של הדפדפן, ולא שום נתון ששמרת באתר.</li>
          )}
          <li>שירות ההתראות של הדפדפן שלך (למשל של Google או Apple): רק אם הפעלת התראות, ורק הודעה כללית.</li>
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-card">המלצה</h2>
        <p>
          התחבר עם חשבון Google אישי ולא עם החשבון המוסדי. אם הגישה לחשבון המוסדי תיסגר בסוף הלימודים, תוכל עדיין להיכנס, לראות את הנתונים ולמחוק את
          החשבון.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-card">יצירת קשר</h2>
        <p>
          לשאלות, לבקשת עותק של המידע שלך, או לבקשת מחיקה כשאין לך יותר גישה לחשבון Google, אפשר לכתוב למפתח האתר:{' '}
          <a href="mailto:shalevhatan12@gmail.com" className="font-medium text-accent underline underline-offset-4">
            shalevhatan12@gmail.com
          </a>
          .
        </p>
      </section>

      <Link href="/" className="self-start font-medium text-accent underline underline-offset-4">
        חזרה לאתר
      </Link>
    </main>
  );
}
