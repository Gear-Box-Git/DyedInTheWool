/**
 * Raw sound making: plain arithmetic into Float32Arrays, no WebAudio. Everything that takes a while is a
 * generator that yields every few thousand samples, so the caller can spread the work over many frames.
 */
export type Work = Generator<void, Float32Array, void>;
const TAU = Math.PI * 2;
const CHUNK = 4096;

export const midiHz = (m: number): number => 440 * 2 ** ((m - 69) / 12);

/** Small seeded noise source, so a sound comes out the same every time. */
export class Dice {
  private s: number;
  constructor(seed: number) { this.s = (seed * 2654435761) >>> 0 || 1; }
  /** 0 to 1 */
  next(): number {
    let x = this.s;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.s = x >>> 0;
    return this.s / 4294967296;
  }
  /** -1 to 1 */
  noise(): number { return this.next() * 2 - 1; }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
}

/** Two-pole filter. */
export class Biquad {
  private b0 = 1; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0;
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  constructor(kind: 'lp' | 'hp' | 'bp', f: number, q: number, sr: number) { this.set(kind, f, q, sr); }
  set(kind: 'lp' | 'hp' | 'bp', f: number, q: number, sr: number): void {
    const w = (TAU * Math.min(f, sr * 0.47)) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    if (kind === 'bp') { this.b0 = al / a0; this.b1 = 0; this.b2 = -al / a0; }
    else {
      const k = kind === 'lp' ? 1 - c : 1 + c;
      this.b0 = k / 2 / a0; this.b1 = (kind === 'lp' ? k : -k) / a0; this.b2 = this.b0;
    }
    this.a1 = (-2 * c) / a0; this.a2 = (1 - al) / a0;
  }
  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

const make = (sr: number, secs: number): Float32Array => new Float32Array(Math.ceil(sr * secs));

/** Add one dying sine. `tau` is the time in seconds to fall to 1/e. With `wrap` the tail runs on into the start. */
function partial(out: Float32Array, sr: number, at: number, hz: number, amp: number, tau: number, wrap = false): void {
  if (hz > sr * 0.45) return;
  const w = (TAU * hz) / sr, r = Math.exp(-1 / (tau * sr)), k = 2 * r * Math.cos(w), r2 = r * r;
  let a = 0, b = amp * Math.sin(w), i = Math.floor(at * sr);
  const len = Math.floor(tau * 8 * sr), n = out.length;
  for (let j = 0; j < len; j++, i++) {
    if (i >= n) { if (!wrap) return; i -= n; }
    out[i] += a;
    const c = k * b - r2 * a;
    a = b; b = c;
  }
}

/** Add a dying puff of filtered noise with a soft start. */
function puff(out: Float32Array, sr: number, d: Dice, at: number, amp: number, tau: number, lo: number, hi: number, attack = 0.002, wrap = false): void {
  const f = new Biquad('lp', hi, 0.7, sr), g = new Biquad('hp', lo, 0.7, sr);
  const len = Math.floor((attack + tau * 7) * sr), n = out.length;
  let i = Math.floor(at * sr);
  for (let j = 0; j < len; j++, i++) {
    if (i >= n) { if (!wrap) return; i -= n; }
    const t = j / sr;
    out[i] += amp * g.run(f.run(d.noise())) * (t < attack ? t / attack : Math.exp(-(t - attack) / tau));
  }
}

/** Last touches: no offset, no abrupt ends. */
function finish(out: Float32Array, sr: number, fadeOut = 0.03): Float32Array {
  const hp = new Biquad('hp', 28, 0.7, sr), n = out.length, f = Math.floor(fadeOut * sr);
  for (let i = 0; i < n; i++) {
    let v = hp.run(out[i]);
    if (i < 32) v *= i / 32;
    if (i > n - f) v *= (n - 1 - i) / f;
    out[i] = v;
  }
  return out;
}

// ---------------------------------------------------------------- bells

/** A hand-sized brass bell on a woollen collar: the shake gives one good clang and a couple of afterthoughts. */
export function* ramBell(sr: number, hz: number, seed: number): Work {
  const out = make(sr, 3), d = new Dice(seed);
  // Ratio, loudness, ring time. Off the harmonic series on purpose, with each mode split in two so it shimmers.
  const modes: [number, number, number][] = [
    [0.5, 0.16, 0.9], [1, 1, 0.8], [2.02, 0.5, 0.5], [2.97, 0.5, 0.36], [4.18, 0.3, 0.22], [5.43, 0.2, 0.14], [6.8, 0.13, 0.09], [8.9, 0.07, 0.05],
  ];
  for (const [at, hit] of [[0, 1], [0.17, 0.42], [0.3, 0.55], [0.47, 0.2]]) {
    for (const [r, a, tau] of modes) {
      const split = 1 + d.range(0.0008, 0.0022), v = hit * a * d.range(0.8, 1.1);
      partial(out, sr, at, hz * r, v * 0.6, tau);
      yield;
      partial(out, sr, at, hz * r * split, v * 0.4, tau * 0.9);
      yield;
    }
    // The clapper itself: a short, dry clank.
    for (const f of [1730, 2510, 3340, 4620]) partial(out, sr, at, f * d.range(0.97, 1.03), hit * 0.22, 0.012);
    puff(out, sr, d, at, hit * 0.5, 0.006, 1500, 7000, 0.0006);
    yield;
  }
  return finish(out, sr, 0.3);
}

/** A church a valley away. Minor-third bell, with the top rubbed off by the distance. */
export function* churchBell(sr: number, hz: number): Work {
  const out = make(sr, 6), d = new Dice(5);
  const modes: [number, number, number][] = [
    [0.5, 0.55, 2], [1, 0.8, 1.35], [1.2, 0.6, 1.2], [1.5, 0.22, 0.8], [2, 0.75, 0.9], [2.52, 0.2, 0.5], [2.67, 0.16, 0.5], [3.01, 0.22, 0.4], [4.1, 0.14, 0.25],
  ];
  for (const [r, a, tau] of modes) {
    partial(out, sr, 0, hz * r, a * 0.6, tau);
    partial(out, sr, 0, hz * r * (1 + d.range(0.0008, 0.002)), a * 0.4, tau);
    yield;
  }
  const lp = new Biquad('lp', 1300, 0.6, sr);
  for (let i = 0; i < out.length; i++) out[i] = lp.run(out[i]) * Math.min(1, i / (sr * 0.012));
  return finish(out, sr, 0.8);
}

/** A tiny bright chime for stars. */
export function* chime(sr: number, hz: number): Work {
  const out = make(sr, 1.3);
  for (const [r, a, tau] of [[1, 1, 0.3], [2.76, 0.35, 0.14], [5.4, 0.12, 0.05]]) {
    partial(out, sr, 0, hz * r, a * 0.6, tau); partial(out, sr, 0, hz * r * 1.0017, a * 0.4, tau);
  }
  yield;
  return finish(out, sr, 0.2);
}

// ---------------------------------------------------------------- sheep

export interface Voice {
  /** Pitch in Hz, and length in seconds. */
  hz: number; secs: number;
  /** Wobble rate in Hz and depth 0 to 1: the thing that makes a baa a baa. */
  wob: number; deep: number;
  /** Size of the head: below 1 is a big ram, above 1 a lamb. */
  size: number;
  /** How open the mouth gets, 0 (a hum) to 1. */
  open: number;
  /** Pitch bend across the call, in semitones. */
  fall: number;
  seed: number;
}

/** Vocal cords (a buzzy pulse with breath in it) through a throat of four resonances. */
export function* bleat(sr: number, v: Voice): Work {
  const out = make(sr, v.secs + 0.06), n = out.length, d = new Dice(v.seed);
  const f1 = new Biquad('bp', 300, 4, sr), f2 = new Biquad('bp', 1500, 7, sr), f3 = new Biquad('bp', 2500, 8, sr), f4 = new Biquad('bp', 3500, 7, sr);
  const tilt = new Biquad('lp', 3200, 0.6, sr), breath = new Biquad('hp', 900, 0.7, sr);
  let ph = 0, wph = d.next(), drift = 0, last = 0;
  const jitter = d.range(0.006, 0.014);
  for (let i = 0; i < n; i++) {
    if (i % CHUNK === 0) yield;
    const t = i / sr, u = Math.min(1, t / v.secs);
    if (i % 32 === 0) {
      // The jaw drops quickly after the "b", then slowly closes towards the end.
      const jaw = v.open * Math.min(1, t / 0.07) * (1 - 0.45 * u * u);
      f1.set('bp', (270 + 440 * jaw) * v.size, 4.5, sr);
      f2.set('bp', (1150 + 520 * jaw) * v.size, 7, sr);
      f3.set('bp', (2350 + 250 * jaw) * v.size, 8, sr);
      f4.set('bp', 3500 * v.size, 7, sr);
      drift += (d.noise() - drift) * 0.05;
    }
    // The wobble starts a moment in, and slows down as breath runs out.
    wph += (v.wob * (1.08 - 0.25 * u)) / sr;
    const w = Math.sin(TAU * wph), depth = v.deep * Math.min(1, t / 0.12);
    const bend = (Math.min(1, t / 0.09) - 1) * 3 - v.fall * u * u;
    const hz = v.hz * 2 ** (bend / 12) * (1 + 0.05 * depth * w + drift * 0.09 + d.noise() * jitter);
    ph += hz / sr;
    if (ph >= 1) ph -= 1;
    // Slow opening, sudden shutting: the snap is what gives the throat something to ring with.
    const o = ph < 0.5 ? Math.sin((Math.PI * ph) / 1) ** 2 : ph < 0.6 ? ((0.6 - ph) / 0.1) ** 1.5 : 0;
    const buzz = (o - last) * 14; last = o;
    const src = tilt.run(buzz) * 1.6 + breath.run(d.noise()) * (0.06 + 0.14 * o);
    const env = Math.min(1, t / 0.03) * Math.min(1, Math.max(0, (v.secs - t) / (0.16 * v.secs + 0.05))) * (1 - 0.35 * u);
    const s = src * env * (1 - depth * 0.45 * (1 - w));
    const m = v.open;
    out[i] = f1.run(s) + f2.run(s) * 2.6 * m + f3.run(s) * 2 * m + f4.run(s) * 1.1 * m + s * 0.04;
  }
  return finish(out, sr);
}

/** One sheep bumping into another: all wool, no bone. */
export function* woolThud(sr: number, seed: number): Work {
  const out = make(sr, 0.32), d = new Dice(seed), f = d.range(80, 125);
  partial(out, sr, 0, f, 0.9, 0.035); partial(out, sr, 0, f * 1.9, 0.35, 0.02);
  puff(out, sr, d, 0, 1.6, 0.03, 120, d.range(500, 900), 0.006);
  puff(out, sr, d, 0.012, 0.35, 0.05, 900, 3000, 0.02);
  yield;
  return finish(out, sr);
}

/** A sheep changing its mind: a soft round pop with a puff of wool. */
export function* pop(sr: number, hz: number, seed: number, dull = false): Work {
  const out = make(sr, 0.4), d = new Dice(seed), n = out.length;
  let ph = 0;
  const tau = dull ? 0.05 : 0.06;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    ph += (hz * (1 - (dull ? -0.5 : 0.42) * Math.exp(-t / 0.012))) / sr;
    const env = Math.min(1, t / 0.003) * Math.exp(-t / tau);
    out[i] = env * (Math.sin(TAU * ph) + (dull ? 0.1 : 0.22) * Math.sin(TAU * 2 * ph) * Math.exp(-t / 0.03) + 0.1 * Math.sin(TAU * 3.01 * ph) * Math.exp(-t / 0.012));
  }
  yield;
  puff(out, sr, d, 0, dull ? 0.5 : 0.3, 0.018, 500, dull ? 1500 : 3500, 0.003);
  return finish(out, sr);
}

