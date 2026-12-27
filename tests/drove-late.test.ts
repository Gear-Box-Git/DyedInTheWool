import { describe, expect, it } from 'vitest';
import { DROVE, judgeDrove } from '../src/drove/levels.ts';
import { winnable } from './driver.ts';

describe('every level can be won with its own trick', () => {
  it.each(DROVE.slice(13).map((l) => [l.id, l] as const))('%s', (_, l) => expect(winnable(l, judgeDrove)).toBe(true), 45000);
});
