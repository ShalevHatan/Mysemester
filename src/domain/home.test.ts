import { describe, expect, it } from 'vitest';
import type { HomeItem } from './assignment-status';
import { homeDoneSince, homeExamsFrom, homeView, type HomeInput } from './home';
import { sourceHealth } from './source-health';

const NOW = Date.parse('2026-12-02T10:00:00Z'); // Wednesday 12:00 in Jerusalem

const item = (over: Partial<HomeItem> & { id: string; course_id: string }): HomeItem => ({
  title: 'מטלה',
  kind: 'assignment',
  due_at: '2026-12-05T21:59:00Z',
  status: 'not_started',
  pre_connection: false,
  missing_since: null,
  source: 'moodle',
  is_manual_date: false,
  removed_at: null,
  ...over,
});

const COURSES = [
  { id: 'a', name: 'אלגוריתמים', code: '61761', color: '#111111', moodle_url: null },
  { id: 'b', name: 'בינה מלאכותית', code: null, color: '#222222', moodle_url: null },
];

const emptyPlan = (courses = COURSES): HomeInput['plan'] => ({
  failed: false,
  input: {
    courses: courses.map((c) => ({ id: c.id, name: c.name, color: c.color })),
    sessions: [],
    exams: [],
    blocks: [],
    exceptions: [],
    allocations: [],
    assignments: [],
    sheets: [],
    sessionHides: [],
  },
});

/** A student who signed in and connected nothing. */
const nothing = (over: Partial<HomeInput> = {}): HomeInput => ({
  isDemo: false,
  welcome: 'seen',
  moodle: { failed: false, source: null },
  yedion: { failed: false, connected: false },
  courses: { failed: false, rows: [] },
  items: { failed: false, rows: [] },
  sheets: [],
  exams: [],
  terms: [{ label: 'סמסטר א׳', starts_on: '2026-10-18', ends_on: '2027-01-29' }],
  plan: emptyPlan([]),
  ...over,
});

/** The Moodle source of a connected student, synced an hour before NOW. */
const MOODLE = sourceHealth(
  'moodle',
  { created_at: '2026-11-01T08:00:00Z', status: 'active', last_success_at: '2026-12-02T09:00:00Z', last_error_code: null },
  NOW,
);

/** A student with Moodle connected, two courses and a few items. */
const connected = (over: Partial<HomeInput> = {}): HomeInput =>
  nothing({
    moodle: { failed: false, source: MOODLE },
    courses: { failed: false, rows: COURSES },
    items: {
      failed: false,
      rows: [
        item({ id: 'late', course_id: 'a', title: 'מאחרת', due_at: '2026-12-01T21:59:00Z' }),
        item({ id: 'soon', course_id: 'a', title: 'בקרוב' }),
        item({ id: 'before', course_id: 'a', pre_connection: true, due_at: '2026-10-20T10:00:00Z' }),
        item({ id: 'b1', course_id: 'b', title: 'ב', due_at: '2026-12-20T21:59:00Z', due_has_time: false }),
      ],
    },
    sheets: [
      { id: 's1', course_id: 'b', label: 'דף 1', topic: 'גבולות', done_at: '2026-11-25T10:00:00Z' },
      { id: 's2', course_id: 'b', label: 'דף 2', done_at: '2026-11-30T10:00:00Z' },
    ],
    exams: [
      { id: 'e1', course_id: 'b', kind: 'moed_a', moed: 1, starts_at: '2026-12-07T07:00:00Z', location: 'M-218' },
      { id: 'e2', course_id: 'a', kind: 'moed_a', moed: 1, starts_at: '2027-02-10T07:00:00Z', location: null },
    ],
    plan: emptyPlan(),
    ...over,
  });

