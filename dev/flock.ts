/**
 * Bench for sheep, rams and effects. dev/flock.html?s=line|hero|rams|ring|spread|team|marks|swim|portraits
 *   &q=low|medium|high  &w=960&h=540  &t=seconds to run first  &live=1 to keep going
 */
import * as THREE from 'three';
import type { MapDef, Quality, RamInput, ViewOptions } from '../src/contracts.ts';
import { FlockLayer } from '../src/render/flock.ts';
import { createPortraits } from '../src/render/portrait.ts';
import { DT } from '../src/sim/params.ts';
import { LOOSE, Sim } from '../src/sim/sim.ts';

const q = new URLSearchParams(location.search), stage = q.get('s') ?? 'hero';
const W = +(q.get('w') ?? 960), H = +(q.get('h') ?? 540), info = document.getElementById('s')!;
const map = (o: Partial<MapDef>): MapDef => ({ id: 'x', name: 'x', blurb: '', w: 112, h: 63, base: 'grass', spawns: [[20, 30], [70, 30], [90, 15], [90, 50]], loose: 0, start: 0, ...o });
type Cam = [number, number, number, number, number, number, number];
interface Stage { sim: Sim; cam: Cam; run: number; go(t: number, i: number): [number, number, boolean?]; opts?: ViewOptions }

/** Pack a colour into a patch of ground, as if it had been standing there a while. */
function pack(sim: Sim, from: number, n: number, inside: (x: number, y: number) => boolean, colour: number): number {
  let k = from;
  for (let gy = 0; k < from + n && gy < 90; gy++)
    for (let gx = 0; k < from + n && gx < 140; gx++) {
      const x = gx + (gy % 2) * 0.5, y = gy * 0.87;
      if (!inside(x, y) || sim.terrain.at(x, y) < 0.5) continue;
      sim.x[k] = sim.px[k] = x + (sim.quirk[k] - 0.5) * 0.3; sim.y[k] = sim.py[k] = y;
      sim.colour[k] = colour; sim.dye[k] = colour === LOOSE ? 0 : 1; k++;
    }
  for (let j = k; j < from + n; j++) { sim.x[j] = sim.px[j] = -200; sim.y[j] = sim.py[j] = -200; }
  return from + n;
}