/** Loose wool brushing up against the flock. */
export function* fuff(sr: number, seed: number): Work {
  const out = make(sr, 0.3), d = new Dice(seed);
  puff(out, sr, d, 0, 1, 0.032, 350, d.range(1500, 2300), 0.014);
  partial(out, sr, 0.004, d.range(280, 330), 0.12, 0.03);
  yield;
  return finish(out, sr);
}

// ---------------------------------------------------------------- beds: loops with no seam

/** Take the offset and the subsonic push out of a loop, twice round so that it still joins up. */
function* level(out: Float32Array, sr: number): Generator<void, Float32Array, void> {
  const hp = new Biquad('hp', 60, 0.7, sr), n = out.length, src = out.slice();
  for (let i = 0; i < 2 * n; i++) {
    if (i % CHUNK === 0) yield;
    const y = hp.run(src[i % n]);
    if (i >= n) out[i - n] = y;
  }
  return out;
}

/** Hooves on turf. `rate` is feet per second in the recording, `weight` how hard they land. */
export function* hooves(sr: number, secs: number, rate: number, weight: number, seed: number): Work {
  const out = make(sr, secs), d = new Dice(seed), n = Math.floor(rate * secs);
  for (let k = 0; k < n; k++) {
    if (k % 3 === 0) yield;
    // Four quick feet make one stride; strides fall anywhere.
    const at = d.next() * secs, amp = d.range(0.25, 1) ** 1.6;
    for (let q = 0; q < 2; q++) {
      const a = (at + q * d.range(0.06, 0.11)) % secs, f = d.range(75, 135);
      partial(out, sr, a, f, amp * weight * 0.6, 0.022 + 0.012 * weight, true);
      partial(out, sr, a, f * d.range(2.4, 3.4), amp * 0.5, 0.013, true);
      puff(out, sr, d, a, amp * 1.5, 0.015, 220, d.range(900, 2000), 0.003, true);
    }
  }
  return yield* level(out, sr);
}

