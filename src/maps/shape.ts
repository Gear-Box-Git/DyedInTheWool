import type { Pt } from '../sim/mapdef.ts';

/** Sixteen points round a circle, written out so that every browser builds exactly the same land. */
const A = 0.9239, B = 0.7071, C = 0.3827;
const ROUND: Pt[] = [
  [1, 0], [A, C], [B, B], [C, A], [0, 1], [-C, A], [-B, B], [-A, C],
  [-1, 0], [-A, -C], [-B, -B], [-C, -A], [0, -1], [C, -A], [B, -B], [A, -C],
];
const tidy = (v: number) => Math.round(v * 10) / 10;

/** A lumpy oval. `lumps` scales the 16 rays in turn, clockwise from the right, and repeats if short. */
export function blob(cx: number, cy: number, rx: number, ry: number, lumps: number[] = [1]): Pt[] {
  return ROUND.map(([x, y], i) => {
    const k = lumps[i % lumps.length];
    return [tidy(cx + x * rx * k), tidy(cy + y * ry * k)];
  });
}
/** Part of a circle as a polyline, from ray `from` to ray `to` (sixteenths of a turn, fractions allowed). */
export function arc(cx: number, cy: number, r: number, from: number, to: number): Pt[] {
  const at = (t: number): Pt => {
    const i = Math.floor(t), f = t - i, a = ROUND[((i % 16) + 16) % 16], b = ROUND[(((i + 1) % 16) + 16) % 16];
    let x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f;
    const l = Math.sqrt(x * x + y * y);
    x /= l; y /= l;
    return [tidy(cx + x * r), tidy(cy + y * r)];
  };
  const pts: Pt[] = [at(from)];
  for (let i = Math.floor(from * 2) / 2 + 0.5; i < to; i += 0.5) pts.push(at(i));
  pts.push(at(to));
  return pts;
}
/** The same shape after half a turn about the middle of a w by h field. Two rams facing each other get equal land. */
export function halfTurn(w: number, h: number, pts: Pt[]): Pt[] {
  return pts.map(([x, y]) => [tidy(w - x), tidy(h - y)]);
}
