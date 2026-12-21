import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..', '..');
const css = readFileSync(join(root, 'src', 'app', 'globals.css'), 'utf8');
const checkbox = readFileSync(join(import.meta.dirname, 'Checkbox.tsx'), 'utf8');

/** The value of a CSS custom property in the stylesheet; a missing one fails the test. */
const token = (name: string) => {
  const match = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!match) throw new Error(`missing token --${name}`);
  return match[1].trim();
};

/** Relative luminance of a #rrggbb color (WCAG). */
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The WCAG contrast ratio of two colors. */
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** "200ms" -> 200. */
const ms = (value: string) => Number(value.replace('ms', ''));
/** Every #rrggbb in a value. */
const hexes = (value: string) => [...value.matchAll(/#[0-9a-f]{6}/g)].map((m) => m[0]);

/** The declarations of the first rule whose selector is exactly `selector`. */
const block = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`missing rule ${selector}`);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/(--[a-z-]+|color):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
};
/** A white wash of the given alpha over an opaque color. */
const whiteOver = (hex: string, alpha: number) =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - alpha) + 255 * alpha).toString(16).padStart(2, '0')).join('')}`;
/** The alpha of an rgba() value. */
const alphaOf = (rgba: string) => Number(rgba.match(/,\s*([\d.]+)\)$/)?.[1]);

describe('design tokens', () => {
  it('outlines the unchecked checkbox at 3:1 or more (WCAG 1.4.11) on white and on the card material', () => {
    expect(checkbox).toContain('border-checkbox-border');
    const border = token('color-checkbox-border');
    expect(contrast(border, '#ffffff')).toBeGreaterThanOrEqual(3);
    // The card material at its most tinted point: 70% white over each light canvas's darkest tint.
    for (const canvas of ['canvas-mint', 'canvas-pink']) {
      for (const peak of hexes(token(canvas))) expect(contrast(border, whiteOver(peak, 0.7))).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps muted, danger, warning and accent text at 4.5:1 or more on every color of each light canvas', () => {
    for (const canvas of ['canvas-mint', 'canvas-pink']) {
      const peaks = hexes(token(canvas));
      expect(peaks, canvas).toHaveLength(6);
      for (const peak of peaks) {
        for (const name of ['color-text-muted', 'color-danger', 'color-warning', 'color-accent']) {
          expect(contrast(token(name), peak), `${name} on ${peak} (${canvas})`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
    expect(token('app-gradient')).toBe('var(--canvas-mint)');
  });

  it('enters the phone sheet in --dur-sheet and leaves it faster', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 767px)'));
    expect(phone).toMatch(/\.ui-dialog\[open\]\s*\{[^}]*transition-duration:\s*var\(--dur-sheet\)/);
    expect(phone).toMatch(/\.ui-dialog\s*\{[^}]*transform var\(--dur-sheet-exit\)/);
    expect(ms(token('dur-sheet'))).toBe(300);
    expect(ms(token('dur-sheet-exit'))).toBeLessThan(ms(token('dur-sheet')));
  });

  it('brings the sign-in card in as one piece: opacity and a short rise, in 300ms or less, stilled under reduced motion', () => {
    const rule = css.match(/\.welcome-enter\s*\{([^}]*)\}/)?.[1] ?? '';
    const moved = [...rule.matchAll(/(?:^|,|:)\s*([a-z-]+)\s+var\(--dur-/g)].map((m) => m[1]);
    expect(moved.sort()).toEqual(['opacity', 'transform']);
    expect(rule).toContain('var(--ease-out)');
    expect(rule).toContain('var(--dur-sheet)');
    expect(ms(token('dur-sheet'))).toBeLessThanOrEqual(300);
    // One entrance per container: the card carries its content, so it has no delay and no stagger.
    expect(rule).not.toContain('delay');
    // A rise of 8 to 12px, never a scale from nothing.
    const from = css.match(/@starting-style\s*\{\s*\.welcome-enter\s*\{([^}]*)\}/)?.[1] ?? '';
    const rise = Number(from.match(/translateY\((\d+)px\)/)?.[1]);
    expect(rise).toBeGreaterThanOrEqual(8);
    expect(rise).toBeLessThanOrEqual(12);
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'), css.indexOf('@media print'));
    for (const name of ['.welcome-enter', '.lift', '.nudge']) expect(reduced).toContain(name);
  });

  // The card holds the whole page. Chrome does not count a paint at opacity 0 as the first
  // contentful paint, and the fade that follows runs on the compositor without another paint, so
  // a start at exactly 0 leaves the page with no FCP or LCP at all (Lighthouse: NO_FCP).
  it('never starts a whole-page entry fully transparent, so its first frame counts as a paint', () => {
    for (const name of ['welcome-enter', 'home-enter']) {
      const from = css.match(new RegExp(`@starting-style\\s*\\{\\s*\\.${name}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
      const opacity = Number(from.match(/opacity:\s*([\d.]+)/)?.[1]);
      expect(opacity, name).toBeGreaterThan(0);
      expect(opacity, name).toBeLessThanOrEqual(0.05);
    }
  });

  it('keeps keyframes for the one thing that turns without end: the spinner of a pending button', () => {
    const names = [...css.matchAll(/@keyframes\s+([a-z-]+)/g)].map((m) => m[1]);
    expect(names).toEqual(['ui-spin']);
    const spinner = css.match(/\[aria-busy='true'\]\s*\.ui-spinner\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(spinner).toMatch(/animation:\s*ui-spin\s+\d+ms\s+linear\s+infinite/);
  });
});

