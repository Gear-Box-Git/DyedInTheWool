/** Shapes made of wool: closed lumps covered in flat cells, each facing its own way, like the concept pictures. */
import * as THREE from 'three';

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Small repeatable random numbers, so every machine builds the same sheep. */
export function dice(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cache = new Map<string, V3[][]>();
/** A unit ball cut by `count` planes. Each plane leaves one flat, uneven cell. */
function cutBall(count: number, seed: number, rough: number): V3[][] {
  const key = `${count}/${seed}/${rough}`;
  const had = cache.get(key);
  if (had) return had;
  const rnd = dice(seed), dirs: V3[] = [], far: number[] = [];
  const step = Math.sqrt((4 * Math.PI) / count);
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count, r = Math.sqrt(1 - y * y), a = i * 2.399963;
    const j = step * 0.36;
    dirs.push(norm([
      Math.cos(a) * r + (rnd() * 2 - 1) * j, y + (rnd() * 2 - 1) * j, Math.sin(a) * r + (rnd() * 2 - 1) * j,
    ]));
    far.push(1 + (rnd() - 0.5) * rough);
  }
  const out: V3[][] = [];
  dirs.forEach((n, i) => {
    const u = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(n, u), h = far[i];
    let poly: V3[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [
      n[0] * h + (u[0] * a + v[0] * b) * 2, n[1] * h + (u[1] * a + v[1] * b) * 2, n[2] * h + (u[2] * a + v[2] * b) * 2,
    ]);
    for (let k = 0; k < count && poly.length; k++) {
      if (k === i || dot(n, dirs[k]) < -0.2) continue;
      const next: V3[] = [];
      for (let e = 0; e < poly.length; e++) {
        const a = poly[e], b = poly[(e + 1) % poly.length];
        const da = dot(a, dirs[k]) - far[k], db = dot(b, dirs[k]) - far[k];
        if (da <= 0) next.push(a);
        if (da <= 0 !== db <= 0) next.push(lerp(a, b, da / (da - db)));
      }
      poly = next;
    }
    // Merge corners that landed on the same spot.
    poly = poly.filter((p, e) => {
      const q = poly[(e + 1) % poly.length];
      return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > step * 0.004;
    });
    if (poly.length > 2) out.push(poly);
  });
  cache.set(key, out);
  return out;
}

export interface Lump {
  cells: number;
  seed?: number;
  at: V3;
  size: V3;
  /** Unevenness of the cells, 0 to about 0.15. */
  rough?: number;
  /** 0: flat cells. 1: cells rounded like cushions. */
  soft?: number;
  /** 0: each cell shaded by its own angle. 1: shaded as one smooth lump. */
  blend?: number;
  /** Raise the middle of each cell (costs a few more triangles). */
  puff?: number;
  /** How far each cell is tipped at random, so neighbours catch the sun differently. */
  tilt?: number;
  /** Darken the seams between cells, 0 to 1. Only seen where cells are puffed. */
  seam?: number;
  /** Reshape a point on the unit ball before it is sized. */
  bend?: (p: V3) => V3;
}

/** Collects triangles with a colour or four numbers of extra data per vertex. */
export class Shape {
  pos: number[] = [];
  nor: number[] = [];
  extra: number[] = [];
  private readonly width: 3 | 4;
  constructor(width: 3 | 4) { this.width = width; }

  tri(a: V3, b: V3, c: V3, na: V3, nb: V3, nc: V3, ea: number[], eb = ea, ec = ea): void {
    this.pos.push(...a, ...b, ...c);
    this.nor.push(...na, ...nb, ...nc);
    this.extra.push(...ea, ...eb, ...ec);
  }

  /** `paint` gives the extra data for a point; `v` is a random number for its cell. */
  wool(l: Lump, paint: (p: V3, v: number) => number[]): this {
    const rnd = dice((l.seed ?? 1) * 77 + 5);
    const soft = l.soft ?? 0.6, blend = l.blend ?? 0.3;
    for (const cell of cutBall(l.cells, l.seed ?? 1, l.rough ?? 0.06)) {
      const place = (p: V3): V3 => {
        const q = l.bend ? l.bend(p) : p;
        return [q[0] * l.size[0] + l.at[0], q[1] * l.size[1] + l.at[1], q[2] * l.size[2] + l.at[2]];
      };
      const pts = cell.map(place), m: V3 = [0, 0, 0];
      for (const p of pts) for (let k = 0; k < 3; k++) m[k] += p[k] / pts.length;
      let f: V3 = [0, 0, 0];
      pts.forEach((p, i) => {
        const c = cross(sub(p, m), sub(pts[(i + 1) % pts.length], m));
        f = [f[0] + c[0], f[1] + c[1], f[2] + c[2]];
      });
      f = norm(f);
      if (dot(f, sub(m, l.at)) < 0) { f = [-f[0], -f[1], -f[2]]; pts.reverse(); }
      const size = Math.max(...pts.map((p) => Math.hypot(...sub(p, m)))) || 1;
      const v = rnd(), tilt = l.tilt ?? 0;
      const lean: V3 = [f[0] + (rnd() - 0.5) * tilt, f[1] + (rnd() - 0.5) * tilt, f[2] + (rnd() - 0.5) * tilt];
      const shade = (p: V3): V3 => {
        const s = sub(p, l.at);
        const round = norm([s[0] / l.size[0] ** 2, s[1] / l.size[1] ** 2, s[2] / l.size[2] ** 2]);
        const d = sub(p, m);
        const cushion = norm([lean[0] + (d[0] / size) * soft, lean[1] + (d[1] / size) * soft, lean[2] + (d[2] / size) * soft]);
        return norm(lerp(cushion, round, blend));
      };
      const ns = pts.map(shade), dark = 1 - (l.puff ? (l.seam ?? 0) : 0);
      const es = pts.map((p) => { const e = paint(p, v); return this.width === 3 ? e.map((q) => q * dark) : [e[0], e[1], e[2] * dark, e[3]]; });
      if (l.puff) {
        const top: V3 = [m[0] + f[0] * size * l.puff, m[1] + f[1] * size * l.puff, m[2] + f[2] * size * l.puff];
        const nt = norm(lerp(lean, norm(sub(m, l.at)), blend)), et = paint(top, v);
        pts.forEach((p, i) => { const j = (i + 1) % pts.length; this.tri(p, pts[j], top, ns[i], ns[j], nt, es[i], es[j], et); });
      } else {
        for (let i = 1; i < pts.length - 1; i++) this.tri(pts[0], pts[i], pts[i + 1], ns[0], ns[i], ns[i + 1], es[0], es[i], es[i + 1]);
      }
    }
    return this;
  }

