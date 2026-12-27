/**
 * Online play sends nothing but stick positions. Every machine runs the whole match itself, and a tick is
 * played only once everybody's stick for it is known.
 *
 * To hide the travelling time, a stick read at tick t is used at tick t + delay, on every machine alike.
 * All guests talk to the host only; the host passes sticks on and is the one who decides about delay,
 * about players who vanish, and about which copy of the match is right if two ever differ.
 */
import type { Bot, MatchConfig, RamInput, Sim } from '../contracts.ts';
import { STILL, type InputSource } from '../game/runner.ts';
import { DT, TICK_RATE } from '../sim/params.ts';
import {
  CHUNK, Kind, MAX_BATCH, deflate, inflate, packInput, readFrames, readHash, readInputs, readSnap, unpackInput,
  writeFrames, writeHash, writeInputs, writeRestored, writeSnap,
} from './wire.ts';

export const MIN_DELAY = 3;
export const MAX_DELAY = 9;
const TICK_MS = 1000 * DT;
/** Ticks of sticks remembered. Far more than can ever be in the air. */
const RING = 1024;
/** Sticks further ahead than this are nonsense. */
const AHEAD = 64;
const HASH_EVERY = 2 * TICK_RATE;
/** Wait this long for a player before a computer ram takes over, and this long for a silent host. */
export const DROP_MS = 8000;
export const HOST_GONE_MS = 10000;
/** Building the field for the first time can take a phone a good while. */
const FIRST_MS = 20000;
const RESYNC_MS = 25000;
const MAX_RESYNCS = 40;

/** A line to one other machine. `reliable` arrives always and in order; the rest may be lost. */
export interface Wire {
  send(bytes: Uint8Array, reliable: boolean): void;
  /** Round trip in milliseconds, and how much it wobbles. */
  readonly rtt: number;
  readonly jitter: number;
}
export type MakeBot = (config: MatchConfig, seat: number) => Bot | null;

export interface LockstepOptions {
  /** Must be the same on every machine, apart from which seat is 'human'. */
  config: MatchConfig;
  /** The seat steered on this machine. */
  seat: number;
  /** Host: a wire to every guest, by seat. Guest: one wire to the host, under the host's seat. */
  wires: Map<number, Wire>;
  host: boolean;
  /** Tells this match from the one before it. 0 to 255. */
  round: number;
  /** The local stick, right now. */
  read: () => RamInput;
  makeBot: MakeBot;
  /** Milliseconds, from any starting point. */
  now?: () => number;
}

/** A place on the road ahead of the local ram. `rang`: the bell went in the step that led here. */
export interface Spot { x: number; y: number; hx: number; hy: number; rang: boolean }

export type EndReason = 'host-gone' | 'dropped' | 'disagree';

interface Guest {
  wire: Wire;
  /** First tick for which this guest still lacks sticks. */
  need: number;
  /** When the match began to wait for this guest, or -1, and at which tick. */
  stuck: number;
  stuckTick: number;
  stalls: number;
  heard: number;
  hashes: Map<number, number>;
  /** Has not yet said that the snapshot is in place. */
  restoring: boolean;
}

export class Lockstep implements InputSource {
  readonly seat: number;
  readonly host: boolean;
  /** Ticks between moving the stick and the ram answering. */
  delay = MIN_DELAY;
  /** Seats that people have left, and the tick from which a computer ram stands in. */
  readonly gone: number[];
  /** Set once the match cannot go on here. */
  ended: EndReason | null = null;
  /** How often the copies were found to differ and were put right. */
  resyncs = 0;
  /** Ticks that had to wait for the network by more than a frame or so. */
  stalls = 0;
  /** True while a snapshot is being passed round. */
  resyncing = false;
  /** The most recent fingerprint: [tick, hash]. */
  lastHash: [number, number] = [0, 0];

