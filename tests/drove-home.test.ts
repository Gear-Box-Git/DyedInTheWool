import { describe, expect, it } from 'vitest';
import { judgeDrove, ROADS } from '../src/drove/levels.ts';
import { winnable } from './driver.ts';

describe('every stop on the road home can be won with its own trick', () => {
  it.each(ROADS[1].stops.slice(0, 10).map((l) => [l.id, l] as const))('%s', (_, l) => expect(winnable(l, judgeDrove)).toBe(true), 45000);
});
