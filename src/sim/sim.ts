import { FlowField } from './flow.ts';
import type { MapDef } from './mapdef.ts';
import { DT, PARAMS, TICK_RATE, type Params } from './params.ts';
import { Rng } from './rng.ts';
import { Terrain } from './terrain.ts';

/** Colour index of a sheep nobody has dyed yet. */
export const LOOSE = 255;
export const COLOURS = 4;

export interface RamSetup {
  /** 0 Madder red, 1 Woad blue, 2 Weld yellow, 3 Orchil plum. Two rams may share one. */
  colour: number;
  /** Index into map.spawns. */
  spawn: number;
}
export interface MatchSetup {
  map: MapDef;
  rams: RamSetup[];
  seed: number;
  /** Overrides for single numbers, used by the drove and by tests. */
  params?: Partial<Params>;
  /** Overrides of the map's flock sizes. */
  loose?: number;
  start?: number | number[];
}

/** One player's stick for one tick. x and y are whole numbers from -127 to 127. */
export interface RamInput {
  x: number;
  y: number;
  bell: boolean;
}
export interface Ram {
  colour: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Facing, unit vector. */
  hx: number;
  hy: number;
  /** Seconds of running left, and seconds until the bell can ring again. */
  run: number;
  cool: number;
}

export type SimEvent =
  | { type: 'join'; x: number; y: number; colour: number; id: number }
  | { type: 'turn'; x: number; y: number; colour: number; from: number; id: number }
  | { type: 'bell'; x: number; y: number; colour: number; ram: number }
  | { type: 'out'; colour: number }
  | { type: 'phase'; phase: Phase }
  | { type: 'end' };

export type Phase = 'gather' | 'shove' | 'sundown' | 'over';

/**
 * The whole match. Give it the same setup and the same inputs and it plays out identically on every
 * machine, which is what lets online play send nothing but stick positions. To keep that true, only
 * + - * / and Math.sqrt/floor/min/max/abs may be used here (no sin, pow, hypot, Date or Math.random).
 */
export class Sim {
  readonly map: MapDef;
  readonly terrain: Terrain;
  readonly p: Params;
  readonly rng: Rng;
  readonly n: number;

  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly px: Float32Array;
  readonly py: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  /** Where the sheep wants to go, unit length or zero. */
  readonly wx: Float32Array;
  readonly wy: Float32Array;
  /** How stuck it is: 0 walking freely, 1 getting nowhere. */
  readonly jam: Float32Array;
  readonly colour: Uint8Array;
  /** 0 is white, 1 is fully dyed. */
  readonly dye: Float32Array;
  /** Seconds since a rival last shoved it. */
  readonly calm: Float32Array;
  /** How hard it is being shoved right now, 0 to about 1. For looks. */
  readonly press: Float32Array;
  /** 1 while running to the bell. */
  readonly running: Uint8Array;
  readonly swimming: Uint8Array;
  /** Friends packed around it, last tick. */
  readonly friends: Uint8Array;
  /** A fixed random number per sheep, 0 to 1. */
  readonly quirk: Float32Array;

  readonly rams: Ram[];
  /** Colours in this match, in ram order. */
  readonly colours: number[] = [];
  readonly counts = new Int32Array(COLOURS);
  loose = 0;
  /** See weighUp. Worked out afresh every tick. */
  private readonly behind = new Float64Array(COLOURS);
  readonly out = new Uint8Array(COLOURS);
  private readonly empty = new Float32Array(COLOURS);

  tick = 0;
  phase: Phase = 'gather';
  /** Winning colour once phase is 'over', or -1 for a dead heat. */
  winner = -1;
  /** Everything that happened during the last step. */
  events: SimEvent[] = [];
  /** Flock sizes over time, one row per second: [c0, c1, c2, c3, loose]. The blanket is knitted from this. */
  readonly history: number[][] = [];

  readonly flow: (FlowField | null)[] = [null, null, null, null];
  private readonly ramsOf: number[][] = [[], [], [], []];
  readonly dens: Float32Array[] = [];
  /** How deep each flock stands about each block of BLOCK by BLOCK cells, walls allowed for. */
  readonly depth: Float32Array[] = [];
  private readonly cost: Float32Array;
  private readonly tmp: Float32Array;
  readonly bw: number;
  readonly bh: number;
  private readonly damp: Float32Array;
  private readonly damp2: Float32Array;
  private readonly right: Float32Array;
  private readonly down: Float32Array;
  /** The terrain version that right and down were worked out for. */
  private passed = -1;
  /** Sheep close enough to an edge to need checking against it this tick. */
  private readonly nearEdge: Int32Array;
  /** 1 for a sheep so far from every edge that it cannot reach one this tick. */
  private readonly far: Uint8Array;

  private readonly cw: number;
  private readonly ch: number;
  private readonly cellStart: Int32Array;
  private readonly cellItem: Int32Array;
  private readonly cellOf: Int32Array;
  private pairs: Int32Array;
  private np = 0;
  private close = new Int32Array(0);
  private readonly drain: Float32Array;
  private readonly give: Float32Array;
  private readonly by: Uint8Array;
  private readonly byF: Float32Array;