  /** Host only: a player has vanished for DROP_MS, and has just been replaced. */
  onDrop: (seat: number) => void = () => {};
  onEnd: (why: EndReason) => void = () => {};

  private readonly o: LockstepOptions;
  private readonly now: () => number;
  private readonly people: boolean[];
  private readonly sticks: Int32Array[];
  /** Per seat: the first tick for which there is no stick yet. */
  private readonly have: number[];
  private readonly guests = new Map<number, Guest>();
  private readonly up: Wire | undefined;
  private readonly botConfig: MatchConfig;
  private bots: (Bot | null | undefined)[] = [];
  private sim!: Sim;
  private epoch = 0;
  private bell = false;
  /**
   * How many ticks this machine tends to be busy at a stretch. A slow one files its sticks that much further ahead, so
   * that only its own player feels it and the others need not wait.
   */
  lag = 0;
  /** Sticks are read as still while the tab is hidden. */
  asleep = false;

  private waitTick = -1;
  private waitFrom = 0;
  private lastSend = -1e9;
  private lastPump = -1;
  private running = false;
  // Host.
  private readonly mine = new Map<number, number>();
  private wantResync = false;
  private resyncAt = -1e9;
  private lastTune = 0;
  private calmDelaySince = 0;
  private boost = 0;
  private boostAt = 0;
  private hurt = 0;
  // Guest.
  private hostNeed = 0;
  private hostTick = 0;
  private hostTickAt = 0;
  private hostHeard = 0;
  private snap: { epoch: number; parts: Uint8Array[]; total: number; got: number } | null = null;
  private unpacking = false;
  private pending: { epoch: number; bytes: Uint8Array } | null = null;

  constructor(o: LockstepOptions) {
    this.o = o;
    this.seat = o.seat;
    this.host = o.host;
    this.now = o.now ?? (() => performance.now());
    const seats = o.config.seats;
    this.people = seats.map((s) => s.driver.kind === 'human' || s.driver.kind === 'remote');
    this.sticks = seats.map(() => new Int32Array(RING));
    this.have = seats.map(() => 0);
    this.gone = seats.map(() => Infinity);
    // Bots must behave alike everywhere, so they never get to see which seat is local.
    this.botConfig = {
      ...o.config,
      seats: seats.map((s, i) => ({ ...s, driver: this.people[i] ? { kind: 'remote', peer: String(i) } : s.driver })),
    };
    const t = this.now();
    if (o.host) {
      for (const [seat, wire] of o.wires)
        this.guests.set(seat, { wire, need: 0, stuck: -1, stuckTick: -1, stalls: 0, heard: t, hashes: new Map(), restoring: false });
    } else this.up = [...o.wires.values()][0];
    this.hostHeard = this.hostTickAt = t;
    if (o.host) this.tune(t, true);
  }

  /** Must be called once, with the sim that this source feeds. */
  attach(sim: Sim): void {
    this.sim = sim;
  }

  /** Everyone is ready: from here on waiting counts. */
  begin(): void {
    if (this.running) return;
    this.running = true;
    const t = this.now();
    this.hostHeard = Math.max(this.hostHeard, t);
    this.lastTune = this.calmDelaySince = t;
  }

  private live(seat: number, tick: number): boolean {
    return this.people[seat] && tick < this.gone[seat];
  }
  private stick(seat: number, tick: number): number {
    return this.sticks[seat][tick & (RING - 1)];
  }

  /** Seats whose sticks we are waiting for right now. */
  waitingFor(): number[] {
    if (!this.sim || this.sim.phase === 'over' || this.ended || this.waitTick < 0) return [];
    if (!this.host) {
      const h = [...this.o.wires.keys()][0];
      return [h];
    }
    const t = this.sim.tick;
    return this.have.map((_, i) => i).filter((i) => (this.live(i, t) && this.have[i] <= t) || this.guests.get(i)?.restoring);
  }
  /** Milliseconds spent waiting for the current tick. */
  get waited(): number {
    return this.waitTick < 0 ? 0 : this.now() - this.waitFrom;
  }

