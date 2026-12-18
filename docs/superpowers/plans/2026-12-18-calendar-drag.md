# גרירת משבצות ביומן השבועי — תוכנית מימוש

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**מטרה:** בלוח השבועי של היומן (במחשב) גוררים זמן למידה או חסימה אישית ליום או לשעה אחרים, והשינוי נשמר מיד עם "בטל". הלוח מתחיל ב־06:00.

**ארכיטקטורה:**
- **חישוב המקום החדש** הוא פונקציה טהורה ב־`src/domain/calendar.ts`, עם בדיקת יחידה.
- **הגרירה עצמה** היא hook קטן (`use-slot-drag.ts`) עם pointer events. הוא לא שומר כלום; הוא רק מודיע איפה שוחררה המשבצת.
- **השמירה** ב־`CalendarView.tsx`: קוראת לפעולות השרת הקיימות עם `force`, מחזיקה את המשבצת במקום החדש עם `useOptimistic`, ומציגה toast.

**טכנולוגיות:** React 19 (`useOptimistic`, `useTransition`), Next 16.4 server actions, sonner, Vitest, Playwright. אין תלות חדשה.

**אפיון:** [docs/superpowers/specs/2026-12-18-calendar-drag-design.md](../specs/2026-12-18-calendar-drag-design.md)

## אילוצים גלובליים
- **אין תלות npm חדשה.**
- **השרת לא משתנה:** לא נוגעים ב־`src/app/(app)/calendar/actions.ts`, ב־`src/server/` או ב־`supabase/`.
- **ענף:** ממשיכים על `feat/week-plan-glass` (נדחף, עוד אין לו PR). הגרירה נשענת על שינוי שקיים רק בו: `updateAllocation` בלי `note` לא מוחק את הנושא.
- **לפני כתיבת קוד React/Next:** לקרוא את הדף הרלוונטי ב־`node_modules/next/dist/docs/` (server actions מתוך client component), כפי ש־`AGENTS.md` דורש.
- **נגישות:** המשבצות נשארות `button` עם אותו שם נגיש. משבצת־הרפאים היא `aria-hidden`. בדיקות ה־axe הקיימות חייבות לעבור.
- **ערכים קבועים:** רבע שעה = 15 דקות. סף גרירה = 5px. הלוח 06:00–24:00. `HOUR_PX` נשאר 44.
- **טקסטים, מילה במילה:**
  - הצלחה: `הועבר ליום ${dayName(day)} ${start}`
  - תוספת כשיש חפיפה: ` · חופף ל: ${title}`, ואם יש יותר מאחת גם ` ועוד ${n - 1}`
  - כפתור: `בטל`. אחרי ביטול: `ההזזה בוטלה`
  - כישלון: `לא הצלחנו להזיז. נסה שוב.`
- **commit:** בסגנון `feat(calendar): …`, עם `Co-Authored-By: Claude <noreply@anthropic.com>`. לא עושים merge; המשתמש ממזג בעצמו.

## מוקדי ביקורת
מצבים שהאפיון לא אומר עליהם מילה מפורשת, והכי סביר שיפגעו במשתמש. לכל אחד יש בדיקה במשימה שלו.
1. **הרשת נופלת בזמן השמירה:** המשבצת חוזרת למקומה, מופיעה הודעת הכישלון, והדף לא קורס לדף שגיאה. (משימה 2, בדיקה ב׳)
2. **Enter על משבצת מיד אחרי גרירה:** פותח את חלון העריכה. הדגל שבולע את הלחיצה שאחרי גרירה לא נשאר דלוק. (משימה 2, בדיקה ב׳)
3. **לוחצים, מזיזים וחוזרים לאותו מקום:** לא נשמר כלום, אין הודעה, והחלון לא נפתח. (משימה 2, בדיקה ב׳)
4. **שחרור מחוץ ללוח** (מעל כותרת הימים): המשבצת נוחתת ביום האחרון שהיה מתחת לעכבר, בשעה הראשונה של הלוח. (משימה 2, בדיקה א׳)
5. **שעת התחלה שאינה על רבע שעה, או לפני 06:00, בגרירה הצידה בלבד:** השעה לא משתנה. (משימה 1)

---

### Task 1: `draggedStart` — איפה נוחתת משבצת שנגררה

**קבצים:**
- שינוי: `src/domain/calendar.ts`
- בדיקה: `src/domain/calendar.test.ts`

