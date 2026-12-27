import type { Terrain } from './terrain.ts';

/** Bins per unit of cost, and how many there are: enough for a single step to cost up to 120. */
const PER_BIN = 2, BINS = 256;

/**
 * Shortest-way-there field for one colour, solved by marching outwards from it, so that paths are smooth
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
  /** 1 once a cell's cost is final. */
  private readonly done: Uint8Array;
  /**
   * Cells waiting their turn, sorted into bins by cost: a list per bin, each entry a cell and the entry after it.
   * Within a bin they are taken in any order, which costs a path at most a few hundredths of a step and saves
   * keeping them sorted. A cell that gets cheaper is simply added again.
   */
  private readonly bin = new Int32Array(BINS);
  private readonly item: Int32Array;
  private readonly after: Int32Array;
  private used = 0;
  private waiting = 0;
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
    this.done = new Uint8Array(c);
    // Each of its four neighbours can add a cell once, and so can each ram beside it.
    this.item = new Int32Array(c * 8 + 1);
    this.after = new Int32Array(c * 8 + 1);
  }

  private push(c: number): void {
    const b = ((this.dist[c] * PER_BIN) | 0) & (BINS - 1), e = ++this.used;
    this.item[e] = c;
    this.after[e] = this.bin[b];
    this.bin[b] = e;
    this.waiting++;
  }

  /** `cost` is the slowness of each cell (1 = open grass, never less). `src` is x,y pairs. */
  solve(cost: Float32Array, src: ArrayLike<number>): void {
    const { w, h, dist, done, owner, bin, item, after } = this;
    const solid = this.terrain.solid;
    dist.fill(Infinity);
    // Walls and water count as done, so the front never enters them.
    done.set(solid);
    bin.fill(0);
    this.used = this.waiting = 0;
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
    for (let b = 0; this.waiting > 0; b = (b + 1) & (BINS - 1)) {
      while (bin[b]) {
        const q = bin[b], c = item[q];
        bin[b] = after[q];
        this.waiting--;
        if (done[c]) continue;
        done[c] = 1;
        const x = c % w, o = owner[c];
        for (let k = 0; k < 4; k++) {
          let n = c;
          if (k === 0) { if (x === 0) continue; n = c - 1; }
          else if (k === 1) { if (x === w - 1) continue; n = c + 1; }
          else if (k === 2) { n = c - w; if (n < 0) continue; }
          else { n = c + w; if (n >= dist.length) continue; }
          if (done[n]) continue;
          const nx = k === 0 ? x - 1 : k === 1 ? x + 1 : x;
          // The cheaper neighbour each way; the way there climbs both at once if it can.
          let l = nx > 0 ? dist[n - 1] : Infinity, u = n >= w ? dist[n - w] : Infinity;
          if (nx < w - 1 && dist[n + 1] < l) l = dist[n + 1];
          if (n + w < dist.length && dist[n + w] < u) u = dist[n + w];
          const f = cost[n], lo = l < u ? l : u, d = l < u ? u - l : l - u;
          const t = d < f ? lo + (d + Math.sqrt(2 * f * f - d * d)) * 0.5 : lo + f;
          if (t < dist[n]) {
            dist[n] = t;
            owner[n] = o;
            this.push(n);
          }
        }
      }
    }
    this.directions();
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
