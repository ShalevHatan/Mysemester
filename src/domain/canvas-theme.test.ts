import { describe, expect, it } from 'vitest';
import { CANVAS_THEME_LABEL, CANVAS_THEMES, parseCanvasTheme } from './canvas-theme';

describe('parseCanvasTheme', () => {
  it('keeps a known theme', () => {
    for (const theme of CANVAS_THEMES) expect(parseCanvasTheme(theme)).toBe(theme);
  });

  it('falls back to mint for anything else, since the cookie is client input', () => {
    for (const value of [undefined, null, '', 'blue', 'BLACK', 'black ', 7, {}, ['black'], '"><script>']) {
      expect(parseCanvasTheme(value)).toBe('mint');
    }
  });

  it('names every theme', () => {
    expect(Object.keys(CANVAS_THEME_LABEL).sort()).toEqual([...CANVAS_THEMES].sort());
  });
});
