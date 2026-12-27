import type { Lead, MatchConfig, RamInput } from '../contracts.ts';
import { MatchRunner } from '../game/runner.ts';
import { DT } from '../sim/params.ts';
import { Lockstep, type EndReason, type MakeBot, type Wire } from './lockstep.ts';

const WHY: Record<EndReason, string> = {
  'host-gone': 'The host has gone, so the match ends here.',
  dropped: 'Your line was silent for too long. A computer ram has your flock now.',
  disagree: 'The two machines could not agree about the sheep. Best start again.',
};

/** A machine that is busy for longer than this at a stretch, in ticks, does make the others wait. */
const MAX_LAG = 18;

/** A match played over the network. Draw it like any other, from `runner.sim`. */
export class OnlineMatch {
  readonly config: MatchConfig;
  readonly runner: MatchRunner;
  readonly lockstep: Lockstep;
  /** The seat, and ram index, of the player at this machine. */
  readonly seat: number;
  readonly round: number;
  /** Plain words once the match cannot go on here. Not set when it simply runs its course. */
  endText = '';
  onEnd: (text: string) => void = () => {};
  private readonly startAt: number;
  private last: number;
  private drawn = performance.now();
  private alpha = 0;
  private overAt = 0;
  /** How far ahead of the shared match the local ram is drawn, in ticks. Follows the real delay smoothly. */
  private ahead = -1;
  /** Where the local ram was last thought to be at some tick to come, and what is left of a wrong guess. */
  private guess = { tick: -1, x: 0, y: 0 };
  private slip = { x: 0, y: 0 };
  private rang = -1;
  /** Ticks this machine was recently busy at a stretch, and since when. */
  private busy = 0;
  private busyAt = 0;

  constructor(o: { config: MatchConfig; seat: number; wires: Map<number, Wire>; host: boolean; round: number; read: () => RamInput; makeBot: MakeBot; startIn: number }) {
    this.config = o.config;
    this.seat = o.seat;
    this.round = o.round;
    // Computer rams are run by the lockstep, not the runner, so that they can start afresh after a resync.
    this.lockstep = new Lockstep(o);
    this.startAt = this.last = performance.now() + o.startIn;
    this.runner = new MatchRunner(o.config, this.lockstep, () => null);
    this.lockstep.attach(this.runner.sim);
    this.lockstep.onEnd = (why) => this.stop(WHY[why]);
  }

  /** Seconds until the first tick, 0 once it runs. */
  get countdown(): number {
    return Math.max(0, (this.startAt - performance.now()) / 1000);
  }
  get over(): boolean {
    return this.endText !== '' || this.runner.sim.phase === 'over';
  }
  /** Milliseconds between moving the stick and the ram answering in the shared match. */
  get delayMs(): number {
    return Math.round(this.lockstep.delay * DT * 1000);
  }
  /** Something to show when the match has been standing still for a moment, else ''. */
  get waitText(): string {
    if (this.over || this.countdown > 0 || this.lockstep.waited < 700) return '';
    if (this.lockstep.resyncing) return 'Counting the sheep again.';
    const n = this.lockstep.waitingFor().map((s) => this.config.seats[s].name);
    return n.length ? `Waiting for ${n.join(' and ')}.` : '';
  }

  /** Call once per drawn frame, with no time given: the match keeps its own clock. Returns alpha for GameView.render. */
  advance(): number {
    this.drawn = performance.now();
    this.lockstep.asleep = false;
    return this.go();
  }
  /** The steady beat. Plays on by itself when nobody is drawing: a hidden tab must not hold up the others. */
  pump(): void {
    const quiet = performance.now() - this.drawn;
    // Also when there is catching up to do: on a slow machine drawing alone comes round too seldom.
    if (quiet > 100 || (this.lockstep.lag > 0 && (this.runner.waiting || this.lockstep.behind > 3))) {
      this.lockstep.asleep = quiet > 1000 || (typeof document !== 'undefined' && document.hidden);
      this.go();
    }
    // The others may still need the last few sticks after the end, but not for ever.
    if (!this.over) this.overAt = performance.now();
    if (performance.now() - this.overAt < 10000) this.lockstep.pump();
  }
  private go(): number {
    const now = performance.now();
    if (now < this.startAt || this.over) return this.over ? 1 : 0;
    const { lockstep } = this, gap = (now - Math.max(this.last, this.startAt)) / 1000 / DT;
    lockstep.begin();
    // Remember for a second or two how long this machine tends to be busy at a stretch.
    const busy = gap > 3 && !lockstep.asleep ? Math.min(MAX_LAG, Math.ceil(gap)) : 0;
    if (busy >= this.busy) { this.busy = busy; this.busyAt = now; } else if (now - this.busyAt > 2000) { this.busy = Math.max(busy, this.busy - 2); this.busyAt = now; }
    lockstep.lag = this.busy;
    this.alpha = this.runner.advance(gap * DT * lockstep.pace, Math.max(6, this.busy + 2), Math.max(1, this.busy));
    this.last = now;
    return this.alpha;
  }
  /** Where the local ram will be when the stick that is read next takes effect. Steer from here. */
  foresee(): { x: number; y: number } {
    return this.lockstep.foresee();
  }
  /**
   * Where to draw the local ram, `alpha` into the next tick. It runs ahead of the shared match by as many ticks as sticks
   * take to be agreed, so it answers in the same frame. Call once per drawn frame.
   */
  lead(alpha: number, dt: number): Lead {
    const path = this.lockstep.path(), end = path.length - 1, { tick } = this.runner.sim, { guess, slip } = this;
    // When the delay changes the ram walks a little faster or slower for a moment instead of hopping.
    if (this.ahead < 0) this.ahead = end;
    else this.ahead += Math.max(-7.5 * dt, Math.min(7.5 * dt, end - this.ahead));
    const f = Math.max(0, alpha - 1 + this.ahead), i = Math.min(Math.floor(f), Math.max(0, end - 1)), a = path[i], b = path[Math.min(end, i + 1)], k = Math.min(2, f - i);
    // If the ground moved, or the host put us right, the road ahead has changed. Glide over to the new one.
    const old = guess.tick - tick;
    if (old >= 0 && old <= end) { slip.x += guess.x - path[old].x; slip.y += guess.y - path[old].y; }
    if (slip.x * slip.x + slip.y * slip.y > 25) slip.x = slip.y = 0;
    const fade = Math.exp(-9 * dt);
    slip.x *= fade; slip.y *= fade;
    this.guess = { tick: tick + end, x: path[end].x, y: path[end].y };
    let rang = false;
    for (let q = 1; q <= end; q++) if (path[q].rang && tick + q > this.rang) { rang = true; this.rang = tick + q; }
    return { ram: this.seat, x: a.x + (b.x - a.x) * k + slip.x, y: a.y + (b.y - a.y) * k + slip.y, hx: b.hx, hy: b.hy, rang };
  }
  stop(text: string): void {
    if (this.over) return;
    this.endText = text;
    this.onEnd(text);
  }
}
