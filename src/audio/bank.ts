import * as S from './synth.ts';

export interface Recipe { name: string; sr: number; make: (sr: number) => S.Work; loop?: boolean; raw?: boolean }
export interface Clip { data: Float32Array<ArrayBuffer>; sr: number; loop: boolean }

/** Most sounds have nothing above 12 kHz worth keeping, so they are made at a thriftier rate. */
const LO = 32000, HI = 48000;
/** Every clip is levelled to this (loudest 50 ms, bass discounted), so the mix is one table of decibels. */
export const LEVEL = 0.12;

/** Ram bells: Madder, Woad, Weld, Orchil. All in D, like the music, so any mixture of them sounds meant. */
export const BELL_HZ = [78, 74, 81, 76].map(S.midiHz);

export const BLEATS: S.Voice[] = [
  // Ewes
  { hz: 236, secs: 0.72, wob: 8.6, deep: 0.8, size: 1, open: 1, fall: 3, seed: 11 },
  { hz: 262, secs: 0.95, wob: 7.6, deep: 0.95, size: 1.02, open: 0.9, fall: 4, seed: 12 },
  { hz: 218, secs: 0.6, wob: 10.2, deep: 0.7, size: 0.96, open: 1, fall: 2, seed: 13 },
  { hz: 285, secs: 0.8, wob: 9.4, deep: 0.85, size: 1.05, open: 0.8, fall: 5, seed: 14 },
  { hz: 247, secs: 1.2, wob: 7.1, deep: 1, size: 1, open: 0.95, fall: 5, seed: 15 },
  { hz: 228, secs: 0.38, wob: 11, deep: 0.5, size: 1, open: 0.85, fall: 1, seed: 16 },
  // Lambs
  { hz: 415, secs: 0.5, wob: 10.5, deep: 0.65, size: 1.2, open: 1, fall: 2, seed: 21 },
  { hz: 460, secs: 0.36, wob: 12, deep: 0.5, size: 1.24, open: 0.9, fall: -2, seed: 22 },
  { hz: 380, secs: 0.78, wob: 9, deep: 0.8, size: 1.16, open: 0.95, fall: 4, seed: 23 },
  // Big old rams
  { hz: 142, secs: 0.85, wob: 8, deep: 0.8, size: 0.86, open: 0.9, fall: 2, seed: 31 },
  { hz: 124, secs: 0.55, wob: 9.5, deep: 0.65, size: 0.82, open: 0.75, fall: 1, seed: 32 },
  // Mouth full of grass
  { hz: 205, secs: 0.55, wob: 9, deep: 0.5, size: 0.95, open: 0.22, fall: 3, seed: 41 },
  { hz: 178, secs: 0.8, wob: 7.5, deep: 0.7, size: 0.92, open: 0.3, fall: 4, seed: 42 },
];
export const GRUMBLES: S.Voice[] = [
  { hz: 118, secs: 0.5, wob: 12, deep: 0.75, size: 0.85, open: 0.3, fall: 3, seed: 51 },
  { hz: 146, secs: 0.38, wob: 10, deep: 0.6, size: 0.9, open: 0.4, fall: -2, seed: 52 },
  { hz: 104, secs: 0.75, wob: 13.5, deep: 0.85, size: 0.8, open: 0.25, fall: 2, seed: 53 },
];

/** Sampled notes: lowest and highest root, three semitones apart. */
export const RANGES = { guitar: [43, 67], cittern: [62, 86], whistle: [62, 95], fiddle: [55, 85] } as const;
export type Pitched = keyof typeof RANGES;

const LISTED: Recipe[] = [];
const add = (name: string, make: Recipe['make'], sr = LO, more: Partial<Recipe> = {}) => LISTED.push({ name, sr, make, ...more });

// Order is the order they are made in, so what is needed first comes first.
add('wood0', (r) => S.wood(r, 500, 0.022, 1)); add('wood1', (r) => S.wood(r, 740, 0.02, 2)); add('wood2', (r) => S.wood(r, 990, 0.018, 3));
add('fuff0', (r) => S.fuff(r, 1)); add('fuff1', (r) => S.fuff(r, 2)); add('fuff2', (r) => S.fuff(r, 3));
for (let m = RANGES.guitar[0]; m <= RANGES.guitar[1]; m += 3) add(`guitar${m}`, (r) => S.pluck(r, m, 0.75, 2, m));
for (let m = RANGES.cittern[0]; m <= RANGES.cittern[1]; m += 3) add(`cittern${m}`, (r) => S.pluck(r, m, 0.3, 1.5, m + 100));
BELL_HZ.forEach((hz, i) => add(`bell${i}`, (r) => S.ramBell(r, hz, i + 1), HI));
add('valleyL', (r) => S.valley(r, 1.1, 1), HI, { raw: true }); add('valleyR', (r) => S.valley(r, 1.1, 2), HI, { raw: true });
BLEATS.forEach((v, i) => add(`baa${i}`, (r) => S.bleat(r, v)));
add('drumlow', (r) => S.drum(r, 84, 0.16, 0.15, 1)); add('drummid', (r) => S.drum(r, 122, 0.09, 0.4, 2)); add('drumtip', (r) => S.drum(r, 196, 0.045, 0.8, 3));
add('spoon', (r) => S.wood(r, 1650, 0.011, 4));
for (let m = RANGES.whistle[0]; m <= RANGES.whistle[1]; m += 3) add(`whistle${m}`, (r) => S.whistle(r, m, 2.7, m));
for (let m = RANGES.fiddle[0]; m <= RANGES.fiddle[1]; m += 3) add(`fiddle${m}`, (r) => S.fiddle(r, m, 2.7, m));
[330, 660, 1320].forEach((hz, i) => add(`pop${i}`, (r) => S.pop(r, hz, i + 1), HI));
add('pod', (r) => S.pop(r, 200, 5, true));
for (let i = 0; i < 4; i++) add(`thud${i}`, (r) => S.woolThud(r, 60 + i));
GRUMBLES.forEach((v, i) => add(`grumble${i}`, (r) => S.bleat(r, v)));
add('walk', (r) => S.hooves(r, 6, 26, 0.6, 1), LO, { loop: true });
add('run', (r) => S.hooves(r, 5.3, 48, 1, 2), LO, { loop: true });
add('scrum', (r) => S.scrum(r, 6.7), LO, { loop: true });
add('chime', (r) => S.chime(r, S.midiHz(86)), HI);
add('church', (r) => S.churchBell(r, S.midiHz(59)));
add('horn', (r) => S.shellHorn(r, S.midiHz(50)));
add('water', (r) => S.water(r, 7.1), LO, { loop: true });
add('splash0', (r) => S.splash(r, 1)); add('splash1', (r) => S.splash(r, 2));

export const RECIPES: readonly Recipe[] = LISTED;

function level(d: Float32Array, sr: number): void {
  const k = LEVEL / (S.loudness(d, sr) || 1);
  for (let i = 0; i < d.length; i++) d[i] *= k;
}

/** Makes every clip in turn. Call next() for as long as there is time to spare. */
export function* bake(put: (name: string, clip: Clip) => void): Generator<void, void, void> {
  for (const r of RECIPES) {
    const data = (yield* r.make(r.sr)) as Float32Array<ArrayBuffer>;
    if (!r.raw) level(data, r.sr);
    put(r.name, { data, sr: r.sr, loop: !!r.loop });
    yield;
  }
}
export function bakeAll(): Map<string, Clip> {
  const m = new Map<string, Clip>();
  for (const _ of bake((k, c) => m.set(k, c)));
  return m;
}
