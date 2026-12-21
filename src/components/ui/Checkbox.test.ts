import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Checkbox } from './Checkbox';

const noop = () => {};
/** The checkbox as static HTML. */
const render = (checked: boolean, extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(Checkbox, { checked, label: 'סמן כהושלם: מטלה 1', onCheckedChange: noop, ...extra }));

describe('Checkbox', () => {
  it('renders a checkbox role with aria-checked=false when unchecked', () => {
    const html = render(false);
    expect(html).toMatch(/<button[^>]*role="checkbox"/);
    expect(html).toContain('aria-checked="false"');
    expect(html).toMatch(/<button[^>]*type="button"/);
  });

  it('reports aria-checked=true when checked', () => {
    expect(render(true)).toContain('aria-checked="true"');
  });

  it('carries its accessible label as text inside the control, even when visually hidden', () => {
    const visible = render(false);
    expect(visible).toMatch(/role="checkbox"[^>]*>.*סמן כהושלם: מטלה 1.*<\/button>/);
    const hidden = render(false, { hideLabel: true });
    expect(hidden).toMatch(/<span class="sr-only">סמן כהושלם: מטלה 1<\/span>/);
  });

  it('keeps a 44px hit area around a 20px box', () => {
    const html = render(false);
    expect(html).toMatch(/<button[^>]*class="[^"]*min-h-11[^"]*min-w-11/);
    expect(html).toMatch(/class="[^"]*size-5/);
  });
});
