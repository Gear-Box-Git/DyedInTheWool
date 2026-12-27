import type { Bot, MatchConfig } from '../contracts.ts';
import { FlowField } from '../sim/flow.ts';
import { polyDist, type Terrain } from '../sim/terrain.ts';
import { tideWarning } from '../sim/mapdef.ts';
import { TICK_RATE } from '../sim/params.ts';
import { Rng } from '../sim/rng.ts';
import { BLOCK, COLOURS, LOOSE, type RamInput, type Sim } from '../sim/sim.ts';

/**
 * Computer rams. A bot sees the match the way a person does: it glances at the field a few times a second,
 * settles on one idea (gather here, get round behind that flock, back off and heal), and then steers.
 * Bots run inside the shared match online, so the maths rule of src/sim applies here too.
 */

export interface Skill {
  /** Ticks between glances. What is acted on is always the glance before, so this is also the reaction time. */
  every: number;
  /** How far the stick is pushed. */
  pace: number;
  /** How far off its aim can be, in world units. */
  slop: number;
  /** Chance that a fight is a walk-through rather than a head-on shove. */
  wrap: number;
  /** Share of its flock it wants behind the rival before it closes the ring. */
  hold: number;
  /** How good the odds must look before it picks a fight. */
  need: number;
  /** How readily it rings the bell to get to a fight first, and how far apart the flocks must still be. */
  bell: number;
  apart: number;
  /** Chance of ringing when it runs away. */
  bellFlee: number;
  /** Backs off when a fight goes badly. */
  retreats: boolean;
  /** Keeps out of the way of a flock when its own is less than this share of it. */
  wary: number;
  /** Notices gates, stragglers and the tide. */
  reads: boolean;
  /** Seconds of shoving with nothing to show for it before it tries something else. */
  patience: number;
  /** Waits behind gaps for a bigger rival to squeeze through. */
  traps: boolean;
  /** Picks fights by weakness, joins other people's fights, and plays the clock. */
  wily: boolean;
}
const NONE = { bell: 0, bellFlee: 0, apart: 24, hold: 0.28, need: 0.7, retreats: false, wary: 0, reads: false, patience: 14, traps: false, wily: false };
const SKILLS: Skill[] = [
  { ...NONE, every: 27, pace: 0.5, slop: 6, wrap: 0 },
  { ...NONE, every: 24, pace: 0.7, slop: 4, wrap: 0.45, need: 0.85, bell: 0.1, wary: 0.4 },
  { ...NONE, every: 17, pace: 0.8, slop: 2.8, wrap: 0.9, bell: 0.7, bellFlee: 0.4, need: 0.8, retreats: true, wary: 0.6, reads: true, patience: 8 },
  { every: 8, pace: 1, slop: 0.7, wrap: 1, bell: 1, bellFlee: 0.4, apart: 24, hold: 0.22, need: 0.8, retreats: true, wary: 0.6, reads: true, patience: 8, traps: true, wily: true },
];

type Mode = 'gather' | 'wander' | 'head' | 'round' | 'close' | 'snipe' | 'away' | 'trap';

const COMPASS = [[1, 0], [0.707, 0.707], [0, 1], [-0.707, 0.707], [-1, 0], [-0.707, -0.707], [0, -1], [0.707, -0.707]];

interface Flock {
  n: number;
  x: number;
  y: number;
  /** Mean distance from the middle. */
  r: number;
  dye: number;
  ramX: number;
  ramY: number;
}
interface Glance {
  flocks: Flock[];
  /** Only the sheep that follow this ram, which matters when two rams share a colour. */
  mine: Flock;
  /** Sheep per block: four colours, then loose. */
  blocks: Float32Array[];
}
const emptyFlock = (): Flock => ({ n: 0, x: 0, y: 0, r: 0, dye: 1, ramX: 0, ramY: 0 });

/** What a ram can tell from the map alone. Every bot in a match shares one survey. */
interface Lay {
  base: Float32Array;
  /** Cells with walls or water close on both sides. */
  choke: Uint8Array;
  /** Cells the tide will cover. */
  floods: Uint8Array | null;
}
const LAY = new WeakMap<Terrain, Lay>();
function survey(sim: Sim): Lay {
  const t = sim.terrain, w = t.gw, h = t.gh, g = w * h, q = 0.70710678;
  const base = new Float32Array(g), choke = new Uint8Array(g), floods = sim.map.tide ? new Uint8Array(g) : null;
  let from = 1;
  const reach = (x: number, y: number, dx: number, dy: number): number => {
    for (let k = from; k <= 6; k++) if (t.at(x + dx * k, y + dy * k, t.dry) < 0.2) return k;
    return 99;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = y * w + x, px = x + 0.5, py = y + 0.5, d = t.at(px, py, t.dry);
      // A ram is wider than a sheep, so keep its path well off the walls.
      base[k] = d < 0.9 ? 14 : d < 1.8 ? 1.8 : 1;
      if (d > 0.2 && d < 5) {
        // Nothing can be nearer than the nearest edge.
        from = Math.max(1, Math.floor(d - 0.2));
        if (reach(px, py, 1, 0) + reach(px, py, -1, 0) <= 9 || reach(px, py, 0, 1) + reach(px, py, 0, -1) <= 9
          || reach(px, py, q, q) + reach(px, py, -q, -q) <= 9 || reach(px, py, q, -q) + reach(px, py, -q, q) <= 9) choke[k] = 1;
      }
      if (floods) {
        let l = -1e9;
        for (const p of sim.map.land ?? []) l = Math.max(l, -polyDist(px, py, p));
        if (l < 0.4) floods[k] = 1;
      }
    }
  return { base, choke, floods };
}

