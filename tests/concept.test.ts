import { describe, expect, it } from 'vitest';
import { DROVE, ROADS } from '../src/drove/levels.ts';
import { MAPS } from '../src/maps.ts';
import { PARAMS as P } from '../src/sim/params.ts';

/** The numbers the game promises its players. Tuning may move everything else. */
describe('the promises', () => {
  it('keeps the clock of the match', () => {
    expect([P.matchSeconds, P.gatherSeconds, P.sundownSeconds]).toEqual([300, 60, 60]);
    expect(P.sundownShove).toBe(2);
  });
  it('keeps the bell', () => {
    expect([P.bellSeconds, P.bellCooldown, P.bellSpeed, P.bellShove]).toEqual([3, 12, 2, 0.5]);
  });
  it('has twenty stops on the long drove down to the sea', () => {
    expect(ROADS[0].stops.length).toBe(20);
    expect(new Set(DROVE.map((l) => l.id)).size).toBe(DROVE.length);
    expect(new Set(MAPS.map((m) => m.id)).size).toBe(MAPS.length);
  });
});
