import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..', '..');
const css = readFileSync(join(root, 'src', 'app', 'globals.css'), 'utf8');
const checkbox = readFileSync(join(import.meta.dirname, 'Checkbox.tsx'), 'utf8');

const token = (name: string) => {
  const match = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!match) throw new Error(`missing token --${name}`);
  return match[1].trim();
};

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const ms = (value: string) => Number(value.replace('ms', ''));

describe('design tokens', () => {
  it('outlines the unchecked checkbox at 3:1 or more (WCAG 1.4.11) on white and on the card material', () => {
    expect(checkbox).toContain('border-checkbox-border');
    const border = token('color-checkbox-border');
    expect(contrast(border, '#ffffff')).toBeGreaterThanOrEqual(3);
    // The card material at its most tinted point: 90% white over the canvas's darkest tint (#bfe8da).
    expect(contrast(border, '#f9fdfb')).toBeGreaterThanOrEqual(3);
  });

  it('keeps muted, danger, warning and accent text at 4.5:1 or more on every color of the canvas', () => {
    const peaks = [...token('app-gradient').matchAll(/#[0-9a-f]{6}/g)].map((m) => m[0]);
    expect(peaks).toHaveLength(6);
    for (const peak of peaks) {
      for (const name of ['color-text-muted', 'color-danger', 'color-warning', 'color-accent']) {
        expect(contrast(token(name), peak), `${name} on ${peak}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('enters the phone sheet in --dur-sheet and leaves it faster', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 767px)'));
    expect(phone).toMatch(/\.ui-dialog\[open\]\s*\{[^}]*transition-duration:\s*var\(--dur-sheet\)/);
    expect(phone).toMatch(/\.ui-dialog\s*\{[^}]*transform var\(--dur-sheet-exit\)/);
    expect(ms(token('dur-sheet'))).toBe(300);
    expect(ms(token('dur-sheet-exit'))).toBeLessThan(ms(token('dur-sheet')));
  });

  it('brings the sign-in card in with opacity and transform only, and stills it under reduced motion', () => {
    const rule = css.match(/\.welcome-enter\s*\{([^}]*)\}/)?.[1] ?? '';
    const moved = [...rule.matchAll(/(?:^|,|:)\s*([a-z-]+)\s+var\(--dur-/g)].map((m) => m[1]);
    expect(moved.sort()).toEqual(['opacity', 'transform']);
    expect(rule).toContain('var(--ease-out)');
    // An entry, so no longer than the sheet's 300ms.
    expect(rule).toContain('var(--dur-sheet)');
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'), css.indexOf('@media print'));
    for (const name of ['.welcome-enter', '.welcome-dot', '.lift', '.nudge']) expect(reduced).toContain(name);
    // Nothing loops: the project animates with transitions only.
    expect(css).not.toContain('@keyframes');
  });
});
