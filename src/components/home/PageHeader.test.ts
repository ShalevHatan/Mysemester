import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Onboarding } from './Onboarding';
import { PreConnectionBanner } from './PreConnectionBanner';
import { PageHeader, currentTermLabel } from './PageHeader';

describe('PageHeader', () => {
  it('titles the page "השבוע שלי" with the current semester above it', () => {
    const html = renderToStaticMarkup(createElement(PageHeader, { termLabel: 'סמסטר א׳ תשפ״ז' }));
    expect(html).toMatch(/<h1[^>]*>השבוע שלי<\/h1>/);
    expect(html.indexOf('סמסטר א׳ תשפ״ז')).toBeLessThan(html.indexOf('השבוע שלי'));
  });

  it('shows nothing above the title without a current semester', () => {
    const html = renderToStaticMarkup(createElement(PageHeader, { termLabel: null }));
    // The logo, then the title column with the title first.
    expect(html).toMatch(/<img[^>]*><div[^>]*><h1/);
  });

  it('has no week summary under the title: the tasks card carries the groups', () => {
    const html = renderToStaticMarkup(createElement(PageHeader, { termLabel: 'סמסטר א׳ תשפ״ז' }));
    expect(html).not.toContain('#tasks');
    expect(html).not.toContain('באיחור');
    expect(html).not.toContain('אין מטלות פתוחות השבוע');
  });

  it('links to weekly planning in the calendar', () => {
    const html = renderToStaticMarkup(createElement(PageHeader, { termLabel: null }));
    expect(html).toMatch(/<a href="\/calendar"[^>]*>לתכנון השבוע<\/a>/);
    expect(html).not.toContain('בקרוב');
  });
});

describe('currentTermLabel', () => {
  const terms = [
    { label: 'סמסטר א׳', starts_on: '2026-10-18', ends_on: '2027-01-29' },
    { label: 'סמסטר ב׳', starts_on: '2027-03-07', ends_on: '2027-06-25' },
  ];
  it('is the term that contains today in Jerusalem', () => {
    expect(currentTermLabel(terms, Date.parse('2026-12-01T12:00:00Z'))).toBe('סמסטר א׳');
    // 23:30 UTC on 6.3 is already 7.3 in Jerusalem.
    expect(currentTermLabel(terms, Date.parse('2027-03-06T23:30:00Z'))).toBe('סמסטר ב׳');
  });
  it('is null between terms', () => {
    expect(currentTermLabel(terms, Date.parse('2027-02-15T12:00:00Z'))).toBeNull();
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
