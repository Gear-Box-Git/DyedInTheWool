import type { MatchConfig, RamInput } from '../contracts.ts';
import { MatchRunner } from '../game/runner.ts';
import { DT } from '../sim/params.ts';
import { Lockstep, type EndReason, type MakeBot, type Wire } from './lockstep.ts';

const WHY: Record<EndReason, string> = {
  'host-gone': 'The host has gone, so the match ends here.',
  dropped: 'Your line was silent for too long. A computer ram has your flock now.',
  disagree: 'The two machines could not agree about the sheep. Best start again.',
};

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
    if (quiet > 100) {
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
    this.lockstep.begin();
    this.alpha = this.runner.advance(((now - this.last) / 1000) * this.lockstep.pace);
    this.last = now;
    return this.alpha;
  }
  stop(text: string): void {
    if (this.over) return;
    this.endText = text;
    this.onEnd(text);
  }
}
