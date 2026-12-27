import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MapDef } from '../src/sim/mapdef.ts';
import { TICK_RATE } from '../src/sim/params.ts';
import { LOOSE, Sim, type RamInput } from '../src/sim/sim.ts';
import { MAPS } from '../src/maps.ts';

const field = (extra: Partial<MapDef> = {}): MapDef => ({
  id: 't', name: 't', blurb: '', w: 112, h: 63, base: 'grass', loose: 0, start: 0,
  spawns: [[34, 32], [70, 32], [56, 10], [56, 53]], ...extra,
});
const towards = (r: { x: number; y: number }, g: number[]): RamInput => {
  const dx = g[0] - r.x, dy = g[1] - r.y, l = Math.hypot(dx, dy), m = Math.min(1, l / 1.5);
  return { x: l ? Math.round((dx / l) * m * 127) : 0, y: l ? Math.round((dy / l) * m * 127) : 0, bell: false };
};
const run = (s: Sim, secs: number, plan: (t: number) => number[][]) => {
  for (let k = 0; k < secs * TICK_RATE; k++) {
    const g = plan(k / TICK_RATE);
    s.step(s.rams.map((r, i) => towards(r, g[i])));
  }
};
const duel = (map: MapDef, start: number[], params = {}) =>
  new Sim({ map, rams: [{ colour: 0, spawn: 0 }, { colour: 1, spawn: 1 }], seed: 7, start, loose: 0, params });

describe('the flock', () => {
  it('packs into a disc and comes to rest', () => {
    const s = duel(field(), [1000, 1]);
    run(s, 8, () => [[34, 32], [110, 2]]);
    let speed = 0, r = 0, m = 0;
    for (let i = 0; i < s.n; i++) if (s.colour[i] === 0) {
      speed += Math.hypot(s.vx[i], s.vy[i]);
      r = Math.max(r, Math.hypot(s.x[i] - 34, s.y[i] - 32));
      m++;
    }
    expect(speed / m).toBeLessThan(0.6);
    expect(r).toBeGreaterThan(14);
    expect(r).toBeLessThan(21);
  });
  it('goes round a wall and never through it', () => {
    const s = duel(field({ walls: [[[56, 12], [56, 63]]] }), [500, 0], { matchSeconds: 999 });
    s.colours.pop();
    for (let k = 0; k < 14 * TICK_RATE; k++) {
      const was = Float32Array.from(s.x);
      s.step([towards(s.rams[0], s.rams[0].y > 6 && s.rams[0].x < 56 ? [54, 4] : [84, 34]), { x: 0, y: 0, bell: false }]);
      for (let i = 0; i < s.n; i++) if (was[i] < 56 !== s.x[i] < 56) expect(s.y[i]).toBeLessThan(12.5);
    }
    let across = 0;
    for (let i = 0; i < s.n; i++) if (s.x[i] > 57) across++;
    expect(across).toBeGreaterThan(450);
  });
  it('never loses a sheep', () => {
    const s = new Sim({ map: MAPS[0], rams: [0, 1, 2, 3].map((c) => ({ colour: c, spawn: c })), seed: 3 });
    run(s, 20, (t) => [[60 + t, 30], [50, 30], [56, 40], [56, 20]]);
    expect(s.counts.reduce((a, b) => a + b, 0) + s.loose).toBe(s.n);
    for (let i = 0; i < s.n; i++) {
      expect(Number.isFinite(s.x[i] + s.y[i])).toBe(true);
      expect(s.terrain.at(s.x[i], s.y[i])).toBeGreaterThan(-0.3);
    }
  });
});