const stages: Record<string, () => Stage> = {
  line() {
    const m = map({ w: 60, h: 40, spawns: [[44, 26], [16, 26]] });
    const sim = new Sim({ map: m, rams: [{ colour: 0, spawn: 0 }, { colour: 1, spawn: 1 }], seed: 3, start: [560, 560], loose: 0 });
    pack(sim, 0, 560, (x, y) => x > 10 && x < 30 && y > 6, 0);
    pack(sim, 560, 560, (x, y) => x > 30 && x < 50 && y > 6, 1);
    return { sim, cam: [30, 7.2, 40.5, 30, 0, 24, 40], run: 2.4, go: () => [0, 0] };
  },
  hero() {
    const m = map({ spawns: [[81, 26], [53, 31], [97, 44]], walls: [[[24, 0], [22, 10], [18, 20], [40, 24]], [[40, 48], [70, 42]], [[40, 48], [43, 63]], [[80, 0], [81, 22], [92, 26]]] });
    const sim = new Sim({ map: m, rams: [{ colour: 0, spawn: 0 }, { colour: 1, spawn: 1 }, { colour: 2, spawn: 2 }], seed: 5, start: [1650, 850, 800], loose: 0 });
    let k = pack(sim, 0, 1650, (x, y) => x > 1 && x < 45 && y > 20 && y < 60, 0);
    k = pack(sim, k, 850, (x, y) => (x - 60) ** 2 + (y - 31) ** 2 < 270, 1);
    pack(sim, k, 800, (x, y) => ((x - 97) / 15) ** 2 + ((y - 14) / 9) ** 2 < 1 || ((x - 97) / 8) ** 2 + ((y - 34) / 13) ** 2 < 1, 2);
    return { sim, cam: [56, 46, 82, 57, 0, 30, 40], run: 2, go: (t, i) => (i === 1 ? [0, 0] : [i === 0 ? 0 : Math.sin(t) * 20, 0]), opts: { mine: [0] } };
  },
  rams() {
    const m = map({ w: 40, h: 26, spawns: [[8, 17], [16, 17], [24, 17], [32, 17]] });
    const sim = new Sim({ map: m, rams: [0, 1, 2, 3].map((c) => ({ colour: c, spawn: c })), seed: 5, start: 60, loose: 0 });
    [0, 1, 2, 3].forEach((c) => { pack(sim, c * 60, 60, (x, y) => x > c * 8 + 4.5 && x < c * 8 + 11.5 && y > 7 && y < 14.5, c); });
    sim.rams.forEach((r, i) => { r.hx = i % 2 ? 0.55 : -0.55; r.hy = 0.83; });
    return { sim, cam: [20, 6, 33, 20, 2.2, 16, 42], run: 0, go: () => [0, 0], opts: { mine: [1] } };
  },
  ring() {
    const m = map({ w: 70, h: 40, spawns: [[24, 20], [62, 18]], walls: [[[0, 14], [70, 11]], [[0, 30], [30, 26], [70, 26]]] });
    const sim = new Sim({ map: m, rams: [{ colour: 0, spawn: 0 }, { colour: 2, spawn: 1 }], seed: 5, start: [170, 200], loose: 0 });
    pack(sim, 0, 170, (x, y) => x < 20 && y > 15 && y < 26, 0);
    pack(sim, 170, 200, (x, y) => x > 54 && y > 13 && y < 25, 2);
    return { sim, cam: [32, 17, 42, 32, 0, 19, 40], run: 1.5, go: (t, i) => (i ? [0, 0] : [127, 0, t > 0.1]), opts: { mine: [0] } };
  },
  spread() {
    const m = map({ spawns: [[40, 20], [76, 28]], loose: 900, walls: [[[46, 8], [44, 22]], [[72, 36], [78, 62]]] });
    const sim = new Sim({ map: m, rams: [{ colour: 0, spawn: 0 }, { colour: 1, spawn: 1 }], seed: 5, start: [330, 330] });
    return { sim, cam: [56, 44, 80, 56, 0, 30, 40], run: 4, go: (t, i) => (i ? [Math.cos(t) * 90, Math.sin(t) * 60] : [Math.sin(t) * 100, Math.cos(t) * 90]) };
  },
  team() {
    const sim = new Sim({ map: map({ w: 50, h: 28, spawns: [[12, 14], [38, 10], [16, 22], [40, 21]] }), rams: [0, 3, 0, 3].map((c, i) => ({ colour: c, spawn: i })), seed: 5, start: [240, 240], loose: 40 });
    return { sim, cam: [25, 22, 42, 25, 0, 15, 40], run: 2, go: () => [0, 0], opts: { mine: [0], patterns: true } };
  },
  swim() {
    const m = map({ w: 40, h: 24, base: 'sea', land: [[[1, 1], [14, 1], [14, 23], [1, 23]], [[26, 1], [39, 1], [39, 23], [26, 23]]], paths: [{ pts: [[12, 12], [28, 12]], r: 4 }], tide: { every: 8, move: 1.5, hold: 3 }, spawns: [[33, 12], [6, 12]] });
    const sim = new Sim({ map: m, rams: [{ colour: 1, spawn: 0 }, { colour: 2, spawn: 1 }], seed: 5, start: [160, 60] });
    pack(sim, 0, 160, (x, y) => x > 12 && x < 28 && y > 8 && y < 16, 1);
    return { sim, cam: [20, 11, 27, 20, 0, 13, 40], run: 0.2, go: () => [0, 0] };
  },
};
stages.near = () => { const s = stages.rams(); s.cam = [12.5, 3.2, 26, 12.5, 1.9, 16, 40]; return s; };
stages.near2 = () => { const s = stages.rams(); s.cam = [28, 3.2, 26, 28, 1.9, 16, 40]; return s; };
stages.walk = () => { const s = stages.spread(); s.go = (_t, i) => (i ? [0, 0] : [110, 40]); s.run = 2; s.cam = [54, 5, 38, 52, 0.5, 26, 40]; return s; };
stages.end = () => {
  // Weld has nothing left and has eaten some of its crown; Woad flies its white flag.
  const s = stages.rams(); s.run = 2.2; s.go = () => [0, 0]; s.cam = [20, 7, 31, 20, 2.4, 16, 42];
  const { sim } = s, step = sim.step.bind(sim);
  sim.step = (i) => { step(i); if (sim.tick === 2) sim.events.push({ type: 'out', colour: 1 }); if (sim.tick < 5) sim.events.push({ type: 'phase', phase: 'shove' }); };
  return s;
};
stages.marks = () => { const s = stages.rams(); s.opts = { patterns: true, mine: [0] }; s.cam = [20, 12, 26, 20, 1, 13, 42]; return s; };