**ממשקים:**
- מייצר: `draggedStart(start: number, duration: number, deltaMinutes: number, first: number, last: number): number`. הכול בדקות מחצות. `first` ו־`last` הם שעות הלוח.

- [ ] **שלב 1: לכתוב את הבדיקה שנכשלת** (להוסיף `draggedStart` ל־import)

```ts
describe('draggedStart', () => {
  const FIRST = 6 * 60;
  const LAST = 24 * 60;

  it('lands on quarter hours', () => {
    expect(draggedStart(600, 60, 50, FIRST, LAST)).toBe(645); // 10:00 -> 10:45
    expect(draggedStart(490, 60, 20, FIRST, LAST)).toBe(510); // 08:10 -> 08:30
    expect(draggedStart(600, 60, -120, FIRST, LAST)).toBe(480);
  });

  it('keeps the start as it is for a sideways drag, even off the quarter hour or before the grid', () => {
    expect(draggedStart(490, 60, 0, FIRST, LAST)).toBe(490);
    expect(draggedStart(490, 60, 7, FIRST, LAST)).toBe(490);
    expect(draggedStart(300, 60, -7, FIRST, LAST)).toBe(300);
  });

  it('stays inside the grid: not before its first hour, and ending by its last', () => {
    expect(draggedStart(420, 60, -200, FIRST, LAST)).toBe(360);
    expect(draggedStart(1320, 90, 300, FIRST, LAST)).toBe(1350);
    expect(draggedStart(1320, 50, 300, FIRST, LAST)).toBe(1390); // ends at 24:00
  });
});
```

- [ ] **שלב 2: להריץ ולראות שנכשל**

Run: `npx vitest run --project unit src/domain/calendar.test.ts`
Expected: FAIL, `draggedStart is not a function` (או שגיאת import).

- [ ] **שלב 3: לממש את `draggedStart` ב־`src/domain/calendar.ts`**

הכלל: כש־`Math.round(deltaMinutes / 15) === 0` מחזירים את `start` כמו שהוא. אחרת מעגלים את `start + deltaMinutes` ל־15 הקרוב, ואז מגבילים לטווח `[first, last - duration]`.

- [ ] **שלב 4: להריץ ולראות שעובר**

Run: `npx vitest run --project unit src/domain/calendar.test.ts`
Expected: PASS.

- [ ] **שלב 5: commit**

```bash
git add src/domain/calendar.ts src/domain/calendar.test.ts
git commit -m "feat(calendar): where a dragged slot lands (quarter hours, inside the grid)"
```

---

### Task 2: גרירה בלוח השבועי, והלוח מתחיל ב־06:00

**קבצים:**
- יצירה: `src/components/calendar/use-slot-drag.ts`
- שינוי: `src/components/calendar/CalendarView.tsx`
- שינוי: `docs/decisions/0009-calendar-local-time-and-overlaps.md`
- בדיקה: `e2e/calendar.spec.ts`

**ממשקים:**
- צורך: `draggedStart` (משימה 1). `updateAllocation(id, { day, hours, minutes, start }, force)` ו־`moveOccurrence(blockId, originalDate, { date, start, end }, force)` מ־`@/app/(app)/calendar/actions`; שניהם מחזירים `CalendarResult`. `findOverlaps`, `toMinutes`, `fromMinutes` מ־`@/domain/calendar`. `busyEvents` מ־`@/domain/calendar-view`. `dayName` מ־`./calendar-parts`. `toast` מ־`@/components/ui/Toaster`.
- מייצר:

```ts
// src/components/calendar/use-slot-drag.ts
export type SlotTarget = { day: string; start: number }; // start: minutes from midnight

export function useSlotDrag(
  grid: { hourPx: number; first: number; last: (e: CalendarEvent) => number }, // minutes from midnight; `last` per event
  onDrop: (e: CalendarEvent, to: SlotTarget) => void,
): {
  /** The drag in progress: the event and where it would land. */
  drag: ({ id: string } & SlotTarget) | null;
  /** Pointer handlers for a draggable event's button. */
  bind: (e: CalendarEvent) => Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel' | 'onLostPointerCapture'>;
  /** True for the click that ends a drag (also a cancelled one), which must not open the dialog. */
  wasDrag: (click: { detail: number }) => boolean;
};
```

- [ ] **שלב 1: לכתוב את שתי בדיקות ה־e2e שנכשלות**

ב־`e2e/calendar.spec.ts`, מיד אחרי `scenario 8`. באותו רגע יש בשבת זמן למידה 09:00–10:30 (המטלה) וחסימה "רופא" 13:00–14:00, ויום שישי ריק. כל בדיקה מחזירה את המצב לקדמותו, כי הבדיקות שאחריה נשענות עליו.

