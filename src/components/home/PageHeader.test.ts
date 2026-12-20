import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Onboarding } from './Onboarding';
import { PreConnectionBanner } from './PreConnectionBanner';
import { PageHeader } from './PageHeader';

describe('PageHeader', () => {
  it('titles the page "השבוע שלי", with no logo and no semester: the top bar names the semester', () => {
    const html = renderToStaticMarkup(createElement(PageHeader, {}));
    expect(html).toMatch(/<header[^>]*><h1[^>]*>השבוע שלי<\/h1>/);
    expect(html).not.toContain('<img');
  });

  it('has no week summary under the title: the tasks card carries the groups', () => {
    const html = renderToStaticMarkup(createElement(PageHeader, {}));
    expect(html).not.toContain('#tasks');
    expect(html).not.toContain('באיחור');
    expect(html).not.toContain('אין מטלות פתוחות השבוע');
  });

  it('links to weekly planning in the calendar', () => {
    const html = renderToStaticMarkup(createElement(PageHeader, {}));
    expect(html).toMatch(/<a href="\/calendar"[^>]*>לתכנון השבוע<\/a>/);
    expect(html).not.toContain('בקרוב');
  });
});

describe('Onboarding', () => {
  it('starts the semester in two steps, both linking to the sources page', () => {
    const html = renderToStaticMarkup(createElement(Onboarding));
    expect(html).toMatch(/<h2[^>]*>נתחיל לבנות את הסמסטר<\/h2>/);
    expect(html).toMatch(/<ol[^>]*>.*חבר את המודל.*חבר את הידיעון.*<\/ol>/);
    expect(html.match(/href="\/settings\/sources"/g)).toHaveLength(2);
  });
});

describe('PreConnectionBanner', () => {
  it('says the pre-connection sentence and offers "לרשימה"', () => {
    const html = renderToStaticMarkup(createElement(PreConnectionBanner, { count: 3 }));
    expect(html).toContain('לפני שחיברת: 3 מטלות שמועדן עבר. סמן מה כבר הגשת.');
    expect(html).toMatch(/<button type="button"[^>]*>לרשימה<\/button>/);
  });
});
