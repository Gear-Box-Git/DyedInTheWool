/** Simple hands for tests: a path-finding ram, a plain stand-in rival, and one scripted way to win each drove level. */
import type { BotLevel } from '../src/contracts.ts';
import { createBot } from '../src/game/bots.ts';
import type { DroveLevel } from '../src/drove/levels.ts';
import { FlowField } from '../src/sim/flow.ts';
import { TICK_RATE } from '../src/sim/params.ts';
import { LOOSE, Sim, type RamInput } from '../src/sim/sim.ts';

export type XY = [number, number];
export const STAY: RamInput = { x: 0, y: 0, bell: false };

export class Hand {
  private field: FlowField | null = null;
  private key = '';
  readonly sim: Sim;
  readonly i: number;
  constructor(sim: Sim, i: number) { this.sim = sim; this.i = i; }
  get ram() { return this.sim.rams[this.i]; }
  get me() { return this.ram.colour; }

  /** Walk towards a point, round anything in the way. */
  go(to: XY, bell = false, pace = 1): RamInput {
    const { sim, ram } = this, t = sim.terrain;
    let dx = to[0] - ram.x, dy = to[1] - ram.y;
    const far = Math.hypot(dx, dy);
    if (!t.clear(ram.x, ram.y, to[0], to[1], 0.8)) {
      const key = `${Math.round(to[0] / 2)},${Math.round(to[1] / 2)},${t.version}`;
      if (key !== this.key) {
        this.key = key;
        this.field ??= new FlowField(t);
        this.field.solve(Float32Array.from(t.edge, (e) => 1 + e * 2), to);
      }
      if (this.field!.sample(ram.x, ram.y)) { dx = this.field!.ox; dy = this.field!.oy; }
    }
    const l = Math.hypot(dx, dy) || 1, m = Math.min(1, far / 1.5) * pace * 127;
    return { x: Math.round((dx / l) * m), y: Math.round((dy / l) * m), bell };
  }
  /** Middle of a flock and how wide it is. */
  flock(c: number): { x: number; y: number; r: number; n: number } {
    const s = this.sim;
    let x = 0, y = 0, n = 0;
    for (let k = 0; k < s.n; k++) if (s.colour[k] === c) { x += s.x[k]; y += s.y[k]; n++; }
    return n ? { x: x / n, y: y / n, r: Math.sqrt(n * 0.28), n } : { x: this.ram.x, y: this.ram.y, r: 0, n };
  }
  /** Share of my flock within d of my ram. */
  near(d: number): number {
    const s = this.sim;
    let a = 0, n = 0;
    for (let k = 0; k < s.n; k++) if (s.colour[k] === this.me) { n++; if (Math.hypot(s.x[k] - this.ram.x, s.y[k] - this.ram.y) < d) a++; }
    return n ? a / n : 1;
  }
  private patch: XY | null = null;
  /** The best patch of white sheep: many, and not far. Held on to until it is reached. */
  strays(where: (x: number, y: number) => boolean = () => true): XY | null {
    const s = this.sim;
    if (this.patch && s.tick % 30 && Math.hypot(this.patch[0] - this.ram.x, this.patch[1] - this.ram.y) > 2) return this.patch;
    const C = 6, w = Math.ceil(s.map.w / C), got = new Map<number, number>();
    for (let k = 0; k < s.n; k++) if (s.colour[k] === LOOSE && where(s.x[k], s.y[k])) {
      const c = Math.floor(s.y[k] / C) * w + Math.floor(s.x[k] / C);
      got.set(c, (got.get(c) ?? 0) + 1);
    }
    let best = 0;
    this.patch = null;
    for (const [c, n] of got) {
      const x = ((c % w) + 0.5) * C, y = (Math.floor(c / w) + 0.5) * C;
      if (s.terrain.at(x, y) < 0.8) continue;
      const v = n / (8 + Math.hypot(x - this.ram.x, y - this.ram.y));
      if (v > best) { best = v; this.patch = [x, y]; }
    }
    return this.patch;
  }
  private beyond: XY | null = null;
  private since = 0;
  /** Go through a rival flock and out the back, wait for the flock to come round, then turn into the middle. */
  wrap(c: number, out = 7, back = 7): RamInput {
    const { sim: s, ram } = this, f = this.flock(c);
    const age = (s.tick - this.since) / TICK_RATE;
    if (!this.beyond || age > out + back) {
      const mine = this.flock(this.me);
      const dx = f.x - mine.x, dy = f.y - mine.y, l = Math.hypot(dx, dy) || 1;
      this.beyond = this.open(f.x + (dx / l) * (f.r + 7), f.y + (dy / l) * (f.r + 7));
      this.since = s.tick;
    }
    if (age < out || Math.hypot(this.beyond[0] - ram.x, this.beyond[1] - ram.y) > 40) return this.go(this.beyond);
    return this.go([f.x, f.y]);
  }
  /** Wait at a post, and fall on whatever part of a rival flock has come through to this side. */
  guard(c: number, post: XY, side: (x: number, y: number) => boolean): RamInput {
    const s = this.sim;
    let x = 0, y = 0, n = 0;
    for (let k = 0; k < s.n; k++) if (s.colour[k] === c && side(s.x[k], s.y[k])) { x += s.x[k]; y += s.y[k]; n++; }
    return this.go(n > 6 ? this.open(x / n, y / n) : post);
  }
  private spot = 0;
  /** Keep to whichever quiet corner a rival is furthest from, and stay until it gets close. */
  flee(c: number): RamInput {
    const { w, h } = this.sim.map, f = this.flock(c);
    const spots: XY[] = [[12, 12], [w / 2, 9], [w - 12, 12], [w - 12, h - 12], [w / 2, h - 9], [12, h - 12]];
    const gap = (p: XY) => Math.min(Math.hypot(p[0] - f.x, p[1] - f.y), Math.hypot(p[0] - this.sim.rams[1].x, p[1] - this.sim.rams[1].y) + 4);
    if (this.spot < 0 || gap(spots[this.spot]) < f.r + 24) {
      let best = -1e9;
      const from = this.spot < 0 ? 0 : this.spot;
      // Along the hedge, never across the middle.
      for (const k of [from, (from + 1) % 6, (from + 5) % 6]) if (gap(spots[k]) > best) { best = gap(spots[k]); this.spot = k; }
    }
    return this.go(spots[this.spot], this.ram.cool <= 0 && Math.hypot(f.x - this.ram.x, f.y - this.ram.y) < f.r + 22);
  }
  private open(x: number, y: number): XY {
    const s = this.sim, f = this.flock(this.me);
    for (let k = 0; k <= 10; k++) {
      const px = Math.max(3, Math.min(s.map.w - 3, x + ((f.x - x) * k) / 10)), py = Math.max(3, Math.min(s.map.h - 3, y + ((f.y - y) * k) / 10));
      if (s.terrain.at(px, py) > 1) return [px, py];
    }
    return [this.ram.x, this.ram.y];
  }
}

