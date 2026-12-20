import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';
import { DateField } from './DateField';
import { Icon } from './Icon';
import { Select, TimeSelect } from './Select';
import { TimeRange } from './TimeRange';

const noop = () => {};

describe('DateField', () => {
  const render = (value: string) => renderToStaticMarkup(createElement(DateField, { id: 'due', value, onChange: noop, 'aria-describedby': 'due-error' }));

  it('writes the date day.month.year, whatever the device would have shown', () => {
    expect(render('2026-12-05')).toContain('>5.12.2026</span>');
  });

  it('asks for a date when it has none', () => {
    expect(render('')).toContain('בחר תאריך');
  });

  it('is a field its <label> can name, that reads its date as its value and opens a dialog', () => {
    const html = render('2026-12-05');
    expect(html).toMatch(/<button[^>]*id="due"/);
    expect(html).toMatch(/<button[^>]*role="combobox"/);
    expect(html).toMatch(/<button[^>]*aria-haspopup="dialog"/);
    expect(html).toMatch(/<button[^>]*aria-describedby="due-error"/);
    expect(html).toMatch(/<button[^>]*class="[^"]*min-h-11[^"]*rounded-\[10px\]/);
  });
});

describe('Select and TimeSelect', () => {
  it('stays a native select with the look of the other fields', () => {
    const html = renderToStaticMarkup(createElement(Select, { defaultValue: 'a' }, createElement('option', { value: 'a' }, 'א')));
    expect(html).toMatch(/^<select class="ui-select [^"]*min-h-11[^"]*rounded-\[10px\]/);
  });

  it('offers a 24-hour clock by quarter hours, after an empty choice', () => {
    const html = renderToStaticMarkup(createElement(TimeSelect, { value: '', onChange: noop, emptyLabel: 'ללא שעה' }));
    expect(html).toContain('<option value="" selected="">ללא שעה</option>');
    expect(html).toContain('<option value="16:15">16:15</option>');
    expect(html.match(/<option/g)).toHaveLength(97);
    expect(html).not.toMatch(/AM|PM/);
  });

  it('keeps a saved time that is off the quarter hour', () => {
    const html = renderToStaticMarkup(createElement(TimeSelect, { value: '08:10', onChange: noop }));
    expect(html).toContain('<option value="08:10" selected="">08:10</option>');
  });
});

describe('TimeRange', () => {
  it('shows the range left to right and reads it in words', () => {
    const html = renderToStaticMarkup(createElement(TimeRange, { start: '09:00', end: '10:30' }));
    expect(html).toContain('<span dir="ltr" aria-hidden="true">09:00–10:30</span>');
    expect(html).toContain('<span class="sr-only">מ־09:00 עד 10:30</span>');
  });

  it('is one time when the range has no length', () => {
    expect(renderToStaticMarkup(createElement(TimeRange, { start: '09:00', end: '09:00' }))).toBe('<span class="tabular-nums">09:00</span>');
  });
});

describe('Icon', () => {
  it('is decorative, and draws a 1.5px line at any size', () => {
    const html = renderToStaticMarkup(createElement(Icon, { name: 'plus', className: 'size-5' }));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('stroke-width="1.5"');
    expect(html).toContain('vector-effect="non-scaling-stroke"');
    expect(html).toContain('viewBox="0 0 24 24"');
  });
});

describe('Button', () => {
  it('has one filled style for the press that deletes, and a quiet one that leads to it', () => {
    expect(renderToStaticMarkup(createElement(Button, { variant: 'danger' }, 'מחק'))).toMatch(/class="[^"]*min-h-11[^"]*bg-danger text-on-accent/);
    expect(renderToStaticMarkup(createElement(Button, { variant: 'dangerGhost' }, 'מחק'))).toMatch(/class="[^"]*min-h-11[^"]*text-danger/);
  });
});
