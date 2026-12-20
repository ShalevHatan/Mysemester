import { describe, expect, it } from 'vitest';
import { CUBE_CARD, CUBE_CARD_MAX_LG, CUBE_CELL } from './row-cube';

describe('course cubes', () => {
  // On the black canvas text is light unless its surface is marked: a white cube without the mark is unreadable.
  it.each([CUBE_CELL.md, CUBE_CELL.lg, CUBE_CARD, CUBE_CARD_MAX_LG])('a white cube is marked as a light surface: %s', (classes) => {
    expect(classes).toMatch(/bg-white/);
    expect(classes.split(' ')).toContain('on-light');
  });
});
