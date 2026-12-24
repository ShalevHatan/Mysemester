import { describe, expect, it } from 'vitest';
import { BAR_ITEMS, MORE_ITEMS, NAV_ITEMS } from './nav-items';

describe('the phone navigation, from the one list of pages', () => {
  it('the bar holds four pages, in its own order', () => {
    expect(BAR_ITEMS.map((i) => i.label)).toEqual(['בית', 'לוח שבועי', 'מטלות', 'קורסים']);
  });

  it('"עוד" holds the rest, in the order of the list', () => {
    expect(MORE_ITEMS.map((i) => i.label)).toEqual(['מבחנים', 'פעילות אחרונה', 'הגדרות']);
  });

  it('every page is in exactly one of the two', () => {
    expect([...BAR_ITEMS, ...MORE_ITEMS].map((i) => i.href).sort()).toEqual(NAV_ITEMS.map((i) => i.href).sort());
  });
});
