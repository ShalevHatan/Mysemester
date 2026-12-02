/**
 * Course colors. Each has at least 3:1 contrast on white (WCAG non-text
 * contrast), checked in course-color.test.ts. Red is left out on purpose: it is
 * the single urgency accent. Order is load-bearing: reordering recolors courses.
 * The hash picks from the first eight; the last four are spares for the database, which gives a
 * new course the first free color when its own is taken (courses_distinct_color, same list there).
 */
export const COURSE_COLORS = [
  '#1d4ed8',
  '#047857',
  '#7c3aed',
  '#c2410c',
  '#0e7490',
  '#be185d',
  '#4d7c0f',
  '#a16207',
  '#4338ca',
  '#a21caf',
  '#475569',
  '#0f766e',
] as const;

/** 32-bit FNV-1a over UTF-16 code units. Stable across runtimes and releases. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

const HASHED = 8;

/** Deterministic palette color for a course code. Used only when a course is first created. */
export function courseColor(code: string): string {
  return COURSE_COLORS[fnv1a(code) % HASHED];
}
