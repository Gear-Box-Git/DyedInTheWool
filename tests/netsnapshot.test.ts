import { describe, expect, it } from 'vitest';
import { MAPS } from '../src/maps.ts';
import type { MapDef } from '../src/sim/mapdef.ts';
import { Rng } from '../src/sim/rng.ts';
import { Sim, type MatchSetup, type RamInput } from '../src/sim/sim.ts';

const wander = (seat: number, tick: number): RamInput => {
  const k = Math.floor(tick / 45) + seat * 7;
  return { x: ((k * 83) % 255) - 127, y: ((k * 151) % 255) - 127, bell: tick % 200 === seat * 9 };
};
const go = (s: Sim, ticks: number) => { for (let i = 0; i < ticks; i++) s.step(s.rams.map((_, k) => wander(k, s.tick))); };

/** Two islands and a causeway that floods every few seconds. */
const tide: MapDef = {
  id: 'tide', name: 'tide', blurb: '', w: 80, h: 45, base: 'sea', loose: 500, start: 80,
  land: [[[4, 4], [34, 4], [34, 41], [4, 41]], [[46, 4], [76, 4], [76, 41], [46, 41]]],
  paths: [{ pts: [[30, 22], [50, 22]], r: 4 }], tide: { every: 12, move: 3, hold: 2 },
  spawns: [[12, 22], [68, 22], [12, 10], [68, 10]],
};
const cases: [string, MatchSetup, number][] = [
  ['tide, while the water moves', { map: tide, rams: [0, 1, 2].map((c) => ({ colour: c, spawn: c })), seed: 5 }, 30 * 5.5],
  ['two rams of one colour', { map: tide, rams: [0, 0, 1, 1].map((c, i) => ({ colour: c, spawn: i })), seed: 6 }, 301],
  ...MAPS.map((map): [string, MatchSetup, number] => [map.id, { map, rams: [0, 1, 2, 3].map((c) => ({ colour: c, spawn: c })), seed: 9, loose: 700 }, 152]),
];

describe('snapshot', () => {
  it.each(cases)('restores and carries on the same: %s', (_, setup, ticks) => {
    const a = new Sim(setup), b = new Sim(setup);
    go(a, ticks);
    go(b, 40); // b has been somewhere else entirely
    const before = a.hash(), snap = a.snapshot();
    expect(a.hash()).toBe(before);
    expect(b.restore(snap)).toBe(true);
    expect(b.hash()).toBe(before);
    expect(b.snapshot()).toEqual(snap);
    for (let i = 0; i < 12; i++) {
      go(a, 15); go(b, 15);
      expect(b.hash(), `tick ${a.tick}`).toBe(a.hash());
      expect(b.snapshot()).toEqual(a.snapshot());
    }
    expect(b.history).toEqual(a.history);
  }, 60000);
  it('refuses bytes that are not a snapshot of this match', () => {
    const s = new Sim(cases[0][1]);
    go(s, 20);
    const was = s.hash(), good = s.snapshot();
    expect(s.restore(new Uint8Array(3))).toBe(false);
    expect(s.restore(good.slice(0, -1))).toBe(false);
    const nan = good.slice();
    new DataView(nan.buffer).setFloat64(32, NaN, true);
    expect(s.restore(nan)).toBe(false);
    const odd = good.slice();
    odd[32 + 3 * 64 + s.history.length * 20 + 12 * 4 * s.n] = 3; // a sheep in a colour nobody has
    expect(s.restore(odd)).toBe(false);
    expect(s.hash()).toBe(was);
  });
  it('comes to no harm from a snapshot full of wild numbers', () => {
    const rng = new Rng(3), wild = [1e300, -1e300, 1e9, -1, 0, 5000];
    for (let k = 0; k < 24; k++) {
      const s = new Sim(cases[0][1]), b = s.snapshot(), v = new DataView(b.buffer), rams = s.rams.length * 8;
      if (k % 2) for (let i = 0; i < rams; i++) v.setFloat64(32 + i * 8, wild[rng.int(6)], true);
      else for (let i = 0; i < 400; i++) v.setFloat32(400 + rng.int((b.length - 400) >> 2) * 4, Math.fround(wild[rng.int(6)] / 1e270), true);
      if (k % 3 === 0) v.setInt32(8, 2147483000, true);
      if (s.restore(b)) go(s, 10);
      expect(Number.isInteger(s.hash())).toBe(true);
    }
  }, 60000);
});