describe('homeView: which screen the student gets', () => {
  it('shows the first steps to a student with no source and no items', () => {
    const view = homeView(nothing(), NOW);
    expect(view.mode).toBe('first-steps');
  });

  it('sends a first sign-in with nothing connected to the guide', () => {
    expect(homeView(nothing({ welcome: 'pending' }), NOW)).toEqual({ mode: 'guide' });
  });

  it('never sends a demo account to the guide', () => {
    expect(homeView(nothing({ welcome: 'pending', isDemo: true }), NOW).mode).toBe('first-steps');
  });

  it('never sends to the guide when the profile could not be read', () => {
    expect(homeView(nothing({ welcome: 'unknown' }), NOW).mode).toBe('first-steps');
  });

  it('shows the full home, not the first steps, once any source is connected', () => {
    expect(homeView(nothing({ yedion: { failed: false, connected: true } }), NOW).mode).toBe('ready');
    expect(homeView(connected({ items: { failed: false, rows: [] } }), NOW).mode).toBe('ready');
  });

  it('shows the full home when items exist without a source (a disconnected student)', () => {
    const view = homeView(nothing({ courses: { failed: false, rows: COURSES }, items: { failed: false, rows: [item({ id: 'x', course_id: 'a' })] } }), NOW);
    expect(view.mode).toBe('ready');
  });

  it.each<[string, Partial<HomeInput>]>([
    ['the items', { items: { failed: true, rows: [] } }],
    ['the courses', { courses: { failed: true, rows: [] } }],
    ['the Moodle source', { moodle: { failed: true, source: null } }],
    ['the Yedion source', { yedion: { failed: true, connected: false } }],
  ])('never shows the first steps (or the guide) when %s failed to load', (_what, over) => {
    expect(homeView(nothing({ welcome: 'pending', ...over }), NOW).mode).toBe('ready');
  });
});

describe('homeView: the header', () => {
  it('names the current semester and offers quick add for the courses', () => {
    const view = homeView(connected(), NOW);
    if (view.mode !== 'ready') throw new Error('expected the full home');
    expect(view.header.termLabel).toBe('סמסטר א׳');
    expect(view.header.quickAdd?.courses).toEqual([
      { id: 'a', name: 'אלגוריתמים' },
      { id: 'b', name: 'בינה מלאכותית' },
    ]);
    // Study time can be planned for each course.
    expect(view.header.quickAdd?.targets).toEqual([
      { kind: 'course', id: 'a', label: 'אלגוריתמים' },
      { kind: 'course', id: 'b', label: 'בינה מלאכותית' },
    ]);
    expect(view.today).toBe('2026-12-02');
  });

  it('has no quick add when the courses failed to load', () => {
    const view = homeView(connected({ courses: { failed: true, rows: [] } }), NOW);
    if (view.mode !== 'ready') throw new Error('expected the full home');
    expect(view.header.quickAdd).toBeNull();
  });

  it('has the header on the first steps too', () => {
    const view = homeView(nothing(), NOW);
    if (view.mode !== 'first-steps') throw new Error('expected the first steps');
    expect(view.header.termLabel).toBe('סמסטר א׳');
  });
});

describe('homeView: the tasks card', () => {
  it('passes the items and courses on, with the Moodle source and when it was connected', () => {
    const view = homeView(connected(), NOW);
    if (view.mode !== 'ready') throw new Error('expected the full home');
    expect(view.tasks.items.map((i) => i.id)).toEqual(['late', 'soon', 'before', 'b1']);
    expect(view.tasks.courses).toEqual(COURSES);
    expect(view.tasks.source).toEqual({ lastSuccessAt: '2026-12-02T09:00:00Z', stale: false, accessLost: false });
    expect(view.tasks.connectedAt).toBe('2026-11-01T08:00:00Z');
    expect(view.tasks.loadFailed).toBe(false);
  });

  it('says when the visitor is a demo account, which cannot connect a source', () => {
    const demo = homeView({ ...connected(), isDemo: true }, NOW);
    const student = homeView(connected(), NOW);
    if (demo.mode !== 'ready' || student.mode !== 'ready') throw new Error('expected the full home');
    expect(demo.tasks.demo).toBe(true);
    expect(student.tasks.demo).toBe(false);
  });

  it('has no source when Moodle is not connected', () => {
    const view = homeView(nothing({ yedion: { failed: false, connected: true } }), NOW);
    if (view.mode !== 'ready') throw new Error('expected the full home');
    expect(view.tasks.source).toBeNull();
    expect(view.tasks.connectedAt).toBeNull();
  });

  it.each<[string, Partial<HomeInput>]>([
    ['the items', { items: { failed: true, rows: [] } }],
    ['the courses', { courses: { failed: true, rows: [] } }],
    ['the Moodle source', { moodle: { failed: true, source: null } }],
  ])('says the load failed when %s failed', (_what, over) => {
    const view = homeView(connected(over), NOW);
    if (view.mode !== 'ready') throw new Error('expected the full home');
    expect(view.tasks.loadFailed).toBe(true);
  });

  it('counts the items from before connecting, and none when the load failed', () => {
    const ok = homeView(connected(), NOW);
    const failed = homeView(connected({ moodle: { failed: true, source: null } }), NOW);
    if (ok.mode !== 'ready' || failed.mode !== 'ready') throw new Error('expected the full home');
    expect(ok.preConnectionCount).toBe(1);
    expect(failed.preConnectionCount).toBe(0);
  });
});