  take(): RamInput[] | null {
    if (this.ended) return null;
    if (this.pending) this.applySnapshot();
    const now = this.now();
    if (this.host && this.wantResync) this.makeSnapshot(now);
    const { sim } = this, t = sim.tick;

    // Read the stick once per tick and file it under a later one.
    const q = this.asleep ? STILL : this.o.read();
    const last = t + this.delay + this.lag;
    if (q.bell) this.bell = true;
    if (this.have[this.seat] <= last) {
      const v = packInput({ x: q.x, y: q.y, bell: this.bell });
      this.bell = false;
      // The very first ticks were never steered by anybody.
      while (this.have[this.seat] <= last) {
        const k = this.have[this.seat]++;
        this.sticks[this.seat][k & (RING - 1)] = k < this.delay ? packInput(STILL) : v;
      }
      this.sendAll(now);
    }

    let ready = true;
    for (let i = 0; i < this.have.length; i++) if (this.live(i, t) && this.have[i] <= t) ready = false;
    for (const g of this.guests.values()) if (g.restoring) ready = false;
    if (!ready) {
      if (this.waitTick !== t) { this.waitTick = t; this.waitFrom = now; }
      return null;
    }
    if (this.waitTick === t && now - this.waitFrom > 25) { this.stalls++; this.hurt++; }
    this.waitTick = -1;

    if (t > 0 && t % HASH_EVERY === 0 && this.lastHash[0] !== t) this.fingerprint(t);
    return this.o.config.seats.map((_, i) => (this.live(i, t) ? unpackInput(this.stick(i, t)) : (this.bot(i)?.think(sim) ?? STILL)));
  }

  private bot(seat: number): Bot | null {
    let b = this.bots[seat];
    if (b === undefined) {
      let c = this.botConfig;
      if (this.people[seat]) c = { ...c, seats: c.seats.map((s, i) => (i === seat ? { ...s, driver: { kind: 'bot', level: 1 } } : s)) };
      const s = c.seats[seat];
      this.bots[seat] = b = s.driver.kind === 'bot' ? this.o.makeBot(c, seat) : null;
    }
    return b;
  }

  /**
   * Where the local ram will be once every stick already in the pipe has been played. Nothing but the ground
   * stops a ram, so this is exact, and drawing the ram here makes it answer at once.
   */
  foresee(): Spot {
    const p = this.path();
    return p[p.length - 1];
  }
  /** The same, step by step: where the ram is now, then where it will be after each tick whose stick is known. */
  path(): Spot[] {
    const { sim, seat } = this, r = { ...sim.rams[seat] }, out: Spot[] = [{ x: r.x, y: r.y, hx: r.hx, hy: r.hy, rang: false }];
    for (let k = sim.tick; k < this.have[seat]; k++) {
      const rang = sim.stepRam(r, unpackInput(this.stick(seat, k)));
      out.push({ x: r.x, y: r.y, hx: r.hx, hy: r.hy, rang });
    }
    return out;
  }

  /** How many ticks the host is ahead of this machine, as far as can be told. 0 on the host. */
  get behind(): number {
    if (this.host || !this.sim || !this.running) return 0;
    const since = Math.min(3, (this.now() - this.hostTickAt + this.up!.rtt / 2) / TICK_MS);
    return this.hostTick + since - this.sim.tick;
  }
  /** How fast this machine should run to stay level with the host. 1 is normal. */
  get pace(): number {
    const diff = this.behind;
    if (diff > 8) return 3;
    // A little lead or lag is only the packets landing between two ticks.
    return 1 + Math.max(-0.15, Math.min(0.3, diff * 0.06));
  }

  // ---- sending -------------------------------------------------------------------------------------------

