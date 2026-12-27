import { describe, expect, it } from 'vitest';
import type { Bot, MatchConfig, RamInput } from '../src/contracts.ts';
import { MatchRunner, STILL } from '../src/game/runner.ts';
import { MAPS } from '../src/maps.ts';
import { Conn, type Link } from '../src/net/link.ts';
import { Lockstep, MAX_DELAY, MIN_DELAY } from '../src/net/lockstep.ts';
import { Kind, packInput, readFrames, readInputs, readSnap, unpackInput, writeFrames, writeInputs } from '../src/net/wire.ts';
import { DT } from '../src/sim/params.ts';
import { Rng } from '../src/sim/rng.ts';
import type { Sim } from '../src/sim/sim.ts';

interface Road { ms: number; wobble: number; loss: number }

/** A pretend world with its own clock and bad roads. Reliable messages arrive in order, late if lost; the rest may vanish. */
class World {
  t = 0;
  bytes = 0;
  readonly rng = new Rng(4242);
  private readonly q: { at: number; n: number; run: () => void }[] = [];
  private n = 0;
  at(ms: number, run: () => void): void { this.q.push({ at: this.t + ms, n: this.n++, run }); }
  to(t: number): void {
    for (;;) {
      let b = -1;
      for (let i = 0; i < this.q.length; i++) if (this.q[i].at <= t && (b < 0 || this.q[i].at < this.q[b].at || (this.q[i].at === this.q[b].at && this.q[i].n < this.q[b].n))) b = i;
      if (b < 0) break;
      const e = this.q.splice(b, 1)[0];
      this.t = Math.max(this.t, e.at);
      e.run();
    }
    this.t = t;
  }
  pair(road: Road): [FakeLink, FakeLink] {
    const a = new FakeLink(this, road), b = new FakeLink(this, road);
    a.other = b; b.other = a;
    return [a, b];
  }
}
class FakeLink implements Link {
  open = true;
  other!: FakeLink;
  cut = false;
  private last = 0;
  onOpen = () => {};
  onMessage: (d: string | Uint8Array) => void = () => {};
  onClose = () => {};
  private readonly w: World;
  readonly road: Road;
  constructor(w: World, road: Road) { this.w = w; this.road = road; }
  send(d: string | Uint8Array, reliable: boolean): void {
    if (this.cut) return;
    this.w.bytes += d.length;
    const lost = this.w.rng.next() < this.road.loss;
    if (lost && !reliable) return;
    let ms = this.road.ms + this.w.rng.next() * this.road.wobble + (lost ? 200 : 0);
    if (reliable) { ms = Math.max(ms, this.last - this.w.t); this.last = this.w.t + ms; }
    const copy = typeof d === 'string' ? d : d.slice();
    this.w.at(ms, () => { if (!this.other.cut) this.other.onMessage(copy); });
  }
  close(): void { this.cut = true; }
}

/** A bot with a memory, so that a desync or a badly timed hand-over would show. */
class Wanderer implements Bot {
  private readonly rng: Rng;
  private q: RamInput = STILL;
  constructor(seed: number) { this.rng = new Rng(seed); }
  think(sim: Sim): RamInput {
    if (this.rng.int(25) === 0) this.q = { x: this.rng.int(255) - 127, y: this.rng.int(255) - 127, bell: sim.loose % 3 === 0 };
    return this.q;
  }
}
const makeBot = (c: MatchConfig, seat: number): Bot => new Wanderer(c.seed + seat * 77);

