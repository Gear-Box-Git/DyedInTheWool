import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MatchConfig } from '../src/contracts.ts';
import { createBot } from '../src/game/bots.ts';
import { MAPS } from '../src/maps.ts';
import { Conn, type Link } from '../src/net/link.ts';
import { OnlineMatch } from '../src/net/match.ts';
import { DT } from '../src/sim/params.ts';
import { Rng } from '../src/sim/rng.ts';

/**
 * Whole machines in pretend time. Each does one thing at a time: a message, a beat or a picture, and while it draws a slow
 * picture everything else has to queue, as in a browser.
 */
interface Kind { draw: number; tick?: number; gap?: number }
interface Machine { m: OnlineMatch; free: number; hashes: Map<number, number>; at: number[]; halts: number[]; kind: Kind; shown: [number, number, number][]; asleep?: boolean }
class World {
  t = 1000;
  readonly rng = new Rng(99);
  private q: { at: number; n: number; who: number; run: () => number }[] = [];
  private n = 0;
  readonly free: number[] = [];
  post(who: number, at: number, run: () => number): void { this.q.push({ at, n: this.n++, who, run }); }
  to(end: number): void {
    for (;;) {
      let b = -1, bt = Infinity;
      this.q.forEach((e, i) => { const s = Math.max(e.at, this.free[e.who]); if (s < bt || (s === bt && (e.at < this.q[b].at || (e.at === this.q[b].at && e.n < this.q[b].n)))) { b = i; bt = s; } });
      if (b < 0 || bt > end) break;
      const e = this.q.splice(b, 1)[0];
      this.t = bt;
      this.free[e.who] = bt + e.run();
    }
    this.t = end;
  }
}
afterEach(() => { vi.restoreAllMocks(); });