  constructor(setup: MatchSetup) {
    const { map } = setup;
    this.map = map;
    this.p = { ...PARAMS, ...setup.params };
    this.rng = new Rng(setup.seed);
    this.terrain = new Terrain(map);
    this.rams = setup.rams.map((r) => {
      const s = map.spawns[r.spawn % map.spawns.length];
      const cx = map.w / 2 - s[0], cy = map.h / 2 - s[1], l = Math.sqrt(cx * cx + cy * cy) || 1;
      return { colour: r.colour, x: s[0], y: s[1], vx: 0, vy: 0, hx: cx / l, hy: cy / l, run: 0, cool: 0 };
    });
    this.rams.forEach((r, i) => {
      if (!this.colours.includes(r.colour)) this.colours.push(r.colour);
      this.ramsOf[r.colour].push(i);
    });

    const start = this.colours.map((_, i) => (Array.isArray(setup.start) ? (setup.start[i] ?? 0) : (setup.start ?? map.start)));
    const loose = setup.loose ?? map.loose;
    const n = (this.n = start.reduce((a, b) => a + b, 0) + loose);
    const f = () => new Float32Array(n);
    this.x = f(); this.y = f(); this.px = f(); this.py = f(); this.vx = f(); this.vy = f();
    this.wx = f(); this.wy = f(); this.dye = f(); this.calm = f(); this.press = f(); this.quirk = f(); this.jam = f();
    this.drain = f(); this.give = f(); this.byF = f();
    this.colour = new Uint8Array(n).fill(LOOSE);
    this.running = new Uint8Array(n);
    this.swimming = new Uint8Array(n);
    this.friends = new Uint8Array(n);
    this.by = new Uint8Array(n);

    const g = this.terrain.gw * this.terrain.gh;
    this.cost = new Float32Array(g);
    this.tmp = new Float32Array(g);
    this.bw = Math.ceil(this.terrain.gw / BLOCK);
    this.bh = Math.ceil(this.terrain.gh / BLOCK);
    const blocks = () => new Float32Array(this.bw * this.bh);
    this.damp = blocks(); this.damp2 = blocks(); this.right = blocks(); this.down = blocks();
    this.nearEdge = new Int32Array(n);
    this.far = new Uint8Array(n);
    for (let c = 0; c < COLOURS; c++) { this.dens.push(new Float32Array(g)); this.depth.push(new Float32Array(this.bw * this.bh)); }
    for (const c of this.colours) this.flow[c] = new FlowField(this.terrain);

    this.cw = Math.ceil(map.w / CELL) + 1;
    this.ch = Math.ceil(map.h / CELL) + 1;
    this.cellStart = new Int32Array(this.cw * this.ch + 1);
    this.cellItem = new Int32Array(n);
    this.cellOf = new Int32Array(n);
    this.pairs = new Int32Array(n * 24);

    this.place(start, loose);
    this.recount();
    this.densities();
    for (const c of this.colours) this.solveFlow(c);
    this.history.push([...this.counts, this.loose]);
  }

  get time(): number {
    return this.tick * DT;
  }
  get timeLeft(): number {
    return Math.max(0, this.p.matchSeconds - this.time);
  }
  /** Shoves are soft in the first minute while there are still plenty of loose sheep about, and count for more at sundown. */
  get shoveScale(): number {
    const { p } = this;
    if (this.phase === 'sundown') return p.sundownShove;
    return this.phase === 'gather' ? 1 - (1 - p.gatherShove) * Math.min(1, (4 * this.loose) / Math.max(1, this.n)) : 1;
  }

  /** How far each flock is below an even share of the dyed sheep: 0 at or above it, 1 with nothing left. */
  private weighUp(): void {
    let all = 0, m = 0;
    for (const c of this.colours) if (!this.out[c]) { all += this.counts[c]; m++; }
    for (const c of this.colours) this.behind[c] = all > 0 ? Math.max(0, 1 - (this.counts[c] * m) / all) : 0;
  }

  private place(start: number[], loose: number): void {
    const { rng, terrain: t, map } = this;
    let k = 0;
    this.colours.forEach((c, ci) => {
      const mine = this.ramsOf[c];
      // Spread each starting flock round its ram(s) in a loose disc.
      let r = 1.8, made = 0, guard = 0;
      while (made < start[ci] && guard++ < 200000) {
        const ram = this.rams[mine[made % mine.length]];
        const a = rng.range(-1, 1), b = rng.range(-1, 1), l = a * a + b * b;
        if (l > 1 || l < 0.0001) continue;
        const x = ram.x + a * r, y = ram.y + b * r;
        r += 0.0125 * (12 / Math.max(6, r));
        if (t.at(x, y) < this.p.sheepRadius) continue;
        this.x[k] = x; this.y[k] = y;
        this.colour[k] = c;
        this.dye[k] = 1;
        k++; made++;
      }
    });
    // Loose sheep graze in little knots, as they do on a real hill.
    let made = 0, guard = 0;
    while (made < loose && guard++ < 400000) {
      const kx = rng.range(1, map.w - 1), ky = rng.range(1, map.h - 1), m = 1 + rng.int(5);
      if (this.rams.some((r) => (r.x - kx) * (r.x - kx) + (r.y - ky) * (r.y - ky) < 49)) continue;
      for (let i = 0; i < m && made < loose; i++) {
        const x = kx + rng.range(-1.7, 1.7), y = ky + rng.range(-1.7, 1.7);
        // On a tide map sheep start on ground that stays dry.
        if (t.at(x, y) < this.p.sheepRadius + 0.2) continue;
        this.x[k] = x; this.y[k] = y;
        k++; made++;
      }
    }
    for (let i = 0; i < this.n; i++) {
      if (i >= k) {
        // The map was too full to place these: tuck them in beside others.
        const j = rng.int(Math.max(1, k));
        this.x[i] = this.x[j] + rng.range(-0.5, 0.5);
        this.y[i] = this.y[j] + rng.range(-0.5, 0.5);
      }
      this.px[i] = this.x[i]; this.py[i] = this.y[i];
      this.quirk[i] = rng.next();
      this.calm[i] = 9;
    }
  }

