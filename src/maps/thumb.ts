import type { MapDef, Pt } from '../sim/mapdef.ts';

// STUB: plain plan of a map.
export function drawMapThumb(g: CanvasRenderingContext2D, map: MapDef, w: number, h: number): void {
  const s = Math.max(w / map.w, h / map.h);
  g.save();
  g.beginPath(); g.rect(0, 0, w, h); g.clip();
  g.fillStyle = map.base === 'sea' ? '#3c93ab' : '#79a344'; g.fillRect(0, 0, w, h);
  g.translate((w - map.w * s) / 2, (h - map.h * s) / 2); g.scale(s, s);
  const poly = (p: Pt[], f: string) => { g.fillStyle = f; g.beginPath(); p.forEach((q) => g.lineTo(q[0], q[1])); g.fill(); };
  for (const p of map.land ?? []) poly(p, '#9db35a');
  g.lineJoin = g.lineCap = 'round';
  for (const p of map.paths ?? []) { g.strokeStyle = '#e0cfa0'; g.lineWidth = p.r * 2; g.beginPath(); p.pts.forEach((q) => g.lineTo(q[0], q[1])); g.stroke(); }
  for (const p of map.water ?? []) poly(p, '#3c93ab');
  for (const p of map.woods ?? []) poly(p, '#33591f');
  g.strokeStyle = '#d5d0c2'; g.lineWidth = 1.2;
  for (const p of map.walls ?? []) { g.beginPath(); p.forEach((q) => g.lineTo(q[0], q[1])); g.stroke(); }
  for (const b of map.houses ?? []) { g.fillStyle = '#caa468'; g.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h); }
  for (const t of map.trees ?? []) { g.fillStyle = '#33591f'; g.beginPath(); g.arc(t[0], t[1], 2, 0, 7); g.fill(); }
  g.restore();
}
