# 0007: שפת עיצוב ורכיבי בסיס

**סטטוס:** התקבל (שלב 4א, 2.12.2026)

## הקשר
עמוד הבית החדש ושאר הדפים צריכים מראה אחיד בסגנון אפל ותנועה לפי עקרונות Emil Kowalski, בלי שכל דף יעצב את עצמו. הדרישות: RTL, אזור לחיצה של 44px, סטטוס לא בצבע בלבד, ונגישות שנבדקת ב־axe.

## אפשרויות
1. ספריית רכיבים מוכנה (Radix, shadcn): הרבה תלויות, ועיצוב שצריך לדרוס.
2. רכיבים משלנו על בסיס יכולות הדפדפן (`<dialog>`, ‏popover API), ‏`sonner` להודעות.
3. עיצוב ישיר בכל דף.

## החלטה
אפשרות 2.
- **אסימונים** ב־`src/app/globals.css`: רקע מעבר צבעים קבוע, חומרים `.material` (כרטיס) ו־`.material-heavy` (סרגל הצד), צבעים, גדלי טקסט (`text-page`, ‏`text-card`, ‏`text-hero`), משכים ועקומות.
- **נגישות של חומר:** ב־`prefers-reduced-transparency` החומר אטום, וב־`prefers-contrast: more` הוא אטום עם גבול כהה והרקע לבן. אין חומר שקוף בתוך חומר שקוף, ולכן popover, דיאלוג, כפתורים ותגיות אטומים.
- **תנועה:** רק `transform` ו־`opacity`, רק transitions (כולל `@starting-style` לכניסה). אין `transition: all` ואין `scale(0)`; טסט יחידה בודק זאת. ריחוף רק תחת `(hover:hover) and (pointer:fine)` (הווריאנט `hover:` של Tailwind הוגדר מחדש). ב־reduced-motion נשארת רק דהייה. פעולה מהמקלדת (`event.detail === 0`) מופיעה בלי תנועה.
- **רכיבים** ב־`src/components/ui/`: ‏`Card`, ‏`Button`, ‏`Checkbox` (‏`role=checkbox` על `<button>`, כדי ש־`aria-checked` יופיע גם ברינדור לשרת), ‏`Tag`, ‏`Popover` (popover API, ‏light dismiss, ‏`transform-origin` מנקודת הלחיצה), ‏`Dialog` (‏`showModal`, ממורכז, ו־sheet מתחת ל־768px), ‏`Toaster` (‏`sonner` 2, עם `dir="rtl"`).

## השלכות
- דפים משתמשים ברכיבים ולא מעצבים ישירות.
- `sonner` היא תלות חדשה; היא תומכת ב־React 19 וב־RTL. כפתור "בטל" שלה הוגדל ל־44px ב־CSS.
- התנועה של popover ושל דיאלוג ביציאה נשענת על `transition-behavior: allow-discrete`. בדפדפן שאינו תומך, היציאה מיידית.
