import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HomeList, type HomeListProps } from './HomeList';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const course = { id: 'c1', name: 'פיזיקה', color: '#123456' };
const item = { id: 'i1', course_id: 'c1', title: 'מטלה 1', due_at: '2026-12-03T21:59:00Z', missing_since: null };
const fresh = { lastSuccessAt: '2026-12-01T11:00:00Z', lastErrorCode: null };

const render = (p: Partial<HomeListProps>) =>
  renderToStaticMarkup(
    createElement(HomeList, { courses: [course], items: [item], source: fresh, loadFailed: false, now: NOW, ...p }),
  );

describe('HomeList', () => {
  it('lists items with the last update time and no stale note when fresh', () => {
    const html = render({});
    expect(html).toContain('מטלה 1');
    expect(html).toContain('עודכן לאחרונה: שלישי 1.12, 13:00');
    expect(html).not.toContain('המידע עשוי להיות מיושן');
    expect(html).not.toContain('לא הופיע בייצוא האחרון');
  });

  it('marks an item missing from the last export with text next to its title', () => {
    const html = render({ items: [{ ...item, missing_since: '2026-12-01T10:00:00Z' }] });
    expect(html).toMatch(/מטלה 1<\/bdi>.*לא הופיע בייצוא האחרון/);
  });

  it('says it was never synced, and may be out of date', () => {
    const html = render({ source: { lastSuccessAt: null, lastErrorCode: null } });
    expect(html).toContain('עדיין לא סונכרן');
    expect(html).toContain('המידע עשוי להיות מיושן');
  });

  it('warns that data may be out of date after a failed attempt', () => {
    expect(render({ source: { ...fresh, lastErrorCode: 'network' } })).toContain('המידע עשוי להיות מיושן');
  });

  it('shows the connect empty state only with no source and no items', () => {
    const html = render({ source: null, items: [] });
    expect(html).toContain('עוד לא חיברת את המודל.');
    expect(html).toContain('href="/settings/sources"');
  });

  it('keeps showing items to a disconnected student, with a link to reconnect', () => {
    const html = render({ source: null });
    expect(html).toContain('מטלה 1');
    expect(html).not.toContain('עוד לא חיברת את המודל.');
    expect(html).toContain('המודל לא מחובר.');
    expect(html).toContain('href="/settings/sources"');
  });

  it('says there are no open items when connected with none', () => {
    const html = render({ items: [] });
    expect(html).toContain('אין מטלות פתוחות.');
    expect(html).toContain('עודכן לאחרונה:');
  });

  it('shows a load failure as an alert, never as "no items"', () => {
    const html = render({ loadFailed: true, items: [], courses: [] });
    expect(html).toContain('role="alert"');
    expect(html).toContain('לא הצלחנו לטעון את המטלות. נסה לרענן את הדף.');
    expect(html).not.toContain('אין מטלות פתוחות.');
    expect(html).not.toContain('עוד לא חיברת את המודל.');
  });
});