/** A stand-in rival: picks up strays, then leans on the nearest flock. Sharper ones go round behind. */
export function standIn(sim: Sim, i: number, level: BotLevel): () => RamInput {
  const h = new Hand(sim, i), pace = [0.55, 0.8, 0.95, 1][level];
  return () => {
    if (sim.out[h.me]) return STAY;
    const mine = sim.counts[h.me], best = Math.max(...sim.colours.filter((c) => c !== h.me).map((c) => sim.counts[c]));
    const scale = (q: RamInput) => ({ ...q, x: Math.round(q.x * pace), y: Math.round(q.y * pace) });
    if (sim.loose > sim.n * 0.12 && (mine < best * 1.3 || sim.time < 40)) {
      const p = h.strays();
      if (p) return scale(h.go(p));
    }
    let to = -1, d = 1e9;
    for (const c of sim.colours) if (c !== h.me && sim.counts[c] > 0) {
      const f = h.flock(c), e = Math.hypot(f.x - h.ram.x, f.y - h.ram.y);
      if (e < d) { d = e; to = c; }
    }
    if (to < 0) return STAY;
    if (level >= 2) return scale(h.wrap(to));
    const f = h.flock(to);
    return scale(h.go([f.x, f.y]));
  };
}

export type Script = (h: Hand, t: number) => RamInput;
const foe = (h: Hand, k = 1) => h.sim.rams[k].colour;
/** Walk a list of points, moving on when the ram arrives and enough of the flock has caught up. */
const walk = (pts: XY[], share = 0, bells = false): Script => {
  let k = 0;
  return (h, t) => {
    const p = pts[k];
    if (k + 1 < pts.length && Math.hypot(p[0] - h.ram.x, p[1] - h.ram.y) < 2 && h.near(16) >= share) k++;
    return h.go(pts[k], bells && t >= 0 && h.ram.cool <= 0);
  };
};
const gather: Script = (h) => { const p = h.strays(); return p ? h.go(p) : STAY; };
const wrap: Script = (h) => h.wrap(foe(h));
const weakest = (h: Hand) => h.sim.colours.filter((c) => c !== h.me && h.sim.counts[c] > 0).sort((a, b) => h.sim.counts[a] - h.sim.counts[b])[0] ?? h.me;

