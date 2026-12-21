import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { HomeItem } from '@/domain/assignment-status';
import { sourceHealth } from '@/domain/source-health';

vi.mock('@/app/(app)/actions', () => ({ setAssignmentStatus: vi.fn() }));

const { TasksCard } = await import('./TasksCard');
type Props = Parameters<typeof TasksCard>[0];

// Tuesday 1.12.2026, 14:00 in Jerusalem.
const NOW = Date.parse('2026-12-01T12:00:00Z');
const course = { id: 'c1', name: 'פיזיקה', color: '#123456', moodle_url: null };
/** The Moodle source as the home hands it to the card. */
const moodle = (lastSuccessAt: string | null, lastErrorCode: string | null = null) =>
  sourceHealth('moodle', { created_at: '2026-11-01T08:00:00Z', status: 'active', last_success_at: lastSuccessAt, last_error_code: lastErrorCode }, NOW);
const fresh = moodle('2026-12-01T11:00:00Z');

/** An item with defaults; each test overrides what it is about. */
const item = (over: Partial<HomeItem> = {}): HomeItem => ({
  id: 'i1',
  course_id: 'c1',
  title: 'מטלה 1',
  kind: 'assignment',
  due_at: '2026-12-03T21:59:00Z',
  status: 'not_started',
  pre_connection: false,
  missing_since: null,
  source: 'moodle',
  is_manual_date: false,
  removed_at: null,
  ...over,
});

const overdue = item({ id: 'o1', title: 'באיחור 1', due_at: '2026-11-30T10:00:00Z' });
const today = item({ id: 't1', title: 'היום 1', due_at: '2026-12-01T21:59:00Z' });
const week = item({ id: 'w1', title: 'השבוע 1', due_at: '2026-12-04T21:59:00Z' });
const done = item({ id: 'd1', title: 'הושלמה 1', status: 'done' });
const pre = item({ id: 'p1', title: 'לפני 1', due_at: '2026-11-20T10:00:00Z', pre_connection: true });

/** The card as static HTML, with the default lists unless told otherwise. */
const render = (p: Partial<Props> = {}) =>
  renderToStaticMarkup(
    createElement(TasksCard, {
      items: [overdue, today, week, done],
      courses: [course],
      source: fresh,
      loadFailed: false,
      now: NOW,
      ...p,
    }),
  );

