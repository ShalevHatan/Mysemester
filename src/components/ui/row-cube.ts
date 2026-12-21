import type { CSSProperties } from 'react';

/**
 * A course drawn as its own cube. In a table the table is `border-separate` with vertical
 * spacing and every cell carries the white fill, the hairline and the soft shadow, so the row
 * keeps its table semantics (sorting, aria-sort, screen readers); the first cell carries the
 * course's color as a strip on the inline-start edge. Set the color with `cubeColor` on the row.
 * Every class is written out in full so Tailwind finds it.
 * A cube is white on every canvas, so it is marked `on-light`: on the black canvas its text stays dark.
 */
export const CUBE_CELL = {
  md: 'on-light md:border-y md:border-separator md:bg-white md:shadow-[0_4px_6px_-4px_rgb(16_60_80/0.22)] md:first:rounded-s-2xl md:first:border-s-[6px] md:first:border-s-[color:var(--cube-color)] md:last:rounded-e-2xl md:last:border-e',
  lg: 'on-light lg:border-y lg:border-separator lg:bg-white lg:shadow-[0_4px_6px_-4px_rgb(16_60_80/0.22)] lg:first:rounded-s-2xl lg:first:border-s-[6px] lg:first:border-s-[color:var(--cube-color)] lg:last:rounded-e-2xl lg:last:border-e',
} as const;

/** The same cube for a phone card (an element of its own, not a table row). */
export const CUBE_CARD =
  'on-light rounded-2xl border border-separator border-s-[6px] border-s-[color:var(--cube-color)] bg-white shadow-[0_4px_6px_-4px_rgb(16_60_80/0.22)]';
/** The card look below the `lg` width only, for an element that is something else from there up. */
export const CUBE_CARD_MAX_LG =
  'on-light max-lg:rounded-2xl max-lg:border max-lg:border-separator max-lg:border-s-[6px] max-lg:border-s-[color:var(--cube-color)] max-lg:bg-white max-lg:shadow-[0_4px_6px_-4px_rgb(16_60_80/0.22)]';

/** Hands a course's color to the cube's edge (the `--cube-color` variable). */
export const cubeColor = (color: string) => ({ '--cube-color': color }) as CSSProperties;