/** `tweak` changes single numbers of the level's skill, to try things out (scripts/spar.ts). */
export function createBot(config: MatchConfig, seat: number, tweak?: Partial<Skill>): Bot {
  return new Ram(config, seat, tweak);
}

class Ram implements Bot {
  private readonly rng: Rng;
  private readonly seat: number;
  private readonly me: number;
  private readonly ally: number;
  private readonly skill: Skill;
  private readonly sleepy: boolean;

  private sim: Sim | null = null;
  private to!: FlowField;
  private from!: FlowField;
  private cost!: Float32Array;
  private base!: Float32Array;
  private choke!: Uint8Array;
  private floods!: Uint8Array | null;
  private bw = 0;
  private bh = 0;
  private seen!: Glance;
  private next!: Glance;

  private mode: Mode = 'wander';
  /** Tick the current idea started, and the tick by which it must be thought over again. */
  private since = 0;
  private until = 0;
  private foe = -1;
  /** Which way round: the direction from us to them when the walk-through began. */
  private ux = 1;
  private uy = 0;
  private gx = 0;
  private gy = 0;
  private solvedX = -99;
  private solvedY = -99;
  private solvedAt = -999;
  private solvedVersion = -1;
  private odd = true;
  private fromVersion = -1;
  private wantBell = false;
  private ox = 0;
  private oy = 0;
  private sx = 0;
  private sy = 0;
  /** Flock size a few seconds ago, to notice a fight going badly. */
  private readonly past: number[] = [];
  /** Flock size and tick when a fight last got anywhere, and the tick until which it has had enough of fighting. */
  private markN = 0;
  private markT = 0;
  private bored = 0;
  /** Our sheep on each of the eight sides of the rival. */
  private readonly held = new Float32Array(8);
  private stillX = 0;
  private stillY = 0;
  private stillT = 0;

  constructor(config: MatchConfig, seat: number, tweak?: Partial<Skill>) {
    const s = config.seats[seat];
    this.seat = seat;
    this.me = s.colour;
    this.ally = config.seats.findIndex((o, i) => i !== seat && o.colour === s.colour);
    const level = s.driver.kind === 'bot' ? s.driver.level : 1;
    this.skill = { ...(SKILLS[level] ?? SKILLS[1]), ...tweak };
    this.sleepy = level === 0;
    this.rng = new Rng((Math.imul(config.seed | 0, 0x9e3779b1) ^ Math.imul(seat + 1, 0x85ebca6b)) | 0);
  }

  // ------------------------------------------------------------------ looking

  ready(sim: Sim): void {
    if (this.sim !== sim) this.setUp(sim);
  }
  private setUp(sim: Sim): void {
    this.sim = sim;
    const t = sim.terrain, w = t.gw, h = t.gh, g = w * h;
    this.to = new FlowField(t);
    this.from = new FlowField(t);
    this.cost = new Float32Array(g);
    let l = LAY.get(t);
    if (!l) LAY.set(t, (l = survey(sim)));
    this.base = l.base; this.choke = l.choke; this.floods = l.floods;
    this.bw = Math.ceil(w / BLOCK);
    this.bh = Math.ceil(h / BLOCK);
    const make = (): Glance => ({
      flocks: Array.from({ length: COLOURS }, emptyFlock), mine: emptyFlock(),
      blocks: Array.from({ length: COLOURS + 1 }, () => new Float32Array(this.bw * this.bh)),
    });
    this.seen = make();
    this.next = make();
    const r = sim.rams[this.seat];
    this.gx = this.stillX = r.x;
    this.gy = this.stillY = r.y;
    this.glance(sim);
    this.glance(sim);
  }