describe('homeView: the week plan', () => {
  it('lays out this week, Sunday to Saturday', () => {
    const view = homeView(connected(), NOW);
    if (view.mode !== 'ready') throw new Error('expected the full home');
    expect(view.planFailed).toBe(false);
    expect(view.week?.days).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
  });

  it('has no week when the plan failed to load, and still offers study time for the courses', () => {
    const plan = { ...emptyPlan(), failed: true };
    plan.input.assignments = [{ id: 'soon', course_id: 'a', title: 'בקרוב', kind: 'assignment', due_at: '2026-12-05T21:59:00Z', status: 'not_started', removed_at: null }];
    const view = homeView(connected({ plan }), NOW);
    if (view.mode !== 'ready') throw new Error('expected the full home');
    expect(view.week).toBeNull();
    expect(view.planFailed).toBe(true);
    expect(view.header.quickAdd?.targets.map((t) => t.kind)).toEqual(['course', 'course']);
  });
});

describe('homeView: the courses table', () => {
  it('has one course summary per course: state, next item, exam this month and the practice done', () => {
    const view = homeView(connected(), NOW);
    if (view.mode !== 'ready') throw new Error('expected the full home');
    const [a, b] = view.courses;
    expect(a).toMatchObject({ id: 'a', state: 'דורש תשומת לב', examThisMonth: false, practice: [] });
    expect(a.next).toMatchObject({ title: 'מאחרת', dueAt: '2026-12-01T21:59:00Z', overdue: true });
    expect(b).toMatchObject({ id: 'b', state: 'בקצב', examThisMonth: true });
    expect(b.next).toMatchObject({ title: 'ב', dueHasTime: false, overdue: false });
    expect(b.practice.map((p) => p.id)).toEqual(['s2', 's1']);
  });

  it('knows the next exam even when it is more than a month away', () => {
    const view = homeView(connected(), NOW);
    if (view.mode !== 'ready') throw new Error('expected the full home');
    expect(view.courses[0].exam).toMatchObject({ id: 'e2', days: 70 });
  });

  it('has no course rows when the courses failed to load', () => {
    const view = homeView(connected({ courses: { failed: true, rows: [] } }), NOW);
    if (view.mode !== 'ready') throw new Error('expected the full home');
    expect(view.courses).toEqual([]);
  });
});

describe('what the home reads', () => {
  it('lists done items from the start of this week: Sunday 00:00 UTC less three hours', () => {
    // Wednesday 2.12 is in the week of Sunday 29.11; 21:00 UTC on Saturday is at or before
    // Sunday 00:00 in Jerusalem in both summer and winter time.
    expect(homeDoneSince(NOW)).toBe('2026-11-28T21:00:00.000Z');
  });

  it('reads exams from a day before now, with no end', () => {
    expect(homeExamsFrom(NOW)).toBe('2026-12-01T10:00:00.000Z');
  });
});
