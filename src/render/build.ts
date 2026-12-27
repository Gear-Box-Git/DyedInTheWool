import * as THREE from 'three';
import type { Rng } from '../sim/rng.ts';

export type V3 = [number, number, number];
export type RGB = [number, number, number];

const tmpC = new THREE.Color();
/** '#rrggbb' to the linear numbers that vertex colours want. */
export function rgb(hex: string): RGB {
  tmpC.set(hex);
  return [tmpC.r, tmpC.g, tmpC.b];
}
export const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Collects flat-shaded coloured triangles into one mesh, so a whole village is a single draw call. */
export class Builder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];

  get empty(): boolean {
    return this.pos.length === 0;
  }

  /** If `inside` is given the face is turned to look away from it, whatever the corner order. */
  tri(a: V3, b: V3, c: V3, ca: RGB, cb = ca, cc = ca, inside?: V3): void {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    if (inside) {
      const d = ((a[0] + b[0] + c[0]) / 3 - inside[0]) * nx + ((a[1] + b[1] + c[1]) / 3 - inside[1]) * ny + ((a[2] + b[2] + c[2]) / 3 - inside[2]) * nz;
      if (d < 0) { this.tri(a, c, b, ca, cc, cb); return; }
    }
    this.pos.push(...a, ...b, ...c);
    this.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.col.push(...ca, ...cb, ...cc);
  }
  quad(a: V3, b: V3, c: V3, d: V3, k: RGB, inside?: V3, low: RGB = k): void {
    // a,b are the lower edge when `low` differs.
    this.tri(a, b, c, low, low, k, inside);
    this.tri(a, c, d, low, k, k, inside);
  }
  /** Eight corners: four round the bottom, then the four above them. The bottom face is left out. */
  hexa(p: V3[], k: RGB, low = k, top = k): void {
    const m: V3 = [0, 0, 0];
    for (const q of p) for (let i = 0; i < 3; i++) m[i] += q[i] / 8;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(p[i], p[j], p[j + 4], p[i + 4], k, m, low);
    }
    this.quad(p[4], p[5], p[6], p[7], top, m);
  }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, k: RGB, low = k, top = k): void {
    this.hexa([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], k, low, top);
  }
  /**
   * An irregular stone. Centre x,z at height y; `dx,dz` is the unit direction of its length.
   * `lean` tips it along its length, `taper` narrows the top.
   */
  stone(rng: Rng, x: number, y: number, z: number, dx: number, dz: number, len: number, high: number, wide: number, k: RGB, low: RGB, lean = 0, taper = 0.9): void {
    const p: V3[] = [];
    for (let t = 0; t < 2; t++)
      for (const [s, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const f = t ? taper : 1;
        const a = (s * len * 0.5 * f + (t ? lean * high : 0)) + rng.range(-1, 1) * len * 0.07;
        const b = w * wide * 0.5 * f + rng.range(-1, 1) * wide * 0.05;
        p.push([x + dx * a - dz * b, y + (t ? high : 0) + (t ? rng.range(-1, 1) * high * 0.12 + s * lean * len * -0.4 : 0), z + dz * a + dx * b]);
      }
    this.hexa(p, k, low, shade(k, 1.06));
  }
  /** A faceted ball. */
  ball(rng: Rng, x: number, y: number, z: number, rx: number, ry: number, rz: number, k: RGB, low: RGB, detail = 0, rough = 0.12): void {
    const { v, f } = ico(detail);
    const q = v.map((p): V3 => {
      const m = 1 + rng.range(-rough, rough);
      return [x + p[0] * rx * m, y + p[1] * ry * m, z + p[2] * rz * m];
    });
    for (const [a, b, c] of f) {
      const cl = (i: number): RGB => mix(low, k, smooth(-0.8, 0.5, v[i][1]));
      this.tri(q[a], q[b], q[c], cl(a), cl(b), cl(c));
    }
  }
  /** A tapering pole with n sides. */
  pole(x: number, y0: number, y1: number, z: number, r0: number, r1: number, n: number, k: RGB, low = k, bx = 0, bz = 0): void {
    const m: V3 = [x + bx / 2, (y0 + y1) / 2, z + bz / 2];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
      this.quad([x + Math.cos(a) * r0, y0, z + Math.sin(a) * r0], [x + Math.cos(b) * r0, y0, z + Math.sin(b) * r0],
        [x + bx + Math.cos(b) * r1, y1, z + bz + Math.sin(b) * r1], [x + bx + Math.cos(a) * r1, y1, z + bz + Math.sin(a) * r1], k, m, low);
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

const icos: { v: V3[]; f: V3[] }[] = [];
/** Unit icosphere with shared corners. */
export function ico(detail: number): { v: V3[]; f: V3[] } {
  if (icos[detail]) return icos[detail];
  let out: { v: V3[]; f: V3[] };
  if (detail === 0) {
    const t = (1 + Math.sqrt(5)) / 2, l = Math.sqrt(1 + t * t);
    const raw: V3[] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    out = {
      v: raw.map((p) => [p[0] / l, p[1] / l, p[2] / l]),
      f: [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
        [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]],
    };
  } else {
    const b = ico(detail - 1), v = b.v.slice(), f: V3[] = [], seen = new Map<string, number>();
    const mid = (i: number, j: number): number => {
      const key = i < j ? `${i},${j}` : `${j},${i}`;
      let k = seen.get(key);
      if (k === undefined) {
        const p: V3 = [v[i][0] + v[j][0], v[i][1] + v[j][1], v[i][2] + v[j][2]], l = Math.hypot(...p);
        k = v.push([p[0] / l, p[1] / l, p[2] / l]) - 1;
        seen.set(key, k);
      }
      return k;
    };
    for (const [x, y, z] of b.f) {
      const xy = mid(x, y), yz = mid(y, z), zx = mid(z, x);
      f.push([x, xy, zx], [y, yz, xy], [z, zx, yz], [xy, yz, zx]);
    }
    out = { v, f };
  }
  return (icos[detail] = out);
}

/** The one material for everything built from flat coloured triangles. */
export function paintMaterial(): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ vertexColors: true, shadowSide: THREE.DoubleSide });
}
