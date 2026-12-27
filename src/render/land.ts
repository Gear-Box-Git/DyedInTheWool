import * as THREE from 'three';
import { WALL_HALF, type MapDef, type Pt } from '../sim/mapdef.ts';
import { lineDist } from '../sim/terrain.ts';
import { smooth } from './build.ts';

/**
 * Distances to everything on the map, baked into one small texture. The ground is painted from it, so banks,
 * shores and flooded paths line up with what the sheep bump into. The same numbers decide where grass may grow.
 * r: water edge (grass maps) or shore (sea maps), positive on land. g: sand path, positive on it.
 * b: nearest wall, house or trunk. a: nearest wood, negative inside.
 */
export class Land {
  readonly map: MapDef;
  readonly sea: boolean;
  readonly res: number;
  readonly nx: number;
  readonly ny: number;
  readonly data: Float32Array;
  readonly tex: THREE.DataTexture;
  /** Widest sand path; the water rises this much plus one. */
  readonly pathR: number;
  /** 1 if the rivers mostly run up and down the screen, 0 if across. */
  readonly flowsDown: boolean;
  private readonly bumps: boolean;

  constructor(map: MapDef) {
    this.map = map;
    this.sea = map.base === 'sea';
    this.res = Math.min(3, 640 / Math.max(map.w, map.h));
    const nx = (this.nx = Math.ceil(map.w * this.res) + 1), ny = (this.ny = Math.ceil(map.h * this.res) + 1);
    const d = (this.data = new Float32Array(nx * ny * 4));
    this.pathR = Math.max(0, ...(map.paths ?? []).map((p) => p.r));
    this.bumps = !this.sea;
    const shapes = ((this.sea ? map.land : map.water) ?? []).map((p) => outline(p, map.w, map.h));
    const woods = (map.woods ?? []).map((p) => outline(p));
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const x = Math.min(map.w, i / this.res), y = Math.min(map.h, j / this.res), k = (j * nx + i) * 4;
        let r = 40;
        for (const p of shapes) r = Math.min(r, p(x, y, r));
        d[k] = this.sea ? -r : r;
        let g = -40;
        for (const p of map.paths ?? []) g = Math.max(g, p.r - lineDist(x, y, p.pts));
        d[k + 1] = g;
        let b = 40;
        for (const w of map.walls ?? []) b = Math.min(b, lineDist(x, y, w) - WALL_HALF);
        for (const h of map.houses ?? []) b = Math.min(b, houseDist(x, y, h));
        for (const t of map.trees ?? []) b = Math.min(b, Math.hypot(x - t[0], y - t[1]) - 0.3);
        d[k + 2] = b;
        let a = 40;
        for (const p of woods) a = Math.min(a, p(x, y, a));
        d[k + 3] = a;
      }
    const half = new Uint16Array(d.length);
    for (let k = 0; k < d.length; k++) half[k] = THREE.DataUtils.toHalfFloat(d[k]);
    const t = (this.tex = new THREE.DataTexture(half, nx, ny, THREE.RGBAFormat, THREE.HalfFloatType));
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    let tall = 0, wide = 0;
    for (const p of map.water ?? []) {
      const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
      wide += Math.max(...xs) - Math.min(...xs);
      tall += Math.max(...ys) - Math.min(...ys);
    }
    this.flowsDown = tall >= wide;
  }

  /** Beyond the border, things carry straight on with a lazy bend. The ground shader does exactly the same. */
  private at(x: number, y: number, ch: number): number {
    const { w, h } = this.map;
    const ox = x - Math.max(0, Math.min(w, x)), oy = y - Math.max(0, Math.min(h, y));
    const bend = (o: number) => Math.sin(o * 0.06) * Math.min(Math.abs(o) * 0.12, 6);
    const fx = Math.max(0, Math.min(this.nx - 1.001, (x + bend(oy)) * this.res)), fy = Math.max(0, Math.min(this.ny - 1.001, (y + bend(ox)) * this.res));
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, k = (j * this.nx + i) * 4 + ch, s = this.nx * 4, d = this.data;
    const out = Math.hypot(ox, oy);
    const base = (d[k] * (1 - u) + d[k + 4] * u) * (1 - v) + (d[k + s] * (1 - u) + d[k + s + 4] * u) * v;
    return ch >= 2 ? base + out : this.sea ? base - out : base;
  }
  /** How far onto dry, permanent land. Negative in water. */
  shore(x: number, y: number): number {
    return this.at(x, y, 0);
  }
  path(x: number, y: number): number {
    return this.at(x, y, 1);
  }
  solid(x: number, y: number): number {
    return this.at(x, y, 2);
  }
  wood(x: number, y: number): number {
    return this.at(x, y, 3);
  }
  /** How far outside the map, 0 on it. */
  outside(x: number, y: number): number {
    const { w, h } = this.map;
    return Math.hypot(x - Math.max(0, Math.min(w, x)), y - Math.max(0, Math.min(h, y)));
  }
  /** The field itself is flat. Beyond it the land rolls. */
  height(x: number, y: number): number {
    if (!this.bumps) return 0;
    const o = this.outside(x, y);
    if (o < 8) return 0;
    const s = smooth(8, 55, o) * smooth(2, 16, this.shore(x, y));
    return s * (2.6 + 2.2 * Math.sin(x * 0.055 + 1.3) * Math.cos(y * 0.047) + 1.3 * Math.sin(x * 0.11 - y * 0.09));
  }
  dispose(): void {
    this.tex.dispose();
  }
}

