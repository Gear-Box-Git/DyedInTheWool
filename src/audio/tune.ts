import { Dice } from './synth.ts';
import type { Pitched } from './bank.ts';

/**
 * "The Flock Comes Down": the game's own tune, in D, in jig time (six eighths to a bar), and the little
 * band that plays it. Written for this game. A bar at a time comes out as plain notes; the engine plays them.
 *
 * Notation: C D E F G A B is the octave from middle C, c d e the one above, c' above that, C, below.
 * F and C are always sharp unless written =C or =c. A number is how many eighths; z is a rest.
 */
export type Track = 'menu' | 'match' | 'sundown' | 'blanket';
export type Layer = 'base' | 'lead' | 'drum' | 'drive' | 'heat';
export type Inst = Pitched | 'drumlow' | 'drummid' | 'drumtip' | 'spoon';
export interface Note {
  /** Start and length, in eighths from the start of the bar. */
  at: number; len: number;
  midi: number; vel: number;
  inst: Inst; layer: Layer;
}
interface Part { tune: string[]; chords: string[] }

export const PARTS: Record<string, Part> = {
  A: {
    tune: ['F2 A B2 A', 'd3 A3', 'B2 G E2 G', 'A4 z2', 'F2 A B2 d', 'e3 d2 B', 'A2 F E2 F', 'D4 z2'],
    chords: ['D', 'D', 'Em', 'A', 'D', 'G', 'A', 'D'],
  },
  A2: {
    tune: ['F2 A B2 A', 'd2 e f3', 'e2 d B2 d', 'A4 F E', 'G2 B A2 F', 'E2 F G2 B', 'A2 F E2 D', 'D4 z2'],
    chords: ['D', 'Bm', 'G', 'D', 'G', 'Em', 'A', 'D'],
  },
  B: {
    tune: ['f2 e d2 B', 'A2 B d3', 'e2 d B2 A', 'F3 A3', 'f2 e d2 e', 'f2 a g2 f', 'e2 d c2 d', 'B4 z2'],
    chords: ['Bm', 'D', 'Em', 'D', 'Bm', 'D', 'A', 'Bm'],
  },
  B2: {
    tune: ['b2 a f2 d', 'e2 f d3', 'c2 d e2 g', 'f3 d3', 'B2 d G2 B', 'A2 d F2 A', 'G2 F E2 C', 'D4 z2'],
    chords: ['Bm', 'G', 'A', 'D', 'G', 'D', 'A', 'D'],
  },
  C: {
    tune: ['G3 B2 d', '=c3 e3', 'd2 B A2 G', 'A4 F2', 'G3 B2 d', 'e2 g e2 d', 'B2 A G2 E', 'E4 z2'],
    chords: ['G', 'C', 'G', 'D', 'G', 'C', 'Em', 'A'],
  },
  S: {
    tune: ['B2 d f2 d', 'e2 c A3', 'B2 d f2 a', 'g2 f e3', 'f2 d B2 d', 'c2 e A2 c', 'd2 B A2 F', 'B4 z2'],
    chords: ['Bm', 'A', 'Bm', 'Em', 'Bm', 'A', 'G', 'Bm'],
  },
  T: {
    tune: ['b3 a2 f', 'g2 f e2 d', 'c2 d e2 g', 'f3 d3', 'G2 B d2 g', 'f2 d A2 d', 'e2 d c2 A', 'B4 z2'],
    chords: ['Bm', 'Em', 'A', 'D', 'G', 'D', 'A', 'Bm'],
  },
  /** Just strumming, to let the tune breathe. */
  R: { tune: ['z6', 'z6', 'z6', 'z6'], chords: ['D', 'G', 'Bm', 'A'] },
  Rb: { tune: ['z6', 'z6'], chords: ['Bm', 'Bm'] },
};