  private glance(sim: Sim): void {
    const g = this.next;
    this.next = this.seen;
    this.seen = g;
    const n = this.next;
    for (const b of n.blocks) b.fill(0);
    for (const f of n.flocks) { f.n = f.x = f.y = f.r = f.dye = 0; }
    const m = n.mine;
    m.n = m.x = m.y = m.r = m.dye = 0;
    const fl = sim.flow[this.me]!;
    let slot = 0;
    for (let i = 0; i < this.seat; i++) if (sim.rams[i].colour === this.me) slot++;
    for (let i = 0; i < sim.n; i++) {
      const c = sim.colour[i], x = sim.x[i], y = sim.y[i];
      const bx = Math.max(0, Math.min(this.bw - 1, (x / BLOCK) | 0)), by = Math.max(0, Math.min(this.bh - 1, (y / BLOCK) | 0));
      n.blocks[c === LOOSE ? COLOURS : c][by * this.bw + bx]++;
      if (c === LOOSE) continue;
      const f = n.flocks[c];
      f.n++; f.x += x; f.y += y; f.dye += sim.dye[i];
      if (c === this.me && this.ally >= 0) {
        const k = Math.max(0, Math.min(fl.h - 1, y | 0)) * fl.w + Math.max(0, Math.min(fl.w - 1, x | 0));
        if (fl.owner[k] === slot) { m.n++; m.x += x; m.y += y; m.dye += sim.dye[i]; }
      }
    }
    for (const r of sim.rams) { const f = n.flocks[r.colour]; f.ramX = r.x; f.ramY = r.y; }
    const mean = (f: Flock): void => {
      if (f.n > 0) { f.x /= f.n; f.y /= f.n; f.dye /= f.n; f.r = Math.sqrt(f.n / 3.4) + 0.5; } else { f.x = f.ramX; f.y = f.ramY; }
    };
    for (const f of n.flocks) mean(f);
    if (this.ally >= 0) {
      m.ramX = sim.rams[this.seat].x; m.ramY = sim.rams[this.seat].y;
      mean(m);
    } else Object.assign(m, n.flocks[this.me]);
  }

  /** Sheep of a colour (or loose, index 4) in the 3 by 3 blocks round a point. */
  private near(c: number, x: number, y: number, reach = 1): number {
    const bx = (x / BLOCK) | 0, by = (y / BLOCK) | 0, b = this.seen.blocks[c];
    let s = 0;
    for (let j = Math.max(0, by - reach); j <= Math.min(this.bh - 1, by + reach); j++)
      for (let i = Math.max(0, bx - reach); i <= Math.min(this.bw - 1, bx + reach); i++) s += b[j * this.bw + i];
    return s;
  }

  // ----------------------------------------------------------------- deciding

  private start(mode: Mode, seconds: number, sim: Sim): void {
    this.mode = mode;
    this.since = sim.tick;
    this.until = sim.tick + Math.floor(seconds * TICK_RATE);
    const s = this.skill.slop;
    this.ox = this.rng.range(-s, s);
    this.oy = this.rng.range(-s, s);
  }

  private plan(sim: Sim): void {
    this.glance(sim);
    const ram = sim.rams[this.seat], g = this.seen, me = g.mine;
    this.past.push(sim.counts[this.me]);
    const back = Math.floor((3 * TICK_RATE) / this.skill.every);
    if (this.past.length > back + 1) this.past.shift();

    // Paths change slowly, so the map of how far everything is gets redrawn only every other glance.
    if (this.odd || this.fromVersion !== sim.terrain.version) {
      this.weigh(sim);
      this.from.solve(this.cost, [ram.x, ram.y]);
      this.fromVersion = sim.terrain.version;
    }
    this.odd = !this.odd;

    // Been standing still a long way from the goal: whatever the idea was, it is not working.
    const mx = ram.x - this.stillX, my = ram.y - this.stillY;
    if (mx * mx + my * my > 1.5) { this.stillX = ram.x; this.stillY = ram.y; this.stillT = sim.tick; }
    const farX = ram.x - this.gx, farY = ram.y - this.gy;
    if (farX * farX + farY * farY < 9) this.stillT = sim.tick;
    if (sim.tick - this.stillT > 1.5 * TICK_RATE) {
      this.stillT = sim.tick;
      this.until = 0;
      this.start('wander', 1.5, sim);
      this.roam(sim, 12);
      return;
    }

    if (this.sleepy) this.dawdle(sim);
    else this.consider(sim, me);
  }

  /** Level 0: ambles from one clump of loose sheep to another, with long looks at the view in between. */
  private dawdle(sim: Sim): void {
    if (sim.tick < this.until) return;
    if (this.mode === 'gather' || this.rng.next() < 0.25) {
      this.start('wander', this.rng.range(1.5, 3.5), sim);
      const r = sim.rams[this.seat];
      if (this.rng.next() < 0.5) { this.gx = r.x; this.gy = r.y; } else this.roam(sim, 14);
      return;
    }
    this.start('gather', this.rng.range(3, 6), sim);
    // With the hill picked clean it strolls over to see what the others are doing.
    if (!this.graze(sim)) this.roam(sim, 30);
  }