describe('the fight', () => {
  it('is even head on', () => {
    const s = duel(field(), [900, 900]);
    run(s, 18, () => [[50, 32], [56, 32]]);
    expect(Math.abs(s.counts[0] - 900)).toBeLessThan(90);
  });
  it('is won by getting round behind', () => {
    const s = duel(field(), [1000, 800]);
    run(s, 24, (t) => [t < 2 ? [50, 32] : t < 9 ? [92, 32] : [72, 32], [70, 32]]);
    expect(s.counts[1]).toBeLessThan(400);
  });
  it('punishes pushing through a gate', () => {
    const s = duel(field({ walls: [[[56, 0], [56, 28]], [[56, 35], [56, 63]]] }), [800, 1300]);
    run(s, 26, (t) => [t < 3 ? [50, 32] : [38, 32], [36, 32]]);
    expect(s.counts[0]).toBeGreaterThan(860);
  });
  it('melts a shut ring from the edge in within a few seconds, even when the trapped ram stands still', () => {
    for (const [out, inside] of [[700, 200], [1200, 500]]) {
      const s = new Sim({ map: field({ spawns: [[57, 32], [56, 32], [1, 1], [1, 1]] }), rams: [{ colour: 0, spawn: 0 }, { colour: 1, spawn: 1 }], seed: 7, start: [out, inside], loose: 0 });
      // Blue in a disc, red packed in a ring round it.
      let r = 0, b = 0;
      for (let i = 0; i < s.n; i++) {
        const k = s.colour[i] === 1 ? b++ : inside + 60 + r++, d = 0.52 * Math.sqrt(k + 0.5), a = k * 2.399963;
        s.x[i] = s.px[i] = 56 + d * Math.cos(a); s.y[i] = s.py[i] = 32 + d * Math.sin(a);
      }
      let edge = 0, turns = 0, t = 0;
      for (; s.counts[1] > inside * 0.1 && t < 12 * TICK_RATE; t++) {
        s.step([towards(s.rams[0], [57, 32]), towards(s.rams[1], [56, 32])]);
        for (const e of s.events) if (e.type === 'turn') { turns++; if (Math.hypot(e.x - 56, e.y - 32) > 0.52 * Math.sqrt(inside) * 0.45) edge++; }
      }
      expect(t / TICK_RATE).toBeGreaterThan(2);
      expect(t / TICK_RATE).toBeLessThan(8);
      expect(edge / turns).toBeGreaterThan(0.6);
    }
  });
  it('does not flip the same sheep back and forth on an even front', () => {
    const s = duel(field(), [1000, 1000]);
    let turns = 0;
    for (let k = 0; k < 20 * TICK_RATE; k++) {
      s.step([towards(s.rams[0], [52, 32]), towards(s.rams[1], [58, 32])]);
      turns += s.events.filter((e) => e.type === 'turn').length;
    }
    expect(turns).toBeLessThan(400);
  });
  it('rewards waiting behind a gate over rushing through it', () => {
    const go = (stay: number[]) => {
      const s = duel(field({ walls: [[[56, 0], [56, 28]], [[56, 35], [56, 63]]] }), [800, 1300]);
      run(s, 24, () => [stay, stay[0] < 56 ? [36, 32] : [70, 32]]);
      return s.counts[0];
    };
    expect(go([38, 32])).toBeGreaterThan(go([72, 32]) + 200);
  });
  it('turns a sheep only after it has faded', () => {
    const s = duel(field(), [300, 300]);
    run(s, 10, () => [[56, 32], [50, 32]]);
    for (let i = 0; i < s.n; i++) { expect(s.dye[i]).toBeGreaterThan(0); expect(s.dye[i]).toBeLessThanOrEqual(1); }
  });
});

describe('the smaller flock', () => {
  it('is quicker on its feet', () => {
    const front = (start: number[]) => {
      const s = duel(field(), start);
      run(s, 5, () => [[90, 5], [90, 60]]);
      let x = 0;
      for (let i = 0; i < s.n; i++) if (s.colour[i] === 0) x += s.x[i] / start[0];
      return x;
    };
    expect(front([100, 900])).toBeGreaterThan(front([100, 100]) + 1);
  });
});

