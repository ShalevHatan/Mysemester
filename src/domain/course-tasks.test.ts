import { describe, expect, it } from 'vitest';
import type { HomeItem } from './assignment-status';
import { courseTasks } from './course-tasks';

const NOW = Date.parse('2026-12-02T10:00:00Z');

const item = (id: string, due: string, over: Partial<HomeItem> = {}): HomeItem => ({
  id,
  course_id: 'c1',
  title: id,
  kind: 'assignment',
  due_at: due,
  status: 'not_started',
  pre_connection: false,
  missing_since: null,
  source: 'moodle',
  is_manual_date: false,
  ...over,
});
const sheet = (id: string, done = false) => ({ id, label: id, done_at: done ? '2026-12-01T08:00:00Z' : null });

describe('courseTasks', () => {
  it('lists open assignments and quizzes by due date, then open sheets in their own order', () => {
    const { open } = courseTasks(
      [item('late', '2026-12-10T10:00:00Z'), item('quiz', '2026-12-05T10:00:00Z', { kind: 'quiz_close' }), item('early', '2026-12-03T10:00:00Z')],
      [sheet('s2'), sheet('s1')],
      NOW,
    );
    expect(open.map((r) => [r.type, r.id])).toEqual([
      ['assignment', 'early'],
      ['quiz', 'quiz'],
      ['assignment', 'late'],
      ['sheet', 's2'],
      ['sheet', 's1'],
    ]);
  });

  it('gives each item row the status shown to the student', () => {
    const { open } = courseTasks(
      [item('over', '2026-12-01T10:00:00Z'), item('working', '2026-12-09T10:00:00Z', { status: 'in_progress' })],
      [],
      NOW,
    );
    expect(open.map((r) => (r.type === 'sheet' ? null : r.status))).toEqual(['עבר המועד, לא סומנה', 'בעבודה']);
  });

  it('keeps quiz openings, removed items and pre-connection items out of the open list', () => {
    const { open, counts } = courseTasks(
      [
        item('opening', '2026-12-05T10:00:00Z', { kind: 'quiz_open' }),
        item('removed', '2026-12-05T10:00:00Z', { removed_at: '2026-12-01T00:00:00Z' }),
        item('before', '2026-11-01T10:00:00Z', { pre_connection: true }),
        item('real', '2026-12-05T10:00:00Z'),
      ],
      [],
      NOW,
    );
    expect(open.map((r) => r.id)).toEqual(['real']);
    expect(counts).toEqual({ all: 1, assignments: 1, sheets: 0 });
  });

  it('puts done items and closed sheets under done, items first', () => {
    const { open, done } = courseTasks(
      [item('a', '2026-12-05T10:00:00Z', { status: 'done' }), item('b', '2026-12-04T10:00:00Z', { status: 'not_relevant' }), item('c', '2026-12-06T10:00:00Z')],
      [sheet('closed', true), sheet('openSheet')],
      NOW,
    );
    expect(open.map((r) => r.id)).toEqual(['c', 'openSheet']);
    expect(done.map((r) => [r.type, r.id])).toEqual([
      ['assignment', 'b'],
      ['assignment', 'a'],
      ['sheet', 'closed'],
    ]);
  });

  it('counts the open rows: quizzes with the assignments, sheets apart', () => {
    const { counts } = courseTasks(
      [item('a', '2026-12-05T10:00:00Z'), item('q', '2026-12-05T11:00:00Z', { kind: 'quiz_close' }), item('d', '2026-12-05T10:00:00Z', { status: 'done' })],
      [sheet('s1'), sheet('s2'), sheet('s3', true)],
      NOW,
    );
    expect(counts).toEqual({ all: 4, assignments: 2, sheets: 2 });
  });

  it('is empty for a course with nothing', () => {
    expect(courseTasks([], [], NOW)).toEqual({ open: [], done: [], counts: { all: 0, assignments: 0, sheets: 0 } });
  });
});