  /** Smooth ball. `turn` tips it forward about z, in radians. */
  ball(at: V3, size: V3, across: number, down: number, paint: (p: V3) => number[], turn = 0): this {
    const c = Math.cos(turn), s = Math.sin(turn);
    const rot = (p: V3): V3 => [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
    const point = (i: number, j: number): [V3, V3] => {
      const a = (i / across) * Math.PI * 2, b = (j / down) * Math.PI;
      const u: V3 = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)];
      const q = rot([u[0] * size[0], u[1] * size[1], u[2] * size[2]]);
      return [[q[0] + at[0], q[1] + at[1], q[2] + at[2]], norm(rot([u[0] / size[0], u[1] / size[1], u[2] / size[2]]))];
    };
    for (let j = 0; j < down; j++)
      for (let i = 0; i < across; i++) {
        const [a, na] = point(i, j), [b, nb] = point(i + 1, j), [d, nd] = point(i, j + 1), [e, ne] = point(i + 1, j + 1);
        if (j > 0) this.tri(a, b, e, na, nb, ne, paint(a), paint(b), paint(e));
        if (j < down - 1) this.tri(a, e, d, na, ne, nd, paint(a), paint(e), paint(d));
      }
    return this;
  }

  /** A turned shape: rings of [radius, height] round an upright line through `at`. */
  turned(at: V3, rings: [number, number][], around: number, paint: (p: V3, ring: number) => number[], flat = false): this {
    const p = (i: number, r: number): V3 => {
      const a = (i / around) * Math.PI * 2;
      return [at[0] + Math.cos(a) * rings[r][0], at[1] + rings[r][1], at[2] + Math.sin(a) * rings[r][0]];
    };
    for (let r = 0; r < rings.length - 1; r++) {
      const dr = rings[r + 1][0] - rings[r][0], dy = rings[r + 1][1] - rings[r][1];
      const n = (i: number): V3 => {
        const a = (i / around) * Math.PI * 2;
        return norm([-Math.cos(a) * dy, dr, -Math.sin(a) * dy]);
      };
      for (let i = 0; i < around; i++) {
        const a = p(i, r), b = p(i + 1, r), c = p(i + 1, r + 1), d = p(i, r + 1);
        const na = n(flat ? i + 0.5 : i), nb = n(flat ? i + 0.5 : i + 1);
        if (rings[r][0] > 1e-4) this.tri(a, b, c, na, nb, nb, paint(a, r), paint(b, r), paint(c, r + 1));
        if (rings[r + 1][0] > 1e-4) this.tri(a, c, d, na, nb, na, paint(a, r), paint(c, r + 1), paint(d, r + 1));
      }
    }
    return this;
  }

  /** Hand the triangles to a geometry, sharing corners that match exactly so the card does each one once. */
  fill<T extends THREE.BufferGeometry>(g: T, name: string): T {
    const { pos, nor, extra, width: w } = this, seen = new Map<string, number>(), index: number[] = [];
    const p: number[] = [], n: number[] = [], e: number[] = [];
    for (let i = 0; i < pos.length / 3; i++) {
      const a = pos.slice(i * 3, i * 3 + 3), b = nor.slice(i * 3, i * 3 + 3), c = extra.slice(i * w, i * w + w);
      const key = [...a, ...b, ...c].map((v) => Math.round(v * 5000)).join();
      let k = seen.get(key);
      if (k === undefined) { seen.set(key, (k = p.length / 3)); p.push(...a); n.push(...b); e.push(...c); }
      index.push(k);
    }
    g.setIndex(index);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute(name, new THREE.Float32BufferAttribute(e, w));
    return g;
  }
}

/** Dyes as light bounces off them (linear), a little purer than the menu colours so sunlight does not wash them out. */
export const DYE: V3[] = [[0.72, 0.011, 0.007], [0.004, 0.12, 0.66], [0.93, 0.4, 0.035], [0.27, 0.012, 0.33]];
export const FLEECE: V3 = [0.87, 0.845, 0.78];
export const HIDE: V3 = [0.022, 0.019, 0.017];