describe('the match', () => {
  it('dyes loose sheep on touch, pale at first', () => {
    const s = new Sim({ map: field(), rams: [{ colour: 0, spawn: 0 }, { colour: 1, spawn: 1 }], seed: 1, start: 20, loose: 600 });
    const before = s.loose;
    run(s, 4, () => [[50, 20], [80, 50]]);
    expect(s.loose).toBeLessThan(before - 10);
    expect([...s.dye].some((d, i) => s.colour[i] !== LOOSE && d < 0.6)).toBe(true);
  });
  it('rings the bell for three seconds and then makes you wait twelve', () => {
    const s = duel(field(), [50, 50]);
    const ring = { x: 0, y: 0, bell: true };
    const rings: number[] = [];
    let once = 0;
    for (let k = 0; k < 16 * TICK_RATE; k++) {
      s.step([ring, { ...ring, bell: false }]);
      if (s.events.some((e) => e.type === 'bell')) rings.push(k);
      if (s.rams[0].run > 0 && rings.length === 1) once++;
    }
    expect(rings.length).toBe(2);
    expect(Math.abs(rings[1] - rings[0] - 15 * TICK_RATE)).toBeLessThanOrEqual(1);
    expect(Math.abs(once - 3 * TICK_RATE)).toBeLessThanOrEqual(1);
  });
  it('ends when time runs out, or when one flock has everything', () => {
    const a = duel(field(), [30, 20], { matchSeconds: 3, gatherSeconds: 1, sundownSeconds: 1 });
    run(a, 4, () => [[20, 32], [90, 32]]);
    expect(a.phase).toBe('over');
    expect(a.winner).toBe(0);
    const b = duel(field(), [30, 0]);
    run(b, 1, () => [[20, 32], [90, 32]]);
    expect(b.phase).toBe('over');
  });
  it('two rams of one colour split the flock between them', () => {
    const s = new Sim({ map: field(), rams: [{ colour: 0, spawn: 0 }, { colour: 0, spawn: 1 }, { colour: 1, spawn: 2 }], seed: 1, start: 200, loose: 0 });
    run(s, 8, () => [[15, 50], [95, 50], [56, 5]]);
    let l = 0, r = 0;
    for (let i = 0; i < s.n; i++) if (s.colour[i] === 0) { if (s.x[i] < 40) l++; else if (s.x[i] > 70) r++; }
    expect(l).toBeGreaterThan(40);
    expect(r).toBeGreaterThan(40);
  });
});

describe('determinism', () => {
  it('plays out the same from the same inputs', () => {
    const go = () => {
      const s = new Sim({ map: MAPS[0], rams: [{ colour: 0, spawn: 0 }, { colour: 1, spawn: 1 }], seed: 99 });
      run(s, 12, (t) => [[30 + t * 4, 30], [90 - t * 4, 34]]);
      return s.hash();
    };
    expect(go()).toBe(go());
  });
  it('uses no maths that differs between browsers', () => {
    for (const f of readdirSync('src/sim')) {
      const code = readFileSync(`src/sim/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
      expect(code, f).not.toMatch(/Math\.(?!(?:abs|ceil|floor|imul|max|min|round|sqrt)\b)|Date\b|\*\*|performance/);
    }
  });
});

describe('the edge of the map', () => {
  it('holds a whole flock leaning on it, at walls and in corners too', () => {
    for (const goal of [[111, 27], [111, 1], [1, 62], [56, 62]]) {
      const s = new Sim({ map: MAPS[0], rams: [{ colour: 0, spawn: 1 }, { colour: 1, spawn: 0 }], seed: 5, start: [900, 60], loose: 0 });
      let worst = -9;
      for (let k = 0; k < 30 * TICK_RATE; k++) {
        s.step([{ ...towards(s.rams[0], goal), bell: true }, { x: 0, y: 0, bell: false }]);
        for (let i = 0; i < s.n; i++) worst = Math.max(worst, -s.x[i], -s.y[i], s.x[i] - MAPS[0].w, s.y[i] - MAPS[0].h);
      }
      expect(worst, `towards ${goal}`).toBeLessThan(0);
    }
  });
});
