import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..', '..');
const uiDir = join(root, 'src', 'components', 'ui');
const files = [
  join(root, 'src', 'app', 'globals.css'),
  ...readdirSync(uiDir)
    .filter((f) => /\.(tsx|ts|css)$/.test(f) && !f.endsWith('.test.ts'))
    .map((f) => join(uiDir, f)),
];

describe('motion rules', () => {
  it.each(files)('%s never transitions every property', (file) => {
    const text = readFileSync(file, 'utf8');
    // CSS `transition: all` / `transition-property: all`, and Tailwind's `transition-all` class.
    expect(text).not.toMatch(/transition(-property)?\s*:\s*all\b/);
    expect(text).not.toMatch(/\btransition-all\b/);
  });

  it('never starts an animation from scale(0)', () => {
    for (const file of files) expect(readFileSync(file, 'utf8')).not.toMatch(/scale\(0\)/);
  });

  // UI motion is transitions, which retarget when interrupted. The one exception is a spinner:
  // it turns without end, so it is a keyframe animation (ui-spin), and nothing else may be.
  it('uses no keyframes for UI motion, except the spinner', () => {
    for (const file of files) {
      const names = [...readFileSync(file, 'utf8').matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
      expect(names.filter((name) => name !== 'ui-spin')).toEqual([]);
    }
  });
});
