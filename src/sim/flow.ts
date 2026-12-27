import type { Terrain } from './terrain.ts';

/**
 * Shortest-way-there field for one colour, solved by fast marching so that paths are smooth
 * rather than stepped. Every ram of the colour is a source, so each sheep heads for the nearer one.
 */
export class FlowField {
  readonly w: number;
  readonly h: number;
  /** Walking cost to the nearest ram; Infinity where it cannot be reached. */
  readonly dist: Float32Array;
  readonly dx: Float32Array;
  readonly dy: Float32Array;
  /** Which source (0, 1, ...) each cell leads to. */
  readonly owner: Uint8Array;
  private readonly heap: Int32Array;
  private readonly pos: Int32Array;
  private n = 0;
  private readonly terrain: Terrain;

  constructor(terrain: Terrain) {
    this.terrain = terrain;
    this.w = terrain.gw;
    this.h = terrain.gh;
    const c = this.w * this.h;
    this.dist = new Float32Array(c);
    this.dx = new Float32Array(c);
    this.dy = new Float32Array(c);
    this.owner = new Uint8Array(c);
    this.heap = new Int32Array(c + 1);
    this.pos = new Int32Array(c);
  }

  private push(c: number): void {
    const { heap, pos, dist } = this;
    if (pos[c] === 0) {
      heap[++this.n] = c;
      pos[c] = this.n;
    }
    let i = pos[c];
    const d = dist[c];
    while (i > 1) {
      const p = i >> 1, pc = heap[p];
      if (dist[pc] <= d) break;
      heap[i] = pc;
      pos[pc] = i;
      i = p;
    }
    heap[i] = c;
    pos[c] = i;
  }
  private pop(): number {
    const { heap, pos, dist } = this;
    const top = heap[1], last = heap[this.n--];
    pos[top] = -1;
    if (this.n > 0) {
      const d = dist[last];
      let i = 1;
      for (;;) {
        let k = i << 1;
        if (k > this.n) break;
        if (k < this.n && dist[heap[k + 1]] < dist[heap[k]]) k++;
        if (dist[heap[k]] >= d) break;
        heap[i] = heap[k];
        pos[heap[i]] = i;
        i = k;
      }
      heap[i] = last;
      pos[last] = i;
    }
    return top;
  }

  /** `cost` is the slowness of each cell (1 = open grass). `src` is x,y pairs. */
  solve(cost: Float32Array, src: ArrayLike<number>): void {
    const { w, h, dist, pos } = this;
    const solid = this.terrain.solid;
    dist.fill(Infinity);
    pos.fill(0);
    this.n = 0;
    for (let s = 0; s + 1 < src.length; s += 2) {
      const sx = src[s], sy = src[s + 1];
      const cx = Math.floor(sx), cy = Math.floor(sy);
      // If the ram stands somewhere no path cell can see, widen until something is found.
      let hit = false;
      for (let r = 1; r <= 8 && !hit; r++)
        for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++)
          for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) {
            const c = y * w + x;
            if (solid[c]) continue;
            if (r <= 3 && !this.terrain.clear(x + 0.5, y + 0.5, sx, sy, 0)) continue;
            const ex = x + 0.5 - sx, ey = y + 0.5 - sy;
            const d = Math.sqrt(ex * ex + ey * ey);
            hit = true;
            if (d < dist[c]) {
              dist[c] = d;
              this.owner[c] = s >> 1;
              this.push(c);
            }
          }
    }
    while (this.n > 0) {
      const c = this.pop();
      const x = c % w, y = (c - x) / w;
      if (x > 0) this.relax(c, c - 1, x - 1, y, cost);
      if (x < w - 1) this.relax(c, c + 1, x + 1, y, cost);
      if (y > 0) this.relax(c, c - w, x, y - 1, cost);
      if (y < h - 1) this.relax(c, c + w, x, y + 1, cost);
    }
    this.directions();
  }

  private relax(from: number, c: number, x: number, y: number, cost: Float32Array): void {
    const { w, h, dist, pos } = this;
    if (pos[c] === -1 || this.terrain.solid[c]) return;
    const a = Math.min(x > 0 ? dist[c - 1] : Infinity, x < w - 1 ? dist[c + 1] : Infinity);
    const b = Math.min(y > 0 ? dist[c - w] : Infinity, y < h - 1 ? dist[c + w] : Infinity);
    const f = cost[c];
    const lo = a < b ? a : b, hi = a < b ? b : a;
    let t = lo + f;
    if (hi < t) t = (lo + hi + Math.sqrt(2 * f * f - (hi - lo) * (hi - lo))) * 0.5;
    if (t < dist[c]) {
      dist[c] = t;
      this.owner[c] = this.owner[from];
      this.push(c);
    }
  }

  /** Rebuild dx, dy from dist. Called by solve, and after dist has been restored from a snapshot. */
  directions(): void {
    const { w, h, dist, dx, dy } = this;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = y * w + x, d = dist[c];
        let gx = 0, gy = 0;
        if (d !== Infinity) {
          const l = x > 0 ? dist[c - 1] : Infinity, r = x < w - 1 ? dist[c + 1] : Infinity;
          const u = y > 0 ? dist[c - w] : Infinity, b = y < h - 1 ? dist[c + w] : Infinity;
          if (l < r) gx = l < d ? l - d : 0;
          else gx = r < d ? d - r : 0;
          if (u < b) gy = u < d ? u - d : 0;
          else gy = b < d ? d - b : 0;
          const m = Math.sqrt(gx * gx + gy * gy);
          if (m > 0) {
            gx /= m;
            gy /= m;
          }
        }
        dx[c] = gx;
        dy[c] = gy;
      }
  }

  ox = 0;
  oy = 0;
  /** Smoothly sampled direction at a point, written to ox, oy. Returns false if there is no way. */
  sample(x: number, y: number): boolean {
    const { w, h, dx, dy } = this;
    let fx = x - 0.5, fy = y - 0.5;
    fx = fx < 0 ? 0 : fx > w - 1.001 ? w - 1.001 : fx;
    fy = fy < 0 ? 0 : fy > h - 1.001 ? h - 1.001 : fy;
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, c = j * w + i;
    const a = (1 - u) * (1 - v), b = u * (1 - v), d = (1 - u) * v, e = u * v;
    const sx = dx[c] * a + dx[c + 1] * b + dx[c + w] * d + dx[c + w + 1] * e;
    const sy = dy[c] * a + dy[c + 1] * b + dy[c + w] * d + dy[c + w + 1] * e;
    const l = Math.sqrt(sx * sx + sy * sy);
    if (l < 1e-5) {
      this.ox = this.oy = 0;
      return false;
    }
    this.ox = sx / l;
    this.oy = sy / l;
    return true;
  }
  distAt(x: number, y: number): number {
    const i = Math.max(0, Math.min(this.w - 1, Math.floor(x))), j = Math.max(0, Math.min(this.h - 1, Math.floor(y)));
    return this.dist[j * this.w + i];
  }
}