```ts
// Dragging in the week grid. 44 is HOUR_PX in CalendarView.
const HOUR = 44;
const doctor = (page: Page, range: string, day: string) => grid(page).getByRole('button', { name: new RegExp(`^רופא ${range} ?, חסימה, ${day}`) });
const toastOf = (page: Page, text: string | RegExp) => page.locator('[data-sonner-toast]').filter({ hasText: text });

/** Presses the middle of `from`, moves `dy` pixels (into `day`'s column when given), and releases unless told not to. */
async function drag(page: Page, from: Locator, to: { day?: string; dy?: number; release?: boolean }) {
  // Hovering waits until the block stands still: a save that just landed redraws it.
  await from.hover();
  const box = (await from.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const col = to.day ? (await grid(page).locator(`[data-col="${to.day}"]`).boundingBox())! : null;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(col ? col.x + col.width / 2 : x, y + (to.dy ?? 0), { steps: 8 });
  if (to.release !== false) await page.mouse.up();
}

test('dragging moves a block and study time to another day and hour, names what it overlaps, and "בטל" puts it back', async ({ page }) => {
  // The whole grid in view: mouse positions are relative to the viewport.
  await page.setViewportSize({ width: 1280, height: 1400 });
  await signIn(page, student);
  await openWeek(page);
  const [, , , , , fri, sat] = seed.days;
  const undo = () => page.locator('[data-sonner-toast]').getByRole('button', { name: 'בטל' }).click();

  // Another day, two hours earlier.
  await drag(page, doctor(page, '13:00–14:00', 'שבת'), { day: fri, dy: -2 * HOUR });
  await expect(doctor(page, '11:00–12:00', 'שישי')).toBeVisible();
  await expect(toastOf(page, 'הועבר ליום שישי 11:00')).toBeVisible();
  await undo();
  await expect(doctor(page, '13:00–14:00', 'שבת')).toBeVisible();
  // The whole toast: it stays after "בטל" was pressed, and offers no second "בטל".
  await expect(toastOf(page, 'ההזזה בוטלה')).toHaveText('ההזזה בוטלה');

  // Onto the study time of 09:00–10:30: saved at once, and the toast names it.
  await drag(page, doctor(page, '13:00–14:00', 'שבת'), { dy: -3.5 * HOUR });
  await expect(doctor(page, '09:30–10:30', 'שבת')).toBeVisible();
  await expect(toastOf(page, 'הועבר ליום שבת 09:30')).toContainText(`חופף ל: ${seed.assignment}`);
  await undo();
  await expect(doctor(page, '13:00–14:00', 'שבת')).toBeVisible();

  // Released above the grid: the day under the pointer, at the grid's first hour.
  await drag(page, doctor(page, '13:00–14:00', 'שבת'), { day: fri, dy: -(7.5 * HOUR + 60) });
  await expect(doctor(page, '06:00–07:00', 'שישי')).toBeVisible();
  await undo();
  await expect(doctor(page, '13:00–14:00', 'שבת')).toBeVisible();

  // Study time, sideways only: the hour stays and the daily totals follow.
  const study = grid(page).getByRole('button', { name: new RegExp(`^${esc(seed.assignment)}.* 09:00–10:30`) });
  await drag(page, study, { day: fri });
  await expect(dayTotal(page, fri)).toHaveText('למידה: 1.5 ש׳');
  await expect(dayTotal(page, sat)).toHaveText('למידה: 0 ש׳');
  await undo();
  await expect(dayTotal(page, sat)).toHaveText('למידה: 1.5 ש׳');
});

test('a drag that saves nothing: back on the same slot, Escape, a failed save; Enter and a click still open the block', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await signIn(page, student);
  await openWeek(page);
  const fri = seed.days[5];
  const home = doctor(page, '13:00–14:00', 'שבת');
  const dialog = page.getByRole('dialog', { name: 'רופא' });

  // Back on the same slot.
  await home.hover();
  const box = (await home.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + HOUR, { steps: 4 });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(home).toBeVisible();
  await expect(dialog).toBeHidden();

  // Escape in the middle of a drag.
  await drag(page, home, { day: fri, dy: -2 * HOUR, release: false });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(home).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(toastOf(page, /הועבר/)).toHaveCount(0);

  // Right after a drag, the keyboard and a plain click still open the block.
  await home.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await home.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // The save fails (no network): the block returns, with a message, and the page stays.
  await page.route('**/calendar**', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await drag(page, home, { day: fri, dy: -2 * HOUR });
  await expect(toastOf(page, 'לא הצלחנו להזיז. נסה שוב.')).toBeVisible();
  await expect(home).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'יומן' })).toBeVisible();
  await page.unroute('**/calendar**');
});
```