const nearest = (h: Hand) => {
  const far = (c: number) => { const f = h.flock(c); return Math.hypot(f.x - h.ram.x, f.y - h.ram.y); };
  return h.sim.colours.filter((c) => c !== h.me && h.sim.counts[c] > 0).sort((a, b) => far(a) - far(b))[0] ?? h.me;
};

/** One honest way through each level, using the trick it teaches. */
export const SOLVE: Record<string, () => Script> = {
  'first-light': () => (h) => { const p = h.sim.counts[h.me] < 150 && h.strays(); return h.go(p || [58, 13]); },
  strays: () => gather,
  'long-way-round': () => walk([[85, 24]]),
  'in-the-way': () => walk([[81, 27]]),
  'straight-through': () => (h, t) => h.go(t < 9 ? [80, 29] : [56, 29]),
  'close-the-ring': () => wrap,
  'mind-the-gap': () => (h) => h.go([55, 32]),
  'catch-your-breath': () => (h) => h.flee(foe(h)),
  'dinner-bell': () => walk([[106, 10], [112, 20], [106, 30], [14, 31], [10, 41], [14, 50], [72, 50]], 0, true),
  'both-sides': () => { const round = walk([[84, 49], [101, 40], [101, 20], [80, 10]]); return (h, t) => (t < 17 ? round(h, t) : h.go([82, 29])); },
  'hold-the-ford': () => (h) => h.go([50, 29]),
  'market-morning': () => (h, t) => (t < 60 ? gather(h, t) : wrap(h, t)),
  'round-the-wood': () => { const round = walk([[58, 8], [96, 12]]); return (h, t) => (t < 14 ? round(h, t) : wrap(h, t)); },
  'before-the-water': () => (h, t) => h.go(t < 26 ? [60, 38] : [99, 25]),
  'cut-off': () => (h) => h.guard(foe(h), [30, 32], (x) => x < 44),
  'let-them-argue': () => (h, t) => (t < 60 ? gather(h, t) : h.wrap(weakest(h))),
  'small-beginnings': () => (h, t) => (t < 70 ? gather(h, t) : wrap(h, t)),
  'red-sky': () => wrap,
  'neap-tide': () => (h, t) => (t < 45 && h.sim.loose > 60 ? gather(h, t) : h.wrap(weakest(h))),
  'the-sea': () => (h, t) => (h.sim.counts[h.me] < 780 ? (t < 50 ? gather(h, t) : h.wrap(weakest(h))) : h.go([88, 40])),

  // The road home.
  'about-turn': () => (h) => { const p = h.sim.counts[h.me] < 345 && h.strays(); return h.go(p || [96, 13]); },
  'cockle-sands': () => gather,
  'stepping-stones': () => walk([[105, 43]]),
  'island-living': () => {
    const on = (x: number, y: number) => Math.hypot(x - 60, y - 32) < 19;
    return (h, t) => { const k = Math.floor(t / 6) % 2 ? 1 : 2; return h.guard(foe(h, h.sim.counts[foe(h, k)] > 0 ? k : 3 - k), [60, 32], on); };
  },
  'three-ditches': () => (h) => h.go([56, 41]),
  'duck-ponds': () => (h, t) => (t < 45 ? gather(h, t) : h.wrap(weakest(h))),
  'the-oxbow': () => (h, t) => (t < 9 ? h.go([90, 30]) : wrap(h, t)),
  'two-bridges': () => { const round = walk([[46, 12], [70, 12], [94, 26]]); return (h, t) => (t < 14 ? round(h, t) : wrap(h, t)); },
  'the-snail': () => (h) => h.go([62, 32], h.ram.cool <= 0),
  'four-yards': () => (h, t) => (t < 60 ? gather(h, t) : h.wrap(weakest(h))),
  'the-maze': () => wrap,
  'high-street': () => { const round = walk([[24, 10], [92, 10], [92, 31]]); return (h, t) => (t < 14 ? round(h, t) : wrap(h, t)); },
  crossroads: () => (h, t) => (t < 45 ? gather(h, t) : h.wrap(weakest(h))),
  'hagg-wood': () => (h, t) => (t < 60 ? gather(h, t) : h.wrap(weakest(h))),
  'both-ends': () => (h) => h.wrap(h.sim.counts[foe(h)] > 30 ? foe(h) : foe(h, 2)),
  'toll-gates': () => (h) => { const k = [1, 2, 3].find((i) => h.sim.counts[foe(h, i)] > 25); return k && h.sim.counts[h.me] < 495 ? h.wrap(foe(h, k), 4, 4) : h.go([105, 16]); },
  'three-to-one': () => (h) => h.wrap(nearest(h)),
  'last-of-the-light': () => (h, t) => (t < 40 ? gather(h, t) : h.wrap(weakest(h))),
  'the-top-gate': () => wrap,
  home: () => (h, t) => (h.sim.counts[h.me] < 740 ? (t < 50 ? gather(h, t) : h.wrap(weakest(h))) : h.go([95, 27])),
};