/** The scrum: a slow heap of wool thuds with somebody grumbling underneath. */
export function* scrum(sr: number, secs: number): Work {
  const out = make(sr, secs), d = new Dice(31), n = out.length;
  for (let k = 0; k < secs * 15; k++) {
    if (k % 2 === 0) yield;
    const at = d.next() * secs, amp = d.range(0.2, 0.8), f = d.range(80, 150);
    partial(out, sr, at, f, amp * 0.7, 0.04, true);
    puff(out, sr, d, at, amp, 0.05, 150, d.range(400, 1000), 0.02, true);
  }
  for (let k = 0; k < secs * 1.6; k++) {
    const g = yield* bleat(sr, { hz: d.range(95, 170), secs: d.range(0.35, 0.8), wob: d.range(9, 14), deep: 0.7, size: 0.85, open: 0.25, fall: 2, seed: 400 + k });
    const at = Math.floor(d.next() * n), a = d.range(1.2, 2.6);
    for (let i = 0; i < g.length; i++) out[(at + i) % n] += g[i] * a;
  }
  return yield* level(out, sr);
}

/** Sea coming in over sand: broad hiss that swells, a low push, and bubbles. */
export function* water(sr: number, secs: number): Work {
  const n = Math.floor(sr * secs), out = new Float32Array(n), src = new Float32Array(n), d = new Dice(77);
  for (let i = 0; i < n; i++) src[i] = d.noise();
  yield;
  const lo = new Biquad('bp', 260, 0.7, sr), mid = new Biquad('bp', 800, 0.6, sr), hi = new Biquad('bp', 2600, 0.6, sr);
  // Twice round, keeping the second lap, so the filters meet their own tail at the seam.
  for (let i = 0; i < 2 * n; i++) {
    if (i % CHUNK === 0) yield;
    const k = i % n, p = (TAU * k) / n, x = src[k];
    const a = 0.6 + 0.4 * Math.sin(p * 2 + 1), b = 0.5 + 0.5 * Math.sin(p * 3), c = 0.5 + 0.5 * Math.sin(p * 5 + 2);
    const y = lo.run(x) * 1.5 * (0.6 + 0.4 * b) + mid.run(x) * a + hi.run(x) * 0.42 * c * a;
    if (i >= n) out[k] = y;
  }
  for (let k = 0; k < secs * 13; k++) {
    if (k % 8 === 0) yield;
    const at = d.next() * secs, hz = d.range(350, 1300), amp = d.range(0.03, 0.14), tau = d.range(0.015, 0.04);
    let ph = 0;
    const s0 = Math.floor(at * sr), len = Math.floor(tau * 7 * sr);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      ph += (hz * (1 + t * 9)) / sr;
      out[(s0 + i) % n] += amp * Math.min(1, t / 0.004) * Math.exp(-t / tau) * Math.sin(TAU * ph);
    }
  }
  return yield* level(out, sr);
}

