import type { Sim, SoundBoard } from '../contracts.ts';
import { RANGES, type Clip, type Pitched } from './bank.ts';
import { Ear } from './ear.ts';
import { Dice } from './synth.ts';
import { Band, barSeconds, type Inst, type Layer, type Note, type Track } from './tune.ts';

const db = (d: number): number => 10 ** (d / 20);

/** The whole mix. Every clip is levelled to the same loudness when it is made, so these say what is louder than what. */
export const MIX = {
  bellMine: 0, bellOther: -9, church: -6, horn: -9,
  baa: -9, grumble: -15, thud: -14, fuff: -19, splash: -13,
  popWon: -7, popLost: -10, popOther: -19,
  bedWalk: -17, bedRun: -10, bedShove: -14, bedWater: -11,
  ui: -7, flourish: -6,
  guitar: -14, cittern: -7, whistle: -11, fiddle: -12, drumlow: -16, drummid: -17, drumtip: -20, spoon: -22,
} as const;

/** Each kind of sound has its own few voices, so no pile-up of one can crowd out another or cost more than this. */
const POOLS = {
  big: { voices: 10, wet: 0.35, steal: true },
  baa: { voices: 5, wet: 0.2, steal: false },
  pop: { voices: 9, wet: 0.16, steal: false },
  thud: { voices: 5, wet: 0.06, steal: false },
  far: { voices: 4, wet: 1.3, steal: true },
  ui: { voices: 8, wet: 0.12, steal: true },
} as const;
type Pool = keyof typeof POOLS;
interface Slot { gain: GainNode; pan: StereoPannerNode; src: AudioBufferSourceNode | null; until: number }

/** D, E, F sharp, A, B: any of these goes with any other, and with the tune. */
const PENTA = [0, 2, 4, 7, 9];
const penta = (step: number): number => PENTA[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5);

const LAYERS: Layer[] = ['base', 'lead', 'drum', 'drive', 'heat'];
interface Playing {
  band: Band; out: GainNode; layers: Record<Layer, GainNode>; level: Record<Layer, number>;
  next: number; bar: number; ending: boolean; live: Set<AudioBufferSourceNode>;
}
interface Bed { src: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode; level: number }

/**
 * Everything that touches WebAudio. It only needs a context and the clips, so the same code plays in the
 * game and renders to a file for measuring. The caller calls pump() several times a second.
 */
export class Engine {
  private readonly ctx: BaseAudioContext;
  private readonly bufs = new Map<string, AudioBuffer>();
  private readonly d = new Dice(Date.now() & 0xffff | 1);
  private readonly ear = new Ear();
  private readonly fx: GainNode; private readonly fxDuck: GainNode; private readonly crowd: GainNode; private readonly fxWet: GainNode; private readonly fxWetDuck: GainNode; private readonly music_: GainNode; private readonly musicDuck: GainNode; private readonly musicWet: GainNode; private readonly musicWetDuck: GainNode; private readonly musicDip: GainNode;
  private readonly musicTone: BiquadFilterNode;
  private readonly uiBus: GainNode; private readonly master: GainNode;
  private readonly verb: ConvolverNode;
  private readonly pools = {} as Record<Pool, Slot[]>;
  private readonly beds = new Map<string, Bed>();
  private player: Playing | null = null;
  private leaving: Playing[] = [];
  private want: Track | 'none' = 'none';
  private fight = 0;
  private lastTick = -9;
  private popAt = 0; private fuffAt = 0; private baaAt = 0; private thudAt = 0; private grumbleAt = 0; private splashAt = 0;
  private baaWish = 0; private popHeat = 0; private tired = 0; private lostStep = 0;
  /** Sounds started, for tests. */
  started = 0;