/** A person who has read nothing: walks to the marked ground, else to the nearest white sheep, else straight at a rival. */
export const naive = (l: DroveLevel): Script => {
  const g = l.goal;
  if (g.kind === 'fold') {
    // Goes there first. If too few came along, wanders off to find some more, then comes back.
    let there = false;
    return (h) => {
      const f = g.fold;
      if (Math.hypot(f.x - h.ram.x, f.y - h.ram.y) < 3) there = true;
      const p = there && h.sim.counts[h.me] < g.n * 1.04 ? h.strays() : null;
      return h.go(p ?? [f.x, f.y]);
    };
  }
  return (h) => {
    if (h.sim.loose > h.sim.n * 0.06) { const p = h.strays(); if (p) return h.go(p); }
    let to: XY | null = null, d = 1e9;
    for (const c of h.sim.colours) if (c !== h.me && h.sim.counts[c] > 0) {
      const f = h.flock(c), e = Math.hypot(f.x - h.ram.x, f.y - h.ram.y);
      if (e < d) { d = e; to = [f.x, f.y]; }
    }
    return to ? h.go(to) : STAY;
  };
};
/** Put a person between a plan and the stick: a quarter of a second late, a fresh decision every 0.17 s, up to 20 degrees wide. */
export function human(plan: Script, seed = 1): Script {
  const late: RamInput[] = [];
  let k = 0, now = STAY, off = 0, r = seed % 2147483647 || 1, bell = false;
  const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
  return (h, t) => {
    const q = plan(h, t);
    bell ||= q.bell;
    if (k % 20 === 0) off = (rnd() + rnd() - 1) * 0.35;
    if (k++ % 5 === 0) {
      const c = Math.cos(off), s = Math.sin(off);
      now = { x: Math.round(q.x * c - q.y * s), y: Math.round(q.x * s + q.y * c), bell };
      bell = false;
    } else now = { ...now, bell: false };
    late.push(now);
    return late.length > 8 ? late.shift()! : STAY;
  };
}
/** The computer rams the game really uses, in the shape `play` wants. */
export const realBot = (l: DroveLevel, seed: number, colour = 0): typeof standIn => {
  const c = l.config(seed, colour);
  return (sim, i) => { const b = createBot(c, i); return () => b.think(sim); };
};

/** Play a level through. `hands` steers the player; leave it out to stand still. */
export type Judge = typeof import('../src/drove/levels.ts').judgeDrove;
export function play(l: DroveLevel, judge: Judge, hands: Script | null, seed = 11, colour = 0, rival: typeof standIn = standIn) {
  const c = l.config(seed, colour);
  const sim = new Sim({ ...c, rams: c.seats.map((s) => ({ colour: s.colour, spawn: s.spawn })) });
  const me = new Hand(sim, 0);
  const bots = c.seats.map((s, i) => (s.driver.kind === 'bot' ? rival(sim, i, s.driver.level) : null));
  let v = judge(l, sim);
  while (v.state === 'playing') {
    sim.step(c.seats.map((_, i) => (i === 0 ? (hands ? hands(me, sim.time) : STAY) : (bots[i]?.() ?? STAY))));
    if (sim.tick % 6 === 0 || sim.phase === 'over') v = judge(l, sim);
  }
  return { ...v, sim };
}

/** An imperfect person against the computer rams the game uses. Lively levels get up to four goes. */
export function winnable(l: DroveLevel, judge: Judge): boolean {
  return [12, 7919, 13, 14, 15].some((seed) => play(l, judge, human(SOLVE[l.id](), seed), seed, 0, realBot(l, seed)).state === 'won');
}
