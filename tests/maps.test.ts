import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DROVE } from '../src/drove/levels.ts';
import { MAPS } from '../src/maps.ts';
import { drawMapThumb } from '../src/maps/thumb.ts';
import { FlowField } from '../src/sim/flow.ts';
import type { MapDef, Pt } from '../src/sim/mapdef.ts';
import { LOOSE, Sim } from '../src/sim/sim.ts';
import { Terrain } from '../src/sim/terrain.ts';
import { Hand } from './driver.ts';

const levels: { map: MapDef; loose: number; start: number[]; rams: { colour: number; spawn: number }[]; battle: boolean }[] = [
  ...MAPS.map((map) => ({ map, loose: map.loose, start: [0, 1, 2, 3].map(() => map.start), rams: [0, 1, 2, 3].map((i) => ({ colour: i, spawn: i })), battle: true })),
  ...DROVE.map((l) => {
    const c = l.config(4);
    return { map: c.map, loose: c.loose ?? 0, start: c.start as number[], rams: c.seats.map((s) => ({ colour: s.colour, spawn: s.spawn })), battle: false };
  }),
];
/** Cells you can get to from a point while keeping r clear of everything. */
function reach(t: Terrain, [sx, sy]: Pt, r: number): Uint8Array {
  const seen = new Uint8Array(t.gw * t.gh), todo = [Math.floor(sy) * t.gw + Math.floor(sx)];
  seen[todo[0]] = 1;
  while (todo.length) {
    const c = todo.pop()!, x = c % t.gw, y = (c - x) / t.gw;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const k = ny * t.gw + nx;
      if (nx < 0 || ny < 0 || nx >= t.gw || ny >= t.gh || seen[k] || t.at(nx + 0.5, ny + 0.5) < r) continue;
      seen[k] = 1;
      todo.push(k);
    }
  }
  return seen;
}

describe.each(levels.map((l) => [l.map.id, l] as const))('%s', (_, l) => {
  const { map } = l, t = new Terrain(map);
  it('stays inside its own edges', () => {
    const lines = [...(map.walls ?? []), ...(map.water ?? []), ...(map.woods ?? []), ...(map.land ?? []), ...(map.paths ?? []).map((p) => p.pts), map.trees ?? [], map.spawns];
    for (const [x, y] of lines.flat()) {
      expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(map.w);
      expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(map.h);
    }
    expect(Number.isInteger(map.w) && Number.isInteger(map.h)).toBe(true);
  });
  it('starts every ram on open, dry ground, with a way to every other that a flock can walk', () => {
    expect(map.spawns.length).toBeGreaterThanOrEqual(4);
    // Clear on each side: a gap of five sheep on battle maps, four in the drove, where some ways are narrow on purpose.
    const wide = reach(t, map.spawns[0], l.battle ? 2.3 : 1.8);
    for (const [x, y] of map.spawns) {
      expect(t.at(x, y)).toBeGreaterThan(1.7);
      expect(wide[Math.floor(y) * t.gw + Math.floor(x)]).toBe(1);
    }
    if (map.fold) expect(wide[Math.floor(map.fold.y) * t.gw + Math.floor(map.fold.x)]).toBe(1);
    if (map.tide) {
      const high = new Terrain(map);
      high.setTime(map.tide.every - map.tide.move - map.tide.hold / 2);
      expect(high.tide).toBe(1);
      for (const [x, y] of map.spawns) expect(high.at(x, y)).toBeGreaterThan(1.7);
    }
  });
  it('has room for every sheep, and none where nobody can reach it', () => {
    const s = new Sim({ map, rams: l.rams, seed: 21, start: l.start, loose: l.loose }), got = reach(t, map.spawns[0], 0.25);
    let open = 0, lost = 0, stuck = 0;
    for (const v of t.solid) if (!v) open++;
    for (let i = 0; i < s.n; i++) {
      if (t.at(s.x[i], s.y[i]) < 0.44) stuck++;
      const x = Math.floor(s.x[i]), y = Math.floor(s.y[i]);
      let near = false;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (got[(y + b) * t.gw + x + a]) near = true;
      if (!near) lost++;
    }
    expect(stuck).toBe(0);
    expect(lost).toBe(0);
    expect((s.n * 0.87) / open).toBeLessThan(0.38);
  });
});