interface Machine {
  seat: number; lock: Lockstep; run: MatchRunner; conns: Conn[]; frozen: boolean; hashes: Map<number, number>; ticksAt: number[]; frames: number;
}
function game(o: { roads: Road[]; bots?: number; seconds?: number; loose?: number; start?: number; late?: number[] }) {
  const w = new World(), people = o.roads.length + 1, now = () => w.t, seconds = o.seconds ?? 60;
  const seats = [...Array(people + (o.bots ?? 0)).keys()];
  const config = (me: number): MatchConfig => ({
    map: MAPS[0], seed: 77, loose: o.loose ?? 300, start: o.start ?? 40, params: { matchSeconds: seconds, gatherSeconds: seconds / 5, sundownSeconds: seconds / 5 },
    seats: seats.map((i) => ({
      colour: i, spawn: i, name: `p${i}`,
      driver: i >= people ? { kind: 'bot', level: 1 } : i === me ? { kind: 'human', device: 'keys' } : { kind: 'remote', peer: String(i) },
    })),
  });
  const machines: Machine[] = [], hostWires = new Map<number, Conn>();
  const make = (seat: number, wires: Map<number, Conn>): Machine => {
    const m = { seat, conns: [...wires.values()], frozen: false, hashes: new Map(), ticksAt: [], frames: 0 } as unknown as Machine;
    const steer = new Wanderer(1000 + seat), c = config(seat);
    m.lock = new Lockstep({ config: c, seat, wires, host: seat === 0, round: 3, read: () => steer.think(m.run.sim), makeBot, now });
    m.run = new MatchRunner(c, m.lock, () => null);
    m.lock.attach(m.run.sim);
    m.run.onTick = (s) => { m.ticksAt[s.tick] = w.t; if (s.tick % 30 === 0) m.hashes.set(s.tick, s.hash()); };
    for (const [from, conn] of wires) conn.onBytes = (b) => m.lock.receive(from, b);
    return m;
  };
  const guests: Conn[] = [], links: FakeLink[] = [];
  o.roads.forEach((r, i) => {
    const [a, b] = w.pair(r);
    links.push(a);
    hostWires.set(i + 1, new Conn(a, now));
    guests.push(new Conn(b, now));
  });
  machines.push(make(0, hostWires));
  guests.forEach((c, i) => machines.push(make(i + 1, new Map([[0, c]]))));
  const pump = () => { for (const m of machines) if (!m.frozen) { for (const c of m.conns) c.pump(); m.lock.pump(); } };
  for (let i = 0; i < 60; i++) { w.to(w.t + 25); pump(); }
  for (const m of machines) m.lock.begin();
  let last = w.t;
  const t0 = w.t;
  /** Real browsers draw at their own moments, so each machine gets its own uneven frame times. */
  const play = (secs: number, until: () => boolean = () => false) => {
    const end = w.t + secs * 1000;
    while (w.t < end && !until()) {
      w.to(w.t + 8);
      machines.forEach((m, i) => {
        if (m.frozen || w.t - t0 < (o.late?.[i] ?? 0)) return;
        m.frames++;
        if (m.frames % 2 === i % 2) m.run.advance(0.016 * m.lock.pace);
      });
      if (w.t - last >= 24) { last = w.t; pump(); }
    }
  };
  const over = () => machines.every((m) => m.frozen || m.lock.ended !== null || m.run.sim.phase === 'over');
  return { w, machines, links, play, over };
}
function same(machines: Machine[]): number {
  let n = 0;
  for (const [t, h] of machines[0].hashes) for (const m of machines.slice(1)) if (m.hashes.has(t)) { expect(m.hashes.get(t), `seat ${m.seat} tick ${t}`).toBe(h); n++; }
  return n;
}

