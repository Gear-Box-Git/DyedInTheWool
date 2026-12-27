import { expect, it } from 'vitest';
import { AutoQuality } from '../src/game/autoquality.ts';

const run = (a: AutoQuality, ms: number, n: number) => { const seen: string[] = []; for (let i = 0; i < n; i++) { const q = a.frame(ms); if (q) seen.push(q); } return seen; };

it('steps down one level at a time while frames are slow, and stops at the bottom', () => {
  const a = new AutoQuality('high');
  expect(run(a, 40, 2000)).toEqual(['medium', 'low']);
  expect(a.now).toBe('low');
});
it('steps up only between matches, and never back to a level that was too slow', () => {
  const a = new AutoQuality('medium');
  expect(run(a, 16.7, 2000)).toEqual([]);
  expect(a.raise()).toBe('high');
  expect(run(a, 40, 150)).toEqual(['medium']);
  run(a, 16.7, 2000);
  expect(a.raise()).toBe(null);
});
it('ignores hitches, hidden tabs and the odd slow frame', () => {
  const a = new AutoQuality('high');
  for (let i = 0; i < 3000; i++) expect(a.frame(i % 97 === 0 ? 5000 : i % 5 === 0 ? 45 : 17)).toBe(null);
  // Thirty a second on purpose, as some phones do to save power, still counts as slow.
  expect(run(a, 33.4, 400).length).toBeGreaterThan(0);
});
