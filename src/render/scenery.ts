import * as THREE from 'three';
import type { Quality } from '../contracts.ts';
import type { Pt } from '../sim/mapdef.ts';
import type { Rng } from '../sim/rng.ts';
import { lineDist } from '../sim/terrain.ts';
import { Builder, rgb, shade, smooth, type V3 } from './build.ts';
import { buildCottage, type House } from './cottages.ts';
import type { Land } from './land.ts';
import { buildWall } from './walls.ts';

const HEDGE = ['#668739', '#719241', '#5d7e35', '#7c9b48'];

/** The low hedge round the field: the edge nobody can cross. */
export function makeHedge(land: Land, rng: Rng, q: Quality, runs: Pt[][]): THREE.InstancedMesh | null {
  const { w, h } = land.map, off = 0.95, gap = q === 'low' ? 1.15 : 0.92, at: [number, number][] = [];
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    const l = Math.hypot(x1 - x0, y1 - y0), n = Math.round(l / gap);
    for (let i = 0; i < n; i++) at.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  };
  line(-off, -off, w + off, -off);
  line(w + off, -off, w + off, h + off);
  line(w + off, h + off, -off, h + off);
  line(-off, h + off, -off, -off);
  const spots = at.filter(([x, y]) => land.shore(x, y) > 0.75 && !runs.some((r) => lineDist(x, y, r) < 0.85));
  if (!spots.length) return null;
  const detail = q === 'low' ? 0 : 1, b = new Builder(), W: [number, number, number] = [1, 1, 1];
  b.ball(rng, -0.26, 0.36, 0.05, 0.5, 0.5, 0.52, W, shade(W, 0.6), detail, 0.07);
  b.ball(rng, 0.3, 0.32, -0.05, 0.48, 0.46, 0.5, W, shade(W, 0.6), detail, 0.07);
  const m = new THREE.InstancedMesh(b.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), spots.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), U = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
  spots.forEach(([x, y], i) => {
    const along = Math.abs(x + off) < 0.01 || Math.abs(x - w - off) < 0.01 ? Math.PI / 2 : 0, s = rng.range(0.9, 1.15);
    M.compose(P.set(x + rng.range(-0.08, 0.08), -0.05, y + rng.range(-0.08, 0.08)), Q.setFromAxisAngle(U, along + (rng.next() < 0.5 ? Math.PI : 0) + rng.range(-0.25, 0.25)), S.set(s * 1.05, s * rng.range(0.88, 1.12), s));
    m.setMatrixAt(i, M);
    m.setColorAt(i, C.set(HEDGE[rng.int(4)]).multiplyScalar(rng.range(0.92, 1.1)));
  });
  m.castShadow = m.receiveShadow = true;
  m.frustumCulled = false;
  return m;
}

/** Field walls beyond the hedge. Walls that reach the border carry on; one more crosses behind. */
export function outerWalls(land: Land, rng: Rng): Pt[][] {
  if (land.sea) return [];
  const { w, h } = land.map, runs: Pt[][] = [];
  for (const wl of land.map.walls ?? [])
    for (const [p, from] of [[wl[0], wl[1]], [wl[wl.length - 1], wl[wl.length - 2]]] as [Pt, Pt][]) {
      const nx = p[0] < 0.7 ? -1 : p[0] > w - 0.7 ? 1 : 0, ny = p[1] < 0.7 ? -1 : p[1] > h - 0.7 ? 1 : 0;
      if ((!nx && !ny) || runs.some((r) => Math.hypot(r[0][0] - p[0], r[0][1] - p[1]) < 4)) continue;
      const l = Math.hypot(p[0] - from[0], p[1] - from[1]) || 1;
      let dx = nx + ((p[0] - from[0]) / l) * 0.7, dy = ny + ((p[1] - from[1]) / l) * 0.7;
      const run: Pt[] = [[p[0], p[1]]];
      let [x, y] = p;
      for (let i = 0; i < 14; i++) {
        const m = Math.hypot(dx, dy) || 1;
        x += (dx / m) * 8; y += (dy / m) * 8;
        run.push([x, y]);
        dx = nx + rng.range(-0.22, 0.22); dy = ny + rng.range(-0.22, 0.22);
      }
      runs.push(run);
    }
  const cross = (along: 'x' | 'y', at: number, a: number, b: number) => {
    const r: Pt[] = [];
    let o = at;
    for (let s = a; s <= b; s += 9) {
      r.push(along === 'x' ? [s, o] : [o, s]);
      o = Math.max(at - 3, Math.min(at + 3, o + rng.range(-1.3, 1.3)));
    }
    runs.push(r);
  };
  cross('x', -16 - rng.range(0, 6), -100, w + 100);
  cross('x', h + 17 + rng.range(0, 6), -60, w + 60);
  if (rng.next() < 0.6) cross('y', -19 - rng.range(0, 5), -60, h + 40);
  if (rng.next() < 0.6) cross('y', w + 19 + rng.range(0, 5), -60, h + 40);
  return runs;
}

export interface Around { trees: [number, number][]; houses: House[] }