describe('the black canvas', () => {
  const onDark = block(":root[data-canvas='black'] .app-canvas");
  const light = block(":root[data-canvas='black'] :is(.material, .ui-dialog, .ui-popover, .on-light, [data-sonner-toast])");
  const glass = block(":root[data-canvas='black']");
  const canvas = hexes(token('canvas-black'));
  const text = ['--foreground', '--color-text-muted', '--color-accent', '--color-danger', '--color-warning'];

  it('keeps on-dark text at 4.5:1 or more on every color of the canvas and on the glass over it', () => {
    expect(canvas).toHaveLength(6);
    const wash = alphaOf(glass['--glass-fill']);
    expect(wash).toBeGreaterThan(0);
    for (const color of canvas) {
      for (const name of text) {
        expect(contrast(onDark[name], color), `${name} on ${color}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(onDark[name], whiteOver(color, wash)), `${name} on glass over ${color}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps the current nav item and a hovered glass button readable: foreground and accent on the strong glass', () => {
    const wash = alphaOf(glass['--glass-fill-strong']);
    for (const color of canvas) {
      for (const name of ['--foreground', '--color-accent']) {
        expect(contrast(onDark[name], whiteOver(color, wash)), `${name} on strong glass over ${color}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('puts dark text on the light accent and danger fills, and outlines a checkbox at 3:1 or more', () => {
    for (const fill of ['--color-accent', '--color-accent-strong', '--color-danger']) {
      expect(contrast(onDark['--color-on-accent'], onDark[fill]), fill).toBeGreaterThanOrEqual(4.5);
    }
    for (const color of canvas) {
      expect(contrast(onDark['--color-checkbox-border'], whiteOver(color, alphaOf(glass['--glass-fill'])))).toBeGreaterThanOrEqual(3);
    }
  });

  it('gives every light surface back exactly the tokens of the light canvases', () => {
    expect(Object.keys(light).sort()).toEqual(Object.keys(onDark).sort());
    for (const [name, value] of Object.entries(light)) {
      if (name === 'color') expect(value).toBe('var(--foreground)');
      else expect(value, name).toBe(token(name.slice(2)));
    }
  });

  it('applies only on screen and without prefers-contrast: more, where the canvas is white', () => {
    const start = css.indexOf('@media screen and (not (prefers-contrast: more))');
    expect(start).toBeGreaterThan(-1);
    expect(css.indexOf(":root[data-canvas='black']")).toBeGreaterThan(start);
    expect(css.lastIndexOf(":root[data-canvas='black']")).toBeLessThan(css.indexOf('@layer components {\n  /* The canvas swatches'));
  });
});

describe('the app canvas', () => {
  it('paints its color on a fixed layer behind the page, so a long page is never white below the first screen', () => {
    // background-attachment: fixed is unreliable on phones (and paints only the first screen in captures).
    expect(css).not.toMatch(/background-attachment/);
    const layer = css.match(/\.app-canvas::before\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(layer).toMatch(/position:\s*fixed/);
    expect(layer).toMatch(/inset:\s*0/);
    expect(layer).toMatch(/background:\s*var\(--app-gradient\)/);
  });
});
