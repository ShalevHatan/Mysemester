import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NearestExamCard, NearestExamLine, daysText } from './NearestExamCard';
import type { UpcomingExam } from './UpcomingExams';

// Tuesday 1.12.2026, 14:00 in Jerusalem.
const NOW = Date.parse('2026-12-01T12:00:00Z');
const courses = [
  { id: 'c1', name: 'כריית נתונים ומערכות לומדות' },
  { id: 'c2', name: 'פיזיקה' },
];
const exam = (over: Partial<UpcomingExam> = {}): UpcomingExam => ({
  id: 'e1',
  course_id: 'c1',
  kind: 'midterm',
  moed: 1,
  starts_at: '2026-12-18T07:00:00Z',
  location: '218 M-M בראודה',
  registered: true,
  missing_since: null,
  ...over,
});
const yedion = { lastSuccessAt: '2026-12-01T11:00:00Z', lastErrorCode: null };

const render = (exams: UpcomingExam[], extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(NearestExamCard, { exams, courses, loadFailed: false, source: yedion, now: NOW, ...extra }));

describe('daysText', () => {
  it.each([
    [0, 'היום'],
    [1, 'מחר'],
    [2, '2 ימים'],
    [17, '17 ימים'],
  ])('%i -> %s', (days, text) => {
    expect(daysText(days)).toBe(text);
  });
});

describe('NearestExamCard', () => {
  it('is a card titled "המבחן הקרוב" with the days, course, label · date and location', () => {
    const html = render([exam()]);
    expect(html).toMatch(/<h2[^>]*>המבחן הקרוב<\/h2>/);
    expect(html.replace(/<[^>]+>/g, '')).toContain('17 ימים');
    expect(html).toContain('כריית נתונים ומערכות לומדות');
    expect(html).toContain('בוחן אמצע · שישי 18.12, 09:00');
    expect(html).toContain('218 M-M בראודה');
  });

  it('picks the earliest exam from today on', () => {
    const html = render([exam(), exam({ id: 'e2', course_id: 'c2', starts_at: '2026-12-02T07:00:00Z', kind: 'moed_a' })]);
    expect(html.replace(/<[^>]+>/g, '')).toContain('מחר');
    expect(html.indexOf('פיזיקה')).toBeLessThan(html.indexOf('כריית נתונים'));
  });

  it('keeps the countdown at card-title size more than a week out', () => {
    const html = render([exam()]);
    expect(html).not.toContain('text-hero');
    expect(html).toMatch(/<p class="text-card[^"]*">בעוד 17 ימים<\/p>/);
  });

  it('shows the countdown large within a week', () => {
    const html = render([exam({ starts_at: '2026-12-08T07:00:00Z' })]);
    expect(html).toMatch(/text-hero[^>]*>7</);
  });

  it('says "היום" for an exam today', () => {
    const html = render([exam({ starts_at: '2026-12-01T15:00:00Z' })]);
    expect(html).toMatch(/text-hero[^>]*>היום</);
  });

  it('says the location is not set yet', () => {
    expect(render([exam({ location: null })])).toContain('מיקום טרם נקבע');
  });

  it('links to the practice progress, filtered to exams this month', () => {
    const html = render([exam()]);
    expect(html).toMatch(/href="\/\?filter=exam-month#courses"[^>]*>להתקדמות בתרגולים</);
  });

  it('links to all courses when the exam is more than a month away', () => {
    const html = render([exam({ starts_at: '2027-01-20T07:00:00Z' })]);
    expect(html).toContain('href="/?filter=all#courses"');
  });

  it('lists the other upcoming exams compactly under the nearest one, without repeating it', () => {
    const html = render([exam(), exam({ id: 'e2', course_id: 'c2', starts_at: '2026-12-25T07:00:00Z', kind: 'moed_a' })]);
    expect(html).toContain('מבחנים קרובים');
    expect(html).toMatch(/<li[^>]*>.*פיזיקה.*מועד א׳/);
    expect(html.match(/כריית נתונים ומערכות לומדות/g)).toHaveLength(1);
  });

  it('keeps the Yedion freshness line', () => {
    expect(render([exam()])).toContain('עודכן לאחרונה: שלישי 1.12, 13:00');
  });

  it('says there are no upcoming exams when there are none', () => {
    const html = render([]);
    expect(html).toContain('המבחן הקרוב');
    expect(html).toContain('אין מבחנים ב־60 הימים הקרובים.');
    expect(html).not.toContain('להתקדמות בתרגולים');
  });

  it('offers to connect the Yedion when it is not connected and there are no exams', () => {
    const html = render([], { source: null });
    expect(html).toContain('הידיעון לא מחובר.');
    expect(html).toContain('href="/settings/sources"');
  });

  it('shows a load failure as an alert', () => {
    const html = render([], { loadFailed: true });
    expect(html).toContain('role="alert"');
    expect(html).toContain('לא הצלחנו לטעון את המבחנים.');
  });
});

describe('NearestExamLine', () => {
  const line = (exams: UpcomingExam[], loadFailed = false) =>
    renderToStaticMarkup(createElement(NearestExamLine, { exams, courses, loadFailed, now: NOW }));
  const text = (html: string) => html.replace(/<[^>]+>/g, '');

  it('names the nearest exam and its distance in one line linking to the card', () => {
    const html = line([exam()]);
    expect(html).toMatch(/^<a href="#nearest-exam"/);
    expect(text(html)).toBe('מבחן קרוב: כריית נתונים ומערכות לומדות בעוד 17 ימים');
  });

  it('says "מחר" and "היום" without "בעוד"', () => {
    expect(text(line([exam({ starts_at: '2026-12-02T07:00:00Z' })]))).toContain('לומדות מחר');
    expect(text(line([exam({ starts_at: '2026-12-01T15:00:00Z' })]))).toContain('לומדות היום');
  });

  it('renders nothing without an upcoming exam or when exams failed to load', () => {
    expect(line([])).toBe('');
    expect(line([exam()], true)).toBe('');
  });
});
