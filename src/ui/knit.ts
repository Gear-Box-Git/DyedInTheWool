/** What a match looks like as knitting. Numbers only, no drawing, so it can be tested and stored. */
import { FLOCKS } from '../contracts.ts';

/** Columns of history left to right. Always this order, so two blankets can be compared. 4 is undyed wool. */
export const ORDER = [0, 4, 2, 3, 1] as const;
export const ROWS = 72;
export const COLS = 124;

export interface Moment { at: number; text: string; colour: number }
export interface BlanketData {
  /** ROWS x 4 bytes: where each colour ends across the row, 0 to 255. The last colour always ends at the edge. */
  rows: Uint8Array;
  moments: Moment[];
  /** Winning flock, or -1 for a dead heat. */
  winner: number;
  mapName: string;
  /** Milliseconds, local clock. */
  when: number;
  /** Who won, in words. */
  title: string;
}

/** Turn flock sizes over time into rows of knitting. */
export function weave(history: ArrayLike<ArrayLike<number>>): Uint8Array {
  const out = new Uint8Array(ROWS * 4), n = history.length;
  for (let r = 0; r < ROWS; r++) {
    // Average the seconds this row covers. The last row is the final count, exactly.
    const a = Math.min(n - 1, Math.floor((r / ROWS) * n)), b = r === ROWS - 1 ? n : Math.max(a + 1, Math.floor(((r + 1) / ROWS) * n));
    const from = r === ROWS - 1 ? n - 1 : a;
    const sum = [0, 0, 0, 0, 0];
    for (let t = Math.max(0, from); t < b; t++) for (let k = 0; k < 5; k++) sum[k] += history[t][k];
    const total = sum.reduce((p, q) => p + q, 0) || 1;
    let run = 0;
    for (let k = 0; k < 4; k++) {
      run += sum[ORDER[k]];
      out[r * 4 + k] = Math.round((run / total) * 255);
    }
  }
  return out;
}
/** The colour of one stitch: 0 to 3 a flock, 4 undyed. */
export function stitchAt(rows: Uint8Array, row: number, col: number, cols = COLS): number {
  const v = ((col + 0.5) / cols) * 255;
  for (let k = 0; k < 4; k++) if (v < rows[row * 4 + k]) return ORDER[k];
  return ORDER[4];
}

/** The turning points worth a label. */
export function findMoments(history: ArrayLike<ArrayLike<number>>, sundown = -1): Moment[] {
  const n = history.length, name = (c: number) => { const s = FLOCKS[c].dye; return s[0].toUpperCase() + s.slice(1); };
  const found: (Moment & { weight: number })[] = [];
  const leader = (t: number) => {
    let best = -1, top = 0, second = 0;
    for (let c = 0; c < 4; c++) {
      const v = history[t][c];
      if (v > top) { second = top; top = v; best = c; } else if (v > second) second = v;
    }
    return top - second > Math.max(4, top * 0.03) ? best : -1;
  };
  let lead = -1, cand = -1, since = 0;
  for (let t = 0; t < n; t++) {
    const l = leader(t);
    if (l !== cand) { cand = l; since = t; }
    // It has to last a little, or it was only a scuffle. A lead at the very end counts whatever its age.
    if (cand >= 0 && cand !== lead && (t - since >= 6 || (t === n - 1 && lead >= 0))) {
      if (lead >= 0) found.push({ at: since / Math.max(1, n - 1), text: `${name(cand)} takes the lead`, colour: cand, weight: 2 + since / n });
      lead = cand;
    }
  }
  for (let c = 0; c < 4; c++) {
    if (!history[0]?.[c]) continue;
    let t = n - 1;
    while (t >= 0 && !history[t][c]) t--;
    if (t < n - 1) found.push({ at: (t + 1) / Math.max(1, n - 1), text: `${name(c)} is wiped out`, colour: c, weight: 5 });
  }
  if (sundown > 0 && sundown < n - 1) found.push({ at: sundown / (n - 1), text: 'Sundown', colour: 4, weight: 3 });
  // Keep the best few, with room between them.
  const kept: typeof found = [];
  for (const m of found.sort((p, q) => q.weight - p.weight)) if (kept.length < 5 && !kept.some((k) => k.text === m.text && Math.abs(k.at - m.at) < 0.2)) kept.push(m);
  return kept.sort((p, q) => p.at - q.at).map(({ at, text, colour }) => ({ at, text, colour }));
}
