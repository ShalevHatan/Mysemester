/** The canvas colors a student can pick in the settings. `mint` is the default. */
export const CANVAS_THEMES = ['mint', 'pink', 'black'] as const;
export type CanvasTheme = (typeof CANVAS_THEMES)[number];

export const DEFAULT_CANVAS_THEME: CanvasTheme = 'mint';

/** The themes' names as the student sees them. */
export const CANVAS_THEME_LABEL: Record<CanvasTheme, string> = {
  mint: 'ירקרק',
  pink: 'ורוד',
  black: 'שחור',
};

/** The cookie that keeps the choice, per device. */
export const CANVAS_COOKIE = 'canvas';

/** The cookie is client input: anything that is not a known theme is the default. */
export function parseCanvasTheme(value: unknown): CanvasTheme {
  return (CANVAS_THEMES as readonly unknown[]).includes(value) ? (value as CanvasTheme) : DEFAULT_CANVAS_THEME;
}
