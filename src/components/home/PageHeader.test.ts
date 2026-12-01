import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Onboarding } from './Onboarding';
import { PreConnectionBanner } from './PreConnectionBanner';
import { PageHeader, currentTermLabel } from './PageHeader';

describe('PageHeader', () => {
  it('titles the page "הקורסים שלי" with the current semester above it', () => {
    const html = renderToStaticMarkup(createElement(PageHeader, { termLabel: 'סמסטר א׳ תשפ״ז' }));
    expect(html).toMatch(/<h1[^>]*>הקורסים שלי<\/h1>/);
    expect(html.indexOf('סמסטר א׳ תשפ״ז')).toBeLessThan(html.indexOf('הקורסים שלי'));
  });

  it('shows nothing above the title without a current semester', () => {
    const html = renderToStaticMarkup(createElement(PageHeader, { termLabel: null }));
    expect(html).toMatch(/^<header[^>]*><div[^>]*><h1/);
  });

  it('sums up the week in one line under the title, each non-empty group linking to its group', () => {
    const html = renderToStaticMarkup(createElement(PageHeader, { termLabel: null, counts: { overdue: 2, today: 0, week: 3 } }));
    expect(html.indexOf('הקורסים שלי')).toBeLessThan(html.indexOf('באיחור'));
    expect(html).toMatch(/<a href="#tasks-overdue"[^>]*text-danger[^>]*>2 באיחור<\/a>/);
    expect(html).toMatch(/<a href="#tasks-week"[^>]*>3 השבוע<\/a>/);
    expect(html).not.toContain('היום');
    expect(html.indexOf('באיחור')).toBeLessThan(html.indexOf('השבוע'));
  });

  it('says the week is clear when nothing is open, and shows no summary while loading', () => {
    const clear = renderToStaticMarkup(createElement(PageHeader, { termLabel: null, counts: { overdue: 0, today: 0, week: 0 } }));
    expect(clear).toContain('אין מטלות פתוחות השבוע');
    expect(clear).not.toContain('href="#tasks');
    const loading = renderToStaticMarkup(createElement(PageHeader, { termLabel: null }));
    expect(loading).not.toContain('#tasks');
  });

  it('shows the weekly planning link as not yet available', () => {
    const html = renderToStaticMarkup(createElement(PageHeader, { termLabel: null }));
    expect(html).toMatch(/<a[^>]*aria-disabled="true"[^>]*>לתכנון השבוע \(בקרוב\)<\/a>/);
    expect(html).not.toMatch(/<a[^>]*href=[^>]*>לתכנון השבוע/);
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