function play(kinds: Kind[], o: { ms?: number; seconds?: number; bots?: number; until?: number } = {}) {
  const w = new World(), { ms = 15, seconds = 30, bots = 0 } = o;
  vi.spyOn(performance, 'now').mockImplementation(() => w.t);
  const line = (a: number, b: number): [Link, Link] => {
    const make = (to: number): Link & { other?: Link } => ({
      open: true, close() {}, onOpen() {}, onMessage() {}, onClose() {},
      send(d) { const c = typeof d === 'string' ? d : d.slice(), other = this.other!; w.post(to, w.t + ms + w.rng.next() * 5, () => { other.onMessage(c); return 0.02; }); },
    });
    const x = make(b), y = make(a);
    x.other = y; y.other = x;
    return [x, y];
  };
  const map = MAPS[0], n = kinds.length;
  const config = (me: number): MatchConfig => ({
    map, seed: 5, loose: 250, start: 40, params: { matchSeconds: seconds, gatherSeconds: 5, sundownSeconds: 5 },
    seats: Array.from({ length: n + bots }, (_, i) => ({ colour: i, spawn: i, name: 'p' + i, driver: i >= n ? { kind: 'bot', level: 2 } : i === me ? { kind: 'human', device: 'any' } : { kind: 'remote', peer: String(i) } })),
  });
  const wires = kinds.map(() => new Map<number, Conn>()), all: Machine[] = [];
  for (let i = 0; i < n; i++) w.free[i] = 0;
  for (let i = 1; i < n; i++) { const [a, b] = line(0, i); wires[0].set(i, new Conn(a)); wires[i].set(0, new Conn(b)); }
  const beat = (i: number, f: () => number, every: number) => { let at = w.t; const go = () => { const c = f(); at = Math.max(at + every, w.t + c); w.post(i, at, go); return c; }; w.post(i, at, go); };
  kinds.forEach((_, i) => beat(i, () => { for (const c of wires[i].values()) c.pump(); return 0; }, 25));
  w.to(w.t + 1500);
  kinds.forEach((kind, i) => {
    let q = { x: 0, y: 0, bell: false }, k = 0;
    const rng = new Rng(7 + i);
    const read = () => { if (k++ % 20 === 0) q = { x: rng.int(255) - 127, y: rng.int(255) - 127, bell: rng.int(9) === 0 }; return q; };
    const m = new OnlineMatch({ config: config(i), seat: i, wires: wires[i], host: i === 0, round: 1, read, makeBot: createBot, startIn: 500 });
    for (const [from, c] of wires[i]) c.onBytes = (b) => m.lockstep.receive(from, b);
    const me: Machine = { m, free: 0, hashes: new Map(), at: [], halts: [], kind, shown: [] };
    m.runner.onTick = (s) => { me.at[s.tick] = w.t; if (s.tick % 15 === 0) me.hashes.set(s.tick, s.hash()); };
    all.push(me);
    const cost = (f: () => void) => { const t = m.runner.sim.tick; f(); return (m.runner.sim.tick - t) * (kind.tick ?? 1); };
    beat(i, () => cost(() => m.pump()), 25);
    let last = w.t;
    beat(i, () => cost(() => { const a = m.advance(), l = m.lead(a, (w.t - last) / 1000); last = w.t; me.shown.push([w.t, l.x, l.y]); }) + kind.draw, kind.gap ?? 16.7);
  });
  const t0 = w.t;
  while (w.t < t0 + (o.until ?? seconds + 12) * 1000 && !all.every((x) => x.m.over)) w.to(w.t + 50);
  return { w, all, secs: (w.t - t0 - 500) / 1000 };
}
/** Longest wait between two ticks, once under way. */
const halt = (x: Machine) => { let h = 0; for (let t = 91; t < x.at.length; t++) h = Math.max(h, x.at[t] - x.at[t - 1]); return Math.round(h); };
/** The local ram as drawn: how much further it ever moved between two pictures than a running ram can. */
const hop = (x: Machine) => {
  let most = 0;
  for (let i = 1; i < x.shown.length; i++) {
    const [t0, x0, y0] = x.shown[i - 1], [t1, x1, y1] = x.shown[i];
    most = Math.max(most, Math.hypot(x1 - x0, y1 - y0) - 9.5 * 1.45 * 1.4 * Math.max(DT, (t1 - t0) / 1000));
  }
  return most;
};
const alike = (all: Machine[]) => { for (const [t, h] of all[0].hashes) for (const x of all) expect(x.hashes.get(t), `tick ${t}`).toBe(h); };

describe('a match between unequal machines', () => {
  it.each([
    ['both quick', [{ draw: 5 }, { draw: 5 }], 60, 60, 31],
    ['guest draws twice a second', [{ draw: 5 }, { draw: 480 }], 100, 600, 33],
    ['guest draws twice a second and thinks slowly', [{ draw: 5 }, { draw: 300, tick: 12 }], 100, 600, 33],
    ['host draws twice a second', [{ draw: 480 }, { draw: 5 }], 600, 250, 34],
    ['a third one is slow', [{ draw: 5 }, { draw: 8 }, { draw: 480 }], 100, 600, 33],
    ['pictures are slow but the page is free', [{ draw: 5 }, { draw: 2, gap: 500 }], 80, 160, 32],
  ] as [string, Kind[], number, number, number][])('%s', (name, kinds, mine, theirs, most) => {
    const { all, secs } = play(kinds, { bots: 1 });
    console.log(`${name}: 30 s took ${secs.toFixed(1)}; longest halts ${all.map(halt)} ms; delay ${all[0].m.lockstep.delay}, hop ${all.map((x) => hop(x).toFixed(3))}, lag ${all.map((x) => x.m.lockstep.lag)}, waits ${all.map((x) => x.m.lockstep.stalls)}`);
    for (const x of all) { expect(x.m.endText).toBe(''); expect(x.m.runner.sim.tick).toBe(30 / DT); expect(x.m.lockstep.resyncs).toBe(0); }
    alike(all);
    expect(hop(all[1])).toBeLessThan(0.05);
    expect(secs).toBeLessThan(most);
    expect(halt(all[0])).toBeLessThan(mine);
    expect(halt(all[1])).toBeLessThan(theirs);
  }, 60000);
});
