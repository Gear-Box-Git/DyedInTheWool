import type { Pt } from '../sim/mapdef.ts';
import type { Rng } from '../sim/rng.ts';
import { rgb, shade, mix, type Builder, type RGB } from './build.ts';

const GREYS = ['#c0bbb0', '#b3ada3', '#cbc5b8', '#a8a399', '#c4bcaa', '#b7b5b0'].map(rgb);
const pick = (rng: Rng): RGB => shade(mix(GREYS[rng.int(GREYS.length)], GREYS[rng.int(GREYS.length)], 0.5), rng.range(0.88, 1.1));

/** Walks a polyline by distance. */
function walker(pts: Pt[]): { length: number; at: (s: number) => [number, number, number, number] } {
  const run = [0];
  for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const length = run[run.length - 1];
  return {
    length,
    at(s) {
      let i = 1;
      while (i < pts.length - 1 && run[i] < s) i++;
      const a = pts[i - 1], b = pts[i], l = run[i] - run[i - 1] || 1, t = (s - run[i - 1]) / l;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l];
    },
  };
}

/**
 * A dry stone wall: courses of flat stones with a row of upright coping stones along the top.
 * `skip` leaves gaps, `courses` can be lowered for walls far away.
 */
export function buildWall(b: Builder, rng: Rng, pts: Pt[], courses: number, height: (x: number, y: number) => number, skip?: (x: number, y: number) => boolean): void {
  const w = walker(pts);
  if (w.length < 0.3) return;
  const body = 0.74, step = body / courses;
  for (let c = 0; c < courses; c++) {
    let s = c % 2 ? -0.1 : 0.05;
    const wide = 0.96 - c * (0.18 / courses);
    while (s < w.length) {
      const len = Math.min(rng.range(0.5, 1.05), Math.max(0.35, w.length + 0.1 - s));
      const [x, y, dx, dy] = w.at(s + len / 2);
      s += len;
      if (skip?.(x, y)) continue;
      const k = pick(rng), off = rng.range(-0.04, 0.04);
      b.stone(rng, x - dy * off, height(x, y) + c * step - 0.02, y + dx * off, dx, dy, len * 0.97, step * 1.02, wide, k, shade(k, c === 0 ? 0.5 : 0.7), 0, 0.96);
    }
  }
  let s = -0.12;
  while (s < w.length) {
    const len = rng.range(0.42, 0.7);
    const [x, y, dx, dy] = w.at(s + len / 2);
    s += len * 1.05;
    if (skip?.(x, y)) continue;
    const k = shade(pick(rng), 1.1), off = rng.range(-0.05, 0.05), high = rng.range(0.27, 0.4);
    b.stone(rng, x - dy * off, height(x, y) + body - 0.04, y + dx * off, dx, dy, len * 0.95, high, rng.range(0.66, 0.78), k, shade(k, 0.62), rng.range(-0.12, 0.24), 0.84);
  }
}