  /** Advance one tick. `inputs` is one entry per ram. */
  step(inputs: ArrayLike<RamInput>): void {
    this.events = [];
    if (this.phase === 'over') return;
    this.tick++;
    this.weighUp();
    const flooded = this.terrain.setTime(this.time);
    this.moveRams(inputs);
    if (this.tick % 3 === 0) this.densities();
    this.colours.forEach((c, i) => {
      if (flooded || (this.tick + i) % this.p.flowEvery === 0) this.solveFlow(c);
    });
    this.steer();
    this.collide();
    this.fight();
    this.recount();
    if (this.tick % TICK_RATE === 0) this.history.push([...this.counts, this.loose]);
    this.judge();
  }

  private moveRams(inputs: ArrayLike<RamInput>): void {
    this.rams.forEach((r, i) => {
      if (this.stepRam(r, inputs[i])) this.events.push({ type: 'bell', x: r.x, y: r.y, colour: r.colour, ram: i });
    });
  }

  /** Walk one ram for one tick. Returns true if its bell rang. Online play also uses this on a copy, to look ahead. */
  stepRam(r: Ram, q: RamInput | undefined): boolean {
    const { p, terrain: t } = this;
    let ix = q ? q.x / 127 : 0, iy = q ? q.y / 127 : 0, rang = false;
    const l = Math.sqrt(ix * ix + iy * iy);
    if (l > 1) { ix /= l; iy /= l; }
    r.run = Math.max(0, r.run - DT);
    r.cool = Math.max(0, r.cool - DT);
    if (q && q.bell && r.cool <= 0 && !this.out[r.colour]) {
      r.run = p.bellSeconds;
      r.cool = p.bellSeconds + p.bellCooldown;
      rang = true;
    }
    const a = Math.min(1, p.ramAccel * DT), top = r.run > 0 ? p.ramSpeed * p.bellRam : p.ramSpeed;
    r.vx += (ix * top - r.vx) * a;
    r.vy += (iy * top - r.vy) * a;
    r.x += r.vx * DT;
    r.y += r.vy * DT;
    for (let k = 0; k < 2; k++) {
      const d = t.at(r.x, r.y);
      if (d < p.ramRadius) {
        if (d < 0) t.shore(r.x, r.y); else t.grad(r.x, r.y);
        const m = Math.min(p.ramRadius - d, 0.4);
        r.x += t.gx * m;
        r.y += t.gy * m;
      }
    }
    r.x = Math.max(p.ramRadius, Math.min(this.map.w - p.ramRadius, r.x));
    r.y = Math.max(p.ramRadius, Math.min(this.map.h - p.ramRadius, r.y));
    const s = Math.sqrt(r.vx * r.vx + r.vy * r.vy);
    if (s > 0.8) {
      r.hx += (r.vx / s - r.hx) * 0.3;
      r.hy += (r.vy / s - r.hy) * 0.3;
      const m = Math.sqrt(r.hx * r.hx + r.hy * r.hy);
      if (m > 0.05) { r.hx /= m; r.hy /= m; } else { r.hx = r.vx / s; r.hy = r.vy / s; }
    }
    return rang;
  }

