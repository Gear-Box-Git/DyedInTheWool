/**
 * Look at any map: ?map=home-hill&t=280&q=high&run=6&menu=1&mood=dusk&still=1
 * t: match seconds shown (the clock is simply set). run: seconds of real play first, rams walking to the middle.
 * still: no draw loop; call __shot() for one frame.
 */
import type { Quality } from '../src/contracts.ts';
import { MAPS } from '../src/maps.ts';
import { createGameView } from '../src/render/view.ts';
import { Sim } from '../src/sim/sim.ts';
import { DEV_MAPS } from './worldmaps.ts';

const p = new URLSearchParams(location.search), num = (k: string, d: number) => Number(p.get(k) ?? d);
const map = [...DEV_MAPS, ...MAPS].find((m) => m.id === (p.get('map') ?? 'home-hill')) ?? DEV_MAPS[0];
const canvas = document.querySelector('canvas')!;
const t0 = performance.now();
const view = createGameView(canvas, (p.get('q') as Quality) ?? 'high');
const sim = new Sim({ map, seed: 5, rams: [0, 1, 2, 3].slice(0, num('rams', 4)).map((i) => ({ colour: i, spawn: i })), loose: p.has('loose') ? num('loose', 0) : undefined, start: p.has('start') ? num('start', 0) : undefined });
const step = () => {
  sim.step(sim.rams.map((r) => {
    const dx = map.w / 2 - r.x, dy = map.h / 2 - r.y, l = Math.hypot(dx, dy) || 1;
    return { x: Math.round((dx / l) * 90), y: Math.round((dy / l) * 90), bell: false };
  }));
  view.onTick(sim);
};
for (let i = 0; i < num('run', 0) * 30; i++) step();
const jump = (t: number) => {
  sim.tick = Math.round(t * 30);
  sim.terrain.setTime(sim.time);
};
if (p.has('t')) jump(num('t', 0));
const size = () => view.resize(innerWidth, innerHeight, num('dpr', devicePixelRatio));
addEventListener('resize', size);
size();
const opts = { camera: p.has('menu') ? 'menu' : 'match', mood: p.get('mood') ?? undefined } as const;
view.setMatch(sim, opts);
const shot = (dt = 0) => {
  const a = performance.now();
  view.render(1, dt);
  return performance.now() - a;
};
Object.assign(window, { __shot: shot, __view: view, __sim: sim, __jump: jump, __opts: opts, __built: performance.now() - t0 });
if (!p.has('still')) {
  let last = performance.now(), acc = 0;
  const loop = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    for (acc += dt; acc >= 1 / 30; acc -= 1 / 30) step();
    view.render(acc * 30, dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