export function* splash(sr: number, seed: number): Work {
  const out = make(sr, 0.7), d = new Dice(seed);
  puff(out, sr, d, 0, 0.9, 0.05, 300, 2600, 0.006);
  yield;
  puff(out, sr, d, 0.05, 0.35, 0.11, 900, 5000, 0.04);
  for (let k = 0; k < 6; k++) partial(out, sr, d.range(0.03, 0.3), d.range(500, 1300), 0.12, 0.02);
  yield;
  return finish(out, sr);
}

/** Somebody on the shore blowing a big shell. */
export function* shellHorn(sr: number, hz: number): Work {
  const out = make(sr, 1.5), n = out.length, d = new Dice(9), lp = new Biquad('lp', 500, 0.8, sr), air = new Biquad('bp', 900, 1, sr);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    if (i % CHUNK === 0) yield;
    const t = i / sr, env = Math.min(1, t / 0.12) * Math.min(1, (1.5 - t) / 0.5), swell = env * (0.8 + 0.2 * Math.sin(TAU * 4.5 * t));
    if (i % 64 === 0) lp.set('lp', 320 + 750 * swell, 0.8, sr);
    ph += (hz * (1 - 0.06 * Math.exp(-t / 0.05) + 0.004 * Math.sin(TAU * 4.5 * t))) / sr;
    let s = 0;
    for (let k = 1; k <= 6; k++) s += Math.sin(TAU * k * ph) / k;
    out[i] = lp.run(s) * swell + air.run(d.noise()) * 0.07 * env;
  }
  return finish(out, sr);
}