describe('TasksCard', () => {
  it('is a card titled "מה על הפרק"', () => {
    expect(render()).toMatch(/<h2[^>]*>מה על הפרק<\/h2>/);
  });

  it('on a Friday, what is due next week has its own group instead of "nothing open this week"', () => {
    const sunday = item({ id: 'n1', title: 'ליום ראשון', due_at: '2026-12-06T21:59:00Z' });
    const html = render({ items: [sunday], now: Date.parse('2026-12-04T08:00:00Z') });
    expect(html).toMatch(/>השבוע הבא<\/h3>[\s\S]*ליום ראשון/);
    expect(html).not.toContain('אין מטלות פתוחות השבוע.');
    // On a weekday the same item is simply not on this week's list.
    expect(render({ items: [sunday] })).not.toContain('השבוע הבא');
  });

  it('lists what is in progress and due later in its own group, after the week', () => {
    const working = item({ id: 'l1', title: 'פרויקט גמר', status: 'in_progress', due_at: '2026-12-20T21:59:00Z' });
    const untouched = item({ id: 'l2', title: 'רחוקה', due_at: '2026-12-20T21:59:00Z' });
    const html = render({ items: [week, working, untouched] });
    const order = ['>השבוע</h3>', 'השבוע 1', '>בעבודה, למועד מאוחר יותר</h3>', 'פרויקט גמר'].map((s) => html.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // Not started and due later: still not this week's business.
    expect(html).not.toContain('רחוקה');
    expect(render({ items: [working] })).not.toContain('אין מטלות פתוחות השבוע.');
    expect(render({ items: [week] })).not.toContain('בעבודה, למועד מאוחר יותר');
  });

  it('shows the three groups in order, each with its items', () => {
    const html = render();
    const order = ['>באיחור</h3>', 'באיחור 1', '>היום</h3>', 'היום 1', '>השבוע</h3>', 'השבוע 1'].map((s) =>
      html.indexOf(s),
    );
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('hides an empty group', () => {
    const html = render({ items: [week] });
    expect(html).not.toContain('>באיחור</h3>');
    expect(html).not.toContain('>היום</h3>');
    expect(html).toContain('>השבוע</h3>');
  });

  it('says there is nothing open this week when all groups are empty', () => {
    const html = render({ items: [] });
    expect(html).toContain('אין מטלות פתוחות השבוע.');
    expect(html).toContain('עודכן לאחרונה:');
  });

  it('tags an overdue item in text, never by color alone', () => {
    const html = render({ items: [overdue] });
    expect(html).toMatch(/באיחור 1<\/bdi> <span[^>]*>באיחור<\/span>/);
  });

  it('does not tag items due today or later as overdue', () => {
    const html = render({ items: [today, week] });
    expect(html).not.toMatch(/<span[^>]*>באיחור<\/span>/);
  });

  it('tags a manual date and an item missing from the last export, separated by spaces', () => {
    const html = render({ items: [item({ is_manual_date: true, missing_since: '2026-12-01T10:00:00Z' })] });
    expect(html).toMatch(/מטלה 1<\/bdi> <span[^>]*>מועד ידני<\/span> <span[^>]*>לא הופיע בייצוא האחרון<\/span>/);
    expect(render({ items: [item()] })).not.toContain('מועד ידני');
    expect(render({ items: [item()] })).not.toContain('לא הופיע בייצוא האחרון');
  });

  it('shows the course and the due date of each row', () => {
    const html = render({ items: [week] });
    expect(html).toContain('<bdi>פיזיקה</bdi>');
    expect(html).toContain('שישי 4.12, 23:59');
  });

  it('gives each row a checkbox named after the item, unchecked while open', () => {
    const html = render({ items: [week] });
    expect(html).toMatch(/role="checkbox" aria-checked="false"[^>]*>.*סימון השלמה: השבוע 1/);
  });

  it('gives each open row a small menu whose name says the status, and tags only "בעבודה"', () => {
    const html = render({ items: [week, item({ id: 'x', title: 'בעבודה 1', status: 'in_progress' })] });
    expect(html).toContain('aria-label="לא התחלתי, אפשרויות עבור השבוע 1"');
    expect(html).toContain('aria-label="בעבודה, אפשרויות עבור בעבודה 1"');
    expect(html).toMatch(/<bdi>בעבודה 1<\/bdi> <span[^>]*>בעבודה<\/span>/);
    expect(html).not.toMatch(/<bdi>השבוע 1<\/bdi> <span/);
    expect(html).toMatch(/aria-pressed="true"[^>]*>לא התחלתי</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>בעבודה</);
  });

  it('makes the title the Moodle link: the item\'s own, else its course\'s, with one sign-in note', () => {
    expect(render({ items: [week] })).not.toContain('<a href="https://moodle27');
    const own = 'https://moodle27.braude.ac.il/calendar/view.php?view=day&amp;time=1#event_9';
    const html = render({
      items: [{ ...week, moodle_url: 'https://moodle27.braude.ac.il/calendar/view.php?view=day&time=1#event_9' }],
      courses: [{ ...course, moodle_url: 'https://moodle27.braude.ac.il/course/view.php?id=5' }],
    });
    expect(html).toContain(`<a href="${own}" target="_blank" rel="noopener noreferrer"`);
    expect(html).toContain('(נפתח ב־Moodle בחלון חדש)');
    expect(html).toContain('ייתכן שתתבקש להתחבר למודל');
    const viaCourse = render({ items: [week], courses: [{ ...course, moodle_url: 'https://moodle27.braude.ac.il/course/view.php?id=5' }] });
    expect(viaCourse).toContain('<a href="https://moodle27.braude.ac.il/course/view.php?id=5"');
  });

  it('never renders a link outside Moodle', () => {
    for (const url of ['javascript:alert(1)', 'https://evil.example/x']) {
      const html = render({ items: [{ ...week, moodle_url: url }], courses: [{ ...course, moodle_url: url }] });
      expect(html).not.toContain(url);
      expect(html).not.toContain('ייתכן שתתבקש להתחבר למודל');
    }
  });

  it('collapses done items behind "הושלמו (N)"', () => {
    const html = render();
    expect(html).toMatch(/aria-expanded="false"[^>]*>הושלמו \(1\)<\/button>/);
    expect(html).not.toContain('הושלמה 1');
  });

  it('has no done button when nothing is done', () => {
    expect(render({ items: [week] })).not.toContain('הושלמו (');
  });

  it('never shows quiz openings or removed items', () => {
    const html = render({
      items: [item({ id: 'q', title: 'נפתח בוחן', kind: 'quiz_open' }), item({ id: 'r', title: 'הוסרה', removed_at: '2026-12-01T00:00:00Z' })],
    });
    expect(html).not.toContain('נפתח בוחן');
    expect(html).not.toContain('הוסרה');
  });

  describe('before connecting', () => {
    it('lists pre-connection items separately, never as overdue', () => {
      const html = render({ items: [pre] });
      expect(html).toContain('לפני שחיברת: מטלה אחת שמועדה עבר. סמן מה כבר הגשת.');
      // Collapsed until opened: a one-time cleanup, not this week's work.
      expect(html).toMatch(/aria-expanded="false"[^>]*>הצג \(1\)<\/button>/);
      expect(html).not.toContain('לפני 1');
      expect(html).not.toContain('>באיחור</h3>');
      expect(html).not.toMatch(/<span[^>]*>באיחור<\/span>/);
    });

    it('counts them in the sentence', () => {
      const html = render({ items: [pre, item({ ...pre, id: 'p2', title: 'לפני 2' })] });
      expect(html).toContain('לפני שחיברת: 2 מטלות שמועדן עבר. סמן מה כבר הגשת.');
    });

    it('gives the list heading a fixed, focusable id for the banner under the page header', () => {
      expect(render({ items: [pre] })).toMatch(/<h3 id="pre-connection-title" tabindex="-1"/);
    });

    it('says nothing about them when there are none', () => {
      expect(render()).not.toContain('לפני שחיברת');
    });
  });

  describe('freshness and failures (from the stage 2 list)', () => {
    it('shows the last update and no stale note when fresh', () => {
      const html = render();
      expect(html).toContain('עודכן לאחרונה: שלישי 1.12, 13:00');
      expect(html).not.toContain('המידע עשוי להיות מיושן');
    });

    it('says it was never synced, and may be out of date', () => {
      const html = render({ source: moodle(null) });
      expect(html).toContain('עדיין לא סונכרן');
      expect(html).toContain('המידע עשוי להיות מיושן');
    });

    it('warns that data may be out of date after a failed attempt', () => {
      expect(render({ source: moodle('2026-12-01T11:00:00Z', 'network') })).toContain('המידע עשוי להיות מיושן');
    });

    it('keeps showing items to a disconnected student, with a link to reconnect', () => {
      const html = render({ source: null });
      expect(html).toContain('באיחור 1');
      expect(html).toContain('המודל לא מחובר.');
      expect(html).toContain('href="/settings/sources"');
    });

    it('does not invite a demo visitor to connect Moodle: a demo account cannot', () => {
      const html = render({ source: null, demo: true });
      expect(html).toContain('בחשבון ההדגמה אין חיבור למודל.');
      expect(html).not.toContain('href="/settings/sources"');
    });

    it('shows a load failure as an alert, never as "nothing open"', () => {
      const html = render({ loadFailed: true, items: [] });
      expect(html).toContain('role="alert"');
      expect(html).toContain('לא הצלחנו לטעון את המטלות. נסה לרענן את הדף.');
      expect(html).not.toContain('אין מטלות פתוחות השבוע.');
    });
  });
});