/**
 * Signed distance to a closed shape, negative inside, quick enough to ask for every point on the map. Answers `far`
 * when the shape is certainly further off than that. Given a field size, edges along its border do not count, so that
 * rivers can run on beyond it.
 */
function outline(p: Pt[], w = 0, h = 0): (x: number, y: number, far: number) => number {
  const n = p.length, e = 0.6, ax = new Float64Array(n), ay = new Float64Array(n), dx = new Float64Array(n), dy = new Float64Array(n), il = new Float64Array(n);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = p[j], b = p[i];
    ax[i] = a[0]; ay[i] = a[1]; dx[i] = b[0] - a[0]; dy[i] = b[1] - a[1];
    const off = w > 0 && ((a[0] <= e && b[0] <= e) || (a[1] <= e && b[1] <= e) || (a[0] >= w - e && b[0] >= w - e) || (a[1] >= h - e && b[1] >= h - e));
    il[i] = off ? -1 : 1 / Math.max(1e-9, dx[i] * dx[i] + dy[i] * dy[i]);
    x0 = Math.min(x0, b[0]); x1 = Math.max(x1, b[0]); y0 = Math.min(y0, b[1]); y1 = Math.max(y1, b[1]);
  }
  return (x, y, far) => {
    const bx = Math.max(x0 - x, 0, x - x1), by = Math.max(y0 - y, 0, y - y1);
    if (far > 0 && bx * bx + by * by > far * far) return far;
    const qx = w > 0 ? Math.max(0.02, Math.min(w - 0.02, x)) : x, qy = w > 0 ? Math.max(0.02, Math.min(h - 0.02, y)) : y;
    let best = 1600, inside = false;
    for (let i = 0; i < n; i++) {
      const ya = ay[i], yb = ya + dy[i];
      if (yb > qy !== ya > qy && qx < (dx[i] * (qy - ya)) / dy[i] + ax[i]) inside = !inside;
      if (il[i] < 0) continue;
      const px = x - ax[i], py = y - ya;
      let t = (px * dx[i] + py * dy[i]) * il[i];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - dx[i] * t, ey = py - dy[i] * t, d = ex * ex + ey * ey;
      if (d < best) best = d;
    }
    const d = Math.sqrt(best);
    return inside ? -d : d;
  };
}

export function houseDist(x: number, y: number, b: { x: number; y: number; w: number; h: number }): number {
  const qx = Math.abs(x - b.x) - b.w / 2, qy = Math.abs(y - b.y) - b.h / 2;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
}

/** Tiling noise with four grains, coarse to fine, as one RGBA texture. */
export function noiseTexture(): { tex: THREE.DataTexture; at: (u: number, v: number) => number } {
  const N = 256, out = new Uint8Array(N * N * 4), low = new Float32Array(N * N);
  let seed = 7;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  [4, 8, 22, 64].forEach((cells, ch) => {
    const f = new Float32Array(N * N);
    let amp = 1;
    for (let c = cells, o = 0; o < 4 && c <= 128; o++, c *= 2, amp *= 0.52) {
      const g = Float32Array.from({ length: c * c }, rnd);
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const fx = (x / N) * c, fy = (y / N) * c, i = fx | 0, j = fy | 0;
          const u = smooth(0, 1, fx - i), v = smooth(0, 1, fy - j), i1 = (i + 1) % c, j1 = (j + 1) % c;
          f[y * N + x] += amp * ((g[j * c + i] * (1 - u) + g[j * c + i1] * u) * (1 - v) + (g[j1 * c + i] * (1 - u) + g[j1 * c + i1] * u) * v);
        }
    }
    let m = 0, s = 0;
    for (const v of f) m += v / f.length;
    for (const v of f) s += ((v - m) * (v - m)) / f.length;
    s = Math.sqrt(s);
    for (let k = 0; k < f.length; k++) {
      const v = Math.max(0, Math.min(1, 0.5 + (f[k] - m) / (s * 4.6)));
      if (ch === 0) low[k] = v;
      out[k * 4 + ch] = v * 255;
    }
  });
  const tex = new THREE.DataTexture(out, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  const wrap = (v: number) => ((Math.floor(v * N) % N) + N) % N;
  return { tex, at: (u, v) => low[wrap(v) * N + wrap(u)] };
}
