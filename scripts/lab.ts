/**
 * Flock laboratory: runs a set-piece without a browser and writes a contact sheet of frames.
 *   node scripts/lab.ts wrap tmp/wrap.ppm
 */
import { writeFileSync } from 'node:fs';
import type { MapDef } from '../src/sim/mapdef.ts';
import { TICK_RATE, type Params } from '../src/sim/params.ts';
import { LOOSE, Sim, type RamInput } from '../src/sim/sim.ts';

const field = (extra: Partial<MapDef> = {}): MapDef => ({
  id: 'lab', name: 'Lab', blurb: '', w: 112, h: 63, base: 'grass', loose: 0, start: 0,
  spawns: [[34, 32], [70, 32], [56, 10], [56, 53]], ...extra,
});
type Plan = (t: number, s: Sim) => [number, number][];
const pieces: Record<string, { map: MapDef; start: number[]; loose?: number; secs: number; plan: Plan; rams?: number }> = {
  headon: { map: field(), start: [1000, 1000], secs: 24, plan: () => [[52, 32], [58, 32]] },
  wrap: { map: field(), start: [1000, 800], secs: 24, plan: (t) => [t < 2 ? [50, 32] : t < 9 ? [92, 32] : [72, 32], [70, 32]] },
  gate: {
    map: field({ walls: [[[56, 0], [56, 28]], [[56, 35], [56, 63]]] }), start: [800, 1300], secs: 30,
    plan: (t) => [t < 3 ? [50, 32] : [38, 32], [36, 32]],
  },
  wall: { map: field({ walls: [[[56, 12], [56, 63]]] }), start: [1400, 1], secs: 16, plan: () => [[80, 45], [110, 2]] },
  gather: { map: field(), start: [60, 60], loose: 1500, secs: 30, plan: (t) => [[34 + 3.2 * t * 0.8, 32 + 18 * Math.sin(t / 2)], [78 - t, 32 + 18 * Math.cos(t / 2)]] },
};
const name = process.argv[2] ?? 'wrap', out = process.argv[3] ?? `tmp/${name}.ppm`;
const over = Object.fromEntries(process.argv.slice(4).map((a) => [a.split('=')[0], Number(a.split('=')[1])])) as Partial<Params>;
const pc = pieces[name];
const s = new Sim({ map: pc.map, rams: [{ colour: 0, spawn: 0 }, { colour: 1, spawn: 1 }], seed: 7, start: pc.start, loose: pc.loose ?? 0, params: over });
const Z = 6, W = pc.map.w * Z, H = pc.map.h * Z, COLS = 3, ROWS = 3;
const img = Buffer.alloc(W * COLS * H * ROWS * 3);
const rgb = [[208, 38, 29], [24, 87, 176], [240, 170, 28], [120, 34, 130]];
function draw(slot: number): void {
  const ox = (slot % COLS) * W, oy = Math.floor(slot / COLS) * H;
  const put = (x: number, y: number, c: number[]) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const k = ((oy + y) * W * COLS + ox + x) * 3;
    img[k] = c[0]; img[k + 1] = c[1]; img[k + 2] = c[2];
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, s.terrain.at(x / Z, y / Z) < 0 ? [150, 150, 145] : x === 0 || y === 0 ? [0, 0, 0] : [98, 138, 52]);
  const disc = (cx: number, cy: number, r: number, c: number[]) => {
    for (let y = Math.floor((cy - r) * Z); y <= (cy + r) * Z; y++)
      for (let x = Math.floor((cx - r) * Z); x <= (cx + r) * Z; x++)
        if ((x / Z - cx) ** 2 + (y / Z - cy) ** 2 < r * r) put(x, y, c);
  };
  for (let i = 0; i < s.n; i++) {
    const c = s.colour[i] === LOOSE ? [240, 236, 225] : rgb[s.colour[i]].map((v) => v * s.dye[i] + 240 * (1 - s.dye[i]));
    disc(s.x[i], s.y[i], 0.46, c);
  }
  for (const r of s.rams) { disc(r.x, r.y, 1.5, [255, 255, 255]); disc(r.x, r.y, 1.1, rgb[r.colour].map((v) => v * 0.7)); }
}
const steer = (r: { x: number; y: number }, g: [number, number]): RamInput => {
  const dx = g[0] - r.x, dy = g[1] - r.y, l = Math.hypot(dx, dy), m = Math.min(1, l / 1.5);
  return { x: l ? Math.round((dx / l) * m * 127) : 0, y: l ? Math.round((dy / l) * m * 127) : 0, bell: false };
};
const total = pc.secs * TICK_RATE, shots = COLS * ROWS;
let shot = 0;
const t0 = performance.now();
let drawT = 0;
for (let t = 0; t <= total; t++) {
  if (t >= (shot * total) / (shots - 1) - 0.5 && shot < shots) {
    const a = performance.now();
    draw(shot++);
    drawT += performance.now() - a;
    let speed = 0;
    for (let i = 0; i < s.n; i++) speed += Math.hypot(s.vx[i], s.vy[i]);
    console.log(`t=${(t / TICK_RATE).toFixed(1)}  red ${s.counts[0]}  blue ${s.counts[1]}  loose ${s.loose}  mean speed ${(speed / s.n).toFixed(2)}`);
  }
  const g = pc.plan(t / TICK_RATE, s);
  s.step(s.rams.map((r, i) => steer(r, g[i])));
}
console.log(`${((performance.now() - t0 - drawT) / total).toFixed(2)} ms per tick, ${s.n} sheep`);
writeFileSync(out, Buffer.concat([Buffer.from(`P6 ${W * COLS} ${H * ROWS} 255\n`), img]));
