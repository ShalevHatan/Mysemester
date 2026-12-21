import { daysBetween, jerusalemDay, weekStart } from './jerusalem-day';

/** An item of a course as the screens read it: an assignment, a quiz opening or closing, or the student's own task. */
export type HomeItem = {
  id: string;
  course_id: string;
  title: string;
  kind: string;
  due_at: string;
  /** False for a manual item due on its day with no hour (due_at is then the end of that day). */
  due_has_time?: boolean;
  status: string;
  pre_connection: boolean;
  missing_since: string | null;
  source: string;
  is_manual_date: boolean;
  removed_at?: string | null;
  /** A free-text topic the student gave a manual item. */
  topic?: string | null;
  /** The item's page in Moodle (sync writes it; null for manual items). */
  moodle_url?: string | null;
  /** For "חדש" and "המועד השתנה" (src/domain/item-flags.ts). */
  first_seen_at?: string | null;
  seen_at?: string | null;
  previous_due_at?: string | null;
  due_changed_at?: string | null;
};

/** The status in the words the student sees; see displayStatus. */
export type DisplayStatus = 'לא התחלתי' | 'בעבודה' | 'סומנה כהושלמה' | 'עבר המועד, לא סומנה';

/** The lists of the home page, as homeGroups fills them. */
export type HomeGroups = {
  overdue: HomeItem[];
  today: HomeItem[];
  week: HomeItem[];
  /** Friday and Saturday only: what is due in the week that starts on Sunday. */
  nextWeek: HomeItem[];
  /** In progress and due after everything above: started work stays in view until it is due. */
  inProgress: HomeItem[];
  done: HomeItem[];
  preConnection: HomeItem[];
};

/** `now` in milliseconds, whichever form it came in. */
function toMs(now: Date | number): number {
  return typeof now === 'number' ? now : now.getTime();
}

/** Nothing left to do: done, or marked not relevant. */
export function isDone(item: Pick<HomeItem, 'status'>): boolean {
  return item.status === 'done' || item.status === 'not_relevant';
}

/** Open, past its due instant. Pre-connection items are never overdue. */
export function isOverdue(item: HomeItem, nowMs: number): boolean {
  return !isDone(item) && !item.pre_connection && Date.parse(item.due_at) < nowMs;
}

/** The status shown to the student. "עבר המועד, לא סומנה" is computed here, never stored. */
export function displayStatus(item: HomeItem, now: Date | number): DisplayStatus {
  if (isDone(item)) return 'סומנה כהושלמה';
  if (isOverdue(item, toMs(now))) return 'עבר המועד, לא סומנה';
  return item.status === 'in_progress' ? 'בעבודה' : 'לא התחלתי';
}

/** Earliest due first. */
const byDue = (a: HomeItem, b: HomeItem) => Date.parse(a.due_at) - Date.parse(b.due_at);

/**
 * Home-screen groups. An open item whose due instant has passed is overdue (or
 * preConnection); `today` therefore holds the items still due later today.
 * `week` is after today through Saturday. On Friday and Saturday the week is nearly over, so the
 * coming one (Sunday through Saturday) is shown too, as `nextWeek`: without it an item due on
 * Sunday would be in no group all weekend. An item due after all of these is listed only once the
 * student has started it (`inProgress`); untouched, it waits for its week. quiz_open items appear
 * nowhere.
 */
export function homeGroups(items: HomeItem[], now: Date | number): HomeGroups {
  const nowMs = toMs(now);
  const today = jerusalemDay(new Date(nowMs));
  const lastDay = weekStart(today);
  const saturday = new Date(Date.parse(`${lastDay}T00:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
  const nextSaturday = new Date(Date.parse(`${saturday}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
  const weekend = daysBetween(today, saturday) <= 1;
  const g: HomeGroups = { overdue: [], today: [], week: [], nextWeek: [], inProgress: [], done: [], preConnection: [] };

  for (const item of items) {
    if (item.kind === 'quiz_open') continue;
    if (item.removed_at) continue;
    if (isDone(item)) {
      g.done.push(item);
    } else if (Date.parse(item.due_at) < nowMs) {
      (item.pre_connection ? g.preConnection : g.overdue).push(item);
    } else {
      const day = jerusalemDay(item.due_at);
      if (day === today) g.today.push(item);
      else if (daysBetween(today, day) > 0 && day <= saturday) g.week.push(item);
      else if (weekend && day > saturday && day <= nextSaturday) g.nextWeek.push(item);
      else if (item.status === 'in_progress') g.inProgress.push(item);
    }
  }
  for (const list of Object.values(g)) list.sort(byDue);
  return g;
}
