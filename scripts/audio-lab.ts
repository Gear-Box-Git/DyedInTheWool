/** Runs in a browser page: plays the real engine into an OfflineAudioContext and hands back the samples. See audio-measure.cjs. */
import { bakeAll } from '../src/audio/bank.ts';
import { Engine } from '../src/audio/engine.ts';
import type { Track } from '../src/audio/tune.ts';
import type { MapDef } from '../src/sim/mapdef.ts';
import { DT } from '../src/sim/params.ts';
import { Sim, type RamInput } from '../src/sim/sim.ts';

const clips = bakeAll();
const SR = 48000;
interface Take { secs: number; start?: (e: Engine) => void; tick?: (e: Engine, t: number) => void }

async function record(t: Take): Promise<{ l: string; r: string; ms: number; started: number }> {
  const ctx = new OfflineAudioContext(2, Math.round(t.secs * SR), SR), e = new Engine(ctx);
  for (const [k, c] of clips) e.put(k, c);
  t.start?.(e);
  let n = 1;
  const beat = () => {
    t.tick?.(e, ctx.currentTime);
    if (n % 2 === 0) e.pump();
    if (++n * DT < t.secs - 0.01) ctx.suspend(n * DT).then(beat);
    void ctx.resume();
  };
  ctx.suspend(DT).then(beat);
  const t0 = performance.now(), b = await ctx.startRendering();
  return { l: b64(b.getChannelData(0)), r: b64(b.getChannelData(1)), ms: performance.now() - t0, started: e.started };
}
function b64(f: Float32Array): string {
  const u = new Uint8Array(f.buffer, f.byteOffset, f.byteLength);
  let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
}

const field = (extra: Partial<MapDef> = {}): MapDef => ({ id: 'lab', name: 'Lab', blurb: '', w: 112, h: 63, base: 'grass', loose: 0, start: 0, spawns: [[34, 32], [70, 32], [56, 10], [56, 53]], ...extra });
const steer = (r: { x: number; y: number }, g: number[], bell = false): RamInput => {
  const dx = g[0] - r.x, dy = g[1] - r.y, l = Math.hypot(dx, dy), m = Math.min(1, l / 1.5);
  return { x: l ? Math.round((dx / l) * m * 127) : 0, y: l ? Math.round((dy / l) * m * 127) : 0, bell };
};
type Plan = (t: number) => { a: number[]; b: number[]; bell?: boolean; bellB?: boolean };
function match(secs: number, sim: Sim, plan: Plan, track: Track, solo?: 'music' | 'effects'): Take {
  let left = false;
  return {
    secs, start: (e) => { e.music(track); if (solo) e.volumes({ master: 1, music: 0, effects: 0, [solo]: 1 }); },
    tick: (e, t) => {
      if (sim.phase === 'over') { if (!left && t > sim.time + 5) { left = true; e.music('blanket'); } return; }
      const p = plan(sim.time);
      sim.step([steer(sim.rams[0], p.a, p.bell), steer(sim.rams[1], p.b, p.bellB)]);
      e.tick(sim, [0]);
    },
  };
}
const rams = [{ colour: 0, spawn: 0 }, { colour: 1, spawn: 1 }];
const circle = (t: number, s = 0) => [38 + 2.2 * t + s, 32 + 20 * Math.sin(t / 2 + s)];

const whole = (solo?: 'music' | 'effects') => match(75, new Sim({ map: field(), rams, seed: 7, start: 200, loose: 1500, params: { gatherSeconds: 18, matchSeconds: 62, sundownSeconds: 20 } }),
  (t) => ({ a: t < 20 ? circle(t) : t < 26 ? [60, 32] : t < 34 ? [95, 32] : t < 52 ? [80, 34] : [90, 20], b: t < 18 ? [78 - t, 32 + 20 * Math.cos(t / 2)] : [75, 34], bell: t > 25.9 && t < 26.1, bellB: t > 45 && t < 45.1 }), 'match', solo);

export const TAKES: Record<string, () => Take> = {
  /** A whole match squeezed into a minute, then the blanket. */
  match: () => whole(),
  'match-fx': () => whole('effects'),
  'match-band': () => whole('music'),
  /** A thousand surround eight hundred until nobody is left. */
  surround: () => match(24, new Sim({ map: field(), rams, seed: 7, start: [1700, 260], params: { gatherSeconds: 1, turnDye: 0.95 } }),
    (t) => ({ a: t < 2 ? [50, 32] : t < 7 ? [92, 32] : [70, 32], b: [70, 32], bell: t > 1.9 && t < 2 }), 'match'),
  tide: () => match(26, new Sim({
    map: field({ base: 'sea', land: [[[4, 4], [48, 4], [48, 60], [4, 60]], [[64, 4], [108, 4], [108, 60], [64, 60]]], paths: [{ pts: [[40, 32], [72, 32]], r: 5 }], tide: { every: 24, move: 4, hold: 5 } }),
    rams, seed: 3, start: 400, params: { gatherSeconds: 99 },
  }), (t) => ({ a: t < 13 ? [58, 32] : [30, 32], b: [80, 32] }), 'match'),
  ...Object.fromEntries((['menu', 'match', 'sundown', 'blanket'] as const).map((t) => [`music-${t}`, () => ({ secs: 60, start: (e: Engine) => e.music(t) })])),
  ...Object.fromEntries((['move', 'pick', 'back', 'start', 'star', 'win', 'lose'] as const).map((k) => [`ui-${k}`, () => { let done = false; return { secs: 3.5, tick: (e: Engine, t: number) => { if (!done && t > 0.5) { done = true; e.ui(k); } } }; }])),
};
Object.assign(window, { take: (n: string) => record(TAKES[n]()), takes: Object.keys(TAKES) });
