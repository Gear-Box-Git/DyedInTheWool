import type { Quality } from '../contracts.ts';

const ORDER: Quality[] = ['low', 'medium', 'high'];
/** Frames this slow (ms, the middle one of a batch) mean the picture is too much for this machine. */
const SLOW = 24;
/** Only a machine that hardly ever misses 60 a second is offered more. */
const SMOOTH = 17.6, STEADY = 21;

/**
 * Picks the quality by watching real frame times. Steps down as soon as a batch of frames is clearly slow. Steps up
 * once at a time, only when asked between matches, and never back to a level that was too slow before.
 */
export class AutoQuality {
  /** The best level not known to be too slow. */
  private top = 2;
  private batch: number[] = [];
  private skip = 0;
  private good = 0;
  private bad = 0;
  now: Quality;

  constructor(start: Quality, top: Quality = 'high') {
    this.top = Math.max(ORDER.indexOf(start), ORDER.indexOf(top));
    this.now = start;
    this.settle();
  }
  get best(): Quality { return ORDER[this.top]; }

  /** Ignore the next moment: a match is being built, or the tab was away. */
  settle(ms = 900): void {
    this.skip = ms;
    this.batch.length = 0;
    this.bad = 0;
  }

  /** One frame took this long. Returns a lower quality when it is time to change to one. */
  frame(ms: number): Quality | null {
    // A gap this long is a hidden tab or a hitch, not a slow picture.
    if (!(ms > 0) || ms > 400) { this.settle(400); return null; }
    if (this.skip > 0) { this.skip -= ms; return null; }
    this.batch.push(ms);
    if (this.batch.length < 45) return null;
    const s = this.batch.sort((a, b) => a - b), mid = s[22], late = s[40];
    this.batch = [];
    if (mid > SLOW) {
      this.good = 0;
      // One slow batch may be something else on the machine. Two in a row, or a very slow one, is not.
      this.bad += mid > SLOW * 2 ? 2 : 1;
      const i = ORDER.indexOf(this.now);
      if (this.bad >= 2 && i > 0) {
        this.top = i - 1;
        this.now = ORDER[i - 1];
        this.settle();
        return this.now;
      }
    } else {
      this.bad = 0;
      this.good = mid < SMOOTH && late < STEADY ? this.good + 1 : 0;
    }
    return null;
  }

  /** Between matches, where a change is not seen: a better quality if everything has run smoothly for a while. */
  raise(): Quality | null {
    const i = ORDER.indexOf(this.now);
    if (this.good < 10 || i >= this.top) return null;
    this.good = 0;
    this.now = ORDER[i + 1];
    this.settle();
    return this.now;
  }
}