  constructor(ctx: BaseAudioContext, out: AudioNode = ctx.destination) {
    this.ctx = ctx;
    const g = (to: AudioNode, v = 1) => { const n = ctx.createGain(); n.gain.value = v; n.connect(to); return n; };
    // Safety net: whatever gets this far is bent gently instead of clipping, and can never pass 0.97.
    const net = ctx.createWaveShaper(), N = 4097, curve = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x);
      curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27));
    }
    net.curve = curve;
    net.connect(out);
    // Browsers turn a compressor's output up by themselves; `trim` takes that back off again.
    const comp = (to: AudioNode, th: number, ratio: number, knee: number, att: number, rel: number) => {
      const c = ctx.createDynamicsCompressor(), full = db(-(0 - th) * (1 - 1 / ratio));
      c.threshold.value = th; c.ratio.value = ratio; c.knee.value = knee; c.attack.value = att; c.release.value = rel;
      c.connect(g(to, full ** 0.6));
      return c;
    };
    const limit = comp(net, -5, 20, 0, 0.001, 0.09);
    const glue = comp(limit, -20, 2.5, 12, 0.012, 0.25);
    this.master = g(g(glue, db(11)), 1);
    this.fx = g(this.master); this.fxDuck = g(this.fx); this.crowd = g(this.fxDuck);
    this.music_ = g(this.master);
    this.musicTone = ctx.createBiquadFilter();
    this.musicTone.type = 'lowpass'; this.musicTone.frequency.value = 18000; this.musicTone.Q.value = 0.3;
    this.musicTone.connect(this.music_);
    this.musicDuck = g(this.musicTone); this.musicDip = g(this.musicDuck);
    this.uiBus = g(this.master);
    this.verb = ctx.createConvolver();
    this.verb.normalize = false;
    this.verb.connect(g(this.master, 0.5));
    // The echoes have their own volume knobs, or a sound turned down would leave its ghost behind.
    this.fxWet = g(this.verb); this.fxWetDuck = g(this.fxWet);
    this.musicWet = g(this.verb, 0.22); this.musicWetDuck = g(this.musicWet);

    for (const k of Object.keys(POOLS) as Pool[]) {
      const p = POOLS[k], bus = g(k === 'ui' ? this.uiBus : k === 'big' || k === 'far' ? this.fxDuck : this.crowd);
      if (k === 'far') bus.gain.value = 0.6;
      const wet = g(k === 'ui' ? this.fxWet : this.fxWetDuck, p.wet);
      bus.connect(wet);
      this.pools[k] = Array.from({ length: p.voices }, () => {
        const pan = ctx.createStereoPanner(), gain = g(pan, 0);
        pan.connect(bus);
        return { gain, pan, src: null, until: 0 };
      });
    }
    this.musicDip.connect(this.musicWetDuck);
  }

  /** Hand over a finished clip. Anything asked for before its clip arrives is simply not heard. */
  put(name: string, c: Clip): void {
    const b = this.ctx.createBuffer(1, c.data.length, c.sr);
    b.copyToChannel(c.data, 0);
    this.bufs.set(name, b);
    const l = this.bufs.get('valleyL'), r = this.bufs.get('valleyR');
    if (l && r && !this.verb.buffer) {
      const ir = this.ctx.createBuffer(2, l.length, this.ctx.sampleRate), k = l.sampleRate / this.ctx.sampleRate;
      for (const [ch, s] of [[0, l], [1, r]] as const) {
        const from = s.getChannelData(0), to = ir.getChannelData(ch);
        for (let i = 0; i < to.length; i++) to[i] = from[Math.min(from.length - 1, Math.floor(i * k))] * Math.sqrt(k);
      }
      this.verb.buffer = ir;
    }
    if (c.loop) this.bed(name, b);
  }
  has(name: string): boolean { return this.bufs.has(name); }

  volumes(v: { master: number; music: number; effects: number }): void {
    // Squared, because ears hear in decibels and sliders do not.
    const t = this.ctx.currentTime, q = (x: number) => Math.max(0, Math.min(1, x)) ** 2;
    this.master.gain.setTargetAtTime(q(v.master), t, 0.03);
    this.music_.gain.setTargetAtTime(q(v.music), t, 0.03);
    this.fx.gain.setTargetAtTime(q(v.effects), t, 0.03);
    this.uiBus.gain.setTargetAtTime(q(v.effects), t, 0.03);
    this.fxWet.gain.setTargetAtTime(q(v.effects), t, 0.03);
    this.musicWet.gain.setTargetAtTime(q(v.music) * 0.22, t, 0.03);
  }

  pause(on: boolean): void {
    const t = this.ctx.currentTime;
    for (const n of [this.fxDuck, this.fxWetDuck]) n.gain.setTargetAtTime(on ? 0 : 1, t, 0.06);
    for (const n of [this.musicDuck, this.musicWetDuck]) n.gain.setTargetAtTime(on ? 0.4 : 1, t, 0.15);
    this.musicTone.frequency.setTargetAtTime(on ? 700 : 18000, t, 0.12);
  }

  // ------------------------------------------------------------ single sounds

  private play(pool: Pool, name: string, gainDb: number, pan = 0, rate = 1, delay = 0): boolean {
    const b = this.bufs.get(name);
    if (!b) return false;
    const now = this.ctx.currentTime, slots = this.pools[pool];
    let s = slots.find((q) => q.until <= now), at = now + Math.max(0.002, delay);
    if (!s) {
      if (!POOLS[pool].steal) return false;
      s = slots.reduce((a, q) => (q.until < a.until ? q : a));
      // Fade the old one out before starting the new one, or it clicks.
      s.gain.gain.cancelScheduledValues(now);
      s.gain.gain.setTargetAtTime(0, now, 0.004);
      s.src?.stop(now + 0.03);
      at = Math.max(at, now + 0.03);
    } else s.gain.gain.cancelScheduledValues(now);
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = rate;
    src.connect(s.gain);
    s.gain.gain.setValueAtTime(db(gainDb), at);
    s.pan.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), at);
    src.start(at);
    src.onended = () => src.disconnect();
    s.src = src;
    s.until = at + b.duration / rate + 0.01;
    this.started++;
    return true;
  }
  /** The crowd and the band step back for a moment, so that what matters is heard. */
  private hush(depth: number, secs: number): void {
    const t = this.ctx.currentTime;
    for (const n of [this.crowd, this.musicDip]) {
      n.gain.cancelScheduledValues(t);
      n.gain.setTargetAtTime(depth, t, 0.02);
      n.gain.setTargetAtTime(1, t + secs, 0.35);
    }
  }
  /** One instrument note outside the tune, for flourishes. */
  private note(pool: Pool, inst: Pitched, midi: number, gainDb: number, delay: number, pan = 0): void {
    const root = rootOf(inst, midi);
    this.play(pool, inst + root, gainDb, pan, 2 ** ((midi - root) / 12), delay);
  }
  private pop(midi: number, gainDb: number, pan: number, delay = 0): void {
    const hz = 440 * 2 ** ((midi - 69) / 12), i = hz < 470 ? 0 : hz < 930 ? 1 : 2;
    this.play('pop', `pop${i}`, gainDb, pan, hz / [330, 660, 1320][i], delay);
  }
  baa(gainDb: number, pan: number, which = Math.floor(this.d.next() ** 1.15 * 13), delay = 0): void {
    this.play('baa', `baa${which}`, gainDb, pan, this.d.range(0.9, 1.12), delay);
  }

  ui(kind: Parameters<SoundBoard['ui']>[0]): void {
    const { d } = this, u = MIX.ui, w = (i: number, g: number, r = 1, at = 0) => this.play('ui', `wood${i}`, u + g, 0, r * d.range(0.985, 1.015), at);
    switch (kind) {
      case 'move': w(1, -4, 1.02); break;
      case 'pick': w(1, 0); w(2, 0, 1.12, 0.055); this.play('ui', 'fuff0', u - 7); break;
      case 'back': w(1, -2, 0.9); w(0, -1, 0.95, 0.06); break;
      case 'start':
        w(0, 0); this.play('ui', 'bell2', u + 4, 0, 1, 0.05); this.play('ui', 'baa3', u, 0.15, 1, 0.45);
        break;
      case 'star': this.play('ui', 'chime', u, 0, 1); this.play('ui', 'chime', u - 5, 0, 2 ** (7 / 12), 0.09); break;
      case 'win':
        [62, 66, 69, 74, 78, 81].forEach((m, i) => this.note('big', 'cittern', m, MIX.flourish - 1, i * 0.075, i * 0.1 - 0.25));
        this.play('ui', 'bell2', u + 5, 0, 1, 0.5); this.play('ui', 'baa1', u + 2, -0.3, 1.06, 0.85); this.play('ui', 'baa6', u, 0.35, 1, 1.15);
        break;
      case 'lose':
        [74, 71, 69, 66].forEach((m, i) => this.note('big', 'cittern', m, MIX.flourish - 3, i * 0.22, 0.1));
        this.note('big', 'guitar', 47, MIX.flourish - 3, 0.9);
        this.play('ui', 'baa9', u + 1, 0, 0.9, 1.15);
        break;
    }
  }

  // ------------------------------------------------------------ the match

  tick(sim: Sim, mine: number[]): void {
    const { ctx, ear, d } = this, now = ctx.currentTime;
    if (ear.listen(sim, mine)) { this.fight = 0; this.popHeat = 0; this.baaWish = 0.6; this.tired = 0; }
    const h = ear.heard;
    this.lastTick = now;

    for (const b of h.bells) {
      this.play('big', `bell${b.colour}`, b.mine ? MIX.bellMine : MIX.bellOther, b.pan * 0.6);
      if (b.mine) this.hush(0.45, 0.6);
    }

    // Beds
    this.setBed('walk', h.walk > 0.01 ? MIX.bedWalk : -99, h.walk, h.walkPan * 0.5);
    this.setBed('run', h.run > 0.01 ? MIX.bedRun : -99, h.run, h.walkPan * 0.5);
    this.setBed('scrum', MIX.bedShove, h.shove, h.shovePan * 0.7);
    const flow = Math.min(1, Math.abs(h.tideRate) * 5) * (h.tideRate > 0 ? 1 : 0.55) + (h.tide > 0 ? 0.12 : 0);
    this.setBed('water', MIX.bedWater, Math.min(1, flow), 0);

    // Turns
    const heard = h.won || h.lost;
    this.tired *= 0.997;
    this.popHeat = Math.max(0, this.popHeat - 0.012) + Math.min(6, h.won + h.other) * 0.004;
    if (this.popHeat > 0.25) this.popHeat = 0.25;
    if ((heard || h.other) && now >= this.popAt) {
      const n = h.won + h.lost + h.other, late = d.range(0, 0.02), sway = heard ? 0.75 * (1 - Math.min(1, Math.abs(h.net) / 14)) : 0, stale = Math.max(this.tired * 0.8, sway) * (1 - h.closing);
      // Most turns along a front are soon turned back. Only the difference is news.
      // A front that grinds on for a while sinks into the background; a ring closing never does.
      // Steady trickle: a pop every so often. Landslide: a run of them, never faster than the ear can follow.
      this.popAt = now + (n > 5 ? 0.065 : n > 2 ? 0.085 : 0.11) * (1 + 1.8 * stale);
      this.tired += (1 - this.tired) * 0.03;
      if (Math.abs(h.net) > 4 ? h.net < 0 : h.lost > h.won) {
        // Losing sheep: duller, and stepping down.
        this.lostStep = (this.lostStep + 1) % 5;
        this.play('pop', 'pod', MIX.popLost + Math.min(3, h.lost * 0.4) - 7 * stale, h.turnPan * 0.8, 2 ** (penta(5 - this.lostStep) / 12) * 0.75, late);
      } else {
        const up = Math.min(1, Math.max(h.closing, this.popHeat)), base = heard ? MIX.popWon : MIX.popOther;
        const step = Math.round(up * 13 + d.range(-0.8, 0.8));
        this.pop(62 + penta(step), base + Math.min(3, n * 0.3) - up * 2 - 7 * stale, h.turnPan * 0.8 + d.range(-0.12, 0.12), late);
        if (n > 3) this.pop(62 + penta(step + 2), base - 5 - 7 * stale, h.turnPan * 0.8 + d.range(-0.3, 0.3), late + 0.028);
      }
    }
    // Loose sheep joining
    if (h.joins && now >= this.fuffAt) {
      this.fuffAt = now + 0.085;
      this.play('thud', `fuff${Math.floor(d.next() * 3)}`, MIX.fuff + Math.min(5, h.joins), h.joinPan * 0.8, d.range(0.85, 1.25));
    }
    // Bleats: the more that happens the sooner the next, but always with a rest between.
    this.baaWish = Math.min(1.6, this.baaWish + h.joins * 0.022 + (h.won + h.lost) * 0.022 + h.other * 0.003 + 0.0016 + h.shove * 0.002);
    if (this.baaWish >= 1 && now >= this.baaAt) {
      const busy = Math.min(1, (h.joins + h.won + h.lost) / 6), x = h.won + h.lost ? h.turnPan : h.joins ? h.joinPan : d.range(-0.8, 0.8);
      this.baa(MIX.baa + busy * 3 - (h.joins + h.won + h.lost ? 0 : 5) + d.range(-3, 0), x * 0.85, undefined, d.range(0, 0.12));
      if (busy > 0.5 && d.next() < 0.6) this.baa(MIX.baa - 4, x * 0.6 + d.range(-0.4, 0.4), undefined, d.range(0.2, 0.5));
      this.baaWish = d.range(-0.35, 0.3);
      this.baaAt = now + d.range(0.8, 2.6);
    }
    // The scrum up close
    if (h.shove > 0.04) {
      if (now >= this.thudAt) {
        this.thudAt = now + d.range(0.09, 0.3) / (0.35 + h.shove);
        this.play('thud', `thud${Math.floor(d.next() * 4)}`, MIX.thud - 6 + h.shove * 6 + d.range(-4, 0), h.shovePan * 0.8 + d.range(-0.2, 0.2), d.range(0.8, 1.2));
      }
      if (now >= this.grumbleAt) {
        this.play('thud', `grumble${Math.floor(d.next() * 3)}`, MIX.grumble - 4 + h.shove * 5, h.shovePan * 0.8 + d.range(-0.3, 0.3), d.range(0.85, 1.2));
        this.grumbleAt = now + d.range(0.5, 1.8) / (0.4 + h.shove);
      }
    }
    if (h.splashes && now >= this.splashAt) {
      this.splashAt = now + 0.12;
      this.play('thud', `splash${d.next() < 0.5 ? 0 : 1}`, MIX.splash + Math.min(5, h.splashes * 0.5), h.splashPan * 0.8, d.range(0.8, 1.25));
    }
    if (h.tideSoon) {
      this.play('big', 'horn', MIX.horn); this.play('big', 'horn', MIX.horn - 1, 0, 2 ** (7 / 12), 0.75);
    }

    const f = MIX.flourish;
    if (h.outs.length || h.end || h.phase === 'shove') this.hush(0.5, 1);
    for (const o of h.outs) {
      if (o.mine) [74, 71, 66, 62].forEach((m, i) => this.note('big', 'cittern', m, f - 2, i * 0.13));
      else {
        // The ring has shut: a run up the scale that carries on from the pops, and one happy sheep.
        [69, 74, 76, 78, 81, 86].forEach((m, i) => this.note('big', 'cittern', m, f - 2 + i * 0.4, i * 0.062, i * 0.12 - 0.3));
        this.play('big', 'chime', f - 5, 0.2, 1, 0.42);
        this.play('big', 'drumlow', f - 3, 0, 1, 0.37);
        this.baa(MIX.baa + 3, 0, 1, 0.75);
      }
    }
    if (h.phase === 'shove') {
      // Gates open: a roll on the drum and two rising fifths.
      for (let i = 0; i < 6; i++) this.play('thud', i % 2 ? 'drumtip' : 'drummid', f - 10 + i * 1.2, 0, 1, i * 0.07);
      this.play('big', 'drumlow', f, 0, 1, 0.44);
      [50, 57, 62, 69, 74].forEach((m, i) => this.note('big', m < 66 ? 'guitar' : 'cittern', m, f - 1, 0.44 + i * 0.03));
    } else if (h.phase === 'sundown') {
      for (let i = 0; i < 4; i++) this.play('far', 'church', MIX.church - i * 0.8, -0.35, 1, 0.1 + i * 1.9);
      if (this.want === 'match') this.music('sundown');
    }
    if (h.end) {
      [50, 57, 62, 66, 69, 74].forEach((m, i) => this.note('big', m < 66 ? 'guitar' : 'cittern', m, f, 0.05 + i * 0.045));
      this.play('big', 'drumlow', f + 1, 0, 1, 0.05);
      this.play('big', 'bell2', MIX.bellMine - 4, 0, 0.5, 0.4);
      for (let i = 0; i < 3; i++) this.baa(MIX.baa + 1, d.range(-0.7, 0.7), undefined, 0.8 + i * 0.35);
      if (this.want === 'match' || this.want === 'sundown') this.music('none');
    }

    // How hot the fight is, for the band: quick to rouse, slow to settle.
    const heat = Math.min(1, h.shove * 0.95 + h.run * 0.35 + Math.min(0.4, (h.won + h.lost) * 0.05));
    this.fight += (heat - this.fight) * (heat > this.fight ? 0.022 : 0.006);
  }

  private bed(name: string, b: AudioBuffer): void {
    if (this.beds.has(name)) return;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain(), pan = this.ctx.createStereoPanner();
    src.buffer = b; src.loop = true; gain.gain.value = 0;
    src.connect(gain); gain.connect(pan); pan.connect(this.crowd);
    src.start();
    this.beds.set(name, { src, gain, pan, level: 0 });
  }
  private setBed(name: string, gainDb: number, amount: number, pan: number): void {
    const b = this.beds.get(name);
    if (!b) return;
    const v = amount < 0.005 ? 0 : db(gainDb) * amount ** 0.7;
    if (Math.abs(v - b.level) < 0.02 * b.level + 1e-4) return;
    const t = this.ctx.currentTime;
    b.gain.gain.setTargetAtTime(v, t, name === 'water' ? 0.7 : v > b.level ? 0.12 : 0.3);
    b.pan.pan.setTargetAtTime(pan, t, 0.4);
    b.level = v;
  }

  // ------------------------------------------------------------ the band

  music(track: Track | 'none'): void {
    if (track === this.want) return;
    this.want = track;
    const t = this.ctx.currentTime;
    if (this.player) {
      const p = this.player;
      p.ending = true;
      p.out.gain.cancelScheduledValues(t);
      p.out.gain.setTargetAtTime(0, t, track === 'none' ? 0.7 : 0.35);
      p.next = t + 4;
      this.leaving.push(p);
      this.player = null;
    }
  }

  private begin(track: Track): Playing {
    const { ctx } = this, out = ctx.createGain(), layers = {} as Record<Layer, GainNode>;
    out.connect(this.musicDip);
    const level: Record<Layer, number> = { base: 1, lead: 1, drum: 1, drive: 0, heat: 0 };
    for (const l of LAYERS) {
      const g = ctx.createGain(), p = ctx.createStereoPanner();
      p.pan.value = { base: -0.22, lead: 0.12, drum: 0, drive: 0.05, heat: 0.3 }[l];
      if (track === 'sundown' && l === 'drive') level.drive = 0.7;
      g.gain.value = level[l];
      g.connect(p); p.connect(out);
      layers[l] = g;
    }
    return { band: new Band(track, 1 + Math.floor(this.d.next() * 999)), out, layers, level, next: ctx.currentTime + (this.leaving.length ? 0.7 : 0.15), bar: 0, ending: false, live: new Set() };
  }

  /** Looks a little way ahead and hands the next bars to the audio clock. Also tidies up. */
  pump(): void {
    const { ctx } = this, now = ctx.currentTime;
    if (this.want !== 'none' && !this.player && this.has('fiddle85')) this.player = this.begin(this.want);
    const p = this.player;
    if (p) {
      this.balance(p, now);
      const ahead = 0.9;
      // After a long stall start the next bar now, rather than cramming in the ones that were missed.
      if (p.next < now) p.next = now + 0.05;
      while (p.next < now + ahead) {
        const notes = p.band.bar(), secs = barSeconds(p.band.track);
        for (const n of notes) this.playNote(p, n, p.next, secs / 6);
        p.next += secs;
        p.bar++;
      }
    }
    this.leaving = this.leaving.filter((q) => {
      if (now < q.next) return true;
      for (const s of q.live) { try { s.stop(); } catch { /* already over */ } s.disconnect(); }
      q.out.disconnect();
      return false;
    });
    // No ticks for a while (paused, waiting on the network, back in the menus): the crowd goes quiet.
    if (now - this.lastTick > 0.3) for (const k of this.beds.keys()) this.setBed(k, 0, 0, 0);
    if (now - this.lastTick > 0.3) this.fight *= 0.97;
  }

  private balance(p: Playing, now: number): void {
    if (p.band.track !== 'match' && p.band.track !== 'sundown') return;
    const f = this.fight, late = p.band.track === 'sundown', ramp = (a: number, b: number) => Math.max(0, Math.min(1, (f - a) / (b - a)));
    const goal: Record<Layer, number> = {
      base: 0.85 + 0.25 * f, lead: 0.8 + 0.3 * ramp(0.05, 0.5), drum: 0.75 + 0.4 * f,
      drive: late ? 0.65 + 0.35 * ramp(0.1, 0.5) : ramp(0.12, 0.45), heat: late ? 0.25 + 0.75 * ramp(0.2, 0.6) : ramp(0.38, 0.75),
    };
    for (const l of LAYERS) {
      if (Math.abs(goal[l] - p.level[l]) < 0.03) continue;
      p.level[l] = goal[l];
      p.layers[l].gain.setTargetAtTime(goal[l], now, 0.5);
    }
  }

  private playNote(p: Playing, n: Note, bar: number, eighth: number): void {
    // A layer nobody can hear costs nothing.
    if (p.level[n.layer] < 0.03) return;
    const { ctx } = this, tuned = n.inst in RANGES, root = tuned ? rootOf(n.inst as Pitched, n.midi) : 0;
    const b = this.bufs.get(tuned ? n.inst + root : n.inst);
    if (!b) return;
    const at = bar + n.at * eighth, src = ctx.createBufferSource(), g = ctx.createGain(), rate = tuned ? 2 ** ((n.midi - root) / 12) : 1;
    src.buffer = b;
    src.playbackRate.value = rate;
    const v = db(MIX[n.inst as Inst]) * n.vel ** 1.3 * (n.inst === 'whistle' && n.midi > 78 ? 0.72 : 1);
    let stop = at + b.duration / rate;
    if (n.inst === 'whistle' || n.inst === 'fiddle') {
      // Held notes are let go; plucked ones are left to ring.
      const end = Math.min(at + n.len * eighth * 0.96, stop - 0.12), rel = n.inst === 'whistle' ? 0.022 : 0.04, soft = n.len > 4 && n.inst === 'fiddle';
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(v, at + (soft ? Math.min(0.35, n.len * eighth * 0.3) : 0.008));
      g.gain.setValueAtTime(v, Math.max(end, at + (soft ? 0.36 : 0.01)));
      g.gain.setTargetAtTime(0, Math.max(end, at + (soft ? 0.36 : 0.01)), rel);
      stop = Math.min(stop, end + rel * 8);
    } else g.gain.value = v;
    src.connect(g);
    g.connect(p.layers[n.layer]);
    src.start(at);
    src.stop(stop);
    p.live.add(src);
    src.onended = () => { src.disconnect(); g.disconnect(); p.live.delete(src); };
    this.started++;
  }
}

function rootOf(inst: Pitched, midi: number): number {
  const [lo, hi] = RANGES[inst];
  return Math.max(lo, Math.min(hi, lo + 3 * Math.round((midi - lo) / 3)));
}
