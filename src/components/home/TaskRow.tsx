import type { ReactNode } from 'react';
import { Checkbox } from '@/components/ui/Checkbox';
import { Popover } from '@/components/ui/Popover';
import { Tag } from '@/components/ui/Tag';
import type { HomeItem } from '@/domain/assignment-status';
import { formatDue } from '@/domain/format-due';
import type { ItemFlags } from '@/domain/item-flags';
import type { TaskStatus } from './status-queue';

export type TaskCourse = { id: string; name: string; color: string; moodle_url: string | null };

const STATUS_LABEL: Record<'not_started' | 'in_progress', string> = {
  not_started: 'לא התחלתי',
  in_progress: 'בעבודה',
};

/** Only an https Moodle link is ever rendered (sync writes them; a student-saved course link is checked again here). */
export function safeMoodleUrl(url: string | null | undefined): string | null {
  return url && /^https:\/\/moodle27\.braude\.ac\.il\/[^\s]*$/i.test(url) ? url : null;
}

/** The item's own link, else its course's: the place in Moodle to go to for this item. */
export function itemMoodleUrl(item: HomeItem, course: TaskCourse | undefined): string | null {
  return safeMoodleUrl(item.moodle_url) ?? safeMoodleUrl(course?.moodle_url);
}

export type TaskRowProps = {
  item: HomeItem;
  course: TaskCourse | undefined;
  /** The box shows ✓ (a done item, or one fading out on its way to "הושלמו"). */
  checked: boolean;
  overdue: boolean;
  /** "חדש" / "המועד השתנה" since the student last saw the item. */
  flags?: ItemFlags;
  /** Fading out (200ms) before moving to "הושלמו". */
  leaving?: boolean;
  onToggle: (checked: boolean, viaKeyboard: boolean) => void;
  onStatus: (status: TaskStatus) => void;
  /** Extra actions at the end of the menu (e.g. "ערוך" for a manual item). */
  menuExtra?: (close: () => void) => ReactNode;
};

const spaced = (node: ReactNode) => (
  <>
    {' '}
    {node}
  </>
);

/**
 * One item: a done checkbox; the title, which opens the item in Moodle; its tags; course and due
 * date; and a small menu for the status ("בעבודה" also shows as a tag, "לא התחלתי" is the quiet default).
 */
export function TaskRow({ item, course, checked, overdue, flags, leaving = false, onToggle, onStatus, menuExtra }: TaskRowProps) {
  const open = item.status === 'not_started' || item.status === 'in_progress';
  const status = open ? (item.status as 'not_started' | 'in_progress') : null;
  const url = itemMoodleUrl(item, course);
  const titleText = <bdi>{item.title}</bdi>;

  return (
    <li data-task-row="" data-task-id={item.id} data-leaving={leaving ? '' : undefined} className="task-row flex items-start gap-1 py-1.5">
      <Checkbox checked={checked} label={`סימון השלמה: ${item.title}`} hideLabel onCheckedChange={onToggle} className="shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col py-2.5">
        <p className={`font-medium ${checked ? 'text-text-muted line-through decoration-1' : ''}`}>
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-separator decoration-2 underline-offset-4 hover:decoration-current"
            >
              {titleText}
              <svg aria-hidden="true" viewBox="0 0 16 16" className="ms-1 inline-block size-3.5 align-[-1px] text-text-muted" fill="none">
                <path d="M6 3H3.5A.5.5 0 003 3.5v9a.5.5 0 00.5.5h9a.5.5 0 00.5-.5V10M9 3h4v4M13 3L7.5 8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="sr-only"> (נפתח ב־Moodle בחלון חדש)</span>
            </a>
          ) : (
            titleText
          )}
          {flags?.isNew ? spaced(<Tag tone="accent">חדש</Tag>) : null}
          {overdue ? spaced(<Tag tone="danger">באיחור</Tag>) : null}
          {flags?.movedFrom ? spaced(<Tag tone="warning">המועד השתנה</Tag>) : null}
          {status === 'in_progress' ? spaced(<Tag tone="accent">בעבודה</Tag>) : null}
          {item.kind === 'task' ? spaced(<Tag>משימה</Tag>) : item.is_manual_date ? spaced(<Tag>מועד ידני</Tag>) : null}
          {item.missing_since ? spaced(<Tag>לא הופיע בייצוא האחרון</Tag>) : null}
        </p>
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-text-muted">
          {course ? (
            <>
              {/* The dot and the name wrap as one unit, so the dot never sits alone on a line. */}
              <span className="inline-flex min-w-0 items-center gap-x-1.5">
                <span aria-hidden="true" className="inline-block size-2.5 shrink-0 rounded-full" style={{ backgroundColor: course.color }} />
                <bdi>{course.name}</bdi>
              </span>
              <span aria-hidden="true" className="max-sm:hidden">
                ·
              </span>
            </>
          ) : null}
          {item.topic ? (
            <>
              <bdi>{item.topic}</bdi>
              <span aria-hidden="true" className="max-sm:hidden">
                ·
              </span>
            </>
          ) : null}
          {/* On a phone the date takes its own line, so no separator dangles at a line start. */}
          <span className="tabular-nums max-sm:basis-full">
            {formatDue(item.due_at, item.due_has_time)}
            {flags?.movedFrom ? <span className="text-warning"> · היה {formatDue(flags.movedFrom)}</span> : null}
          </span>
        </p>
      </div>
      {status ? (
        <Popover
          trigger={
            <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0" fill="currentColor">
              <circle cx="3" cy="8" r="1.4" />
              <circle cx="8" cy="8" r="1.4" />
              <circle cx="13" cy="8" r="1.4" />
            </svg>
          }
          triggerLabel={`${STATUS_LABEL[status]}, אפשרויות עבור ${item.title}`}
          triggerVariant="ghost"
          triggerClassName="shrink-0 min-w-11 px-0 text-text-muted"
          label={`אפשרויות עבור ${item.title}`}
        >
          {(close) => (
            <div className="flex flex-col gap-1">
              <div role="group" aria-label="מצב" className="flex flex-col">
                {(['not_started', 'in_progress'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={status === s}
                    onClick={() => {
                      close();
                      if (s !== status) onStatus(s);
                    }}
                    className="pressable flex min-h-11 items-center justify-between gap-4 rounded-lg px-3 text-start aria-pressed:font-semibold aria-pressed:text-accent"
                  >
                    {STATUS_LABEL[s]}
                    <span aria-hidden="true" className={status === s ? '' : 'invisible'}>
                      ✓
                    </span>
                  </button>
                ))}
              </div>
              {menuExtra ? <div className="flex flex-col border-t border-separator pt-1">{menuExtra(close)}</div> : null}
            </div>
          )}
        </Popover>
      ) : null}
    </li>
  );
}