describe('lockstep', () => {
  it.each([
    ['2 players, one room', [{ ms: 2, wobble: 2, loss: 0 }], 2],
    ['2 players, 60 ms ping, 2% loss', [{ ms: 28, wobble: 8, loss: 0.02 }], 1],
    ['3 players, uneven', [{ ms: 15, wobble: 6, loss: 0.01 }, { ms: 45, wobble: 20, loss: 0.05 }], 1],
    ['4 players, bad roads, one starts late', [{ ms: 20, wobble: 10, loss: 0.03 }, { ms: 50, wobble: 30, loss: 0.1 }, { ms: 70, wobble: 40, loss: 0.15 }], 0],
  ] as [string, Road[], number][])('plays a whole match alike: %s', (name, roads, bots) => {
    const g = game({ roads, bots, seconds: 90, late: [0, 700] });
    const t0 = g.w.t, b0 = g.w.bytes;
    g.play(150, g.over);
    const secs = (g.w.t - t0) / 1000;
    for (const m of g.machines) { expect(m.run.sim.phase).toBe('over'); expect(m.run.sim.tick).toBe(2700); expect(m.lock.resyncs).toBe(0); }
    expect(new Set(g.machines.map((m) => m.run.sim.hash())).size).toBe(1);
    expect(same(g.machines)).toBeGreaterThanOrEqual(90 * roads.length);
    expect(secs).toBeLessThan(97);
    const d = g.machines[0].lock.delay;
    expect(d).toBeGreaterThanOrEqual(MIN_DELAY);
    expect(d).toBeLessThanOrEqual(MAX_DELAY);
    console.log(`${name}: delay ${d} ticks (${Math.round(d * DT * 1000)} ms), waits ${g.machines.map((m) => m.lock.stalls).join('/')}, ${secs.toFixed(1)} s for 90, ${Math.round(g.w.bytes / secs / 1024 - b0 / secs / 1024)} kB/s in all`);
  }, 120000);

  it('foresees exactly where the ram will be when the sticks in the pipe have been played', () => {
    const g = game({ roads: [{ ms: 40, wobble: 5, loss: 0 }] });
    g.play(3);
    const m = g.machines[1], seen = new Map<number, { x: number; y: number }>();
    m.run.onTick = (s) => {
      const f = seen.get(s.tick);
      if (f) { expect(s.rams[1].x).toBe(f.x); expect(s.rams[1].y).toBe(f.y); seen.set(-1, f); }
      seen.set(s.tick + m.lock.delay, m.lock.foresee());
    };
    g.play(8);
    expect(seen.has(-1)).toBe(true);
  }, 60000);

  it('puts a machine right again when it has gone wrong, bots and all', async () => {
    const g = game({ roads: [{ ms: 20, wobble: 5, loss: 0.02 }, { ms: 30, wobble: 5, loss: 0.02 }], bots: 1 });
    g.play(5);
    const sim = g.machines[2].run.sim;
    for (let i = 0; i < 50; i++) sim.x[i] += 0.3;
    sim.rng.s ^= 5;
    // Squeezing the snapshot is real asynchronous work, so give real time a turn now and then.
    for (let i = 0; i < 120; i++) { g.play(0.05); await new Promise((ok) => setTimeout(ok, 1)); }
    expect(g.machines.map((m) => m.lock.resyncs)).toEqual([1, 1, 1]);
    for (const m of g.machines) m.hashes.clear();
    g.play(20);
    expect(same(g.machines)).toBeGreaterThan(30);
    expect(g.machines.map((m) => m.lock.resyncs)).toEqual([1, 1, 1]);
  }, 60000);

  it('says so at once when the browser cannot pack a snapshot', async () => {
    const g = game({ roads: [{ ms: 20, wobble: 5, loss: 0 }] }), had = globalThis.CompressionStream;
    g.play(3);
    const ends: string[] = [];
    g.machines[0].lock.onEnd = (why) => ends.push(why);
    Object.assign(globalThis, { CompressionStream: undefined });
    try {
      g.machines[1].run.sim.x[0] += 0.3;
      for (let i = 0; i < 120 && !ends.length; i++) { g.play(0.05); await new Promise((ok) => setTimeout(ok, 1)); }
    } finally { Object.assign(globalThis, { CompressionStream: had }); }
    expect(ends).toEqual(['disagree']);
  }, 60000);

  it('replaces a player who vanishes, after eight seconds, at the same tick for all', () => {
    const g = game({ roads: [{ ms: 20, wobble: 5, loss: 0.02 }, { ms: 30, wobble: 5, loss: 0.02 }] });
    const dropped: [number, number][] = [];
    g.machines[0].lock.onDrop = (s) => dropped.push([s, g.w.t]);
    g.play(5);
    const t = g.w.t;
    g.machines[1].frozen = true;
    g.links[0].cut = true;
    g.play(4);
    expect(g.machines[0].lock.waitingFor()).toEqual([1]);
    expect(dropped).toEqual([]);
    g.play(20);
    expect(dropped.length).toBe(1);
    expect(dropped[0][1] - t).toBeGreaterThan(7900);
    expect(dropped[0][1] - t).toBeLessThan(9000);
    expect(g.machines[2].lock.gone).toEqual(g.machines[0].lock.gone);
    expect(g.machines[0].lock.gone[1]).toBeLessThan(200);
    g.machines.splice(1, 1);
    expect(g.machines[1].run.sim.tick).toBeGreaterThan(550);
    expect(same(g.machines)).toBeGreaterThan(15);
  }, 60000);

  it('replaces a player who leaves on purpose at once, and ends when the host goes', () => {
    const g = game({ roads: [{ ms: 20, wobble: 5, loss: 0 }, { ms: 30, wobble: 5, loss: 0 }] });
    g.play(3);
    g.machines[1].frozen = true;
    g.machines[0].lock.drop(1);
    const was = g.machines[0].run.sim.tick;
    g.play(3);
    expect(g.machines[0].run.sim.tick - was).toBeGreaterThan(80);
    g.machines.splice(1, 1);
    same(g.machines);
    g.machines[0].frozen = true;
    g.play(12);
    expect(g.machines[1].lock.ended).toBe('host-gone');
  }, 60000);

  it('shrugs off rubbish', () => {
    const g = game({ roads: [{ ms: 20, wobble: 5, loss: 0 }] }), rng = new Rng(8);
    for (let k = 0; k < 40; k++) {
      g.play(0.1);
      for (let i = 0; i < 50; i++) {
        const b = new Uint8Array(rng.int(40));
        for (let j = 0; j < b.length; j++) b[j] = rng.int(256);
        // Mostly well-headed rubbish, so that it gets past the first checks.
        if (b.length > 3 && i % 4) { b[0] = 3 + rng.int(5); b[1] = 3; if (b[0] === Kind.Snapshot) b[2] = 0; }
        // Frames from a real host are trusted for sticks, so rubbish frames would only be a host spoiling its own match.
        if (b[0] !== Kind.Frames && b[0] !== Kind.Snapshot) g.machines[1].lock.receive(0, b);
        // Likewise a guest may send any sticks it likes for its own ram, but not a false "I have it all".
        if (b[0] !== Kind.Inputs && b[0] !== Kind.Hash) g.machines[0].lock.receive(1, b);
        readInputs(b); readFrames(b); readSnap(b);
        g.machines[0].lock.receive(7, b);
      }
    }
    g.play(3);
    expect(g.machines[0].run.sim.tick).toBeGreaterThan(180);
    expect(same(g.machines)).toBeGreaterThan(4);
  }, 60000);
});