  private sendAll(now: number): void {
    this.lastSend = now;
    if (this.up) {
      const first = this.hostNeed, sticks: number[] = [];
      for (let k = first; k < this.have[this.seat] && sticks.length < MAX_BATCH; k++) sticks.push(this.stick(this.seat, k));
      this.up.send(writeInputs({ round: this.o.round, need: this.complete(this.seat), stalls: this.stalls & 255, first, sticks }), false);
    }
    for (const seat of this.guests.keys()) this.sendFrames(seat);
  }

  /** First tick for which somebody's stick, other than `but`'s, is missing. */
  private complete(but: number): number {
    let c = Infinity;
    for (let i = 0; i < this.have.length; i++) if (i !== but && this.people[i] && this.gone[i] === Infinity) c = Math.min(c, this.have[i]);
    return c;
  }

  private sendFrames(seat: number): void {
    const g = this.guests.get(seat)!, end = this.complete(seat), frames: (number | undefined)[][] = [];
    for (let k = g.need; k < end && frames.length < MAX_BATCH; k++) {
      const f: (number | undefined)[] = [];
      for (let i = 0; i < this.have.length; i++) if (i !== seat && this.live(i, k)) f[i] = this.stick(i, k);
      frames.push(f);
    }
    g.wire.send(writeFrames({
      round: this.o.round, delay: this.delay, tick: this.sim?.tick ?? 0, need: this.have[seat], first: g.need, frames,
    }), false);
  }

  // ---- receiving -----------------------------------------------------------------------------------------

  /** Hand over every binary message that is not a ping. `seat` is whoever's wire it came down. */
  receive(seat: number, b: Uint8Array): void {
    if (this.ended || b.length < 3 || b[1] !== (this.o.round & 255)) return;
    if (this.host) {
      const g = this.guests.get(seat);
      if (!g) return;
      g.heard = this.now();
      if (b[0] === Kind.Inputs) this.gotInputs(seat, g, b);
      else if (b[0] === Kind.Hash) this.gotHash(g, b);
      else if (b[0] === Kind.Restored && b.length === 3 && b[2] === (this.epoch & 255)) {
        g.restoring = false;
        this.resyncing = [...this.guests.values()].some((o) => o.restoring);
      }
    } else if (b[0] === Kind.Frames) this.gotFrames(b);
    else if (b[0] === Kind.Snapshot) this.gotSnap(b);
  }

  private gotInputs(seat: number, g: Guest, b: Uint8Array): void {
    const p = readInputs(b);
    if (!p) return;
    if (p.need > g.need && p.need <= this.complete(seat)) g.need = p.need;
    this.hurt += (p.stalls - g.stalls) & 255;
    g.stalls = p.stalls;
    const had = this.have[seat], top = (this.sim?.tick ?? 0) + AHEAD;
    // Only ever carry on from what we have: a stick, once heard, cannot be changed.
    if (p.first <= had)
      for (let k = had - p.first; k < p.sticks.length && this.have[seat] < top; k++) this.sticks[seat][this.have[seat]++ & (RING - 1)] = p.sticks[k];
    if (this.have[seat] > had) for (const o of this.guests.keys()) if (o !== seat) this.sendFrames(o);
  }

  private gotFrames(b: Uint8Array): void {
    const p = readFrames(b);
    if (!p) return;
    const now = this.now(), mine = this.have[this.seat];
    this.hostHeard = now;
    if (p.need > this.hostNeed && p.need <= mine) this.hostNeed = p.need;
    if (p.tick >= this.hostTick) {
      if (p.tick > this.hostTick || now - this.hostTickAt > 200) { this.hostTick = p.tick; this.hostTickAt = now; }
      this.delay = Math.max(MIN_DELAY, Math.min(MAX_DELAY, p.delay));
    }
    const top = (this.sim?.tick ?? 0) + RING / 2;
    for (let k = 0; k < p.frames.length; k++) {
      const t = p.first + k, f = p.frames[k];
      let next = this.complete(this.seat);
      if (next === Infinity) next = t;
      if (t > next || t >= top) break;
      if (t < next) continue;
      for (let i = 0; i < this.have.length; i++) {
        if (i === this.seat || !this.people[i] || this.gone[i] !== Infinity) continue;
        const s = f[i];
        if (s === undefined) this.gone[i] = t;
        else { this.sticks[i][t & (RING - 1)] = s; this.have[i] = t + 1; }
      }
    }
  }