- [ ] **שלב 2: להריץ ולראות שנכשל**

Run: `npm run db:test:start && npm run db:test:env && npx playwright test e2e/calendar.spec.ts`
Expected: שתי הבדיקות החדשות נכשלות (אין `[data-col]`, והמשבצת לא זזה). שאר הקובץ עובר.

- [ ] **שלב 3: לממש את `useSlotDrag` ב־`src/components/calendar/use-slot-drag.ts`**

החתימה למעלה. ההחלטות:
- **מתי מתחילים:** רק `pointerType === 'mouse'` ו־`button === 0`. ב־pointerdown קוראים ל־`setPointerCapture` ושומרים ב־ref את האירוע ואת נקודת הלחיצה.
- **סף:** עד שהעכבר רחוק 5px מנקודת הלחיצה (`Math.hypot`) אין גרירה ו־`drag` נשאר `null`.
- **שעה:** `draggedStart(toMinutes(e.start), toMinutes(e.end) - toMinutes(e.start), ((clientY - pressY) / grid.hourPx) * 60, grid.first, grid.last)`.
- **יום:** ה־`data-col` של העמודה שה־`clientX` בתוך ה־`getBoundingClientRect()` שלה (מתוך `document.querySelectorAll('[data-col]')`). מחוץ לכל העמודות נשאר היום האחרון, ובהתחלה `e.date`.
- **היעד הנוכחי נשמר גם ב־ref,** ו־pointerup קורא ממנו, כדי לא לקרוא state ישן.
- **pointerup אחרי גרירה:** מנקים את `drag`, וקוראים ל־`onDrop` רק אם היום או השעה שונים משל האירוע.
- **הלחיצה שאחרי גרירה:** `wasDrag()` מחזיר `true` עבורה. הדגל נדלק ב־pointerup ונכבה ב־`setTimeout(…, 0)`, כדי ש־Enter מאוחר יותר לא ייבלע.
- **Escape או pointercancel:** מאזין `keydown` על `window`, פעיל רק בזמן גרירה. מנקה את `drag`; שאר הלחיצה הזאת לא עושה כלום (אין רפאים, אין `onDrop`), והלחיצה שבסופה נבלעת.

**נוסף אחרי הביקורת הסופית (18.12.2026), כל אחד עם בדיקת e2e משלו:**
- **גלילה:** נקודת הלחיצה והתזוזה נמדדות ב־`pageX`/`pageY`, לא ב־`clientY`, כדי שגלילת הדף באמצע גרירה לא תזיז את היעד.
- **סוף הלוח לפי אירוע:** `grid.last(e)`. `CalendarView` נותן לחסימה 23:45 ולזמן למידה 24:00, כי `moveOccurrence` לא מקבל סיום ב־24:00.
- **משבצת שנתפסת שוב לפני שהשמירה הקודמת הגיעה:** ה־`key` של `<li>` בלוח השעות הוא `slotKey(e)`: לחסימה חד־פעמית `b:<blockId>` (ה־`id` שלה הולך אחרי היום, ושינוי `key` היה מצייר את הכפתור מחדש ומאבד את העכבר). `drag` מחזיק את האירוע שנלחץ (`drag.e`), והרפאים והדהייה לפי `sameEvent`, לא לפי `id`.
- **הלחיצה שבסוף גרירה:** `wasDrag(click)` בולע רק לחיצת עכבר (`detail > 0`), ופעם אחת. לחיצת מקלדת (`detail === 0`) אף פעם לא נבלעת, גם אם באה מיד אחרי השחרור. ה־`setTimeout(0)` נשאר רק לשחרור שהלחיצה שלו לא הגיעה.
- **שחרור שלא הגיע לכפתור:** `onLostPointerCapture` מנקה את הלחיצה. `onPointerMove` בלי כפתור לחוץ (`!(ev.buttons & 1)`) מנקה אותה. `onPointerUp` על כפתור שלא מחזיק את העכבר (`hasPointerCapture`) לא קורא ל־`onDrop`.

- [ ] **שלב 4: לחבר ב־`CalendarView.tsx`**

