/** A soundboard for trying things out: npm run dev, then open /dev/audio.html */
import { bake, type Clip } from '../src/audio/bank.ts';
import { createSoundBoard } from '../src/audio/board.ts';
import { Ear } from '../src/audio/ear.ts';
import type { MapDef } from '../src/sim/mapdef.ts';
import { DT, type Params } from '../src/sim/params.ts';
import { LOOSE, Sim } from '../src/sim/sim.ts';

const board = createSoundBoard(), $ = (s: string) => document.querySelector(s)!;
addEventListener('pointerdown', () => board.unlock(), true);
addEventListener('keydown', () => board.unlock(), true);
const button = (to: string, name: string, fn: () => void) => {
  const b = document.createElement('button');
  b.textContent = name; b.onclick = fn;
  $(to).append(b);
};

const v = { master: 1, music: 1, effects: 1 };
for (const k of ['master', 'music', 'effects'] as const) {
  const l = document.createElement('label'), i = document.createElement('input');
  Object.assign(i, { type: 'range', min: '0', max: '1', step: '0.01', value: '1' });
  i.oninput = () => { v[k] = Number(i.value); board.setVolumes(v); };
  l.append(k + ' ', i); $('#vol').append(l);
}
let held = false;
button('#vol', 'pause', () => board.pause((held = !held)));
for (const t of ['menu', 'match', 'sundown', 'blanket', 'none'] as const) button('#music', t, () => board.music(t));
for (const k of ['move', 'pick', 'back', 'start', 'win', 'lose', 'star'] as const) button('#ui', k, () => board.ui(k));

const field = (e: Partial<MapDef> = {}): MapDef => ({ id: 'lab', name: 'Lab', blurb: '', w: 112, h: 63, base: 'grass', loose: 0, start: 0, spawns: [[34, 32], [70, 32], [56, 10], [56, 53]], ...e });
let sim: Sim | null = null, ring = false, goal = [34, 32];
const start = (map: MapDef, start_: number[], loose: number, params: Partial<Params>) => {
  sim = new Sim({ map, rams: [{ colour: 0, spawn: 0 }, { colour: 1, spawn: 1 }], seed: Date.now(), start: start_, loose, params });
  goal = [34, 32];
  board.music('match');
};
button('#match', 'short match', () => start(field(), [200, 200], 1500, { gatherSeconds: 15, matchSeconds: 90, sundownSeconds: 30 }));
button('#match', 'surround them', () => start(field(), [1700, 260], 0, { gatherSeconds: 1, turnDye: 0.95 }));
button('#match', 'tide', () => start(field({ base: 'sea', land: [[[4, 4], [48, 4], [48, 60], [4, 60]], [[64, 4], [108, 4], [108, 60], [64, 60]]], paths: [{ pts: [[40, 32], [72, 32]], r: 5 }], tide: { every: 24, move: 4, hold: 5 } }), [400, 400], 0, { gatherSeconds: 30 }));
button('#match', 'stop', () => { sim = null; board.music('none'); });

const cv = $('canvas') as HTMLCanvasElement, g = cv.getContext('2d')!, ear = new Ear();
cv.onpointermove = (e) => { goal = [(e.offsetX / cv.clientWidth) * 112, (e.offsetY / cv.clientHeight) * 63]; };
cv.onclick = () => { ring = true; };
let last = performance.now(), acc = 0;
const frame = (now: number) => {
  requestAnimationFrame(frame);
  acc = Math.min(acc + (now - last) / 1000, DT * 4);
  last = now;
  const s = sim;
  if (!s || held) return;
  while (acc >= DT) {
    acc -= DT;
    if (s.phase === 'over') break;
    const r = s.rams[0], dx = goal[0] - r.x, dy = goal[1] - r.y, l = Math.hypot(dx, dy) || 1, m = (Math.min(1, l / 1.5) * 127) / l;
    s.step([{ x: Math.round(dx * m), y: Math.round(dy * m), bell: ring }, { x: Math.round(70 * Math.sin(s.time / 3)), y: Math.round(70 * Math.cos(s.time / 4)), bell: false }]);
    ring = false;
    board.onTick(s, [0]);
    ear.listen(s, [0]);
  }
  g.clearRect(0, 0, 672, 378);
  for (let i = 0; i < s.n; i++) { g.fillStyle = s.colour[i] === LOOSE ? '#f6f1e3' : s.colour[i] ? '#1857b0' : '#d0261d'; g.fillRect(s.x[i] * 6 - 2.5, s.y[i] * 6 - 2.5, 5, 5); }
  g.fillStyle = '#201a14';
  for (const r of s.rams) g.fillRect(r.x * 6 - 6, r.y * 6 - 6, 12, 12);
  const h = ear.heard;
  $('#say').textContent = `${s.phase}  walk ${h.walk.toFixed(2)}  run ${h.run.toFixed(2)}  shove ${h.shove.toFixed(2)}  closing ${h.closing.toFixed(2)}  net ${h.net.toFixed(0)} a second`;
};
requestAnimationFrame(frame);

let raw: AudioContext | null = null;
const work = bake((name: string, c: Clip) => button('#clips', name, () => {
  raw ??= new AudioContext();
  const b = raw.createBuffer(1, c.data.length, c.sr), s = raw.createBufferSource();
  b.copyToChannel(c.data, 0);
  s.buffer = b; s.connect(raw.destination); s.start();
}));
const chew = () => { const e = performance.now() + 5; while (performance.now() < e) if (work.next().done) return; setTimeout(chew, 10); };
chew();