  // ---- agreeing ------------------------------------------------------------------------------------------

  private fingerprint(t: number): void {
    const hash = this.sim.hash();
    this.lastHash = [t, hash];
    if (this.up) this.up.send(writeHash({ round: this.o.round, epoch: this.epoch & 255, tick: t, hash }), true);
    else {
      this.mine.set(t, hash);
      this.mine.delete(t - HASH_EVERY * 20);
      for (const g of this.guests.values()) this.compare(g, t);
    }
  }
  private gotHash(g: Guest, b: Uint8Array): void {
    const p = readHash(b);
    if (!p || p.epoch !== (this.epoch & 255) || p.tick % HASH_EVERY || g.hashes.size > 20) return;
    g.hashes.set(p.tick, p.hash);
    this.compare(g, p.tick);
  }
  private compare(g: Guest, t: number): void {
    const a = this.mine.get(t), b = g.hashes.get(t);
    if (a === undefined || b === undefined) return;
    g.hashes.delete(t);
    if (a !== b) this.wantResync = true;
  }

  /** The host's copy is the right one, by decree. Everyone takes it over, and all bots start afresh. */
  private makeSnapshot(now: number): void {
    this.wantResync = false;
    if (this.resyncing || now - this.resyncAt < 3000) return;
    if (++this.resyncs > MAX_RESYNCS) { this.end('disagree'); return; }
    this.resyncAt = now;
    this.resyncing = true;
    const epoch = (this.epoch = (this.epoch + 1) & 255), size = this.sim.snapshot();
    this.bots = [];
    this.mine.clear();
    this.lastHash = [0, 0];
    for (const g of this.guests.values()) { g.restoring = true; g.hashes.clear(); }
    void deflate(size).then((z) => {
      if (this.epoch !== epoch) return;
      for (const g of this.guests.values())
        for (let o = 0; o < z.length; o += CHUNK)
          g.wire.send(writeSnap({ round: this.o.round, epoch, total: z.length, offset: o, part: z.subarray(o, o + CHUNK) }), true);
    }).catch(() => this.end('disagree')); // Old browsers cannot compress. Better to say so than to leave everybody waiting.
  }
  private gotSnap(b: Uint8Array): void {
    const p = readSnap(b);
    this.hostHeard = this.now();
    // The wire is reliable and in order, so slices simply follow one another.
    if (!p || p.total > 8e6 || p.epoch === this.epoch) return;
    if (p.offset === 0) this.snap = { epoch: p.epoch, parts: [], total: p.total, got: 0 };
    const s = this.snap;
    if (!s || s.epoch !== p.epoch || p.offset !== s.got || s.total !== p.total || s.got + p.part.length > p.total) return;
    this.resyncing = true;
    s.parts.push(p.part.slice());
    s.got += p.part.length;
    if (s.got < p.total) return;
    this.snap = null;
    if (this.unpacking) return;
    this.unpacking = true;
    const all = new Uint8Array(s.total);
    let o = 0;
    for (const q of s.parts) { all.set(q, o); o += q.length; }
    // A real one is not a byte longer than this machine's own, give or take a few seconds of history.
    void inflate(all, this.sim.snapshot().length + 20000).then((bytes) => {
      this.unpacking = false;
      if (bytes) this.pending = { epoch: s.epoch, bytes };
      else this.end('disagree');
    });
  }
  private applySnapshot(): void {
    const s = this.pending!;
    this.pending = null;
    if (!this.sim.restore(s.bytes)) { this.end('disagree'); return; }
    this.epoch = s.epoch;
    this.resyncs++;
    this.resyncing = false;
    this.bots = [];
    this.lastHash = [0, 0];
    this.waitTick = -1;
    this.up!.send(writeRestored(this.o.round, s.epoch), true);
  }