- `FIRST_HOUR = 6`.
- **אירועים אופטימיים:** `const [events, moveOptimistic] = useOptimistic(week.events, …)`. ה־reducer מחליף `date`, `start`, `end` באירוע התואם. `byDay` ו־`allDayOf` קוראים מ־`events` במקום מ־`week.events`.
- **אירוע תואם** (`sameEvent(a, b)`): זמן למידה לפי `allocationId`. חסימה שבועית לפי `blockId` ו־`originalDate`. חסימה חד־פעמית לפי `blockId` בלבד, כי ה־`originalDate` (וה־`id`) שלה משתנים כשהיא עוברת יום.
- **מה נגרר:** `(e.kind === 'study' && e.allocationId) || (e.kind === 'block' && e.blockId && e.originalDate)`.
- **עמודות:** `data-col={d}` על כל עמודת יום בלוח השעות (לא על תאי הכותרת, שיש להם `data-day`).
- **כפתור של משבצת נגררת:** `{...bind(e)}`, המחלקות `cursor-grab active:cursor-grabbing`, ו־`opacity-40` כש־`drag?.id === e.id`. ה־`onClick` פותח את החלון רק כש־`!wasDrag()`.
- **משבצת־רפאים:** בעמודה ש־`drag.day === d`: `div` עם `aria-hidden`, `pointer-events-none`, `z-10` ו־`shadow-md`, באותו צבע וגוון של האירוע (`EVENT_TONE`, `eventColor`), ברוחב העמודה, ב־`top` ובגובה לפי `drag.start` ומשך האירוע. מציג את הכותרת ואת `<Range>` עם השעות החדשות.
- **`move(e, to: SlotTarget, undo = false)`**, שהוא ה־`onDrop`:
  1. `slot = { date: to.day, start: fromMinutes(to.start), end: fromMinutes(to.start + minutes) }`.
  2. החפיפות: `findOverlaps(slot, busyEvents({ ...week, events }).filter((x) => !sameEvent(x, e)))`.
  3. בתוך `startTransition(async () => …)`: `moveOptimistic`, ואז הפעולה עם `force = true`:
     - למידה: `updateAllocation(e.allocationId, { day, hours: String(Math.floor(minutes / 60)), minutes: String(minutes % 60), start }, true)`. **בלי `note`**, כדי שהנושא יישאר.
     - חסימה: `moveOccurrence(e.blockId, e.originalDate, { date, start, end }, true)`.
     - פעולה שזרקה שגיאה (רשת) נחשבת `{ ok: false }`: `.catch(…)`.
  4. toast לפי הטקסטים באילוצים הגלובליים. ב־`ok` ולא `undo`: הודעת ההצלחה עם `id: drag-${e.allocationId ?? e.blockId}` ועם `action: { label: 'בטל', onClick: () => move({ ...e, ...slot }, { day: e.date, start: toMinutes(e.start) }, true) }`. ב־`ok` ו־`undo`: `ההזזה בוטלה`. אחרת `toast.error`. שתי האחרונות **בלי `id`**: sonner סוגר toast שלחצו על הכפתור שלו, ועדכון לפי `id` משאיר את הכפתור הישן.

- [ ] **שלב 5: להריץ את בדיקות היומן**

Run: `npx playwright test e2e/calendar.spec.ts`
Expected: PASS לכל הקובץ, כולל התרחישים 6–8 (שלוחצים על משבצות) ושתי בדיקות ה־axe.

- [ ] **שלב 6: להריץ את שאר הבדיקות**

Run: `npm run lint && npm run typecheck && npm test`
Expected: בלי שגיאות.

- [ ] **שלב 7: לעדכן את ADR-0009**

להוסיף ל־`docs/decisions/0009-calendar-local-time-and-overlaps.md`, בסוף "החלטה", שורה אחת:
`- **גרירה בלוח השבועי (18.12.2026):** נשמרת מיד עם `force`. החפיפה מוצגת אחרי השמירה, בהודעה עם "בטל", ומחושבת בדפדפן מאירועי השבוע המוצג.`

- [ ] **שלב 8: commit**

```bash
git add src/components/calendar/use-slot-drag.ts src/components/calendar/CalendarView.tsx e2e/calendar.spec.ts docs/decisions/0009-calendar-local-time-and-overlaps.md docs/superpowers/specs/2026-12-18-calendar-drag-design.md docs/superpowers/plans/2026-12-18-calendar-drag.md
git commit -m "feat(calendar): drag study time and busy blocks in the week grid; the grid starts at 06:00"
```
