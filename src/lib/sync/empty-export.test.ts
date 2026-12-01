import { describe, expect, it } from 'vitest';
import { isEmptyExport } from './empty-export';

describe('isEmptyExport (counts of the latest successful run)', () => {
  it('is true when the export had no items', () => {
    expect(isEmptyExport({ added: 0, seen: 0 })).toBe(true);
  });
  it('is false when the export had items, even if none were new', () => {
    expect(isEmptyExport({ added: 0, updated: 0, seen: 8 })).toBe(false);
  });
  it('is false with no successful run or no seen count', () => {
    expect(isEmptyExport(null)).toBe(false);
    expect(isEmptyExport(undefined)).toBe(false);
    expect(isEmptyExport({ added: 0 })).toBe(false);
    expect(isEmptyExport([])).toBe(false);
  });
});
