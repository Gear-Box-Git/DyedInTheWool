import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LAND } from '../scripts/testland.ts';
import type { BotLevel, MatchConfig } from '../src/contracts.ts';
import { createBot } from '../src/game/bots.ts';
import { TICK_RATE } from '../src/sim/params.ts';
import { Sim } from '../src/sim/sim.ts';

const setUp = (map: string, seed: number, levels: BotLevel[], extra: Partial<MatchConfig> = {}, colours = [0, 1, 2, 3], spawns = [0, 1, 2, 3]) => {
  const cfg: MatchConfig = {
    map: LAND[map], seed, loose: 500,
    seats: levels.map((level, i) => ({ colour: colours[i], spawn: spawns[i], name: '', driver: { kind: 'bot', level } })), ...extra,
  };
  const sim = new Sim({ ...cfg, rams: cfg.seats.map((s) => ({ colour: s.colour, spawn: s.spawn })) });
  return { sim, bots: cfg.seats.map((_, i) => createBot(cfg, i)) };
};

describe('computer rams', () => {
  it('play the same match twice from the same seed', () => {
    const go = () => {
      const { sim, bots } = setUp('ford', 5, [0, 1, 2, 3]);
      for (let k = 0; k < 40 * TICK_RATE; k++) sim.step(bots.map((b) => b.think(sim)));
      return sim.hash();
    };
    expect(go()).toBe(go());
  });

  for (const map of ['hill', 'town', 'ford', 'tide', 'wood'])
    it(`keep to the ground and never stick to a wall: ${map}`, () => {
      const { sim, bots } = setUp(map, 11, [0, 1, 2, 3]);
      // Where each ram was when it last got anywhere. The goal is private, so ask how hard it is pushing instead.
      const last = sim.rams.map((r) => ({ x: r.x, y: r.y, t: 0 }));
      for (let k = 0; k < 75 * TICK_RATE && sim.phase !== 'over'; k++) {
        const inputs = bots.map((b) => b.think(sim));
        sim.step(inputs);
        sim.rams.forEach((r, i) => {
          const q = inputs[i], l = last[i];
          expect(Number.isInteger(q.x) && Number.isInteger(q.y) && Math.abs(q.x) <= 127 && Math.abs(q.y) <= 127).toBe(true);
          expect(r.x > 0 && r.y > 0 && r.x < sim.map.w && r.y < sim.map.h).toBe(true);
          const resting = Math.hypot(q.x, q.y) < 40;
          if (resting || Math.hypot(r.x - l.x, r.y - l.y) > 1) { l.x = r.x; l.y = r.y; l.t = k; }
          expect(k - l.t, `ram ${i} at ${r.x.toFixed(1)},${r.y.toFixed(1)} t=${sim.time.toFixed(1)}`).toBeLessThan(3 * TICK_RATE);
        });
      }
    });

  it('get better with each level', () => {
    for (const [map, seed] of [['open', 3], ['hill', 4]] as const) {
      const { sim, bots } = setUp(map, seed, [2, 0], { params: { matchSeconds: 150, sundownSeconds: 40, gatherSeconds: 40 } });
      while (sim.phase !== 'over') sim.step(bots.map((b) => b.think(sim)));
      expect(sim.winner, `${map} ${seed}: ${sim.counts.join(' ')}`).toBe(0);
    }
  });

  it('share a flock without falling over', () => {
    const { sim, bots } = setUp('open', 8, [3, 3, 1], {}, [0, 0, 1], [0, 2, 1]);
    for (let k = 0; k < 40 * TICK_RATE && sim.phase !== 'over'; k++) sim.step(bots.map((b) => b.think(sim)));
    expect(sim.counts[0]).toBeGreaterThan(sim.counts[1]);
  });

  it('use no maths that differs between browsers', () => {
    const code = readFileSync('src/game/bots.ts', 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
    expect(code).not.toMatch(/Math\.(sin|cos|tan|atan2?|hypot|pow|exp|log\w*|random|cbrt|asin|acos)\b|Date\b|\*\*|performance|process/);
  });
});
