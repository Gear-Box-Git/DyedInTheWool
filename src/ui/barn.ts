import { store } from './settings.ts';
import { ROWS, type BlanketData } from './knit.ts';

export const BARN_MAX = 60;
const KEY = 'ditw.barn';
/** What is written down for one blanket: about half a kilobyte. */
interface Packed { r: string; m: [number, string, number][]; w: number; n: string; t: number; h: string }

export function packBlanket(b: BlanketData): Packed {
  let s = '';
  for (const v of b.rows) s += String.fromCharCode(v);
  return { r: btoa(s), m: b.moments.map((m) => [Math.round(m.at * 1000), m.text, m.colour]), w: b.winner, n: b.mapName, t: b.when, h: b.title };
}
export function unpackBlanket(p: unknown): BlanketData | null {
  try {
    const q = p as Packed, s = atob(q.r);
    if (s.length !== ROWS * 4 || typeof q.t !== 'number') return null;
    return {
      rows: Uint8Array.from(s, (c) => c.charCodeAt(0)),
      moments: (Array.isArray(q.m) ? q.m : []).map(([at, text, colour]) => ({ at: at / 1000, text: String(text), colour: +colour & 7 })).filter((m) => m.colour <= 4),
      winner: q.w >= 0 && q.w <= 3 ? q.w : -1, mapName: String(q.n), when: q.t, title: String(q.h),
    };
  } catch { return null; }
}

/** Newest first. Kept in memory as well, so the barn works for the evening even where storage is blocked. */
export class Barn {
  private list: BlanketData[] | null = null;
  /** False once a blanket could not be written down. */
  saved = true;

  all(): BlanketData[] {
    if (!this.list) {
      const raw = store.get<unknown>(KEY, []);
      this.list = (Array.isArray(raw) ? raw : []).map(unpackBlanket).filter((b): b is BlanketData => b !== null).slice(0, BARN_MAX);
    }
    return this.list;
  }
  hang(b: BlanketData): void {
    const l = this.all();
    if (l.includes(b)) return;
    l.unshift(b);
    l.length = Math.min(l.length, BARN_MAX);
    this.write();
  }
  remove(b: BlanketData): void {
    this.list = this.all().filter((x) => x !== b);
    this.write();
  }
  private write(): void {
    // If the shelf is full, leave the oldest ones out of what is written down.
    let packed = this.all().map(packBlanket);
    this.saved = store.set(KEY, packed);
    while (!this.saved && packed.length > 1) {
      packed = packed.slice(0, Math.floor(packed.length * 0.7));
      this.saved = store.set(KEY, packed);
    }
  }
}
