import { afterEach, describe, expect, it, vi } from 'vitest';
import { LEVEL, RANGES, RECIPES, bakeAll } from '../src/audio/bank.ts';
import { createSoundBoard } from '../src/audio/board.ts';
import { Ear } from '../src/audio/ear.ts';
import { Engine } from '../src/audio/engine.ts';
import { loudness, midiHz } from '../src/audio/synth.ts';
import { Band, PARTS, PIECES, parseBar, type Track } from '../src/audio/tune.ts';
import type { MapDef } from '../src/sim/mapdef.ts';
import { Sim } from '../src/sim/sim.ts';

const clips = bakeAll();
const map: MapDef = { id: 't', name: '', blurb: '', w: 60, h: 40, base: 'grass', loose: 0, start: 0, spawns: [[15, 20], [45, 20], [30, 8], [30, 32]] };
const still = { x: 0, y: 0, bell: false };

/** Just enough of WebAudio to count what gets made. */
class FakeContext {
  currentTime = 0; sampleRate = 48000; destination = {}; sources = 0; made = 0; state = 'running';
  private node(extra: object = {}): unknown {
    this.made++;
    const param = () => ({ value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
    return { gain: param(), pan: param(), frequency: param(), Q: param(), playbackRate: param(), threshold: param(), ratio: param(), knee: param(), attack: param(), release: param(), connect() {}, disconnect() {}, start() {}, stop() {}, ...extra };
  }
  createGain() { return this.node(); }
  createStereoPanner() { return this.node(); }
  createBiquadFilter() { return this.node(); }
  createWaveShaper() { return this.node(); }
  createDynamicsCompressor() { return this.node(); }
  createConvolver() { return this.node({ buffer: null }); }
  createBufferSource() { this.sources++; return this.node(); }
  createBuffer(_: number, length: number, sampleRate: number) {
    const d = new Float32Array(length);
    return { length, sampleRate, duration: length / sampleRate, copyToChannel() {}, getChannelData: () => d };
  }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
}
const engineWithClips = () => {
  const ctx = new FakeContext(), e = new Engine(ctx as unknown as BaseAudioContext);
  for (const [k, c] of clips) e.put(k, c);
  return { ctx, e };
};

afterEach(() => vi.unstubAllGlobals());

describe('clips', () => {
  it('are finite, centred, level and start and stop at rest', () => {
    for (const r of RECIPES) {
      const c = clips.get(r.name)!;
      let peak = 0, sum = 0;
      for (const v of c.data) { peak = Math.max(peak, Math.abs(v)); sum += v; }
      expect(Number.isFinite(sum), r.name).toBe(true);
      expect(Math.abs(sum / c.data.length), r.name).toBeLessThan(0.002);
      if (r.raw) continue;
      expect(peak, r.name).toBeLessThan(1.2);
      expect(loudness(c.data, c.sr), r.name).toBeCloseTo(LEVEL, 2);
      if (!c.loop) { expect(c.data[0], r.name).toBe(0); expect(Math.abs(c.data[c.data.length - 1]), r.name).toBeLessThan(0.002); }
    }
  });
  it('loop without a seam', () => {
    for (const [name, c] of clips) {
      if (!c.loop) continue;
      const d = c.data, n = d.length;
      let big = 0;
      for (let i = 1; i < n; i++) big = Math.max(big, Math.abs(d[i] - d[i - 1]));
      expect(Math.abs(d[0] - d[n - 1]), name).toBeLessThan(big);
    }
  });
  it('strings are in tune', () => {
    for (const inst of ['guitar', 'cittern'] as const)
      for (let m: number = RANGES[inst][0]; m <= RANGES[inst][1]; m += 3) {
        const c = clips.get(inst + m)!;
        expect(Math.abs(centsOff(c.data, c.sr, midiHz(m))), inst + m).toBeLessThan(6);
      }
  });
});

/** Compares the phase of the fundamental a little apart in time: how far it drifts says how far out of tune it is. */
function centsOff(d: Float32Array, sr: number, hz: number): number {
  const at = (s: number) => {
    let a = 0, b = 0;
    const n = Math.round(sr * 0.1), o = Math.round(s * sr);
    for (let i = 0; i < n; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n), p = (2 * Math.PI * hz * (o + i)) / sr;
      a += d[o + i] * w * Math.cos(p); b -= d[o + i] * w * Math.sin(p);
    }
    return Math.atan2(b, a);
  };
  let dp = at(0.23) - at(0.2);
  dp -= 2 * Math.PI * Math.round(dp / (2 * Math.PI));
  return 1200 * Math.log2(1 + dp / (2 * Math.PI * 0.03) / hz);
}

describe('the tune', () => {
  it('has six eighths in every bar and a chord for each', () => {
    for (const [k, p] of Object.entries(PARTS)) {
      expect(p.chords.length, k).toBe(p.tune.length);
      for (const b of p.tune) expect(b.split(/\s+/).reduce((n, t) => n + Number(/\d*$/.exec(t)![0] || 1), 0), `${k}: ${b}`).toBe(6);
    }
    expect(parseBar('=c3 A,2 z')).toEqual([{ at: 0, len: 3, midi: 72 }, { at: 3, len: 2, midi: 57 }]);
  });
  it('goes on for over a minute before it comes round, and never asks for a note nobody can play', () => {
    for (const t of Object.keys(PIECES) as Track[]) {
      const bars = PIECES[t].laps.flat().reduce((n, r) => n + PARTS[r[0]].tune.length, 0);
      expect((bars * 120) / PIECES[t].bpm, t).toBeGreaterThan(80);
      const band = new Band(t, 3);
      for (let i = 0; i < bars * 2; i++) for (const n of band.bar()) {
        expect(n.at).toBeGreaterThanOrEqual(0);
        expect(n.at).toBeLessThan(6.2);
        if (n.inst in RANGES) {
          const [lo, hi] = RANGES[n.inst as keyof typeof RANGES];
          expect(n.midi, `${t} ${n.inst}`).toBeGreaterThanOrEqual(lo - 2);
          expect(n.midi, `${t} ${n.inst}`).toBeLessThanOrEqual(hi + 3);
        }
      }
    }
  });
});

describe('the match', () => {
  it('stays cheap when hundreds of sheep turn every tick', () => {
    const { ctx, e } = engineWithClips(), sim = new Sim({ map, rams: [{ colour: 0, spawn: 0 }, { colour: 1, spawn: 1 }], seed: 1, start: 300 });
    e.music('match');
    e.pump();
    const before = ctx.sources, secs = 20;
    for (let i = 0; i < secs * 30; i++) {
      ctx.currentTime += 1 / 30;
      sim.step([still, still]);
      for (let k = 0; k < 400; k++) sim.events.push({ type: k % 3 ? 'turn' : 'join', x: k % 60, y: 20, colour: k % 2, from: 1 - (k % 2), id: k % 600 });
      e.tick(sim, [0]);
      if (i % 2) e.pump();
    }
    expect((ctx.sources - before) / secs).toBeLessThan(75);
  });
  it('hears a ring closing, but not a front swaying to and fro', () => {
    const ear = new Ear(), sim = new Sim({ map, rams: [{ colour: 0, spawn: 0 }, { colour: 1, spawn: 1 }], seed: 1, start: [300, 100] });
    const turn = (won: number, lost: number) => {
      sim.step([still, still]);
      sim.events = [];
      for (let k = 0; k < won; k++) sim.events.push({ type: 'turn', x: 50, y: 20, colour: 0, from: 1, id: k });
      for (let k = 0; k < lost; k++) sim.events.push({ type: 'turn', x: 50, y: 20, colour: 1, from: 0, id: k });
      ear.listen(sim, [0]);
    };
    for (let i = 0; i < 90; i++) turn(3, 3);
    expect(ear.heard.closing).toBeLessThan(0.05);
    expect(Math.abs(ear.heard.net)).toBeLessThan(1);
    for (let i = 0; i < 60; i++) turn(2, 0);
    expect(ear.heard.closing).toBeGreaterThan(0.4);
    expect(ear.heard.turnPan).toBeGreaterThan(0.5);
  });
  it('knows whose bell it is, and leaves the match itself alone', () => {
    const make = () => new Sim({ map, rams: [{ colour: 2, spawn: 0 }, { colour: 1, spawn: 1 }], seed: 5, start: 80, loose: 100 });
    const a = make(), b = make(), { e } = engineWithClips(), ear = new Ear();
    a.step([still, { ...still, bell: true }]); b.step([still, { ...still, bell: true }]);
    ear.listen(a, [0]);
    expect(ear.heard.bells).toEqual([{ colour: 1, pan: 0.5, mine: false }]);
    for (let i = 0; i < 60; i++) { a.step([still, still]); b.step([still, still]); e.tick(a, [0]); }
    expect(a.hash()).toBe(b.hash());
  });
});

describe('the board', () => {
  it('does nothing, politely, where there is no audio', () => {
    vi.stubGlobal('AudioContext', undefined);
    const s = createSoundBoard();
    s.unlock(); s.music('menu'); s.ui('pick'); s.pause(true); s.setVolumes({ master: 1, music: 1, effects: 1 });
    s.onTick(new Sim({ map, rams: [{ colour: 0, spawn: 0 }], seed: 1, start: 5 }), [0]);
  });
  it('carries on in silence if the browser refuses a context', () => {
    vi.stubGlobal('AudioContext', class { constructor() { throw new Error('no device'); } });
    const s = createSoundBoard();
    s.unlock(); s.unlock(); s.music('match'); s.ui('move'); s.pause(false);
  });
});
