import { tideWarning } from '../sim/mapdef.ts';
import { DT, TICK_RATE } from '../sim/params.ts';
import { LOOSE, type Phase, type Sim } from '../sim/sim.ts';

/** What one tick of a match sounds like, boiled down from thousands of sheep to a few numbers. Places are -1 left to 1 right. */
export interface Heard {
  /** Share of the sheep on the move and at a run, 0 to 1. The listener's own flock counts for most. */
  walk: number; run: number; walkPan: number;
  /** Shoving all told, 0 to 1, and where. */
  shove: number; shovePan: number;
  /** Loose sheep picked up this tick. */
  joins: number; joinPan: number;
  /** Rivals won over, sheep lost, and turns between other people's flocks. */
  won: number; lost: number; other: number; turnPan: number;
  /** Sheep a second really being gained (+) or lost (-) by the listener, once the to and fro of a front is taken out. */
  net: number;
  /** How nearly a surrounded rival has been swallowed, 0 to 1. Drives the rising pops. */
  closing: number;
  bells: { colour: number; pan: number; mine: boolean }[];
  /** Colours wiped out, and whether they were ours. */
  outs: { colour: number; mine: boolean }[];
  phase: Phase | null;
  end: boolean;
  /** Height of the water, how fast it is moving (+ is rising), and whether it is about to come in. */
  tide: number; tideRate: number; tideSoon: boolean;
  /** Sheep that have just fallen in. */
  splashes: number; splashPan: number;
}

/** Listens to a match. The slow part (looking at every sheep) is done ten times a second. */
export class Ear {
  readonly heard: Heard = {
    walk: 0, run: 0, walkPan: 0, shove: 0, shovePan: 0, joins: 0, joinPan: 0, won: 0, lost: 0, other: 0, turnPan: 0, closing: 0, net: 0,
    bells: [], outs: [], phase: null, end: false, tide: 0, tideRate: 0, tideSoon: false, splashes: 0, splashPan: 0,
  };
  private sim: Sim | null = null;
  private readonly fallen = new Float32Array(4);
  private swim = 0;
  private warned = false;

  /** Returns true when this is a match it has not heard before. */
  listen(sim: Sim, mine: number[]): boolean {
    const h = this.heard, fresh = sim !== this.sim, half = sim.map.w / 2;
    if (fresh) {
      this.sim = sim;
      this.fallen.fill(0);
      this.swim = 0;
      this.warned = false;
      h.walk = h.run = h.shove = h.closing = h.net = 0;
      h.tide = sim.terrain.tide;
    }
    let own = 0;
    for (const i of mine) if (sim.rams[i]) own |= 1 << sim.rams[i].colour;
    const watching = own === 0;
    const isMine = (c: number) => c !== LOOSE && (watching || (own >> c) & 1) !== 0;
    const pan = (x: number) => Math.max(-1, Math.min(1, x / half - 1));

    h.joins = h.won = h.lost = h.other = h.splashes = 0;
    h.bells.length = h.outs.length = 0;
    h.phase = null;
    h.end = false;
    let jx = 0, tx = 0, tn = 0;
    for (let c = 0; c < 4; c++) this.fallen[c] *= 1 - DT / 5;
    for (const e of sim.events) {
      switch (e.type) {
        case 'join': if (isMine(e.colour)) { h.joins++; jx += e.x; } break;
        case 'turn': {
          const w = !watching && isMine(e.colour) ? 'won' : !watching && isMine(e.from) ? 'lost' : 'other';
          h[w]++;
          // Won back counts against, so a front that sways to and fro is not mistaken for a ring closing.
          this.fallen[e.from]++;
          this.fallen[e.colour] = Math.max(0, this.fallen[e.colour] - 1);
          const k = w === 'other' && !watching ? 0.1 : 1;
          tx += e.x * k; tn += k;
          break;
        }
        case 'bell': h.bells.push({ colour: e.colour, pan: pan(e.x), mine: mine.includes(e.ram) || watching }); break;
        case 'out': h.outs.push({ colour: e.colour, mine: !watching && isMine(e.colour) }); break;
        case 'phase': h.phase = e.phase; break;
        case 'end': h.end = true; break;
      }
    }
    h.net += ((h.won - h.lost) * TICK_RATE - h.net) * 0.04;
    if (h.joins) h.joinPan = pan(jx / h.joins);
    if (tn) h.turnPan = pan(tx / tn);
    if (h.won || h.other || h.lost) {
      // Of all the rivals there were when this pile-up began, how many have come over?
      let best = 0;
      for (const c of sim.colours) {
        const f = this.fallen[c];
        if (!isMine(c) || watching) best = Math.max(best, (f / (f + sim.counts[c] + 1)) * Math.min(1, f / 12));
      }
      h.closing = best;
    }

    const tide = sim.terrain.tide;
    h.tideRate += ((tide - h.tide) * TICK_RATE - h.tideRate) * 0.2;
    h.tide = tide;
    h.tideSoon = false;
    if (sim.map.tide) {
      const left = tideWarning(sim.map.tide, sim.time), soon = left > 0 && left <= 5;
      h.tideSoon = soon && !this.warned;
      this.warned = soon;
    }

    if (fresh || sim.tick % 3 === 0) this.crowd(sim, isMine, pan);
    return fresh;
  }

  private crowd(sim: Sim, isMine: (c: number) => boolean, pan: (x: number) => number): void {
    const h = this.heard, { n, vx, vy, colour, press, x, running, swimming } = sim;
    let all = 0, walk = 0, run = 0, wx = 0, sh = 0, sx = 0, sw = 0, swx = 0;
    const w = [0, 1, 2, 3].map((c) => (isMine(c) ? 1 : 0.3));
    for (let i = 0; i < n; i++) {
      const c = colour[i];
      if (swimming[i]) { sw++; swx += x[i]; }
      if (c === LOOSE) continue;
      const k = w[c], v2 = vx[i] * vx[i] + vy[i] * vy[i];
      all += k;
      if (v2 > 4) { walk += k; wx += x[i] * k; if (running[i] && v2 > 49) run += k; }
      const p = press[i];
      if (p > 0.05) { sh += p * k; sx += x[i] * p * k; }
    }
    // A big flock moving is louder than a small one, but ten times the sheep is not ten times the noise.
    const crowd = Math.min(1, Math.sqrt(all / 900));
    h.walk = all ? (walk / all) * crowd : 0;
    h.run = all ? (run / all) * crowd : 0;
    if (walk) h.walkPan = pan(wx / walk);
    h.shove = 1 - Math.exp(-sh / 60);
    if (sh > 0.01) h.shovePan = pan(sx / sh);
    if (sw > this.swim) { h.splashes = sw - this.swim; h.splashPan = pan(swx / sw); }
    this.swim = sw;
  }
}
