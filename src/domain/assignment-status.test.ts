import { describe, expect, it } from 'vitest';
import { displayStatus, homeGroups, type HomeItem } from './assignment-status';

// Wednesday 2.12.2026, 12:00 Jerusalem (UTC+2)
const NOW = new Date('2026-12-02T10:00:00Z');

let n = 0;
/** An item with defaults; each test overrides what it is about. */
function item(over: Partial<HomeItem>): HomeItem {
  n += 1;
  return {
    id: `i${n}`,
    course_id: 'c1',
    title: 't',
    kind: 'assignment',
    due_at: '2026-12-03T10:00:00Z',
    status: 'not_started',
    pre_connection: false,
    missing_since: null,
    source: 'moodle',
    is_manual_date: false,
    ...over,
  };
}
/** The ids, in order. */
const ids = (xs: HomeItem[]) => xs.map((x) => x.id);

describe('displayStatus', () => {
  it('maps stored statuses', () => {
    expect(displayStatus(item({ status: 'not_started' }), NOW)).toBe('לא התחלתי');
    expect(displayStatus(item({ status: 'in_progress' }), NOW)).toBe('בעבודה');
    expect(displayStatus(item({ status: 'done' }), NOW)).toBe('סומנה כהושלמה');
  });
  it('not_relevant counts as done', () => {
    expect(displayStatus(item({ status: 'not_relevant' }), NOW)).toBe('סומנה כהושלמה');
  });
  it('is computed as overdue when open and past due', () => {
    const past = '2026-12-01T10:00:00Z';
    expect(displayStatus(item({ due_at: past }), NOW)).toBe('עבר המועד, לא סומנה');
    expect(displayStatus(item({ due_at: past, status: 'in_progress' }), NOW)).toBe('עבר המועד, לא סומנה');
    expect(displayStatus(item({ due_at: past, status: 'done' }), NOW)).toBe('סומנה כהושלמה');
  });
  it('pre_connection items are never overdue', () => {
    expect(displayStatus(item({ due_at: '2026-11-01T10:00:00Z', pre_connection: true }), NOW)).toBe('לא התחלתי');
  });
});