  // ---- people coming and going -----------------------------------------------------------------------------

  /** Host: this player is out, from the first tick for which nobody has been told their stick. */
  drop(seat: number): void {
    if (!this.guests.delete(seat)) return;
    this.gone[seat] = this.have[seat];
    this.resyncing = [...this.guests.values()].some((o) => o.restoring);
    this.sendAll(this.now());
  }
  /** Guest: the host has left. */
  hostLeft(): void {
    if (!this.host && this.sim?.phase !== 'over') this.end('host-gone');
  }
  private end(why: EndReason): void {
    if (this.ended) return;
    this.ended = why;
    this.onEnd(why);
  }

  // ---- upkeep ----------------------------------------------------------------------------------------------

  /** Call every 20 to 50 ms from something that keeps going in a hidden tab. */
  pump(): void {
    const now = this.now(), gap = this.lastPump < 0 ? 0 : now - this.lastPump;
    this.lastPump = now;
    if (this.ended || !this.sim) return;
    // If this machine itself was frozen, the silence was ours.
    if (gap > 1000) {
      this.hostHeard += gap;
      for (const g of this.guests.values()) { g.heard += gap; if (g.stuck >= 0) g.stuck += gap; }
    }
    if (now - this.lastSend > 45) this.sendAll(now);
    if (!this.running) return;
    if (!this.host) {
      if (this.sim.phase !== 'over' && now - this.hostHeard > (this.hostTick < 2 * TICK_RATE ? FIRST_MS : HOST_GONE_MS)) this.end('host-gone');
      return;
    }
    const t = this.sim.tick, over = this.sim.phase === 'over';
    for (const [seat, g] of [...this.guests]) {
      const missing = !over && (this.have[seat] <= t || g.restoring);
      if (!missing) g.stuck = -1;
      // A slow machine may be found waiting every single time and yet get on in between.
      else if (g.stuck < 0 || g.stuckTick !== t) { g.stuck = now; g.stuckTick = t; }
      const patience = g.restoring && now - g.heard < DROP_MS ? RESYNC_MS : t < 2 * TICK_RATE ? FIRST_MS : DROP_MS;
      // The last test is for a guest who keeps talking but never listens.
      if ((missing && now - g.stuck > patience) || (!over && t - g.need > RING / 2)) {
        this.drop(seat);
        this.onDrop(seat);
      }
    }
    if (now - this.lastTune > 500) this.tune(now, false);
  }

  /** Choose the delay from the measured trips. Up at once, down only after five calm seconds. */
  private tune(now: number, first: boolean): void {
    this.lastTune = now;
    const ways = [...this.guests.values()].map((g) => g.wire.rtt / 2 + g.wire.jitter).sort((a, b) => b - a);
    if (this.hurt >= 3 && !first) {
      if (this.boost < 4) this.boost++;
      this.boostAt = now;
      this.hurt = 0;
    } else if (now - this.boostAt > 12000 && this.boost > 0) {
      this.boost--;
      this.boostAt = now;
    } else if (this.hurt > 0) this.hurt -= 0.5;
    // The longest road is from one guest to another, by way of the host. One tick more for landing between ticks.
    const want = Math.max(MIN_DELAY, Math.min(MAX_DELAY, Math.ceil(((ways[0] ?? 0) + (ways[1] ?? 0)) / TICK_MS) + 1 + this.boost));
    if (first || want > this.delay) { this.delay = want; this.calmDelaySince = now; }
    else if (want === this.delay) this.calmDelaySince = now;
    else if (now - this.calmDelaySince > 5000) { this.delay--; this.calmDelaySince = now; }
  }
}
