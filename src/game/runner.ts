import type { Bot, MatchConfig } from '../contracts.ts';
import { DT } from '../sim/params.ts';
import { Sim, type RamInput } from '../sim/sim.ts';

export const STILL: RamInput = { x: 0, y: 0, bell: false };

/** Where the stick positions for each tick come from: this machine, or this machine plus the network. */
export interface InputSource {
  /** One input per seat for `tick`, or null if they have not all arrived yet (the match then waits). */
  take(tick: number): RamInput[] | null;
}

/** Owns a match and turns real time into fixed ticks. */
export class MatchRunner {
  readonly sim: Sim;
  readonly config: MatchConfig;
  private readonly source: InputSource;
  private readonly bots: (Bot | null)[];
  private acc = 0;
  paused = false;
  /** True while waiting on the network. */
  waiting = false;
  /** Called after every tick, with the events of that tick in sim.events. */
  onTick: (sim: Sim) => void = () => {};

  constructor(config: MatchConfig, source: InputSource, makeBot: (config: MatchConfig, seat: number) => Bot | null) {
    this.config = config;
    this.source = source;
    this.sim = new Sim({ ...config, rams: config.seats.map((s) => ({ colour: s.colour, spawn: s.spawn })) });
    this.bots = config.seats.map((s, i) => (s.driver.kind === 'bot' ? makeBot(config, i) : null));
    for (const b of this.bots) b?.ready?.(this.sim);
  }

  /**
   * Run as many ticks as `dt` real seconds call for. Returns how far we are into the next one, 0 to 1.
   * `most` is how many ticks may be made up at once, `keep` how many are still owed after waiting on the network.
   */
  advance(dt: number, most = 6, keep = 1): number {
    if (this.paused) return this.acc / DT;
    // After a long stall, carry on from here rather than racing to catch up.
    this.acc = Math.min(this.acc + dt, DT * most);
    this.waiting = false;
    while (this.acc >= DT && this.sim.phase !== 'over') {
      if (!this.tickOnce()) {
        this.waiting = true;
        this.acc = Math.min(this.acc, DT * keep);
        break;
      }
      this.acc -= DT;
    }
    return Math.min(1, this.acc / DT);
  }

  tickOnce(): boolean {
    const given = this.source.take(this.sim.tick);
    if (!given) return false;
    const all = this.config.seats.map((_, i) => this.bots[i]?.think(this.sim) ?? given[i] ?? STILL);
    this.sim.step(all);
    this.onTick(this.sim);
    return true;
  }
}
