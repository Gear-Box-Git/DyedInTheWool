import { WALL_HALF, tideLevel, type MapDef, type Pt } from './mapdef.ts';

/** Samples per world unit in the distance field. */
export const RES = 2;

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = px - ax - dx * t, ey = py - ay - dy * t;
  return Math.sqrt(ex * ex + ey * ey);
}
export function lineDist(px: number, py: number, pts: Pt[]): number {
  let d = 1e9;
  for (let i = 0; i + 1 < pts.length; i++) d = Math.min(d, segDist(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
  return d;
}
/** Signed distance to a closed polygon, negative inside. */
export function polyDist(px: number, py: number, p: Pt[]): number {
  let d = 1e9, inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const xi = p[i][0], yi = p[i][1], xj = p[j][0], yj = p[j][1];
    d = Math.min(d, segDist(px, py, xi, yi, xj, yj));
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside ? -d : d;
}

/**
 * Ground a sheep can stand on, as a signed distance field: positive on open ground, negative inside
 * walls and water. Collision, path finding and the tide all read this one field.
 */
export class Terrain {
  readonly map: MapDef;
  readonly w: number;
  readonly h: number;
  readonly nx: number;
  readonly ny: number;
  /** Field with the tide out. */
  readonly dry: Float32Array;
  /** Field in use now. */
  readonly sdf: Float32Array;
  private readonly landD: Float32Array | null = null;
  private readonly pathD: Float32Array | null = null;
  private readonly obst: Float32Array;
  /** The 1-unit path grid: which cells are closed, and how close to an edge they are. */
  readonly gw: number;
  readonly gh: number;
  readonly solid: Uint8Array;
  readonly edge: Float32Array;
  /** 1 where every edge is so far off that a sheep in this cell need not look. */
  readonly open: Uint8Array;
  tide = 0;
  /** Bumped whenever the closed cells change. */
  version = 0;

  constructor(map: MapDef) {
    this.map = map;
    this.w = map.w;
    this.h = map.h;
    this.nx = map.w * RES + 1;
    this.ny = map.h * RES + 1;
    const n = this.nx * this.ny;
    this.dry = new Float32Array(n);
    this.sdf = new Float32Array(n);
    this.obst = new Float32Array(n);
    if (map.base === 'sea') {
      this.landD = new Float32Array(n);
      this.pathD = new Float32Array(n).fill(-1e9);
    }
    for (let j = 0; j < this.ny; j++)
      for (let i = 0; i < this.nx; i++) {
        const x = i / RES, y = j / RES, k = j * this.nx + i;
        let d = Math.min(x, y, map.w - x, map.h - y);
        for (const wl of map.walls ?? []) d = Math.min(d, lineDist(x, y, wl) - WALL_HALF);
        for (const p of map.water ?? []) d = Math.min(d, polyDist(x, y, p));
        for (const p of map.woods ?? []) d = Math.min(d, polyDist(x, y, p));
        for (const b of map.houses ?? []) {
          const qx = Math.abs(x - b.x) - b.w / 2, qy = Math.abs(y - b.y) - b.h / 2;
          const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
          d = Math.min(d, Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0));
        }
        for (const t of map.trees ?? []) d = Math.min(d, Math.sqrt((x - t[0]) * (x - t[0]) + (y - t[1]) * (y - t[1])) - 0.5);
        this.obst[k] = d;
        if (this.landD && this.pathD) {
          let l = -1e9;
          for (const p of map.land ?? []) l = Math.max(l, -polyDist(x, y, p));
          this.landD[k] = l;
          for (const p of map.paths ?? []) this.pathD[k] = Math.max(this.pathD[k], p.r - lineDist(x, y, p.pts));
          d = Math.min(d, Math.max(l, this.pathD[k]));
        }
        this.dry[k] = d;
        this.sdf[k] = d;
      }
    this.gw = map.w;
    this.gh = map.h;
    this.solid = new Uint8Array(this.gw * this.gh);
    this.edge = new Float32Array(this.gw * this.gh);
    this.open = new Uint8Array(this.gw * this.gh);
    this.remask();
  }

  private remask(): void {
    const { gw, gh } = this;
    let changed = false;
    for (let y = 0; y < gh; y++)
      for (let x = 0; x < gw; x++) {
        const d = this.at(x + 0.5, y + 0.5), k = y * gw + x;
        const s = d < 0.25 ? 1 : 0;
        if (s !== this.solid[k]) changed = true;
        this.solid[k] = s;
        this.edge[k] = d < 1.5 ? (1.5 - d) / 1.5 : 0;
        this.open[k] = d > 3.4 ? 1 : 0;
      }
    if (changed) this.version++;
  }

  /** Move the water. Returns true if the ground changed. */
  setTime(time: number): boolean {
    if (!this.map.tide || !this.landD || !this.pathD) return false;
    const lv = tideLevel(this.map.tide, time);
    if (lv === this.tide) return false;
    this.tide = lv;
    let rMax = 0;
    for (const p of this.map.paths ?? []) rMax = Math.max(rMax, p.r);
    const sink = lv * (rMax + 1);
    for (let k = 0; k < this.sdf.length; k++)
      this.sdf[k] = Math.min(this.obst[k], Math.max(this.landD[k], this.pathD[k] - sink));
    this.remask();
    return true;
  }

  at(x: number, y: number, f: Float32Array = this.sdf): number {
    let fx = x * RES, fy = y * RES;
    fx = fx < 0 ? 0 : fx > this.nx - 1.001 ? this.nx - 1.001 : fx;
    fy = fy < 0 ? 0 : fy > this.ny - 1.001 ? this.ny - 1.001 : fy;
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, k = j * this.nx + i;
    return (f[k] * (1 - u) + f[k + 1] * u) * (1 - v) + (f[k + this.nx] * (1 - u) + f[k + this.nx + 1] * u) * v;
  }

  gx = 0;
  gy = 0;
  /** Writes the direction towards open ground to gx, gy. */
  grad(x: number, y: number, f: Float32Array = this.sdf): void {
    const e = 0.5;
    const dx = this.at(x + e, y, f) - this.at(x - e, y, f);
    const dy = this.at(x, y + e, f) - this.at(x, y - e, f);
    const l = Math.sqrt(dx * dx + dy * dy);
    this.gx = l > 1e-6 ? dx / l : 0;
    this.gy = l > 1e-6 ? dy / l : 0;
  }

  /**
   * As grad, for anything standing in water. A drowned path is a ridge in the main field, and a sheep on top
   * of it would tread water until the tide went out, so while the tide is in this points at real land instead.
   */
  shore(x: number, y: number): void {
    if (this.landD && this.tide > 0 && this.at(x, y, this.landD) < 0) this.grad(x, y, this.landD);
    else this.grad(x, y);
  }

  /** True if a straight walk from a to b keeps at least r from every edge. */
  clear(ax: number, ay: number, bx: number, by: number, r: number): boolean {
    const dx = bx - ax, dy = by - ay;
    const n = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dy * dy) / 0.5));
    for (let i = 0; i <= n; i++) if (this.at(ax + (dx * i) / n, ay + (dy * i) / n) < r) return false;
    return true;
  }
}
