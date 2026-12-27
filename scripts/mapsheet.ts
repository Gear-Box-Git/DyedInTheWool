/**
 * Draws every battle map and drove level into one contact sheet, and prints how much room and land each ram gets.
 *   node scripts/mapsheet.ts tmp/maps.ppm [maps|drove]
 */
import { writeFileSync } from 'node:fs';
import { DROVE } from '../src/drove/levels.ts';
import { MAPS } from '../src/maps.ts';
import type { MatchConfig } from '../src/contracts.ts';
import { FlowField } from '../src/sim/flow.ts';
import { LOOSE, Sim } from '../src/sim/sim.ts';
import { lineDist } from '../src/sim/terrain.ts';

const out = process.argv[2] ?? 'tmp/maps.ppm', which = process.argv[3] ?? '';
const seat = (i: number) => ({ colour: i, spawn: i, driver: { kind: 'idle' as const }, name: '' });
const all: { name: string; config: MatchConfig }[] = [
  ...(which === 'drove' ? [] : MAPS.map((map) => ({ name: map.id, config: { map, seats: [0, 1, 2, 3].map(seat), seed: 5 } }))),
  ...(which === 'maps' ? [] : DROVE.map((l, i) => ({ name: `${i + 1} ${l.id}`, config: l.config(5, 0) }))),
];
const COLS = which === 'maps' ? 2 : 4, W = which === 'maps' ? 760 : 480, H = Math.round((W * 70) / 124), PAD = 6;
const rows = Math.ceil(all.length / COLS), TW = COLS * (W + PAD), TH = rows * (H + PAD);
const img = Buffer.alloc(TW * TH * 3, 40);
const rgb = [[208, 38, 29], [24, 87, 176], [240, 170, 28], [120, 34, 130]];

all.forEach(({ name, config }, slot) => {
  const s = new Sim({ ...config, rams: config.seats.map((q) => ({ colour: q.colour, spawn: q.spawn })) });
  const m = config.map, t = s.terrain, Z = Math.min(W / m.w, H / m.h);
  const ox = (slot % COLS) * (W + PAD), oy = Math.floor(slot / COLS) * (H + PAD);
  const put = (x: number, y: number, c: number[]) => {
    if (x < 0 || y < 0 || x >= m.w * Z || y >= m.h * Z) return;
    const k = ((oy + Math.floor(y)) * TW + ox + Math.floor(x)) * 3;
    for (let i = 0; i < 3; i++) img[k + i] = c[i];
  };
  for (let y = 0; y < m.h * Z; y++)
    for (let x = 0; x < m.w * Z; x++) {
      const wx = x / Z, wy = y / Z;
      let c = [104, 146, 56];
      if (t.at(wx, wy) < 0) {
        const dot = (Math.floor(wx) + Math.floor(wy)) % 2 === 0;
        c = m.base === 'sea' || m.water?.length ? [52, 136, 158] : m.woods?.length ? (dot ? [52, 84, 32] : [60, 96, 38]) : [176, 172, 160];
        if (m.walls?.some((l) => lineDist(wx, wy, l) < 0.8)) c = [176, 172, 160];
        if (m.houses?.some((h) => Math.abs(wx - h.x) < h.w / 2 && Math.abs(wy - h.y) < h.h / 2)) c = [206, 168, 108];
      } else if (m.fold) {
        const f = m.fold;
        if (f.kind === 'circle' ? (wx - f.x) ** 2 + (wy - f.y) ** 2 < f.r * f.r : Math.abs(wx - f.x) < f.w / 2 && Math.abs(wy - f.y) < f.h / 2) c = [170, 190, 96];
      }
      put(x, y, c);
    }
  const disc = (cx: number, cy: number, r: number, c: number[]) => {
    for (let y = (cy - r) * Z; y <= (cy + r) * Z; y++)
      for (let x = (cx - r) * Z; x <= (cx + r) * Z; x++) if ((x / Z - cx) ** 2 + (y / Z - cy) ** 2 < r * r) put(x, y, c);
  };
  for (let i = 0; i < s.n; i++) disc(s.x[i], s.y[i], 0.45, s.colour[i] === LOOSE ? [240, 236, 225] : rgb[s.colour[i]]);
  for (const [x, y] of m.trees ?? []) disc(x, y, 1.3, [40, 66, 24]);
  for (const r of s.rams) { disc(r.x, r.y, 1.9, [255, 255, 255]); disc(r.x, r.y, 1.4, rgb[r.colour].map((v) => v * 0.7)); }

  // Who gets to each loose sheep first, for 2, 3 and 4 rams.
  let open = 0;
  for (let k = 0; k < t.solid.length; k++) if (!t.solid[k]) open++;
  const cost = new Float32Array(t.solid.length).fill(1);
  const share = [2, 3, 4].filter((n) => n <= m.spawns.length).map((n) => {
    const f = new FlowField(t), got = new Array(n).fill(0);
    f.solve(cost, m.spawns.slice(0, n).flat());
    for (let i = 0; i < s.n; i++) if (s.colour[i] === LOOSE) got[f.owner[Math.floor(s.y[i]) * f.w + Math.floor(s.x[i])]]++;
    return got.map((v) => Math.round((100 * v) / Math.max(1, s.loose))).join('/');
  });
  console.log(`${name.padEnd(22)} ${m.w}x${m.h} sheep ${s.n} packed ${((s.n * 87) / open).toFixed(0)}% of open${which === 'maps' ? `  shares ${share.join('  ')}` : ''}`);
});
writeFileSync(out, Buffer.concat([Buffer.from(`P6 ${TW} ${TH} 255\n`), img]));