// ---------------------------------------------------------------- instruments

/** A plucked string: a flick with a little scratch in it, going round and round a loop as long as one wave. */
export function* pluck(sr: number, midi: number, soft: number, secs: number, seed: number): Work {
  const hz = midiHz(midi), out = make(sr, secs), d = new Dice(seed), n = out.length;
  // Lower strings ring longer; the averaging filter in the loop darkens the note as it dies.
  const damp = 0.5, total = sr / hz, N = Math.floor(total - damp - 0.2), frac = total - damp - N;
  const ap = (1 - frac) / (1 + frac), t60 = Math.min(secs * 1.15, 4.2 * (196 / hz) ** 0.45), g = 10 ** (-3 / (hz * t60));
  const line = new Float32Array(N), lp = new Biquad('lp', Math.min(4800, hz * (soft > 0.5 ? 5 : 9)), 0.6, sr);
  const exc = new Float32Array(N), nib = Math.max(1, Math.round(N * 0.21));
  let mean = 0;
  for (let i = 0; i < 2 * N; i++) { const v = lp.run(i === 0 ? Math.sqrt(N) * 0.6 : i < N ? d.noise() * 0.18 : 0); exc[i % N] += v; }
  // Plucked a fifth of the way along: take away the overtones that have a still point there.
  for (let i = 0; i < N; i++) line[i] = exc[i] - 0.8 * exc[(i + N - nib) % N];
  for (let i = 0; i < N; i++) mean += line[i] / N;
  for (let i = 0; i < N; i++) line[i] -= mean;
  const box = new Biquad('bp', 190, 1.4, sr), box2 = new Biquad('bp', 410, 2, sr);
  let k = 0, last = 0, ax = 0, ay = 0;
  for (let i = 0; i < n; i++) {
    if (i % CHUNK === 0) yield;
    const v = line[k], f = (v * (1 - damp) + last * damp) * g;
    last = v;
    const y = ap * f + ax - ap * ay;
    ax = f; ay = y;
    line[k] = y;
    if (++k === N) k = 0;
    out[i] = v + box.run(v) * 0.9 + box2.run(v) * 0.5;
  }
  puff(out, sr, d, 0, 0.12 * (1 - soft), 0.006, 800, 4000, 0.001);
  return finish(out, sr, secs * 0.3);
}