describe('packets', () => {
  it('carry sticks unharmed', () => {
    const sticks = [[-127, 127, true], [0, 0, false], [5, -9, true], [127, 1, false]].map(([x, y, bell]) => packInput({ x, y, bell } as RamInput));
    expect(unpackInput(sticks[0])).toEqual({ x: -127, y: 127, bell: true });
    expect(unpackInput(packInput({ x: NaN, y: 900, bell: false }))).toEqual({ x: 0, y: 127, bell: false });
    const i = { round: 9, need: 70000, stalls: 3, first: 69990, sticks: [...sticks, ...sticks, ...sticks] };
    expect(readInputs(writeInputs(i))).toEqual(i);
    const f = { round: 9, delay: 4, tick: 1, need: 2, first: 3, frames: [[sticks[0], undefined, sticks[2], sticks[3]], [undefined, sticks[1]]] };
    const r = readFrames(writeFrames(f))!;
    expect(r.frames[0][0]).toBe(sticks[0]); expect(r.frames[0][1]).toBeUndefined(); expect(r.frames[0][3]).toBe(sticks[3]); expect(r.frames[1][1]).toBe(sticks[1]);
    expect(readFrames(writeFrames(f).slice(0, -1))).toBeNull();
    expect(readInputs(writeInputs(i).slice(0, -1))).toBeNull();
  });
});