const STEP: Record<string, number> = { C: 61, D: 62, E: 64, F: 66, G: 67, A: 69, B: 71 };
export function parseBar(bar: string): { at: number; len: number; midi: number }[] {
  const out: { at: number; len: number; midi: number }[] = [];
  let at = 0;
  for (const tok of bar.trim().split(/\s+/)) {
    const m = /^(=?)([A-Ga-gz])([',]*)(\d*)$/.exec(tok);
    if (!m) throw new Error(`Bad note ${tok}`);
    const len = Number(m[4] || 1);
    if (m[2] !== 'z') {
      let n = STEP[m[2].toUpperCase()] - (m[1] ? 1 : 0) + (m[2] >= 'a' ? 12 : 0);
      for (const c of m[3]) n += c === "'" ? 12 : -12;
      out.push({ at, len, midi: n });
    }
    at += len;
  }
  return out;
}

/** Low to high, as they fall under the hand. */
const CHORDS: Record<string, number[]> = {
  D: [50, 57, 62, 66], G: [43, 55, 59, 62], A: [45, 57, 61, 64], Bm: [47, 54, 59, 62], Em: [52, 55, 59, 64], C: [48, 55, 60, 64],
};

type Lead = Pitched | '';
/** One line of the running order: which part, who has the tune, and who (if anyone) holds long notes under it. */
type Row = [part: string, lead: Lead, under?: 'fiddle' | 'whistle' | ''];
interface Piece {
  /** Main beats (three eighths) a minute. */
  bpm: number;
  /** Orders for alternate times round, so it is a good while before anything comes back the same. */
  laps: Row[][];
}
export const PIECES: Record<Track, Piece> = {
  menu: {
    bpm: 80,
    laps: [
      [['R', ''], ['A', 'cittern'], ['A2', 'whistle'], ['B', 'whistle', 'fiddle'], ['B2', 'cittern', 'fiddle'], ['R', ''], ['C', 'fiddle'], ['A2', 'whistle', 'fiddle'], ['R', '', 'fiddle']],
      [['A', 'whistle'], ['A2', 'cittern', 'fiddle'], ['C', 'whistle'], ['R', ''], ['B', 'fiddle'], ['B2', 'whistle', 'fiddle'], ['A', 'cittern'], ['R', '']],
    ],
  },
  match: {
    bpm: 104,
    laps: [
      [['R', ''], ['A', 'whistle'], ['A2', 'whistle', 'fiddle'], ['R', ''], ['B', 'fiddle'], ['B2', 'whistle', 'fiddle'], ['R', ''], ['R', '', 'fiddle'], ['C', 'cittern'], ['C', 'fiddle'], ['A', 'cittern'], ['A2', 'whistle', 'fiddle']],
      [['R', ''], ['C', 'whistle'], ['B', 'cittern', 'fiddle'], ['B2', 'fiddle'], ['R', ''], ['A', 'fiddle'], ['A2', 'cittern', 'fiddle'], ['R', '', 'fiddle'], ['R', ''], ['B', 'whistle'], ['B2', 'whistle', 'fiddle']],
    ],
  },
  sundown: {
    bpm: 126,
    laps: [
      [['Rb', ''], ['S', 'fiddle'], ['S', 'whistle', 'fiddle'], ['T', 'fiddle'], ['T', 'whistle', 'fiddle'], ['A2', 'whistle', 'fiddle'], ['B2', 'fiddle'], ['S', 'whistle', 'fiddle'], ['T', 'whistle', 'fiddle']],
      [['Rb', '', 'fiddle'], ['S', 'cittern', 'fiddle'], ['T', 'fiddle'], ['B', 'whistle', 'fiddle'], ['B2', 'whistle', 'fiddle']],
    ],
  },
  blanket: {
    bpm: 52,
    laps: [
      [['R', ''], ['A', 'cittern'], ['B', 'whistle', 'fiddle'], ['R', '', 'fiddle'], ['A2', 'whistle', 'fiddle']],
      [['C', 'cittern', 'fiddle'], ['A', 'whistle'], ['R', ''], ['B2', 'whistle', 'fiddle'], ['A2', 'cittern', 'fiddle']],
    ],
  },
};
export const barSeconds = (t: Track): number => 120 / PIECES[t].bpm;

/** Jig lilt: the middle notes of each three hang back a touch. */
const lilt = (at: number): number => {
  const beat = Math.floor(at / 3) * 3, r = at - beat;
  return beat + r + (r > 0 ? 0.09 * (r < 1.5 ? 1 : 0.6) : 0);
};

/** Plays one track from the top, for ever. Call bar() for each bar in turn. */
export class Band {
  readonly track: Track;
  private readonly d: Dice;
  private lap = 0; private row = 0; private k = 0;
  private hold = 66;
  constructor(track: Track, seed: number) { this.track = track; this.d = new Dice(seed); }

  bar(): Note[] {
    const { d, track } = this, laps = PIECES[track].laps, order = laps[this.lap % laps.length];
    const [name, lead, under] = order[this.row], part = PARTS[name], k = this.k;
    const out: Note[] = [], chord = CHORDS[part.chords[k]], last = k === part.tune.length - 1;
    const put = (at: number, len: number, midi: number, vel: number, inst: Inst, layer: Layer) =>
      out.push({ at: Math.max(0, lilt(at) + d.noise() * 0.018), len, midi, vel: vel * d.range(0.9, 1.08), inst, layer });

    if (lead) this.sing(parseBar(part.tune[k]), lead, put, chord);
    this.strum(chord, put, last);
    if (under) {
      // Whichever note of the chord is nearest to the one before, so the line hardly moves.
      const pick = chord.flatMap((n) => [n - 12, n, n + 12]).filter((n) => n >= 57 && n <= 69).sort((a, b) => Math.abs(a - this.hold) - Math.abs(b - this.hold))[0];
      this.hold = pick;
      put(0, 6.1, pick, 0.5, under, track === 'match' ? 'drive' : 'lead');
    }
    this.beat(put, last);
    if (track === 'match' || track === 'sundown') this.press(chord, put);

    if (++this.k === part.tune.length) {
      this.k = 0;
      if (++this.row === order.length) { this.row = 0; this.lap++; }
    }
    return out;
  }

  private sing(notes: { at: number; len: number; midi: number }[], lead: Pitched, put: (...a: [number, number, number, number, Inst, Layer]) => void, chord: number[]): void {
    const { d, track } = this, slow = track === 'blanket';
    // In the thick of a match the whistle goes up top, where it carries over the hooves.
    const up = lead === 'whistle' && (track === 'match' || track === 'sundown') ? 12 : 0;
    notes.forEach((n, i) => {
      const strong = n.at % 3 === 0, v = strong ? 0.95 : 0.78, next = notes[i + 1];
      const m = Math.min(n.midi + up, 95);
      if (lead !== 'cittern' && strong && n.len >= 2 && n.at > 0 && d.next() < (slow ? 0.12 : 0.22)) {
        // A quick flick of the finger from the note above.
        put(n.at - 0.02, 0.3, m + stepUp(n.midi), 0.5, lead, 'lead');
        put(n.at + 0.28, n.len - 0.3, m, v, lead, 'lead');
      } else if (this.lap > 0 && n.len === 2 && next && Math.abs(next.midi - n.midi) >= 3 && Math.abs(next.midi - n.midi) <= 5 && d.next() < 0.4) {
        // Second time round, fill some of the gaps on the way to the next note.
        put(n.at, 1, m, v, lead, 'lead');
        put(n.at + 1, 1, next.midi > n.midi ? m + stepUp(n.midi) : m - stepDown(n.midi), 0.62, lead, 'lead');
      } else put(n.at, n.len, m, v, lead, 'lead');
      if (lead === 'cittern' && n.at === 0 && n.len >= 2) {
        const low = chord.filter((c) => c < n.midi - 2).pop();
        if (low) put(n.at + 0.05, 3, low, 0.4, 'guitar', 'lead');
      }
    });
  }

  private strum(ch: number[], put: (...a: [number, number, number, number, Inst, Layer]) => void, last: boolean): void {
    const { d, track } = this, g = (at: number, i: number, v: number, len = 3) => put(at, len, ch[i], v, 'guitar', 'base');
    if (track === 'blanket') {
      g(0, 0, 0.8, 6); g(1.5, 1, 0.45, 5); g(3, 2, 0.5, 4);
      if (d.next() < 0.7) g(4.5, 3, 0.42, 3);
      return;
    }
    const pat = last ? 3 : Math.floor(d.next() * 3);
    g(0, 0, 0.9, 5);
    if (pat === 0) { g(1, 2, 0.4); g(2, 3, 0.5); g(3, 1, 0.65); g(4, 2, 0.4); g(5, 3, 0.45); }
    else if (pat === 1) { g(2, 2, 0.5); g(3, 1, 0.62); g(4, 3, 0.45); g(5, 2, 0.45); }
    else if (pat === 2) { g(1, 1, 0.42); g(2, 2, 0.45); g(3, 3, 0.6); g(5, 2, 0.45); }
    else { g(1, 1, 0.45); g(1.12, 2, 0.45); g(3, 2, 0.6); g(3.1, 3, 0.55); }
  }

  private beat(put: (...a: [number, number, number, number, Inst, Layer]) => void, last: boolean): void {
    const { d, track } = this, h = (at: number, w: Inst, v: number) => put(at, 1, 60, v, w, 'drum');
    if (track === 'blanket') return;
    h(0, 'drumlow', 0.9);
    if (track === 'menu') { h(3, 'drummid', 0.4); if (d.next() < 0.4) h(5, 'drumtip', 0.25); return; }
    h(2, 'drumtip', 0.3); h(3, 'drummid', 0.65); h(5, 'drumtip', 0.35);
    if (last) { h(4, 'drummid', 0.5); h(4.5, 'drumtip', 0.45); h(5.5, 'drummid', 0.5); }
    else if (d.next() < 0.35) h(4, 'drumtip', 0.3);
  }

  /** The extra players who join in when the shoving starts. */
  private press(ch: number[], put: (...a: [number, number, number, number, Inst, Layer]) => void): void {
    const { d } = this;
    for (const at of [0, 1, 2, 3, 4, 5]) put(at, 1, 60, at % 3 === 0 ? 0.8 : at % 3 === 2 ? 0.55 : 0.35, at === 0 ? 'drumlow' : at === 3 ? 'drummid' : 'drumtip', 'drive');
    // Short digs on the fiddle, off the beat.
    for (const at of [2, 5]) { put(at, 0.8, ch[2], 0.5, 'fiddle', 'heat'); put(at, 0.8, ch[3], 0.42, 'fiddle', 'heat'); }
    if (d.next() < 0.6) put(3, 0.8, ch[2], 0.35, 'fiddle', 'heat');
    for (const at of [0, 2, 3, 5]) put(at, 1, 60, at % 3 === 0 ? 0.6 : 0.4, 'spoon', 'heat');
  }
}

const SCALE = [2, 4, 6, 7, 9, 11, 13];
/** Semitones to the next note of D major. */
export function stepUp(m: number): number {
  for (let s = 1; s < 4; s++) if (SCALE.includes((m + s) % 12) || SCALE.includes(((m + s) % 12) + 12)) return s;
  return 2;
}
export function stepDown(m: number): number {
  for (let s = 1; s < 4; s++) if (SCALE.includes((m - s) % 12) || SCALE.includes(((m - s) % 12) + 12)) return s;
  return 2;
}
