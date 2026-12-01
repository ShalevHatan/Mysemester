import { Checkbox } from '@/components/ui/Checkbox';
import { Popover } from '@/components/ui/Popover';
import { Tag } from '@/components/ui/Tag';
import type { HomeItem } from '@/domain/assignment-status';
import { formatDue } from '@/domain/format-due';
import type { TaskStatus } from './status-queue';

export type TaskCourse = { id: string; name: string; color: string; moodle_url: string | null };

const STATUS_LABEL: Record<'not_started' | 'in_progress', string> = {
  not_started: 'לא התחלתי',
  in_progress: 'בעבודה',
};

/** Only an https link is ever rendered (the URL is stored per course, not checked anywhere else). */
function safeMoodleUrl(url: string | null): string | null {
  return url && /^https:\/\/[^\s]+$/i.test(url) ? url : null;
}

export type TaskRowProps = {
  item: HomeItem;
  course: TaskCourse | undefined;
  /** The box shows ✓ (a done item, or one fading out on its way to "הושלמו"). */
  checked: boolean;
  overdue: boolean;
  /** Fading out (200ms) before moving to "הושלמו". */
  leaving?: boolean;
  onToggle: (checked: boolean, viaKeyboard: boolean) => void;
  onStatus: (status: TaskStatus) => void;
};

/** One item: a done checkbox, title and tags, course and due date, and a status menu. */
export function TaskRow({ item, course, checked, overdue, leaving = false, onToggle, onStatus }: TaskRowProps) {
  const open = item.status === 'not_started' || item.status === 'in_progress';
  const status = open ? (item.status as 'not_started' | 'in_progress') : null;
  const moodleUrl = safeMoodleUrl(course?.moodle_url ?? null);

  return (
    <li data-task-row="" data-task-id={item.id} data-leaving={leaving ? '' : undefined} className="task-row flex items-start gap-1 py-1.5">
      <Checkbox checked={checked} label={`סימון השלמה: ${item.title}`} hideLabel onCheckedChange={onToggle} className="shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col py-2.5">
        <p className={`font-medium ${checked ? 'text-text-muted line-through decoration-1' : ''}`}>
          <bdi>{item.title}</bdi>
          {overdue ? (
            <>
              {' '}
              <Tag tone="danger">באיחור</Tag>
            </>
          ) : null}
          {item.is_manual_date ? (
            <>
              {' '}
              <Tag>מועד ידני</Tag>
            </>
          ) : null}
          {item.missing_since ? (
            <>
              {' '}
              <Tag>לא הופיע בייצוא האחרון</Tag>
            </>
          ) : null}
        </p>
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-text-muted">
          {course ? (
            <>
              <span aria-hidden="true" className="inline-block size-2.5 shrink-0 rounded-full" style={{ backgroundColor: course.color }} />
              <bdi>{course.name}</bdi>
              <span aria-hidden="true" className="max-sm:hidden">
                ·
              </span>
            </>
          ) : null}
          {/* On a phone the date takes its own line, so no separator dangles at a line start. */}
          <span className="tabular-nums max-sm:basis-full">{formatDue(item.due_at)}</span>
        </p>
      </div>
      {status ? (
        <Popover
          trigger={
            <>
              {STATUS_LABEL[status]}
              <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none">
                <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </>
          }
          triggerLabel={`${STATUS_LABEL[status]}, אפשרויות עבור ${item.title}`}
          triggerVariant="ghost"
          // A hairline and a chevron: it reads as a menu, not a link.
          triggerClassName="shrink-0 gap-1 border border-separator px-3 text-sm"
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
              {moodleUrl ? (
                <div className="flex flex-col border-t border-separator px-3 pt-2 pb-1">
                  <a
                    href={moodleUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-4"
                  >
                    פתח את הקורס ב־Moodle
                  </a>
                  <p className="text-sm text-text-muted">ייתכן שתתבקש להתחבר למודל</p>
                </div>
              ) : null}
            </div>
          )}
        </Popover>
      ) : null}
    </li>
  );
}