function main(): void {
  if (stage === 'portraits') {
    const p = createPortraits(380), t = performance.now();
    for (let c = 0; c < 4; c++) { const i = new Image(); i.src = p.get(c); i.style.background = ['#e9d3bd', '#c3d2de', '#e8dcb4', '#d6cbe0'][c]; document.body.append(i); }
    info.textContent = `${(performance.now() - t).toFixed(0)} ms`;
    Object.assign(window, { __shot: () => 'ok' });
    return;
  }
  const st = stages[stage](), { sim } = st, quality = (q.get('q') ?? 'high') as Quality;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = quality !== 'low';
  renderer.info.autoReset = false;
  document.body.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc5d2d8);
  const sun = new THREE.DirectionalLight(0xffedd0, 3.0);
  sun.position.set(sim.map.w / 2 - 40, 60, sim.map.h / 2 + 12);
  sun.target.position.set(sim.map.w / 2, 0, sim.map.h / 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const r = Math.max(sim.map.w, sim.map.h) / 2 + 4;
  Object.assign(sun.shadow.camera, { left: -r, right: r, top: r * 0.8, bottom: -r * 0.8, near: 5, far: 160 });
  sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xd8e6ff, 0x6f7a35, 1.0));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x6f9234 }));
  ground.receiveShadow = true;
  if (stage === 'swim') {
    ground.position.y = -0.4; (ground.material as THREE.MeshLambertMaterial).color.set(0x2b7f98);
    for (const x of [7.5, 32.5]) { const g = new THREE.Mesh(new THREE.BoxGeometry(13, 1, 22), new THREE.MeshLambertMaterial({ color: 0x6f9234 })); g.position.set(x, -0.5, 12); g.receiveShadow = true; scene.add(g); }
  }
  scene.add(ground);
  const stone = new THREE.MeshLambertMaterial({ color: 0xa9a59c });
  for (const w of sim.map.walls ?? []) for (let i = 1; i < w.length; i++) {
    const [ax, ay] = w[i - 1], [bx, by] = w[i], b = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(bx - ax, by - ay), 1.2, 1), stone);
    b.position.set((ax + bx) / 2, 0.6, (ay + by) / 2); b.rotation.y = -Math.atan2(by - ay, bx - ax); b.castShadow = b.receiveShadow = true; scene.add(b);
  }
  const cam = new THREE.PerspectiveCamera(st.cam[6], W / H, 0.5, 400);
  cam.position.set(st.cam[0], st.cam[1], st.cam[2]);
  cam.lookAt(st.cam[3], st.cam[4], st.cam[5]);
  const layer = new FlockLayer(scene, sim, st.opts ?? {}, quality);
  let js = 0, frames = 0;
  const tick = () => {
    const inputs: RamInput[] = sim.rams.map((_, i) => { const [x, y, b] = st.go(sim.time, i); return { x: x | 0, y: y | 0, bell: !!b }; });
    sim.step(inputs);
    layer.onTick(sim);
  };
  const frame = (alpha: number, dt: number) => { const a = performance.now(); layer.update(alpha, dt); js += performance.now() - a; frames++; };
  const draw = () => { renderer.info.reset(); renderer.render(scene, cam); };
  const run = (seconds: number) => { for (let t = 0; t < seconds; t += DT) { tick(); frame(0.5, DT / 2); frame(1, DT / 2); } };
  const shot = (seconds = 0) => {
    run(seconds);
    draw(); frame(1, 1e-6); draw();
    const { triangles, calls } = renderer.info.render;
    const out = { triangles, calls, drawn: layer.drawn, js: +(js / frames).toFixed(3), sheep: sim.n };
    info.textContent = JSON.stringify(out);
    return out;
  };
  run(+(q.get('t') ?? st.run));
  if (stage === 'rams' || stage === 'marks') run(0.03);
  Object.assign(window, {
    __shot: shot,
    /** Milliseconds of script per frame, with the camera known. */
    __bench: (n = 600) => { for (let i = 0; i < 100; i++) frame(i / 100, 1 / 60); js = frames = 0; for (let i = 0; i < n; i++) frame((i % 2) / 2, 1 / 60); return js / frames; },
    __stage: { sim, layer, cam, renderer, scene },
  });
  if (q.get('live')) {
    let last = performance.now(), acc = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt;
      while (acc >= DT) { acc -= DT; tick(); }
      frame(acc / DT, dt); draw();
      if (frames % 60 === 0) info.textContent = `${(1 / dt).toFixed(0)} fps, ${(js / frames).toFixed(2)} ms script, ${renderer.info.render.triangles} triangles`;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  } else shot();
}
main();