describe('battle maps', () => {
  it('are the ones in the concept, each with its own line', () => {
    expect(MAPS.map((m) => m.id).slice(0, 5)).toEqual(['home-hill', 'three-fords', 'low-tide', 'market-day', 'round-wood']);
    expect(new Set(MAPS.map((m) => m.blurb)).size).toBe(MAPS.length);
    for (const m of MAPS) { const n = m.loose + 4 * m.start; expect(n).toBeGreaterThan(1700); expect(n).toBeLessThan(3300); }
  });
  it.each(MAPS.map((m) => [m.id, m] as const))('%s shares the loose sheep out fairly', (_, map) => {
    const s = new Sim({ map, rams: [{ colour: 0, spawn: 0 }], seed: 5 }), f = new FlowField(s.terrain), cost = new Float32Array(s.terrain.solid.length).fill(1);
    for (const [n, least] of [[2, 0.44], [3, 0.19], [4, 0.19]]) {
      f.solve(cost, map.spawns.slice(0, n).flat());
      const got = new Array(n).fill(0);
      for (let i = 0; i < s.n; i++) if (s.colour[i] === LOOSE) got[f.owner[Math.floor(s.y[i]) * f.w + Math.floor(s.x[i])]]++;
      expect(Math.min(...got) / s.loose, `${n} rams: ${got}`).toBeGreaterThan(least);
    }
  });
  it('low tide cuts a crossing flock in two and washes both halves ashore', () => {
    const map = MAPS.find((m) => m.id === 'low-tide')!;
    const s = new Sim({ map, rams: [{ colour: 0, spawn: 0 }, { colour: 1, spawn: 1 }], seed: 3, start: [650, 5], loose: 0 });
    const h = new Hand(s, 0), still = { x: 0, y: 0, bell: false };
    let out = 0;
    while (s.time < 55.5) {
      s.step([s.time < 38 ? still : h.go([62, 35]), still]);
      if (Math.abs(s.time - 44) < 0.02) for (let i = 0; i < s.n; i++) if (s.terrain.at(s.x[i], s.y[i]) < 3.4 && s.x[i] > 38 && s.x[i] < 47) out++;
    }
    let home = 0, across = 0, sea = 0;
    for (let i = 0; i < s.n; i++) if (s.colour[i] === 0) {
      if (s.terrain.at(s.x[i], s.y[i]) < -2.5) sea++;
      if (s.x[i] < 43) home++; else across++;
    }
    expect(out).toBeGreaterThan(10);
    expect(home).toBeGreaterThan(80);
    expect(across).toBeGreaterThan(80);
    expect(sea).toBe(0);
    // Dry again: the halves can find each other.
    expect(s.terrain.tide).toBe(1);
  });
});

it('land is built without maths that differs between browsers', () => {
  for (const f of ['src/maps.ts', 'src/maps/battle.ts', 'src/maps/shape.ts', 'src/drove/level.ts', 'src/drove/levels.ts', 'src/drove/home.ts'])
    expect(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''), f).not.toMatch(/Math\.(?!(?:abs|ceil|floor|imul|max|min|round|sqrt)\b)|\*\*/);
});
it('every map has a picture for the menus', () => {
  for (const { map } of levels) {
    let calls = 0;
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (o, k) => (k in o ? o[k as string] : (...a: unknown[]) => { calls++; for (const v of a) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true); }),
      set: (o, k, v) => { o[k as string] = v; return true; },
    });
    drawMapThumb(ctx as unknown as CanvasRenderingContext2D, map, 320, 180);
    expect(calls).toBeGreaterThan(100);
  }
});
