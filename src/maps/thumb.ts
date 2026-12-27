import { WALL_HALF, type MapDef, type Pt } from '../sim/mapdef.ts';

const GRASS = '#87a544', GRASS_LIGHT = '#9ab552', GRASS_DARK = '#789a3b';
const SEA = '#3f94a8', RIVER = '#2f7f97', BANK = '#a5794c', SAND = '#dccba6', FOAM = '#79b7c2';
const STONE = '#c9c5ba', LEAF = '#50762f', LEAF_LIGHT = '#6b9440', THATCH = '#d8b676', THATCH_DARK = '#bd985b', LIME = '#efeadd';
const SHADE = 'rgba(32, 40, 12, 0.28)';

/** A small steady scatter, so the same map always gets the same picture. */
function scatter(seed: number): () => number {
  let s = seed | 0 || 1;
  return () => {
    s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9;
    s ^= s >>> 13;
    return (s >>> 0) / 4294967296;
  };
}

/** A flat little picture of a map for the menus. Fills w by h, with the land centred and never stretched. */
export function drawMapThumb(ctx: CanvasRenderingContext2D, map: MapDef, w: number, h: number): void {
  const k = Math.max(w / map.w, h / map.h), rnd = scatter(map.w * 31 + map.name.length * 977 + map.loose);
  const line = (pts: Pt[], close = false) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (close) ctx.closePath();
  };
  const dot = (x: number, y: number, r: number, squash = 1) => {
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * squash, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  const mottle = (n: number) => {
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = i % 2 ? GRASS_LIGHT : GRASS_DARK;
      ctx.globalAlpha = 0.32;
      dot(rnd() * map.w, rnd() * map.h, 4 + rnd() * 9, 0.45);
    }
    ctx.globalAlpha = 1;
  };
  const tree = (x: number, y: number, r: number) => {
    ctx.fillStyle = LEAF;
    dot(x, y, r, 0.92);
    ctx.fillStyle = LEAF_LIGHT;
    dot(x - r * 0.25, y - r * 0.3, r * 0.6, 0.85);
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();
  ctx.translate((w - map.w * k) / 2, (h - map.h * k) / 2);
  ctx.scale(k, k);
  ctx.lineJoin = ctx.lineCap = 'round';

  if (map.base === 'sea') {
    ctx.fillStyle = SEA;
    ctx.fillRect(0, 0, map.w, map.h);
    const paths = map.paths ?? [], land = map.land ?? [];
    for (const [grow, c] of [[2.4, FOAM], [0, SAND]] as const) {
      ctx.strokeStyle = ctx.fillStyle = c;
      for (const p of paths) { ctx.lineWidth = (p.r + grow / 2) * 2; line(p.pts); ctx.stroke(); }
      ctx.lineWidth = Math.max(0.01, grow);
      for (const p of land) { line(p, true); ctx.fill(); if (grow) ctx.stroke(); }
    }
    // Grass sits inside a rim of sand.
    for (const p of land) {
      ctx.save();
      line(p, true);
      ctx.fillStyle = GRASS;
      ctx.fill();
      ctx.clip();
      mottle(40);
      ctx.strokeStyle = SAND;
      ctx.lineWidth = 4.4;
      line(p, true);
      ctx.stroke();
      ctx.restore();
    }
  } else {
    ctx.fillStyle = GRASS;
    ctx.fillRect(0, 0, map.w, map.h);
    mottle(90);
  }
  for (const p of map.water ?? []) {
    line(p, true);
    ctx.fillStyle = ctx.strokeStyle = BANK;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = RIVER;
    ctx.fill();
  }
  if (map.fold) {
    const f = map.fold;
    ctx.beginPath();
    if (f.kind === 'circle') ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    else ctx.rect(f.x - f.w / 2, f.y - f.h / 2, f.w, f.h);
    ctx.fillStyle = 'rgba(246, 241, 227, 0.3)';
    ctx.fill();
    ctx.strokeStyle = LIME;
    ctx.lineWidth = 0.8;
    ctx.setLineDash([2.4, 2.2]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // The first scraps of white, thin enough to read as sheep and not as snow.
  ctx.fillStyle = LIME;
  for (let i = 0; i < Math.min(260, map.loose / 8); i++) {
    const x = rnd() * map.w, y = rnd() * map.h;
    if (standable(map, x, y)) dot(x, y, 0.55);
  }

  const lit = Math.min(1.1, map.w / 100);
  for (const wl of map.walls ?? []) {
    ctx.save();
    ctx.translate(0.7, 0.8);
    ctx.strokeStyle = SHADE;
    ctx.lineWidth = WALL_HALF * 2 + 0.7;
    line(wl);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = STONE;
    ctx.lineWidth = WALL_HALF * 2 + 0.4;
    line(wl);
    ctx.stroke();
  }
  for (const p of map.woods ?? []) {
    ctx.fillStyle = SHADE;
    ctx.save();
    ctx.translate(1.4, 1.6);
    line(p, true);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#41622a';
    line(p, true);
    ctx.fill();
    let y0 = 1e9, y1 = -1e9;
    for (const q of p) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    for (let y = y0 + 1; y < y1; y += 3.1)
      for (let x = rnd() * 3; x < map.w; x += 3.4) {
        const tx = x + rnd() * 1.6, ty = y + rnd() * 1.4;
        if (inside(p, tx, ty)) tree(tx, ty, 1.9 + rnd() * 0.9);
      }
  }
  for (const b of map.houses ?? []) {
    const x = b.x - b.w / 2, y = b.y - b.h / 2;
    ctx.fillStyle = SHADE;
    ctx.fillRect(x + 1.2, y + 1.2, b.w, b.h);
    ctx.fillStyle = LIME;
    ctx.fillRect(x, y, b.w, b.h);
    ctx.fillStyle = THATCH;
    ctx.fillRect(x - 0.3, y - 0.3, b.w + 0.6, b.h * 0.42);
    ctx.fillStyle = THATCH_DARK;
    ctx.fillRect(x - 0.3, y - 0.3 + b.h * 0.42, b.w + 0.6, b.h * 0.36);
  }
  for (const [x, y] of map.trees ?? []) {
    ctx.fillStyle = SHADE;
    dot(x + 1.2, y + 1, 2.2, 0.7);
    tree(x, y, 2.1 * lit);
  }
  ctx.restore();
}

function inside(p: Pt[], x: number, y: number): boolean {
  let yes = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i], b = p[j];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes;
  }
  return yes;
}
function standable(map: MapDef, x: number, y: number): boolean {
  if (map.base === 'sea' && !map.land?.some((p) => inside(p, x, y))) return false;
  return !map.water?.some((p) => inside(p, x, y)) && !map.woods?.some((p) => inside(p, x, y));
}