  private consider(sim: Sim, me: Flock): void {
    const { skill } = this, g = this.seen, left = sim.timeLeft;
    const losing = this.past.length > 4 && this.past[0] > 40 && sim.counts[this.me] < this.past[0] * 0.86;

    // Much the smaller, with a big flock bearing down: be somewhere else.
    const small = this.outweighed(sim, me), fighting = this.mode === 'round' || this.mode === 'close' || this.mode === 'head';
    // A stand-off with nothing in it: go and get some loose sheep, or have another go from the open side.
    const n = sim.counts[this.me];
    if (!fighting || n > this.markN * 1.05 || n < this.markN * 0.95 || this.threat(me) < 40) { this.markN = n; this.markT = sim.tick; }
    if (sim.tick - this.markT > skill.patience * TICK_RATE) {
      this.markT = sim.tick;
      if (this.graze(sim)) { this.start('gather', 7, sim); this.bored = sim.tick + 7 * TICK_RATE; this.graze(sim); return; }
      this.faceOpenSide(sim, g.flocks[this.foe]);
      this.start('round', 7, sim);
      this.chase(sim, me, 0);
      return;
    }
    if (small && left > 40 && this.mode !== 'away' && this.threat(me) > me.n * 0.5) { this.flee(sim, 3); return; }

    // An idea in progress is followed through, unless it has plainly run its course.
    if (sim.tick < this.until) {
      const age = (sim.tick - this.since) / TICK_RATE;
      if (this.mode === 'round' || this.mode === 'close' || this.mode === 'head' || this.mode === 'snipe') {
        const f = g.flocks[this.foe];
        if (sim.out[this.foe] || f.n < 6) this.until = 0;
        else if (skill.retreats && losing && age > 2 && f.n > me.n * 0.7 && this.anyLoose(sim) !== 0 && left > 14) { this.flee(sim, 4.5); return; }
        else { this.chase(sim, me, age); return; }
      } else if (this.mode === 'gather') {
        const p = (skill.wily || skill.reads) && sim.tick > this.bored ? this.pickFight(sim, me) : -1;
        if (p < 0 && this.graze(sim)) return;
        this.until = 0;
      } else if (this.mode === 'away') {
        if (small && age > 0.8 && this.threat(me) > me.n * 0.5) { this.flee(sim, 3); return; }
        if (me.dye > 0.93 && age > 2) this.until = 0;
        else return;
      } else if (this.mode === 'trap') {
        if (this.setTrap(sim, me)) return;
        this.until = 0;
      } else return;
    }

    if (skill.reads && me.n > 30 && me.dye < 0.6 && this.threat(me) > me.n * 0.6 && left > 14) { this.flee(sim, 4); return; }
    if (skill.wily && left < 28 && this.leading(sim) && this.threat(me) < me.n * 1.5) {
      // Ahead with the sun nearly down: there is no need to be brave.
      this.flee(sim, 3);
      return;
    }
    if (skill.traps && this.setTrap(sim, me)) { this.start('trap', 6, sim); this.setTrap(sim, me); return; }
    const foe = this.pickFight(sim, me);
    if (foe >= 0) { this.engage(sim, me, foe); return; }
    if (this.graze(sim)) { this.start('gather', 5, sim); this.graze(sim); return; }
    if (skill.reads && this.snipe(sim, me)) { this.start('snipe', 5, sim); this.snipe(sim, me); return; }
    // Too small to win a fair fight, but there is time. Keep away and wait for them to string out.
    if (small && left > 40) { this.flee(sim, 2.5); return; }
    // Nothing loose is left and nobody is weak. Fight anyway: standing about has never won a match.
    const any = this.nearestFoe(sim, me);
    if (any >= 0) this.engage(sim, me, any);
    else { this.start('wander', 2, sim); this.roam(sim, 20); }
  }

  /** True when the nearest rival flock is far bigger than ours. */
  private outweighed(sim: Sim, me: Flock): boolean {
    const c = this.skill.wary > 0 ? this.nearestFoe(sim, me) : -1;
    return c >= 0 && this.seen.flocks[this.me].n < this.skill.wary * this.seen.flocks[c].n;
  }
  private leading(sim: Sim): boolean {
    for (const c of sim.colours) if (c !== this.me && sim.counts[c] * 1.04 >= sim.counts[this.me]) return false;
    return true;
  }
  private anyLoose(sim: Sim): number {
    return sim.loose + sim.counts[this.me];
  }
  /** Rival sheep close to the middle of our own flock. */
  private threat(me: Flock): number {
    let s = 0;
    for (let c = 0; c < COLOURS; c++) if (c !== this.me) s += this.near(c, me.x, me.y, 4);
    return s;
  }
  private reach(x: number, y: number): number {
    return this.from.distAt(x, y);
  }

