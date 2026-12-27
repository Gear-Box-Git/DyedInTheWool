import type { Rng } from '../sim/rng.ts';
import { mix, rgb, shade, type Builder, type RGB, type V3 } from './build.ts';

const LIME = ['#ebe5d6', '#efe6cf', '#e6dfd3', '#ecdcc6'].map(rgb);
const THATCH = ['#d9bd8e', '#d2b382', '#dec498', '#cdab78'].map(rgb);
const DOORS = ['#7a4a2b', '#2f5d62', '#8c3a2c', '#4c6a3a', '#46567c'].map(rgb);
const WOOD = rgb('#6b4a30'), STONE = rgb('#a8a298'), DARK = rgb('#3a3027'), LEAF = rgb('#5b7f2d');
const BLOOM = ['#d8527a', '#f3e9dc', '#e9b32f', '#b04a9c', '#d9482f'].map(rgb);

export interface House { x: number; y: number; w: number; h: number }

/** A thatched cottage filling its footprint exactly, front door towards the camera. Window panes go to `glass`, which lights up at dusk. */
export function buildCottage(b: Builder, glass: Builder, smoke: V3[], rng: Rng, o: House, ground = 0, plain = false): void {
  const { x, y: z, w, h: d } = o;
  const wall = LIME[rng.int(LIME.length)], thatch = THATCH[rng.int(THATCH.length)], door = DOORS[rng.int(DOORS.length)];
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, g = ground;
  const short = Math.min(w, d), tall = 2.45 + Math.min(0.35, short * 0.05), rise = Math.min(2.2, 0.6 + short * 0.25);
  b.box(x0 - 0.05, g - 0.6, z0 - 0.05, x1 + 0.05, g + 0.22, z1 + 0.05, STONE, shade(STONE, 0.6));
  b.box(x0, g + 0.2, z0, x1, g + tall, z1, wall, shade(wall, 0.86));

  // Thatch: hipped, laid in overlapping bands. `along` is the ridge direction.
  const longX = w >= d, L = (longX ? w : d) / 2, D = short / 2, over = 0.3, eave = g + tall - 0.12, top = g + tall + rise;
  const P = (a: number, y: number, c: number): V3 => (longX ? [x + a, y, z + c] : [x + c, y, z + a]);
  const inset = Math.min(L * 0.5, D * 0.42), rows = plain ? 2 : 4, cols = Math.max(2, Math.round(L * (plain ? 0.8 : 1.5)));
  const heart: V3 = [x, g + tall * 0.6, z];
  const long = (t: number) => L + over + (L - inset - L - over) * t, deep = (t: number) => (D + over) * (1 - t);
  for (let r = 0; r < rows; r++) {
    const t0 = r / rows, t1 = (r + 1) / rows, lift = 0.06;
    const yl = eave + (top - eave) * t0 + lift, yh = eave + (top - eave) * t1;
    const hem = eave + (top - eave) * t0 - (r === 0 ? 0.14 : 0.02);
    for (const side of [-1, 1]) {
      for (let i = 0; i < cols; i++) {
        const u0 = (i / cols) * 2 - 1, u1 = ((i + 1) / cols) * 2 - 1, k = shade(thatch, rng.range(0.93, 1.06) * (0.96 + 0.05 * r)), low = shade(k, 0.84);
        const a = P(u0 * long(t0), yl, side * deep(t0)), c = P(u1 * long(t0), yl, side * deep(t0));
        b.quad(a, c, P(u1 * long(t1), yh, side * deep(t1)), P(u0 * long(t1), yh, side * deep(t1)), k, heart, low);
        b.quad([a[0], hem, a[2]], [c[0], hem, c[2]], c, a, shade(k, 0.78), heart, shade(k, 0.6));
      }
      // Hipped end.
      const k = shade(thatch, rng.range(0.93, 1.03)), low = shade(k, 0.84);
      const a = P(side * long(t0), yl, -deep(t0)), c = P(side * long(t0), yl, deep(t0));
      b.quad(a, c, P(side * long(t1), yh, deep(t1)), P(side * long(t1), yh, -deep(t1)), k, heart, low);
      b.quad([a[0], hem, a[2]], [c[0], hem, c[2]], c, a, shade(k, 0.78), heart, shade(k, 0.6));
    }
  }
  // Underside of the eaves, so there is no gap when seen from low down.
  b.quad(P(-long(0), eave - 0.2, -deep(0)), P(long(0), eave - 0.2, -deep(0)), P(long(0), eave - 0.2, deep(0)), P(-long(0), eave - 0.2, deep(0)), shade(thatch, 0.4), [x, top, z]);
  // Ridge roll.
  const rl = L - inset + 0.1, rk = shade(thatch, 0.8), n = plain ? 1 : Math.max(2, Math.round(rl * 1.6));
  for (let i = 0; i < n; i++) {
    const a = -rl + (2 * rl * i) / n, c = -rl + (2 * rl * (i + 1)) / n - (plain ? 0 : 0.05), k = shade(rk, rng.range(0.94, 1.08));
    b.hexa([P(a, top - 0.24, -0.36), P(c, top - 0.24, -0.36), P(c, top - 0.24, 0.36), P(a, top - 0.24, 0.36), P(a, top + 0.12, -0.13), P(c, top + 0.12, -0.13), P(c, top + 0.12, 0.13), P(a, top + 0.12, 0.13)], k, shade(k, 0.8));
  }

  // Chimney.
  const ce = (rng.next() < 0.5 ? -1 : 1) * (L - inset - 0.25), cp = P(ce, 0, 0), ct = top + 0.75, cs = 0.38;
  b.box(cp[0] - cs, top - 0.9, cp[2] - cs, cp[0] + cs, ct, cp[2] + cs, STONE, shade(STONE, 0.75));
  b.box(cp[0] - cs - 0.08, ct, cp[2] - cs - 0.08, cp[0] + cs + 0.08, ct + 0.14, cp[2] + cs + 0.08, shade(STONE, 1.1));
  b.pole(cp[0], ct + 0.14, ct + 0.42, cp[2], 0.17, 0.14, 6, rgb('#b5673f'));
  b.box(cp[0] - 0.1, ct + 0.42, cp[2] - 0.1, cp[0] + 0.1, ct + 0.421, cp[2] + 0.1, DARK);
  smoke.push([cp[0], ct + 0.5, cp[2]]);

  // Front: door in the middle, windows either side.
  const dw = 0.42, dh = Math.min(1.7, tall - 0.42), f = z1;
  b.box(x - dw - 0.12, g + 0.2, f, x + dw + 0.12, g + dh + 0.12, f + 0.05, WOOD);
  b.box(x - dw, g + 0.2, f, x + dw, g + dh, f + 0.09, door, shade(door, 0.8));
  b.box(x + dw * 0.45, g + 0.8, f + 0.09, x + dw * 0.7, g + 0.92, f + 0.14, rgb('#d8b25a'));
  b.box(x - dw - 0.2, g - 0.1, f, x + dw + 0.2, g + 0.16, f + 0.34, shade(STONE, 1.08), shade(STONE, 0.7));
  const windows = (cx: number, face: 'front' | 'side', sx: number) => {
    const ww = 0.32, y0 = g + 1.05, y1 = g + Math.min(1.75, tall - 0.4);
    const slab = (B: Builder, a0: number, a1: number, b0: number, b1: number, out: number, k: RGB) => {
      if (face === 'front') B.box(cx + a0, b0, f - 0.02, cx + a1, b1, f + out, k);
      else B.box(Math.min(sx, sx + Math.sign(sx - x) * out), b0, cx + a0, Math.max(sx, sx + Math.sign(sx - x) * out), b1, cx + a1, k);
    };
    slab(b, -ww - 0.09, ww + 0.09, y0 - 0.09, y1 + 0.09, 0.04, WOOD);
    slab(glass, -ww, ww, y0, y1, 0.06, [1, 1, 1]);
    slab(b, -0.03, 0.03, y0, y1, 0.08, WOOD);
    slab(b, -ww, ww, (y0 + y1) / 2 - 0.03, (y0 + y1) / 2 + 0.03, 0.08, WOOD);
    if (plain) return;
    for (const s of [-1, 1]) slab(b, s * (ww + 0.24) - 0.13, s * (ww + 0.24) + 0.13, y0 - 0.05, y1 + 0.05, 0.07, door);
    if (face === 'front') {
      slab(b, -ww - 0.06, ww + 0.06, y0 - 0.26, y0 - 0.08, 0.26, shade(WOOD, 1.15));
      const k = BLOOM[rng.int(BLOOM.length)];
      for (let i = 0; i < 5; i++) b.ball(rng, cx - ww + (i / 4) * ww * 2, y0 - 0.03, f + 0.16, 0.11, 0.1, 0.11, i % 2 ? LEAF : k, i % 2 ? shade(LEAF, 0.7) : shade(k, 0.8));
    }
  };
  const room = w / 2 - dw - 0.3;
  if (room > 1.15) {
    const per = room > 3.2 ? 2 : 1;
    for (const s of [-1, 1]) for (let i = 0; i < per; i++) windows(x + s * (dw + 0.3 + (room * (i + 0.5)) / per), 'front', 0);
  }
  if (d > 2.4) for (const s of [-1, 1]) windows(z + d * 0.06, 'side', s < 0 ? x0 : x1);

  if (plain) return;
  // Cottage garden: a low border along the front, and sometimes a rose up the wall.
  for (const s of [-1, 1]) {
    if (rng.next() < 0.2) continue;
    for (let a = dw + 0.6; a < w / 2 - 0.1; a += rng.range(0.3, 0.45)) {
      const r = rng.range(0.16, 0.25), px = x + s * a, pz = f + 0.18;
      b.ball(rng, px, g + r * 0.6, pz, r, r, r * 0.9, shade(LEAF, rng.range(0.8, 1.15)), shade(LEAF, 0.5));
      if (rng.next() < 0.75) {
        const k = BLOOM[rng.int(BLOOM.length)];
        b.ball(rng, px + rng.range(-0.08, 0.08), g + r * 1.45, pz + 0.05, 0.085, 0.075, 0.085, k, shade(k, 0.85));
      }
    }
  }
  if (rng.next() < 0.55) {
    const s = rng.next() < 0.5 ? -1 : 1, cx = x + s * (w / 2 - 0.32), k = mix(BLOOM[rng.int(BLOOM.length)], [1, 0.8, 0.8], 0.2);
    for (let i = 0; i < 9; i++) {
      const y = g + 0.2 + (i / 8) * (tall - 0.35), px = cx - s * rng.range(0, 0.1 + i * 0.07);
      b.ball(rng, px, y, f + 0.05, 0.2, 0.19, 0.1, shade(LEAF, rng.range(0.75, 1.1)), shade(LEAF, 0.55));
      if (i > 1) b.ball(rng, px + rng.range(-0.12, 0.12), y + 0.05, f + 0.14, 0.07, 0.07, 0.05, k, k);
    }
  }
}
