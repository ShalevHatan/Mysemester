import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { examLabel, UpcomingExams, upcomingExams, type UpcomingExam } from './UpcomingExams';

// Tuesday 1.12.2026, 14:00 in Jerusalem.
const NOW = Date.parse('2026-12-01T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

const exam = (over: Partial<UpcomingExam> = {}): UpcomingExam => ({
  id: 'e1',
  course_id: 'c1',
  kind: 'moed_a',
  moed: 1,
  starts_at: '2026-12-18T07:00:00Z',
  location: '218 M-M בראודה',
  registered: true,
  missing_since: null,
  ...over,
});
const courses = [{ id: 'c1', name: 'כריית נתונים ומערכות לומדות' }];

describe('examLabel', () => {
  it.each([
    [{ kind: 'midterm', moed: 1 }, 'בוחן אמצע'],
    [{ kind: 'midterm', moed: null }, 'בוחן אמצע'],
    [{ kind: 'midterm', moed: 2 }, 'בוחן אמצע — מועד ב׳'],
    [{ kind: 'midterm', moed: 3 }, 'בוחן אמצע — מועד ג׳'],
    [{ kind: 'moed_a', moed: 1 }, 'מועד א׳'],
    [{ kind: 'moed_a', moed: null }, 'מועד א׳'],
    [{ kind: 'moed_b', moed: 2 }, 'מועד ב׳'],
    [{ kind: 'moed_b', moed: null }, 'מועד ב׳'],
    [{ kind: 'other', moed: null }, 'מבחן'],
    [{ kind: 'other', moed: 1 }, 'מבחן'],
    [{ kind: 'something_new', moed: null }, 'מבחן'],
  ])('%o -> %s', (input, label) => {
    expect(examLabel(input)).toBe(label);
  });
});

describe('upcomingExams', () => {
  it('keeps exams from today up to 60 days ahead, in order', () => {
    const list = upcomingExams(
      [
        exam({ id: 'later', starts_at: new Date(NOW + 30 * DAY).toISOString() }),
        exam({ id: 'today-earlier', starts_at: '2026-12-01T06:00:00Z' }),
        exam({ id: 'day-60', starts_at: new Date(NOW + 60 * DAY).toISOString() }),
        exam({ id: 'soon', starts_at: new Date(NOW + DAY).toISOString() }),
      ],
      NOW,
    );
    expect(list.map((e) => e.id)).toEqual(['today-earlier', 'soon', 'later', 'day-60']);
  });

  it('drops yesterday and anything past 60 days', () => {
    const list = upcomingExams(
      [
        exam({ id: 'yesterday', starts_at: '2026-11-30T20:00:00Z' }),
        exam({ id: 'day-61', starts_at: new Date(NOW + 61 * DAY).toISOString() }),
        exam({ id: 'kept' }),
      ],
      NOW,
    );
    expect(list.map((e) => e.id)).toEqual(['kept']);
  });

  it('keeps a future exam missing from the latest Yedion export (never hidden silently)', () => {
    const list = upcomingExams(
      [exam({ id: 'missing', missing_since: '2026-11-30T10:00:00Z' }), exam({ id: 'kept', starts_at: '2026-12-20T07:00:00Z' })],
      NOW,
    );
    expect(list.map((e) => e.id)).toEqual(['missing', 'kept']);
  });

  it('treats today in Jerusalem, not UTC: 23:30 UTC on 30.11 is already 1.12 locally', () => {
    const list = upcomingExams([exam({ id: 'local-today', starts_at: '2026-11-30T23:30:00Z' })], NOW);
    expect(list.map((e) => e.id)).toEqual(['local-today']);
  });
});

describe('UpcomingExams', () => {
  const render = (exams: UpcomingExam[]) =>
    renderToStaticMarkup(createElement(UpcomingExams, { exams, courses, loadFailed: false, now: NOW }));

  it('shows course, label, full date and location', () => {
    const html = render([exam({ kind: 'midterm', moed: 1 })]);
    expect(html).toContain('מבחנים קרובים');
    expect(html).toContain('כריית נתונים ומערכות לומדות');
    expect(html).toContain('בוחן אמצע');
    expect(html).toContain('שישי 18.12, 09:00');
    expect(html).toContain('218 M-M בראודה');
    expect(html).not.toContain('לא רשום');
    expect(html).not.toContain('מיקום טרם נקבע');
  });

  it('says the location is not set yet, and marks an exam the student is not registered for', () => {
    const html = render([exam({ location: null, registered: false })]);
    expect(html).toContain('מיקום טרם נקבע');
    expect(html).toContain('לא רשום');
  });

  it('does not mark unknown registration as not registered', () => {
    expect(render([exam({ registered: null })])).not.toContain('לא רשום');
  });

  it('renders nothing when there are no upcoming exams', () => {
    expect(render([])).toBe('');
    expect(render([exam({ starts_at: '2026-11-29T07:00:00Z', missing_since: '2026-11-28T10:00:00Z' })])).toBe('');
  });

  it('tags an exam missing from the latest export in text, after a space', () => {
    const html = render([exam({ missing_since: '2026-11-30T10:00:00Z' })]);
    expect(html).toContain('כריית נתונים ומערכות לומדות');
    expect(html).toMatch(/מועד א׳ <span[^>]*>לא הופיע בייצוא האחרון<\/span>/);
    expect(render([exam()])).not.toContain('לא הופיע בייצוא האחרון');
  });

  it('separates adjacent tags with spaces for screen readers', () => {
    const html = render([exam({ registered: false, missing_since: '2026-11-30T10:00:00Z' })]);
    expect(html).toMatch(/מועד א׳ <span[^>]*>לא רשום<\/span> <span[^>]*>לא הופיע בייצוא האחרון<\/span>/);
  });

  describe('Yedion freshness', () => {
    const withSource = (source: { lastSuccessAt: string | null; lastErrorCode: string | null } | null, exams = [exam()]) =>
      renderToStaticMarkup(createElement(UpcomingExams, { exams, courses, loadFailed: false, source, now: NOW }));

    it('shows when the Yedion last synced, fresh', () => {
      const html = withSource({ lastSuccessAt: '2026-12-01T11:00:00Z', lastErrorCode: null });
      expect(html).toContain('עודכן לאחרונה: שלישי 1.12, 13:00');
      expect(html).not.toContain('המידע עשוי להיות מיושן');
    });

    it('uses the Yedion threshold: fresh at 8 hours, stale after 12', () => {
      expect(withSource({ lastSuccessAt: '2026-12-01T04:00:00Z', lastErrorCode: null })).not.toContain(
        'המידע עשוי להיות מיושן',
      );
      expect(withSource({ lastSuccessAt: '2026-11-30T23:00:00Z', lastErrorCode: null })).toContain(
        'המידע עשוי להיות מיושן',
      );
    });

    it('says the data may be out of date when stale or failing', () => {
      expect(withSource({ lastSuccessAt: '2026-11-30T11:00:00Z', lastErrorCode: null })).toContain(
        'המידע עשוי להיות מיושן',
      );
      expect(withSource({ lastSuccessAt: '2026-12-01T11:00:00Z', lastErrorCode: 'network' })).toContain(
        'המידע עשוי להיות מיושן',
      );
    });

    it('says the Yedion never synced', () => {
      const html = withSource({ lastSuccessAt: null, lastErrorCode: null });
      expect(html).toContain('עדיין לא סונכרן');
      expect(html).toContain('המידע עשוי להיות מיושן');
    });

    it('keeps the section, with its freshness, when there are no upcoming exams', () => {
      const html = withSource({ lastSuccessAt: '2026-12-01T11:00:00Z', lastErrorCode: null }, []);
      expect(html).toContain('מבחנים קרובים');
      expect(html).toContain('עודכן לאחרונה:');
      expect(html).toContain('אין מבחנים ב־60 הימים הקרובים.');
    });

    it('shows no freshness line without a Yedion source', () => {
      const html = withSource(null);
      expect(html).not.toContain('עודכן לאחרונה');
      expect(html).not.toContain('עדיין לא סונכרן');
    });
  });

  it('shows a load failure as an alert', () => {
    const html = renderToStaticMarkup(
      createElement(UpcomingExams, { exams: [], courses, loadFailed: true, now: NOW }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('לא הצלחנו לטעון את המבחנים.');
  });
});

describe('UpcomingExams list', () => {
  it('renders no empty list when every exam is skipped or none are upcoming', () => {
    const one = renderToStaticMarkup(
      createElement(UpcomingExams, {
        exams: [exam()],
        courses,
        loadFailed: false,
        source: { lastSuccessAt: '2026-12-01T11:00:00Z', lastErrorCode: null },
        now: NOW,
        skipId: 'e1',
      }),
    );
    expect(one).not.toContain('<ul');
    expect(one).not.toContain('אין מבחנים ב־60 הימים הקרובים.');
  });
});