  private nearestFoe(sim: Sim, me: Flock): number {
    let best = -1, bd = 1e9;
    for (const c of sim.colours) {
      if (c === this.me || sim.out[c]) continue;
      const f = this.seen.flocks[c];
      if (f.n < 1) continue;
      let d = this.reach(f.x, f.y);
      if (d > 1e8) d = 500;
      if (this.skill.wily) d *= (f.n + 40) / (me.n + 40);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  /** The rival most worth fighting now, or -1 to leave them all alone. */
  private pickFight(sim: Sim, me: Flock): number {
    const { skill } = this, left = sim.timeLeft;
    if (me.n < 25) return -1;
    const team = this.seen.flocks[this.me].n;
    // Early on loose sheep are cheaper than rival ones.
    const richness = sim.loose / Math.max(1, sim.n);
    let best = -1, bs = 0;
    for (const c of sim.colours) {
      if (c === this.me || sim.out[c]) continue;
      const f = this.seen.flocks[c];
      if (f.n < 6) continue;
      const d = this.reach(f.x, f.y);
      if (d > 1e8) continue;
      const mine = this.ally >= 0 ? team * 0.8 : me.n;
      const odds = (mine * (0.4 + 0.6 * me.dye)) / (f.n * (0.4 + 0.6 * f.dye) + 1);
      let need = skill.need;
      if (richness > 0.3) need += 0.45;
      if (d < 26) need -= 0.12;
      if (left < 60) need -= 0.25;
      let s = odds * (60 / (d + 30));
      if (skill.wily) {
        // A flock busy with somebody else has its back turned.
        let busy = 0;
        for (const o of sim.colours) if (o !== c && o !== this.me) busy += this.near(o, f.x, f.y, 3);
        if (busy > f.n * 0.3) { need -= 0.3; s *= 1.6; }
        // With the light going, take from whoever is winning.
        if (left < 60 && sim.counts[c] > sim.counts[this.me]) { need -= 0.4; s *= 1.3; }
      }
      if (this.mode !== 'gather' && this.foe === c) s *= 1.3;
      if (odds > need && s > bs) { bs = s; best = c; }
    }
    return best;
  }

  private engage(sim: Sim, me: Flock, foe: number): void {
    const f = this.seen.flocks[foe];
    this.foe = foe;
    const dx = f.x - me.x, dy = f.y - me.y, l = Math.sqrt(dx * dx + dy * dy);
    if (l > 5) { this.ux = dx / l; this.uy = dy / l; } else this.faceOpenSide(sim, f);
    // Two rams of one colour: one leans on the front while the other goes round the back.
    if (this.ally >= 0 && this.skill.reads && this.seat < this.ally) this.start('head', 7, sim);
    else if (this.rng.next() < this.skill.wrap) this.start('round', 5 + l / 6 + f.r / 3, sim);
    else this.start('head', this.rng.range(4, 7), sim);
    this.chase(sim, me, 0);
  }

  /** Keep the goal of a fight up to date as the rival moves. */
  private chase(sim: Sim, me: Flock, age: number): void {
    const f = this.seen.flocks[this.foe];
    if (this.mode === 'snipe') { if (!this.snipe(sim, me)) this.until = 0; return; }
    if (this.mode === 'round') {
      const out = f.r + 5;
      let behind = 0;
      const b = this.seen.blocks[this.me];
      for (let j = 0; j < this.bh; j++)
        for (let i = 0; i < this.bw; i++) {
          const k = j * this.bw + i;
          if (b[k] && ((i + 0.5) * BLOCK - f.x) * this.ux + ((j + 0.5) * BLOCK - f.y) * this.uy > f.r * 0.3) behind += b[k];
        }
      if (age > 1.5 && behind > this.seen.flocks[this.me].n * this.skill.hold) {
        this.start('close', 7, sim);
      } else {
        this.aim(sim, f.x + this.ux * out, f.y + this.uy * out);
        this.ringBell(sim, me, f);
        return;
      }
    }
    if (this.mode === 'close') { this.aim(sim, f.x, f.y); return; }
    this.aim(sim, f.x, f.y);
    if (this.reach(f.x, f.y) > 16 && this.rng.next() < this.skill.bell * 0.15) this.wantBell = true;
  }

  /** Ring to get there first: worth it while most of the flock is still on its way and not yet shoving. */
  private ringBell(sim: Sim, me: Flock, f: Flock): void {
    if (this.mode !== 'round' || sim.rams[this.seat].cool > 0) return;
    const ax = f.x - me.x, ay = f.y - me.y, apart = Math.sqrt(ax * ax + ay * ay) - f.r - me.r;
    if (this.reach(this.gx, this.gy) > 14 && apart > this.skill.apart && this.rng.next() < this.skill.bell * 0.4) this.wantBell = true;
  }

  /**
   * Face the side of the rival flock with fewest of our own sheep on it, out of eight. Walls and water count as
   * ours: they hold sheep in just as well.
   */
  private faceOpenSide(sim: Sim, f: Flock): void {
    const b = this.seen.blocks[this.me], held = this.held;
    for (let k = 0; k < 8; k++) held[k] = this.rng.next();
    for (let j = 0; j < this.bh; j++)
      for (let i = 0; i < this.bw; i++) {
        const n = b[j * this.bw + i];
        if (!n) continue;
        const x = (i + 0.5) * BLOCK - f.x, y = (j + 0.5) * BLOCK - f.y;
        for (let k = 0; k < 8; k++) if (x * COMPASS[k][0] + y * COMPASS[k][1] > f.r * 0.4) held[k] += n;
      }
    let best = -1;
    for (let k = 0; k < 8; k++) {
      const x = f.x + COMPASS[k][0] * (f.r + 5), y = f.y + COMPASS[k][1] * (f.r + 5);
      if (x < 2 || y < 2 || x > sim.map.w - 2 || y > sim.map.h - 2 || this.reachNear(x, y) > 1e8) continue;
      if (best < 0 || held[k] < held[best]) best = k;
    }
    if (best >= 0) { this.ux = COMPASS[best][0]; this.uy = COMPASS[best][1]; }
  }

  /** Head for the best clump of loose sheep. False if there is nothing worth walking to. */
  private graze(sim: Sim): boolean {
    const b = this.seen.blocks[COLOURS], { bw, bh } = this;
    const warn = this.warning(sim), me = this.seen.mine;
    let bs = 0, bi = -1;
    for (let j = 0; j < bh; j++)
      for (let i = 0; i < bw; i++) {
        const k = j * bw + i;
        if (!b[k]) continue;
        let n = b[k];
        if (i > 0) n += b[k - 1] * 0.6;
        if (i < bw - 1) n += b[k + 1] * 0.6;
        if (j > 0) n += b[k - bw] * 0.6;
        if (j < bh - 1) n += b[k + bw] * 0.6;
        const x = (i + 0.5) * BLOCK, y = (j + 0.5) * BLOCK, d = this.reachNear(x, y);
        if (d > 1e8) continue;
        if (this.skill.reads && warn < 8 && this.wet(x, y)) continue;
        let s = n / (d + (this.sleepy ? 25 : 9));
        for (const c of sim.colours) {
          if (c === this.me) continue;
          const f = this.seen.flocks[c];
          if (f.n < 1) continue;
          const ex = f.ramX - x, ey = f.ramY - y, e = Math.sqrt(ex * ex + ey * ey);
          // Somebody else is about to have those.
          if (e < d * 0.8) s *= 0.6;
          if (this.skill.reads && f.n > me.n * 1.2 && this.near(c, x, y, 2) > me.n * 0.3) s *= 0.15;
        }
        if (this.ally >= 0) {
          const a = sim.rams[this.ally], ex = a.x - x, ey = a.y - y;
          if (ex * ex + ey * ey < d * d) s *= 0.4;
        }
        const hx = x - this.gx, hy = y - this.gy;
        if (this.mode === 'gather' && hx * hx + hy * hy < 36) s *= 1.45;
        if (this.sleepy) s *= this.rng.range(0.3, 1);
        if (s > bs) { bs = s; bi = k; }
      }
    // Once the pickings are slim, sharper rams would rather fight.
    if (bi < 0 || bs < (this.sleepy ? 0.02 : 0.12)) return false;
    const x = ((bi % bw) + 0.5) * BLOCK, y = (Math.floor(bi / bw) + 0.5) * BLOCK;
    this.aim(sim, x, y);
    return true;
  }

  /** Path distance to a block, allowing for its middle being inside a wall. */
  private reachNear(x: number, y: number): number {
    const d = this.reach(x, y);
    if (d < 1e8) return d;
    return Math.min(this.reach(x - 1.5, y - 1.5), this.reach(x + 1.5, y - 1.5), this.reach(x - 1.5, y + 1.5), this.reach(x + 1.5, y + 1.5));
  }

  /** Bite off a piece of a rival flock that has strayed from the rest, or been cut off by the tide. */
  private snipe(sim: Sim, me: Flock): boolean {
    let bs = 0, bx = 0, by = 0;
    for (const c of sim.colours) {
      if (c === this.me || sim.out[c]) continue;
      for (let j = 1; j < this.bh; j += 2)
        for (let i = 1; i < this.bw; i += 2) {
          const x = (i + 0.5) * BLOCK, y = (j + 0.5) * BLOCK, n = this.near(c, x, y);
          if (n < 10) continue;
          const wide = this.near(c, x, y, 3);
          if (wide > me.n * 0.75) continue;
          const d = this.reach(x, y);
          if (d > 1e8) continue;
          const s = n / (d + 14) * (c === this.foe && this.mode === 'snipe' ? 1.4 : 1);
          if (s > bs) { bs = s; bx = x; by = y; this.foe = c; }
        }
    }
    if (bs < 0.4) return false;
    this.aim(sim, bx, by);
    return true;
  }

  /** Go somewhere quiet, with loose sheep if possible, and let the dye come back. */
  private flee(sim: Sim, seconds: number): void {
    const wasFight = this.mode !== 'away';
    this.start('away', seconds, sim);
    const me = this.seen.mine, r = sim.rams[this.seat], warn = this.warning(sim);
    let bs = -1e9, bx = r.x, by = r.y;
    for (let j = 1; j < this.bh; j += 2)
      for (let i = 1; i < this.bw; i += 2) {
        const x = (i + 0.5) * BLOCK, y = (j + 0.5) * BLOCK, d = this.reach(x, y);
        if (d > 1e8 || (warn < 10 && this.wet(x, y))) continue;
        let safe = 60;
        for (const c of sim.colours) {
          if (c === this.me || sim.out[c] || this.seen.flocks[c].n < 20) continue;
          const f = this.seen.flocks[c], fx = f.x - x, fy = f.y - y;
          safe = Math.min(safe, Math.sqrt(fx * fx + fy * fy) - f.r);
          // Do not run through them to get there.
          const ax = f.x - me.x, ay = f.y - me.y, bxx = x - me.x, byy = y - me.y;
          const al = Math.sqrt(ax * ax + ay * ay) + 0.1, bl = Math.sqrt(bxx * bxx + byy * byy) + 0.1;
          if ((ax * bxx + ay * byy) / (al * bl) > 0.5 && bl > al * 0.6) safe -= 25;
        }
        // Corners are where flocks go to be surrounded.
        const edge = Math.min(x, y, sim.map.w - x, sim.map.h - y);
        const s = Math.min(safe, 45) + Math.min(this.near(COLOURS, x, y), 40) * 0.35 - d * 0.35 + Math.min(edge, 12) * 0.8;
        if (s > bs) { bs = s; bx = x; by = y; }
      }
    this.aim(sim, bx, by);
    if (wasFight && this.threat(me) > 20 && this.rng.next() < this.skill.bellFlee) this.wantBell = true;
  }

  /**
   * A bigger rival on the far side of a gap has to come through it a few at a time. Stand back from the gap
   * on our side and let them. True while it is worth waiting.
   */
  private setTrap(sim: Sim, me: Flock): boolean {
    if (me.n < 80 || sim.timeLeft < 45 && !this.leading(sim)) return false;
    const w = this.from.w;
    for (const c of sim.colours) {
      if (c === this.me || sim.out[c]) continue;
      const f = this.seen.flocks[c];
      if (f.n < me.n * 0.85 || f.n < 80) continue;
      const d = this.reach(f.x, f.y);
      if (d > 48 || d < f.r) continue;
      // Is their ram coming this way? Otherwise there is nothing to wait for.
      const tx = me.x - f.x, ty = me.y - f.y, rx = f.ramX - f.x, ry = f.ramY - f.y;
      if (tx * rx + ty * ry < 0) continue;
      // Walk the path from them back to us and look for a gap on it.
      let x = f.x, y = f.y, gx = -1, gy = -1;
      for (let k = 0; k < 60; k++) {
        if (!this.from.sample(x, y)) break;
        x += this.from.ox; y += this.from.oy;
        const ex = x - me.x, ey = y - me.y;
        if (ex * ex + ey * ey < 9) break;
        if (this.choke[Math.max(0, Math.min(this.from.h - 1, y | 0)) * w + Math.max(0, Math.min(w - 1, x | 0))]) { gx = x; gy = y; }
      }
      if (gx < 0) continue;
      const ex = me.x - gx, ey = me.y - gy, l = Math.sqrt(ex * ex + ey * ey);
      if (l < 3) continue;
      const off = Math.min(9, me.r * 0.7 + 2);
      this.foe = c;
      this.aim(sim, gx + (ex / l) * off, gy + (ey / l) * off);
      return true;
    }
    return false;
  }

  private roam(sim: Sim, far: number): void {
    const r = sim.rams[this.seat];
    for (let k = 0; k < 12; k++) {
      const x = r.x + this.rng.range(-far, far), y = r.y + this.rng.range(-far, far);
      if (x < 3 || y < 3 || x > sim.map.w - 3 || y > sim.map.h - 3) continue;
      const d = this.reach(x, y);
      if (d > far * 2.2 || sim.terrain.at(x, y) < 1) continue;
      this.gx = x; this.gy = y;
      return;
    }
    this.gx = r.x; this.gy = r.y;
  }

  // ----------------------------------------------------------------- steering

  private warning(sim: Sim): number {
    return sim.map.tide ? tideWarning(sim.map.tide, sim.time) : 999;
  }
  private wet(x: number, y: number): boolean {
    if (!this.floods) return false;
    const w = this.from.w;
    return this.floods[Math.max(0, Math.min(this.from.h - 1, y | 0)) * w + Math.max(0, Math.min(w - 1, x | 0))] === 1;
  }

  /** What each cell costs this ram to cross. Sharper rams keep off paths about to flood and gaps with a rival behind them. */
  private weigh(sim: Sim): void {
    const { cost, base, choke, floods } = this;
    cost.set(base);
    if (!this.skill.reads) return;
    if (floods && this.warning(sim) < 7) for (let k = 0; k < cost.length; k++) if (floods[k]) cost[k] += 12;
    const mine = sim.depth[this.me], w = this.from.w;
    for (const c of sim.colours) {
      if (c === this.me) continue;
      const d = sim.depth[c];
      for (let k = 0; k < cost.length; k++)
        if (choke[k]) {
          const b = ((((k / w) | 0) / BLOCK) | 0) * this.bw + (((k % w) / BLOCK) | 0);
          if (d[b] > 3 + mine[b]) cost[k] += 6;
        }
    }
  }

  private aim(sim: Sim, x: number, y: number): void {
    x += this.ox; y += this.oy;
    x = Math.max(2, Math.min(sim.map.w - 2, x));
    y = Math.max(2, Math.min(sim.map.h - 2, y));
    // Slide a goal that lands in a wall or in the sea to the nearest ground this ram can walk to.
    if (sim.terrain.at(x, y) < 1 || this.reach(x, y) > 1e8) {
      let bd = 1e9, bx = this.gx, by = this.gy;
      const { w, h } = this.from;
      for (let j = Math.max(1, (y | 0) - 12); j < Math.min(h - 1, (y | 0) + 13); j++)
        for (let i = Math.max(1, (x | 0) - 12); i < Math.min(w - 1, (x | 0) + 13); i++) {
          const ex = i + 0.5 - x, ey = j + 0.5 - y, d = ex * ex + ey * ey;
          if (d < bd && this.from.dist[j * w + i] < 1e8 && sim.terrain.at(i + 0.5, j + 0.5) >= 1) { bd = d; bx = i + 0.5; by = j + 0.5; }
        }
      x = bx; y = by;
      if (bd > 1e8) { const r = sim.rams[this.seat]; if (this.reach(x, y) > 1e8) { x = r.x; y = r.y; } }
    }
    this.gx = x; this.gy = y;
  }

  think(sim: Sim): RamInput {
    this.ready(sim);
    const r = sim.rams[this.seat];
    if (sim.out[this.me] || sim.phase === 'over') return { x: 0, y: 0, bell: false };
    if ((sim.tick + this.seat * 3) % this.skill.every === 0) {
      this.plan(sim);
      const ex = this.gx - this.solvedX, ey = this.gy - this.solvedY;
      const fx = this.gx - r.x, fy = this.gy - r.y, d2 = fx * fx + fy * fy;
      if (ex * ex + ey * ey > (d2 > 400 ? 9 : 2) || this.solvedVersion !== sim.terrain.version || sim.tick - this.solvedAt > 75) {
        this.to.solve(this.cost, [this.gx, this.gy]);
        this.solvedX = this.gx; this.solvedY = this.gy;
        this.solvedVersion = sim.terrain.version;
        this.solvedAt = sim.tick;
      }
    }
    let dx = this.gx - r.x, dy = this.gy - r.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    let push = this.skill.pace;
    if (d < 0.6) { dx = dy = 0; push = 0; }
    else if (d < 5 && sim.terrain.clear(r.x, r.y, this.gx, this.gy, 0.8)) {
      dx /= d; dy /= d;
      if (d < 2) push *= d / 2;
    } else if (this.to.sample(r.x, r.y)) { dx = this.to.ox; dy = this.to.oy; }
    else { dx /= d; dy /= d; }
    // Running away is no use if the flock is left behind.
    if (this.mode === 'away' && !this.sleepy) {
      const m = this.seen.mine, ex = m.x - r.x, ey = m.y - r.y;
      if (ex * ex + ey * ey > (m.r + 6) * (m.r + 6)) push *= 0.75;
    }
    // A thumb does not jump from one side of the stick to the other.
    this.sx += (dx * push - this.sx) * 0.35;
    this.sy += (dy * push - this.sy) * 0.35;
    const bell = this.wantBell && r.cool <= 0;
    this.wantBell = false;
    return { x: Math.round(this.sx * 127), y: Math.round(this.sy * 127), bell };
  }
}