/** A wooden whistle: nearly a pure tone, with breath round it and a chiff at the front. */
export function* whistle(sr: number, midi: number, secs: number, seed: number): Work {
  const hz = midiHz(midi), out = make(sr, secs), n = out.length, d = new Dice(seed);
  const air = new Biquad('bp', hz * 2, 1.2, sr), chiff = new Biquad('bp', hz * 3, 2.5, sr), near = new Biquad('bp', hz, 9, sr);
  // Low notes have more reed in them, high ones are purer.
  const rich = 0.2 + 0.2 * Math.min(1, 330 / hz) ** 2;
  let ph = 0, flow = 0;
  for (let i = 0; i < n; i++) {
    if (i % CHUNK === 0) yield;
    const t = i / sr, vib = Math.sin(TAU * 5.1 * t) * Math.min(1, Math.max(0, (t - 0.28) / 0.5));
    if (i % 32 === 0) flow += (d.noise() - flow) * 0.04;
    ph += (hz * (1 + 0.0045 * vib - 0.02 * Math.exp(-t / 0.018) + flow * 0.008)) / sr;
    const env = (1 - Math.exp(-t / 0.022)) * (1 + 0.1 * vib + flow * 0.3), p = TAU * ph;
    const tone = Math.sin(p) + rich * Math.sin(2 * p) * env + rich * 0.5 * Math.sin(3 * p) * env + rich * 0.16 * Math.sin(4 * p);
    const x = d.noise();
    out[i] = tone * env + air.run(x) * 0.09 * env + near.run(x) * 0.12 * env + chiff.run(x) * 0.5 * Math.exp(-t / 0.02) * Math.min(1, t / 0.004);
  }
  return finish(out, sr, 0.3);
}

/** A fiddle played by somebody's uncle: bowed saw through a wooden box, warm rather than bright. */
export function* fiddle(sr: number, midi: number, secs: number, seed: number): Work {
  const hz = midiHz(midi), out = make(sr, secs), n = out.length, d = new Dice(seed);
  const body = [[290, 3, 1], [470, 3.5, 0.9], [720, 3, 0.55], [1150, 2.5, 0.42], [2300, 1.6, 0.34]].map(([f, q, a]) => ({ f: new Biquad('bp', f, q, sr), a }));
  const top = new Biquad('lp', 3600, 0.6, sr), rosin = new Biquad('bp', 2800, 0.8, sr);
  let p1 = 0, p2 = 0.37, flow = 0;
  const step = (p: number, dt: number) => {
    // Sawtooth with its corner rounded off, to keep it from buzzing with false notes.
    let v = 2 * p - 1;
    if (p < dt) { const t = p / dt; v -= t + t - t * t - 1; } else if (p > 1 - dt) { const t = (p - 1) / dt; v -= t * t + t + t + 1; }
    return v;
  };
  for (let i = 0; i < n; i++) {
    if (i % CHUNK === 0) yield;
    const t = i / sr, vib = Math.sin(TAU * 5.4 * t) * Math.min(1, Math.max(0, (t - 0.2) / 0.5));
    if (i % 32 === 0) flow += (d.noise() - flow) * 0.05;
    const f = hz * (1 + 0.005 * vib + flow * 0.006 - 0.012 * Math.exp(-t / 0.03)), dt = f / sr;
    p1 += dt; if (p1 >= 1) p1 -= 1;
    p2 += dt * 1.0021; if (p2 >= 1) p2 -= 1;
    const bow = (1 - Math.exp(-t / 0.045)) * (1 + 0.12 * vib + 0.4 * flow);
    const x = (step(p1, dt) + 0.55 * step(p2, dt)) * bow + rosin.run(d.noise()) * (0.05 + 0.25 * Math.exp(-t / 0.04)) * bow;
    let y = x * 0.16;
    for (const b of body) y += b.f.run(x) * b.a;
    out[i] = top.run(y);
  }
  return finish(out, sr, 0.3);
}