describe('homeGroups', () => {
  it('splits overdue / today / week / done', () => {
    const overdue = item({ due_at: '2026-12-01T10:00:00Z' });
    const today = item({ due_at: '2026-12-02T15:00:00Z' });
    const week = item({ due_at: '2026-12-04T10:00:00Z' });
    const later = item({ due_at: '2026-12-10T10:00:00Z' });
    const done = item({ status: 'done' });
    const g = homeGroups([later, week, today, overdue, done], NOW);
    expect(ids(g.overdue)).toEqual([overdue.id]);
    expect(ids(g.today)).toEqual([today.id]);
    expect(ids(g.week)).toEqual([week.id]);
    expect(ids(g.done)).toEqual([done.id]);
    expect(g.preConnection).toEqual([]);
  });
  it('an item due earlier today, viewed later today, is overdue not today', () => {
    const x = item({ due_at: '2026-12-02T06:00:00Z' });
    const g = homeGroups([x], NOW);
    expect(ids(g.overdue)).toEqual([x.id]);
    expect(g.today).toEqual([]);
  });
  it('sorts each group by due_at', () => {
    const a = item({ due_at: '2026-12-04T10:00:00Z' });
    const b = item({ due_at: '2026-12-03T10:00:00Z' });
    expect(ids(homeGroups([a, b], NOW).week)).toEqual([b.id, a.id]);
  });
  it('treats not_relevant as done', () => {
    const x = item({ status: 'not_relevant', due_at: '2026-11-01T10:00:00Z' });
    const g = homeGroups([x], NOW);
    expect(ids(g.done)).toEqual([x.id]);
    expect(g.overdue).toEqual([]);
  });
  it('pre_connection past-due open items go to preConnection, not overdue', () => {
    const x = item({ pre_connection: true, due_at: '2026-11-01T10:00:00Z' });
    const g = homeGroups([x], NOW);
    expect(ids(g.preConnection)).toEqual([x.id]);
    expect(g.overdue).toEqual([]);
  });
  it('excludes quiz_open everywhere', () => {
    const g = homeGroups(
      [
        item({ kind: 'quiz_open', due_at: '2026-12-02T15:00:00Z' }),
        item({ kind: 'quiz_open', due_at: '2026-11-01T10:00:00Z' }),
        item({ kind: 'quiz_open', status: 'done' }),
      ],
      NOW,
    );
    expect(Object.values(g).flat()).toEqual([]);
  });
  it('week runs through Saturday; the next Sunday is out', () => {
    const sat = item({ due_at: '2026-12-05T21:59:00Z' }); // Sat 23:59 Jerusalem
    const sun = item({ due_at: '2026-12-05T22:00:00Z' }); // Sun 00:00 Jerusalem
    const g = homeGroups([sat, sun], NOW);
    expect(ids(g.week)).toEqual([sat.id]);
    expect(Object.values(g).flat().map((x) => x.id)).not.toContain(sun.id);
  });
  it('on Friday and Saturday the coming week has its own group, Sunday through Saturday', () => {
    const items = [
      item({ id: 'sun', due_at: '2026-12-06T21:59:00Z' }),
      item({ id: 'sat', due_at: '2026-12-12T21:59:00Z' }),
      item({ id: 'after', due_at: '2026-12-13T21:59:00Z' }),
    ];
    // Friday 4.12 at 10:00 and Saturday 5.12 at 20:00, Jerusalem.
    for (const now of ['2026-12-04T08:00:00Z', '2026-12-05T18:00:00Z']) {
      const g = homeGroups(items, new Date(now));
      expect(g.nextWeek.map((i) => i.id), now).toEqual(['sun', 'sat']);
      expect(g.week, now).toEqual([]);
    }
  });

  it('from Sunday to Thursday there is no next-week group', () => {
    const next = [item({ id: 'sun', due_at: '2026-12-13T21:59:00Z' })];
    for (const now of ['2026-12-06T08:00:00Z', '2026-12-10T21:00:00Z']) {
      expect(homeGroups(next, new Date(now)).nextWeek, now).toEqual([]);
    }
  });

  it('an item in progress that is due after the groups above has its own group', () => {
    const working = item({ status: 'in_progress', due_at: '2026-12-20T10:00:00Z' });
    const sooner = item({ status: 'in_progress', due_at: '2026-12-10T10:00:00Z' });
    const untouched = item({ due_at: '2026-12-10T10:00:00Z' });
    const g = homeGroups([working, sooner, untouched], NOW);
    expect(ids(g.inProgress)).toEqual([sooner.id, working.id]);
    expect(Object.values(g).flat().map((x) => x.id)).not.toContain(untouched.id);
  });
  it('an item in progress that already has a group stays there, once', () => {
    const overdue = item({ status: 'in_progress', due_at: '2026-12-01T10:00:00Z' });
    const today = item({ status: 'in_progress', due_at: '2026-12-02T15:00:00Z' });
    const week = item({ status: 'in_progress', due_at: '2026-12-04T10:00:00Z' });
    const g = homeGroups([overdue, today, week], NOW);
    expect(g.inProgress).toEqual([]);
    expect([ids(g.overdue), ids(g.today), ids(g.week)]).toEqual([[overdue.id], [today.id], [week.id]]);
    // Friday: next week's item is in "השבוע הבא", only the one after it is here.
    const next = item({ status: 'in_progress', due_at: '2026-12-08T10:00:00Z' });
    const after = item({ status: 'in_progress', due_at: '2026-12-15T10:00:00Z' });
    const friday = homeGroups([next, after], new Date('2026-12-04T08:00:00Z'));
    expect(ids(friday.nextWeek)).toEqual([next.id]);
    expect(ids(friday.inProgress)).toEqual([after.id]);
  });
  it('midnight boundaries: 23:59 today is today, 00:00 tomorrow is week', () => {
    const late = item({ due_at: '2026-12-02T21:59:00Z' });
    const tomorrow = item({ due_at: '2026-12-02T22:00:00Z' });
    const g = homeGroups([late, tomorrow], NOW);
    expect(ids(g.today)).toEqual([late.id]);
    expect(ids(g.week)).toEqual([tomorrow.id]);
  });
  it('an item due at 23:59 yesterday is overdue just after midnight', () => {
    const x = item({ due_at: '2026-12-02T21:59:00Z' });
    const g = homeGroups([x], new Date('2026-12-02T22:00:00Z'));
    expect(ids(g.overdue)).toEqual([x.id]);
  });
  it('respects the DST day (27.3.2026)', () => {
    const now = new Date('2026-03-27T08:00:00Z'); // Friday
    const x = item({ due_at: '2026-03-27T20:59:00Z' }); // 23:59 local (UTC+3)
    const y = item({ due_at: '2026-03-27T21:00:00Z' }); // Saturday 00:00
    const g = homeGroups([x, y], now);
    expect(ids(g.today)).toEqual([x.id]);
    expect(ids(g.week)).toEqual([y.id]);
  });
  it('ignores removed items defensively', () => {
    const x = { ...item({}), removed_at: '2026-11-01T00:00:00Z' } as HomeItem;
    expect(Object.values(homeGroups([x], NOW)).flat()).toEqual([]);
  });
});
