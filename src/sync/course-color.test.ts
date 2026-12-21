import { describe, expect, it } from "vitest";
import { COURSE_COLORS, courseColor } from "./course-color";

/** Relative luminance of a #rrggbb color (WCAG). */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** The WCAG contrast of a color against white. */
const contrastOnWhite = (hex: string) => 1.05 / (luminance(hex) + 0.05);

describe("courseColor", () => {
  it("has 12 distinct hex colors", () => {
    expect(COURSE_COLORS).toHaveLength(12);
    expect(new Set(COURSE_COLORS).size).toBe(12);
    for (const c of COURSE_COLORS) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("every color has at least 3:1 contrast on white (computed WCAG ratios)", () => {
    const ratios = Object.fromEntries(
      COURSE_COLORS.map((c) => [c, Number(contrastOnWhite(c).toFixed(2))]),
    );
    expect(ratios).toEqual({
      "#1d4ed8": 6.7,
      "#047857": 5.48,
      "#7c3aed": 5.7,
      "#c2410c": 5.18,
      "#0e7490": 5.36,
      "#be185d": 6.04,
      "#4d7c0f": 4.99,
      "#a16207": 4.92,
      "#4338ca": 7.9,
      "#a21caf": 6.32,
      "#475569": 7.58,
      "#0f766e": 5.47,
    });
    for (const r of Object.values(ratios)) expect(r).toBeGreaterThanOrEqual(3);
  });

  it("is deterministic and always returns a palette color", () => {
    for (const code of ["11129", "61181", "61761", "61775", "", "x"]) {
      expect(courseColor(code)).toBe(courseColor(code));
      expect(COURSE_COLORS).toContain(courseColor(code));
    }
  });

  it("is a stable FNV-1a mapping (pinned so colors never shift between releases)", () => {
    // Expected values computed independently with BigInt FNV-1a.
    expect(["11129", "61181", "61761", "61775"].map(courseColor)).toEqual([
      "#c2410c",
      "#1d4ed8",
      "#1d4ed8",
      "#047857",
    ]);
  });

  it("spreads codes across the first eight colors (the hash stays as it was)", () => {
    const used = new Set(Array.from({ length: 200 }, (_, i) => courseColor(String(10000 + i))));
    expect(used.size).toBe(8);
    for (const c of used) expect(COURSE_COLORS.indexOf(c as (typeof COURSE_COLORS)[number])).toBeLessThan(8);
  });
});