/** A goatskin frame drum. (Nobody tell the sheep.) */
export function* drum(sr: number, hz: number, tau: number, slap: number, seed: number): Work {
  const out = make(sr, Math.max(0.25, tau * 5)), d = new Dice(seed), n = out.length;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    ph += (hz * (1 + 0.45 * Math.exp(-t / 0.018))) / sr;
    out[i] = Math.sin(TAU * ph) * Math.min(1, t / 0.0025) * Math.exp(-t / tau);
  }
  yield;
  for (const [r, a] of [[1.59, 0.4], [2.14, 0.28], [2.65, 0.18], [3.6, 0.1]]) partial(out, sr, 0, hz * r, a * (0.6 + slap), tau * 0.4);
  puff(out, sr, d, 0, 0.35 + slap, 0.012, 250, 1200 + 2600 * slap, 0.0015);
  return finish(out, sr);
}

/** Something wooden being tapped: spoons, a gate latch, a crook on a post. */
export function* wood(sr: number, hz: number, tau: number, seed: number): Work {
  const out = make(sr, 0.22), d = new Dice(seed);
  for (const [r, a] of [[1, 1], [2.57, 0.45], [4.3, 0.16]]) partial(out, sr, 0, hz * r, a, tau / r ** 0.6);
  puff(out, sr, d, 0, 0.25, 0.004, 700, 4000, 0.001);
  yield;
  return finish(out, sr);
}

/** The air of a small valley, for the reverb. One side of a stereo pair. */
export function* valley(sr: number, secs: number, seed: number): Work {
  const out = make(sr, secs), d = new Dice(seed), n = out.length, lp = new Biquad('lp', 5000, 0.6, sr), hp = new Biquad('hp', 220, 0.7, sr);
  for (let i = 0; i < n; i++) {
    if (i % CHUNK === 0) yield;
    const t = i / sr;
    if (i % 256 === 0) lp.set('lp', 900 + 4600 * Math.exp(-t / 0.25), 0.6, sr);
    out[i] = hp.run(lp.run(d.noise())) * Math.min(1, t / 0.012) * Math.exp(-t / (secs * 0.2));
  }
  let e = 0;
  for (let i = 0; i < n; i++) e += out[i] * out[i];
  const k = 1 / Math.sqrt(e);
  for (let i = 0; i < n; i++) out[i] *= k * Math.min(1, (n - i) / (sr * 0.1));
  return out;
}

/** How loud a sound is to the ear: the loudest 50 ms, with the bass discounted. */
export function loudness(b: Float32Array, sr: number): number {
  const hp = new Biquad('hp', 180, 0.6, sr), w = Math.max(1, Math.floor(sr * 0.05));
  let e = 0, best = 0, k = 0;
  for (let i = 0; i < b.length; i++) {
    const v = hp.run(b[i]);
    e += v * v;
    if (++k === w || i === b.length - 1) { best = Math.max(best, e / w); e = 0; k = 0; }
  }
  return Math.sqrt(best);
}