  private densities(): void {
    if (this.passed !== this.terrain.version) this.passages();
    const w = this.terrain.gw, h = this.terrain.gh, tmp = this.tmp;
    for (const c of this.colours) {
      const d = this.dens[c];
      tmp.fill(0);
      for (let i = 0; i < this.n; i++) {
        if (this.colour[i] !== c) continue;
        const gx = Math.max(0, Math.min(w - 1, this.x[i] | 0)), gy = Math.max(0, Math.min(h - 1, this.y[i] | 0));
        tmp[gy * w + gx]++;
      }
      // A small blur stops single sheep from looking like walls to the path finder.
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const k = y * w + x;
          const l = x > 0 ? 1 : 0, r = x < w - 1 ? 1 : 0, u = y > 0 ? w : 0, b = y < h - 1 ? w : 0;
          d[k] = tmp[k] * 0.28 + (tmp[k - l] + tmp[k + r] + tmp[k - u] + tmp[k + b]) * 0.12
            + (tmp[k - l - u] + tmp[k + r - u] + tmp[k - l + b] + tmp[k + r + b]) * 0.06;
        }
      this.spread(c);
    }
  }

  /**
   * How many of each flock stand within reach of a place, on a coarse grid. The numbers spread out from block to
   * block like damp through wool, but only where the ground is open, so a crowd behind a wall lends no weight to
   * the few who have squeezed through its gate.
   */
  private spread(c: number): void {
    const { bw, bh, right, down } = this, to = this.depth[c], w = this.terrain.gw, h = this.terrain.gh, count = this.tmp;
    let a = this.damp, b = this.damp2;
    a.fill(0);
    for (let y = 0; y < h; y++) {
      const o = ((y / BLOCK) | 0) * bw;
      for (let x = 0; x < w; x++) a[o + ((x / BLOCK) | 0)] += count[y * w + x];
    }
    for (let k = 0; k < this.p.depthReach; k++) {
      b.set(a);
      for (let j = 0, i = 0; j < bh; j++)
        for (let q = 0; q < bw; q++, i++) {
          if (right[i] > 0) { const m = (a[i + 1] - a[i]) * right[i]; b[i] += m; b[i + 1] -= m; }
          if (down[i] > 0) { const m = (a[i + bw] - a[i]) * down[i]; b[i] += m; b[i + bw] -= m; }
        }
      const s = a; a = b; b = s;
    }
    to.set(a);
  }

  /** How freely one block opens into the next: the share of straight walks between their middles that no wall or water cuts. */
  private passages(): void {
    const { bw, bh, right, down } = this, { solid, gw, gh } = this.terrain;
    const wet = (x: number, y: number) => x >= gw || y >= gh || solid[y * gw + x] === 1;
    for (let j = 0; j < bh; j++)
      for (let i = 0; i < bw; i++) {
        let r = 0, d = 0;
        for (let u = 0; u < BLOCK; u++) {
          let a = 1, b = 1;
          for (let v = 1; v < BLOCK + 2; v++) {
            if (wet(i * BLOCK + v, j * BLOCK + u)) a = 0;
            if (wet(i * BLOCK + u, j * BLOCK + v)) b = 0;
          }
          r += a; d += b;
        }
        right[j * bw + i] = i + 1 < bw ? (DAMP * r) / BLOCK : 0;
        down[j * bw + i] = j + 1 < bh ? (DAMP * d) / BLOCK : 0;
      }
    this.passed = this.terrain.version;
  }

  private solveFlow(c: number): void {
    const { p, cost } = this, e = this.terrain.edge, own = this.dens[c];
    const { wallCost, friendCost, rivalCost } = p;
    for (let k = 0; k < cost.length; k++) {
      const o = own[k];
      cost[k] = 1 + e[k] * wallCost + (o < 1.6 ? o : 1.6) * friendCost;
    }
    for (const o of this.colours) {
      if (o === c) continue;
      const d = this.dens[o];
      for (let k = 0; k < cost.length; k++) if (d[k] > 0) cost[k] += (d[k] < 1.2 ? d[k] : 1.2) * rivalCost;
    }
    const src: number[] = [];
    for (const r of this.ramsOf[c]) src.push(this.rams[r].x, this.rams[r].y);
    this.flow[c]!.solve(cost, src);
  }

  private steer(): void {
    const { p, x, y, vx, vy, wx, wy, colour, friends, terrain: t, rams } = this;
    for (let i = 0; i < this.n; i++) {
      const c = colour[i];
      this.px[i] = x[i]; this.py[i] = y[i];
      let dx = 0, dy = 0, speed = 0;
      this.running[i] = 0;
      if (!t.open[(y[i] | 0) * t.gw + (x[i] | 0)] && t.at(x[i], y[i]) < -0.35) {
        // Caught by the water: paddle for the nearest shore.
        t.shore(x[i], y[i]);
        this.swimming[i] = 1;
        wx[i] = wy[i] = 0;
        dx = t.gx; dy = t.gy;
        speed = p.sheepSpeed * 0.8;
      } else {
        this.swimming[i] = 0;
        if (c === LOOSE) {
          // Graze: mostly stand, now and then amble a step or two.
          const beat = (this.tick + ((this.quirk[i] * 600) | 0)) % 240;
          if (beat === 0) { wx[i] = this.rng.range(-1, 1); wy[i] = this.rng.range(-1, 1); }
          if (beat === 40) wx[i] = wy[i] = 0;
          dx = wx[i]; dy = wy[i];
          speed = 0.9;
        } else {
          const fl = this.flow[c]!, mine = this.ramsOf[c];
          const gx = Math.max(0, Math.min(fl.w - 1, x[i] | 0)), gy = Math.max(0, Math.min(fl.h - 1, y[i] | 0));
          const r = rams[mine[fl.owner[gy * fl.w + gx]] ?? mine[0]];
          const ex = r.x - x[i], ey = r.y - y[i], d = Math.sqrt(ex * ex + ey * ey);
          const run = r.run > 0;
          if (d < 4 && t.clear(x[i], y[i], r.x, r.y, 0.1)) {
            if (d > 0.01) { dx = ex / d; dy = ey / d; }
          } else if (fl.sample(x[i], y[i])) { dx = fl.ox; dy = fl.oy; }
          wx[i] = dx; wy[i] = dy;
          speed = p.sheepSpeed * (0.92 + 0.16 * this.quirk[i]) * (1 + p.swift * this.behind[c])
            // With room to run it runs; in the thick of the flock it shuffles. That is what draws a moving flock out into a stream.
            * (1 + p.pour * (0.75 - Math.min(friends[i], 6) / 6));
          if (run) {
            this.running[i] = 1;
            speed = p.sheepSpeed * p.bellSpeed * (0.8 + 0.4 * this.quirk[i]);
          }
          // A sheep that is getting nowhere leans rather than sprints, so a packed flock can settle.
          speed *= 1 - p.lean * this.jam[i];
          // Ease off close in, so a resting flock settles instead of boiling.
          const near = d - p.ramClear;
          if (near < 2.5) speed *= Math.max(0, near / 2.5);
        }
      }
      const a = p.sheepAccel * DT;
      vx[i] += (dx * speed - vx[i]) * a;
      vy[i] += (dy * speed - vy[i]) * a;
      x[i] += vx[i] * DT;
      y[i] += vy[i] * DT;
    }
  }

  private buildPairs(): void {
    const { x, y, cw, ch, cellStart, cellItem, cellOf, n } = this;
    cellStart.fill(0);
    for (let i = 0; i < n; i++) {
      const cx = Math.max(0, Math.min(cw - 1, (x[i] / CELL) | 0)), cy = Math.max(0, Math.min(ch - 1, (y[i] / CELL) | 0));
      const c = cy * cw + cx;
      cellOf[i] = c;
      cellStart[c + 1]++;
    }
    for (let c = 0; c < cw * ch; c++) cellStart[c + 1] += cellStart[c];
    for (let i = n - 1; i >= 0; i--) cellItem[--cellStart[cellOf[i] + 1]] = i;
    // The backwards fill leaves each start one slot along; read it as start = cellStart[c + 1].
    const R2 = CELL * CELL;
    let np = 0, pairs = this.pairs;
    for (let cy = 0; cy < ch; cy++)
      for (let cx = 0; cx < cw; cx++) {
        const c = cy * cw + cx;
        const a0 = cellStart[c + 1], a1 = c + 2 <= cw * ch ? cellStart[c + 2] : n;
        for (let a = a0; a < a1; a++) {
          const i = cellItem[a], xi = x[i], yi = y[i];
          if (np + 128 > pairs.length) {
            const g = new Int32Array(pairs.length * 2);
            g.set(pairs);
            pairs = this.pairs = g;
          }
          let budget = 60;
          for (let b = a + 1; b < a1 && budget > 0; b++) {
            const j = cellItem[b], ex = x[j] - xi, ey = y[j] - yi;
            if (ex * ex + ey * ey < R2) { pairs[np++] = i; pairs[np++] = j; budget--; }
          }
          for (let k = 0; k < 4; k++) {
            const ox = cx + (k === 0 ? 1 : k - 2), oy = cy + (k === 0 ? 0 : 1);
            if (ox < 0 || ox >= cw || oy >= ch) continue;
            const o = oy * cw + ox;
            const b1 = o + 2 <= cw * ch ? cellStart[o + 2] : n;
            for (let b = cellStart[o + 1]; b < b1 && budget > 0; b++) {
              const j = cellItem[b], ex = x[j] - xi, ey = y[j] - yi;
              if (ex * ex + ey * ey < R2) { pairs[np++] = i; pairs[np++] = j; budget--; }
            }
          }
        }
      }
    this.np = np;
  }

  /** Keep sheep apart, off the walls and out from under the rams. This is where the liquid comes from. */
  private collide(): void {
    const { p, x, y, vx, vy, px, py, colour, terrain: t, n } = this;
    this.buildPairs();
    const { pairs, np } = this;
    const D = p.spacing, D2 = D * D;
    const near = this.nearEdge;
    let ne = 0;
    // Most sheep are nowhere near an edge, and one look at the cell they stand in settles that.
    const open = t.open, gw = t.gw, far = this.far;
    for (let i = 0; i < n; i++) {
      far[i] = open[(y[i] | 0) * gw + (x[i] | 0)];
      if (!far[i] && !this.swimming[i] && t.at(x[i], y[i]) < p.sheepRadius + 1.2) near[ne++] = i;
    }
    // Only pairs already close can come to overlap within one tick.
    const close = this.close.length < np ? (this.close = new Int32Array(this.pairs.length)) : this.close;
    const C2 = (D + 0.2) * (D + 0.2);
    let nc = 0;
    for (let k = 0; k < np; k += 2) {
      const i = pairs[k], j = pairs[k + 1], ex = x[j] - x[i], ey = y[j] - y[i];
      if (ex * ex + ey * ey < C2) { close[nc++] = i; close[nc++] = j; }
    }
    const soft = p.stiffness * 0.5, hard = p.rivalStiffness * 0.5;
    for (let it = 0; it < p.iterations; it++) {
      for (let k = 0; k < nc; k += 2) {
        const i = close[k], j = close[k + 1], xi = x[i], yi = y[i], xj = x[j], yj = y[j];
        let ex = xj - xi, ey = yj - yi;
        let d2 = ex * ex + ey * ey;
        if (d2 >= D2) continue;
        if (d2 < 1e-6) { ex = ((i % 7) - 3) * 0.01 + 0.003; ey = ((j % 5) - 2) * 0.01 + 0.004; d2 = ex * ex + ey * ey; }
        const m = (D / Math.sqrt(d2) - 1) * (colour[i] === colour[j] ? soft : hard);
        x[i] = xi - ex * m; y[i] = yi - ey * m;
        x[j] = xj + ex * m; y[j] = yj + ey * m;
      }
      for (const r of this.rams) {
        // A ram that is out of it stands aside. It used to pin sheep that tried to walk through it.
        if (this.out[r.colour]) continue;
        const x0 = Math.max(0, ((r.x - p.ramClear) / CELL) | 0), x1 = Math.min(this.cw - 1, ((r.x + p.ramClear) / CELL) | 0);
        const y0 = Math.max(0, ((r.y - p.ramClear) / CELL) | 0), y1 = Math.min(this.ch - 1, ((r.y + p.ramClear) / CELL) | 0);
        for (let cy = y0; cy <= y1; cy++)
          for (let cx = x0; cx <= x1; cx++) {
            const c = cy * this.cw + cx;
            const e = c + 2 <= this.cw * this.ch ? this.cellStart[c + 2] : n;
            for (let a = this.cellStart[c + 1]; a < e; a++) {
              const i = this.cellItem[a];
              const ex = x[i] - r.x, ey = y[i] - r.y, d = Math.sqrt(ex * ex + ey * ey);
              if (d < p.ramClear && d > 0.01) {
                const m = ((p.ramClear - d) / d) * 0.25;
                x[i] += ex * m; y[i] += ey * m;
              }
            }
          }
      }
      for (let a = 0; a < ne; a++) {
        const i = near[a], d = t.at(x[i], y[i]);
        if (d < p.sheepRadius) {
          t.grad(x[i], y[i]);
          const m = Math.min(p.sheepRadius - d, 0.3);
          x[i] += t.gx * m; y[i] += t.gy * m;
        }
      }
    }
    const inv = 1 / DT, top = p.sheepSpeed * p.bellSpeed * 1.3 * DT;
    for (let i = 0; i < n; i++) {
      let ex = x[i] - px[i], ey = y[i] - py[i];
      const l = Math.sqrt(ex * ex + ey * ey);
      if (l > top) { ex *= top / l; ey *= top / l; }
      // Tiny shuffles inside a packed flock are swallowed.
      else if (l < 0.012) { ex = 0; ey = 0; }
      // The distance field stops at the edge of the map, so the edge itself has to be firm: a crush would
      // otherwise squeeze sheep out to where nothing pushes them back.
      const nx = Math.max(EDGE, Math.min(this.map.w - EDGE, px[i] + ex)), ny = Math.max(EDGE, Math.min(this.map.h - EDGE, py[i] + ey));
      ex = nx - px[i]; ey = ny - py[i];
      x[i] = nx; y[i] = ny;
      if (!far[i] && !this.swimming[i] && t.at(x[i], y[i]) < 0 && t.at(px[i], py[i]) > 0) {
        // A crush can squeeze a sheep into a wall. Put it back rather than let it pop out the far side.
        x[i] = px[i]; y[i] = py[i];
        ex = 0; ey = 0;
      }
      // Carry on with whatever part of the step was really made. Being pushed never adds speed,
      // which would make the flock bounce like rubber instead of pouring.
      const sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
      let ax = ex * inv, ay = ey * inv;
      const al = Math.sqrt(ax * ax + ay * ay);
      const made = sp > 0.01 ? (ax * vx[i] + ay * vy[i]) / (sp * sp) : 1;
      const k = al > sp && al > 0 ? sp / al : 1;
      const g = made < 0 ? 0.2 * k : k;
      ax *= g; ay *= g;
      vx[i] = ax; vy[i] = ay;
      const want = made > 1 ? 1 : made < 0 ? 0 : made;
      this.jam[i] += (1 - want - this.jam[i]) * 0.12;
    }
  }

  private fight(): void {
    const { p, x, y, wx, wy, colour, dye, calm, drain, give, by, byF, friends, pairs, np, n, counts } = this;
    drain.fill(0);
    give.fill(0);
    byF.fill(0);
    friends.fill(0);
    const S2 = p.shoveRange * p.shoveRange, T2 = p.touchRange * p.touchRange;
    const scale = this.shoveScale, bw = this.bw, bh = this.bh, depth = this.depth;
    for (let k = 0; k < np; k += 2) {
      const i = pairs[k], j = pairs[k + 1], ci = colour[i], cj = colour[j];
      if (ci === LOOSE && cj === LOOSE) continue;
      const ex = x[j] - x[i], ey = y[j] - y[i], d2 = ex * ex + ey * ey;
      if (ci === cj) {
        if (d2 < S2) { friends[i]++; friends[j]++; }
      } else if (ci === LOOSE || cj === LOOSE) {
        // A well dyed sheep rubs its colour off on a loose one.
        if (d2 < T2) {
          const a = ci === LOOSE ? j : i, b = ci === LOOSE ? i : j;
          if (dye[a] > 0.5 && !this.swimming[a]) this.join(b, colour[a]);
        }
      } else if (d2 < S2 && d2 > 1e-6) {
        const d = Math.sqrt(d2), nx = ex / d, ny = ey / d;
        // Being locally outnumbered is what being surrounded means: the deeper flock shoves harder here.
        const mx = Math.max(0, Math.min(bw - 1.001, (x[i] + x[j]) * (0.5 / BLOCK) - 0.5)), my = Math.max(0, Math.min(bh - 1.001, (y[i] + y[j]) * (0.5 / BLOCK) - 0.5));
        const m = (my | 0) * bw + (mx | 0), u1 = mx - (mx | 0), v1 = my - (my | 0), u0 = 1 - u1, v0 = 1 - v1;
        const A = depth[ci], B = depth[cj];
        const da = (A[m] * u0 + A[m + 1] * u1) * v0 + (A[m + bw] * u0 + A[m + bw + 1] * u1) * v1;
        const db = (B[m] * u0 + B[m + 1] * u1) * v0 + (B[m + bw] * u0 + B[m + bw + 1] * u1) * v1;
        const edge = (p.depth * (da - db)) / (da + db + 0.5);
        let fi = Math.max(p.shoveSide + (edge > 0 ? edge * p.pocket : 0), wx[i] * nx + wy[i] * ny) * (1 + edge);
        let fj = Math.max(p.shoveSide - (edge < 0 ? edge * p.pocket : 0), -(wx[j] * nx + wy[j] * ny)) * (1 - edge);
        const a = counts[ci], b = counts[cj], u = (b - a) / (a + b + 1);
        if (u > 0) fi *= 1 + p.underdog * u; else fj *= 1 - p.underdog * u;
        // A runner shoves weakly until it has been stopped and found its feet. A glancing blow does less to it, too.
        if (this.running[i]) { const g = 1 - this.jam[i]; fi *= 1 - g * (1 - p.bellShove); fj *= 1 - g * (1 - p.bellGuard); }
        if (this.running[j]) { const g = 1 - this.jam[j]; fj *= 1 - g * (1 - p.bellShove); fi *= 1 - g * (1 - p.bellGuard); }
        if (this.swimming[i]) fi = 0;
        if (this.swimming[j]) fj = 0;
        drain[j] += fi; drain[i] += fj;
        give[i] += fi; give[j] += fj;
        if (fi > byF[j]) { byF[j] = fi; by[j] = ci; }
        if (fj > byF[i]) { byF[i] = fj; by[i] = cj; }
      }
    }
    for (let i = 0; i < n; i++) {
      const c = colour[i];
      if (c === LOOSE) {
        for (const r of this.rams) {
          const ex = r.x - x[i], ey = r.y - y[i];
          if (ex * ex + ey * ey < p.ramTouchRange * p.ramTouchRange && !this.out[r.colour]) { this.join(i, r.colour); break; }
        }
        continue;
      }
      const f = drain[i];
      this.press[i] += ((f > 1 ? 1 : f) - this.press[i]) * 0.2;
      if (f > 0) {
        calm[i] = 0;
        // Shoving back holds a rival off: an even shove only wears both sheep pale. What is left over turns them.
        const held = give[i] * p.resist, even = f < held ? f : held, rate = p.shoveRate * scale * DT * (1 - p.grit * this.behind[c]);
        if (dye[i] > p.worn) dye[i] = Math.max(p.worn, dye[i] - even * rate);
        dye[i] -= (f - even) * rate;
        if (dye[i] <= 0) {
          this.events.push({ type: 'turn', x: x[i], y: y[i], colour: by[i], from: c, id: i });
          colour[i] = by[i];
          dye[i] = p.turnDye;
          calm[i] = p.healDelay;
          this.press[i] = 0;
        }
      } else {
        calm[i] += DT;
        if (calm[i] > p.healDelay && dye[i] < 1) dye[i] = Math.min(1, dye[i] + (p.healBase + p.healPerFriend * Math.min(friends[i], 6)) * DT * (1 + p.mend * this.behind[c]));
      }
    }
  }

  private join(i: number, c: number): void {
    this.colour[i] = c;
    this.dye[i] = this.p.joinDye;
    this.wx[i] = this.wy[i] = 0;
    this.events.push({ type: 'join', x: this.x[i], y: this.y[i], colour: c, id: i });
  }

  private recount(): void {
    this.counts.fill(0);
    let l = 0;
    for (let i = 0; i < this.n; i++) if (this.colour[i] === LOOSE) l++; else this.counts[this.colour[i]]++;
    this.loose = l;
  }

  private judge(): void {
    const { p } = this;
    let alive = 0, last = -1;
    for (const c of this.colours) {
      if (this.out[c]) continue;
      // A flock with nothing left has five seconds to touch a loose sheep and get going again.
      this.empty[c] = this.counts[c] > 0 ? 0 : this.empty[c] + DT;
      if (this.empty[c] > (this.loose > 0 ? 5 : 0)) {
        this.out[c] = 1;
        this.events.push({ type: 'out', colour: c });
        continue;
      }
      alive++;
      last = c;
    }
    const left = p.matchSeconds - this.time;
    let ph: Phase = this.time < p.gatherSeconds ? 'gather' : left <= p.sundownSeconds ? 'sundown' : 'shove';
    if (alive <= 1 && this.colours.length > 1) { ph = 'over'; this.winner = last; }
    else if (left <= 0) {
      ph = 'over';
      let best = -1, tie = false;
      for (const c of this.colours) {
        if (best < 0 || this.counts[c] > this.counts[best]) { best = c; tie = false; }
        else if (this.counts[c] === this.counts[best]) tie = true;
      }
      this.winner = tie ? -1 : best;
    }
    if (ph !== this.phase) {
      this.phase = ph;
      this.events.push({ type: 'phase', phase: ph });
      if (ph === 'over') {
        this.history.push([...this.counts, this.loose]);
        this.events.push({ type: 'end' });
      }
    }
  }

  /** A short fingerprint of the whole state, for checking that two machines agree. */
  hash(): number {
    let h = this.tick | 0;
    const mix = (v: number) => { h = Math.imul(h ^ v, 0x01000193); h ^= h >>> 15; };
    for (let i = 0; i < this.n; i++) {
      mix((this.x[i] * 4096) | 0); mix((this.y[i] * 4096) | 0);
      mix(this.colour[i]); mix((this.dye[i] * 65536) | 0);
    }
    for (const r of this.rams) { mix((r.x * 4096) | 0); mix((r.y * 4096) | 0); mix((r.cool * 1024) | 0); }
    mix(this.rng.s);
    return h >>> 0;
  }

  /** Every array that shapes the ticks to come (or the picture), in snapshot order. */
  private stateArrays(): (Float32Array | Uint8Array)[] {
    const all: (Float32Array | Uint8Array)[] = [
      this.x, this.y, this.px, this.py, this.vx, this.vy, this.wx, this.wy, this.jam, this.dye, this.calm, this.press,
      this.colour, this.running, this.swimming, this.friends, this.out, this.empty,
    ];
    for (const c of this.colours) all.push(this.dens[c], this.depth[c], this.flow[c]!.dist, this.flow[c]!.owner);
    return all;
  }

  /**
   * The whole state as bytes. A Sim built from the same setup and given these bytes carries on exactly
   * as this one would. Anything new that outlives a tick must be added here (tests/netsnapshot.test.ts notices).
   */
  snapshot(): Uint8Array {
    const arrays = this.stateArrays(), rows = this.history.length;
    let size = SNAP_HEAD + this.rams.length * 64 + rows * 20;
    for (const a of arrays) size += a.byteLength;
    const out = new Uint8Array(size), v = new DataView(out.buffer);
    [SNAP_MAGIC, this.n, this.tick, this.rng.s, PHASES.indexOf(this.phase), this.winner, this.rams.length, rows]
      .forEach((q, i) => v.setInt32(i * 4, q, true));
    let o = SNAP_HEAD;
    for (const r of this.rams) for (const q of [r.x, r.y, r.vx, r.vy, r.hx, r.hy, r.run, r.cool]) { v.setFloat64(o, q, true); o += 8; }
    for (const row of this.history) for (const q of row) { v.setInt32(o, q, true); o += 4; }
    for (const a of arrays) { out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), o); o += a.byteLength; }
    return out;
  }

  /** Take over a snapshot. Returns false, changing nothing, if it does not belong to a match like this one. */
  restore(s: Uint8Array): boolean {
    if (s.byteLength < SNAP_HEAD) return false;
    const v = new DataView(s.buffer, s.byteOffset, s.byteLength), head = (i: number) => v.getInt32(i * 4, true);
    const rows = head(7), arrays = this.stateArrays();
    if (head(0) !== SNAP_MAGIC || head(1) !== this.n || head(6) !== this.rams.length) return false;
    if (head(2) < 0 || !PHASES[head(4)] || head(5) < -1 || head(5) >= COLOURS || rows < 1 || rows > 100000) return false;
    let size = SNAP_HEAD + this.rams.length * 64 + rows * 20;
    for (const a of arrays) size += a.byteLength;
    if (s.byteLength !== size) return false;
    // It may have come from a stranger: refuse numbers that would index outside an array.
    let o = SNAP_HEAD;
    for (let i = 0; i < this.rams.length * 8; i++, o += 8) if (!Number.isFinite(v.getFloat64(o, true))) return false;
    o += rows * 20;
    for (const a of arrays) {
      if (a === this.colour) {
        for (let i = 0; i < this.n; i++) if (s[o + i] !== LOOSE && !this.colours.includes(s[o + i])) return false;
      } else if (a instanceof Float32Array && !this.colours.some((c) => this.flow[c]!.dist === a)) {
        for (let i = 0; i < a.length; i++) if (!Number.isFinite(v.getFloat32(o + i * 4, true))) return false;
      }
      o += a.byteLength;
    }

    this.tick = head(2);
    this.rng.s = head(3);
    this.phase = PHASES[head(4)];
    this.winner = head(5);
    this.events = [];
    o = SNAP_HEAD;
    const num = () => { const q = v.getFloat64(o, true); o += 8; return q; };
    for (const r of this.rams) {
      r.x = num(); r.y = num(); r.vx = num(); r.vy = num(); r.hx = num(); r.hy = num(); r.run = num(); r.cool = num();
    }
    this.history.length = 0;
    for (let k = 0; k < rows; k++) {
      const row: number[] = [];
      for (let i = 0; i < COLOURS + 1; i++) { row.push(v.getInt32(o, true)); o += 4; }
      this.history.push(row);
    }
    for (const a of arrays) { new Uint8Array(a.buffer, a.byteOffset, a.byteLength).set(s.subarray(o, o + a.byteLength)); o += a.byteLength; }
    for (const c of this.colours) this.flow[c]!.directions();
    this.terrain.setTime(this.time);
    this.recount();
    return true;
  }
}

/** Neighbour search cell, a little wider than any range used between two sheep. */
const CELL = 1.4;
/** No sheep's middle gets nearer the edge of the map than this. */
const EDGE = 0.4;
/** Side of a block in the coarse grid of flock depths, and how much passes between open blocks per round. */
export const BLOCK = 4;
const DAMP = 0.2;

const PHASES: Phase[] = ['gather', 'shove', 'sundown', 'over'];
const SNAP_MAGIC = 0x44495457;
const SNAP_HEAD = 32;