/** Where trees and cottages go outside the field. */
export function around(land: Land, rng: Rng, q: Quality, runs: Pt[][], noiseAt: (u: number, v: number) => number): Around {
  const { w, h } = land.map, trees: [number, number][] = [], houses: House[] = [];
  if (land.sea) return { trees, houses };
  const wallGap = (x: number, y: number) => runs.reduce((d, r) => Math.min(d, lineDist(x, y, r)), 99);
  for (let guard = 0; houses.length < 3 && guard < 60; guard++) {
    const side = rng.int(4), a = rng.next(), o = rng.range(9, 24);
    const x = side === 0 ? -o - 3 : side === 1 ? w + o + 3 : a * w, y = side < 2 ? a * h : -o;
    if (wallGap(x, y) < 5.5 || land.shore(x, y) < 8 || houses.some((k) => Math.hypot(k.x - x, k.y - y) < 26)) continue;
    houses.push({ x, y, w: rng.range(6.2, 8), h: rng.range(4.4, 5.2) });
  }
  const reach = q === 'low' ? 80 : 125, cell = { low: 12, medium: 9, high: 8 }[q];
  for (let y = -reach; y < h + reach * 0.8; y += cell)
    for (let x = -reach; x < w + reach; x += cell) {
      const px = x + rng.range(0, cell), py = y + rng.range(0, cell), o = land.outside(px, py);
      const clump = smooth(0.42, 0.68, noiseAt(px * 0.0085 + 0.4, py * 0.0085));
      if (rng.next() > (0.1 + clump * 0.75) * (o > 60 ? 0.6 : 1)) continue;
      // Trees in front would lean over the field, so they stand further back.
      if (o < (py > h ? 7 : py < 0 ? 3.6 : 4.5) || land.shore(px, py) < 3 || wallGap(px, py) < 1.6) continue;
      if (houses.some((k) => Math.abs(k.x - px) < k.w / 2 + 2.6 && py > k.y - 5 && py < k.y + 9)) continue;
      trees.push([px, py]);
    }
  return { trees, houses };
}

export function buildAround(b: Builder, glass: Builder, smoke: V3[], land: Land, rng: Rng, runs: Pt[][], houses: House[], q: Quality): void {
  const ht = (x: number, y: number) => land.height(x, y);
  const nearHouse = (x: number, y: number) => houses.some((k) => Math.abs(k.x - x) < k.w / 2 + 1 && Math.abs(k.y - y) < k.h / 2 + 1);
  for (const r of runs)
    buildWall(b, rng, r, q === 'high' ? 2 : 1, ht, (x, y) => land.shore(x, y) < 0.7 || land.outside(x, y) > { low: 32, medium: 80, high: 110 }[q] || nearHouse(x, y));
  for (const k of houses) buildCottage(b, glass, smoke, rng, k, ht(k.x, k.y), q === 'low');
  // Boulders, on the hills or in the sea.
  const { w, h } = land.map, grey = ['#a7a196', '#98938a', '#b3ad9f'].map(rgb), weed = rgb('#5e6b45');
  for (let i = 0, n = land.sea ? 16 : 14; i < n; i++) {
    const x = rng.range(-55, w + 55), y = rng.range(-50, h + 30), o = land.outside(x, y);
    if (o < 4 || (land.sea ? land.shore(x, y) > -4 : land.shore(x, y) < 1.5 || nearHouse(x, y))) continue;
    for (let j = 0, m = 1 + rng.int(4); j < m; j++) {
      const s = rng.range(0.4, land.sea ? 1.7 : 1.0), k = grey[rng.int(3)];
      b.ball(rng, x + rng.range(-1.6, 1.6), ht(x, y) + s * 0.15, y + rng.range(-1.2, 1.2), s, s * rng.range(0.6, 1), s * 0.85, k, land.sea ? weed : shade(k, 0.55), 1, 0.16);
    }
  }
}

/** A little fishing boat with a tan sail, facing right. */
export function boatGeometry(rng: Rng): THREE.BufferGeometry {
  const b = new Builder(), hull = rgb('#7b3b2a'), rim = rgb('#e8dcc0'), sail = rgb('#c9743c'), wood = rgb('#6b4a30'), m: V3 = [0, 0.4, 0];
  const top: V3[] = [[-1.7, 0.75, -0.55], [0.6, 0.7, -0.7], [2.0, 1.0, 0], [0.6, 0.7, 0.7], [-1.7, 0.75, 0.55]];
  const low: V3[] = [[-1.4, -0.3, -0.3], [0.5, -0.3, -0.4], [1.5, -0.3, 0], [0.5, -0.3, 0.4], [-1.4, -0.3, 0.3]];
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5, u = (p: V3, d: number): V3 => [p[0], p[1] + d, p[2]];
    b.quad(low[i], low[j], top[j], top[i], hull, m, shade(hull, 0.6));
    b.quad(top[i], top[j], u(top[j], 0.12), u(top[i], 0.12), rim, m);
  }
  b.tri(top[0], top[1], top[4], wood, wood, wood, [0, -5, 0]);
  b.tri(top[1], top[3], top[4], wood, wood, wood, [0, -5, 0]);
  b.tri(top[1], top[2], top[3], wood, wood, wood, [0, -5, 0]);
  b.pole(0.2, 0.6, 4.4, 0, 0.08, 0.05, 5, wood);
  for (const s of [-0.02, 0.02]) {
    b.quad([-1.7, 1.25, 0.25 + s], [0.1, 1.15, s], [0.15, 4.1, s], [-1.1, 3.4, 0.2 + s], sail, [0, 2, -s * 100], shade(sail, 0.85));
    b.tri([0.35, 1.2, s], [1.7, 1.3, 0.1 + s], [0.3, 3.7, s], shade(sail, 1.15), shade(sail, 1.15), sail, [0.5, 2, -s * 100]);
  }
  b.ball(rng, -1.1, 1.05, 0, 0.18, 0.3, 0.18, rgb('#35506e'), rgb('#35506e'));
  b.ball(rng, -1.1, 1.45, 0, 0.14, 0.15, 0.14, rgb('#e2b48c'), rgb('#e2b48c'));
  return b.geometry();
}
