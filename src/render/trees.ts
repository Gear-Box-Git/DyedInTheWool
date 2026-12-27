import * as THREE from 'three';
import type { Quality } from '../contracts.ts';
import type { Rng } from '../sim/rng.ts';
import { Builder, ico, mix, rgb, shade, smooth, type RGB, type V3 } from './build.ts';
import type { Land } from './land.ts';
import type { Live } from './ground.ts';

interface Blob { p: V3; r: V3 }

/** A canopy of overlapping faceted balls. Faces buried inside a neighbour are dropped. */
function canopy(rng: Rng, blobs: Blob[], detail: number, trunk: Builder | null, bottom: number, top: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const { v, f } = ico(detail);
  const inside = (p: V3, skip: number) => blobs.some((b, i) => i !== skip && Math.hypot((p[0] - b.p[0]) / b.r[0], (p[1] - b.p[1]) / b.r[1], (p[2] - b.p[2]) / b.r[2]) < 0.93);
  blobs.forEach((b, bi) => {
    const turn = rng.next() * 6.28, cs = Math.cos(turn), sn = Math.sin(turn), tint = rng.range(0.9, 1.1);
    const dirs = v.map((q): V3 => [q[0] * cs - q[2] * sn, q[1], q[0] * sn + q[2] * cs]);
    const pts = dirs.map((q): V3 => {
      const m = 1 + rng.range(-0.05, 0.05);
      return [b.p[0] + q[0] * b.r[0] * m, b.p[1] + q[1] * b.r[1] * m, b.p[2] + q[2] * b.r[2] * m];
    });
    const buried = pts.map((p) => inside(p, bi));
    for (const t of f) {
      if (t.every((i) => buried[i]) || t.every((i) => dirs[i][1] < -0.72)) continue;
      const fx = t.map((i) => dirs[i]);
      const n: V3 = [fx[0][0] + fx[1][0] + fx[2][0], fx[0][1] + fx[1][1] + fx[2][1], fx[0][2] + fx[1][2] + fx[2][2]];
      const l = Math.hypot(...n);
      for (const i of t) {
        pos.push(...pts[i]);
        // Halfway between flat and round, for soft facets.
        const q: V3 = [n[0] / l + dirs[i][0] * 0.7, n[1] / l + dirs[i][1] * 0.7, n[2] / l + dirs[i][2] * 0.7], m = Math.hypot(...q);
        nor.push(q[0] / m, q[1] / m, q[2] / m);
        const lit = tint * (0.7 + 0.3 * smooth(bottom, bottom + (top - bottom) * 0.7, pts[i][1])) * (0.8 + 0.2 * smooth(-0.5, 0.6, dirs[i][1])) * (buried[i] ? 0.78 : 1);
        col.push(lit, lit, lit * 0.96);
      }
    }
  });
  if (trunk) {
    const g = trunk.geometry();
    pos.push(...(g.attributes.position.array as Float32Array));
    nor.push(...(g.attributes.normal.array as Float32Array));
    col.push(...(g.attributes.color.array as Float32Array));
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Colours in the model are multiplied by a green per tree, so bark is stored divided by an average leaf. */
const LEAVES = ['#6d8c38', '#7d9b42', '#61812f', '#8da84c', '#74923c'].map(rgb);
const BARK = ((): RGB => {
  const b = rgb('#5d4028'), l = LEAVES[0];
  return [b[0] / l[0], b[1] / l[1], b[2] / l[2]];
})();

function standing(rng: Rng, kind: number, few: boolean): THREE.BufferGeometry {
  const t = new Builder(), blobs: Blob[] = [];
  const lean = rng.range(-0.15, 0.15), high = 1.5;
  t.pole(0, -0.5, high + 0.5, 0, 0.3, 0.17, 6, BARK, shade(BARK, 0.6), lean, 0);
  const n = few ? 4 : 6 + (kind % 2), ring = kind === 2 ? 0.8 : 1.0, r0 = few ? 1.15 : 0.95;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + rng.range(-0.3, 0.3), r = r0 * rng.range(0.82, 1.1);
    blobs.push({ p: [lean + Math.cos(a) * ring, high + 0.95 + rng.range(-0.3, 0.45), Math.sin(a) * ring], r: [r, r * 0.95, r] });
  }
  const tops = few ? 1 : kind === 1 ? 3 : 2;
  for (let i = 0; i < tops; i++) {
    const a = (i / tops) * 6.283 + rng.next(), r = rng.range(0.9, 1.1);
    blobs.push({ p: [lean + Math.cos(a) * 0.42, high + 1.85 + rng.range(-0.1, 0.25), Math.sin(a) * 0.42], r: [r, r * 0.95, r] });
  }
  return canopy(rng, blobs, 1, t, high, high + 2.4);
}
/** A crown for the inside of a wood: low, round, no trunk to see. */
function crown(rng: Rng, few: boolean): THREE.BufferGeometry {
  const blobs: Blob[] = [], n = few ? 3 : 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + rng.range(-0.35, 0.35), r = rng.range(0.6, 0.78) * (few ? 1.25 : 1);
    blobs.push({ p: [Math.cos(a) * 0.66, 1.0 + rng.range(-0.18, 0.25), Math.sin(a) * 0.66], r: [r, r * 0.95, r] });
  }
  blobs.push({ p: [0.05, 1.5, 0], r: [0.85, 0.8, 0.85] });
  return canopy(rng, blobs, 1, null, 0.1, 2.1);
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
interface Spot { x: number; y: number; z: number; s: number; k: number }

function plant(geos: THREE.BufferGeometry[], spots: Spot[], rng: Rng, mat: THREE.Material, cast: boolean): THREE.InstancedMesh[] {
  return geos.map((g, gi) => {
    const mine = spots.filter((_, i) => i % geos.length === gi);
    const m = new THREE.InstancedMesh(g, mat, mine.length);
    mine.forEach((t, i) => {
      M.compose(P.set(t.x, t.y, t.z), Q.setFromAxisAngle(UP, rng.next() * 6.28), S.set(t.s * rng.range(0.93, 1.07), t.s * rng.range(0.92, 1.08), t.s));
      m.setMatrixAt(i, M);
      const c = shade(mix(LEAVES[rng.int(LEAVES.length)], LEAVES[rng.int(LEAVES.length)], rng.next()), rng.range(0.9, 1.12) * t.k);
      m.setColorAt(i, C.setRGB(...c));
    });
    m.castShadow = cast;
    m.receiveShadow = cast;
    m.frustumCulled = false;
    return m;
  }).filter((m) => m.count > 0);
}

/** Every tree: single ones on the field, full woods, and the ones scattered outside. */
export function makeTrees(land: Land, rng: Rng, q: Quality, live: Live, far: [number, number][], shadowReach: number): THREE.Object3D[] {
  const { map } = land, few = q === 'low', out: THREE.Object3D[] = [];
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const shapes = [0, 1, 2, 3].slice(0, few ? 2 : 4).map((k) => standing(rng, k, few));
  const near: Spot[] = (map.trees ?? []).map(([x, z]) => ({ x, y: 0, z, s: rng.range(0.82, 0.98), k: 1 }));
  const away: Spot[] = [];
  for (const [x, z] of far) (land.outside(x, z) < shadowReach - 4 ? near : away).push({ x, y: land.height(x, z) - 0.1, z, s: rng.range(0.95, 1.5), k: 1 });
  if (near.length) out.push(...plant(shapes, near, rng, mat, true));
  if (away.length) {
    out.push(...plant(near.length ? shapes.map((g) => g.clone()) : shapes, away, rng, mat, false), shades(away, live));
  } else if (!near.length) shapes.forEach((g) => g.dispose());

  if (map.woods?.length) {
    const wood: Spot[] = [], gap = few ? 2.6 : 2.05;
    const xs = map.woods.flat().map((p) => p[0]), ys = map.woods.flat().map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    let row = 0;
    for (let y = y0; y < y1; y += gap * 0.87, row++)
      for (let x = x0 + (row % 2) * gap * 0.5; x < x1; x += gap) {
        const px = x + rng.range(-0.4, 0.4), py = y + rng.range(-0.35, 0.35), d = -land.wood(px, py);
        // Keep the leaves inside the edge the sheep feel, with more room on the far side where a tall crown would hide them.
        if (d < 0.62 || land.wood(px, py - 1.35) > -0.1) continue;
        const depth = smooth(0.6, 5, d);
        wood.push({ x: px, y: -0.25 + depth * 0.25, z: py, s: (0.84 + 0.62 * depth) * rng.range(0.86, 1.18), k: 0.72 + 0.34 * rng.next() });
      }
    // Thin or tiny woods still get at least a bush.
    if (!wood.length) for (const p of map.woods) wood.push({ x: p.reduce((a, b) => a + b[0], 0) / p.length, y: -0.2, z: p.reduce((a, b) => a + b[1], 0) / p.length, s: 0.7, k: 1 });
    out.push(...plant([0, 1, 2].slice(0, few ? 1 : 3).map(() => crown(rng, few)), wood, rng, mat, true));
  }
  return out;
}

/** Trees too far away for the shadow map get a soft painted shadow that swings and stretches with the sun. */
function shades(spots: Spot[], live: Live): THREE.InstancedMesh {
  const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uSun: live.uSun },
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    vertexShader: /* glsl */ `
      uniform vec3 uSun; varying vec2 vP;
      void main() {
        vec4 o = instanceMatrix * vec4( 0., 0., 0., 1. );
        float s = length( instanceMatrix[0].xyz );
        vP = position.xz;
        vec2 away = -normalize( uSun.xz ), side = vec2( -away.y, away.x );
        float run = length( uSun.xz ) / uSun.y, half1 = 1.7 + 1.2 * run;
        vec2 q = away * ( vP.x * half1 + 2.9 * run ) + side * vP.y * 1.9;
        o.xz += q * s; o.y += .25;
        gl_Position = projectionMatrix * viewMatrix * o;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP;
      void main() { gl_FragColor = vec4( .05, .08, .03, .52 * smoothstep( 1., .72, length( vP ) ) ); }`,
  });
  const mesh = new THREE.InstancedMesh(g, m, spots.length);
  spots.forEach((t, i) => mesh.setMatrixAt(i, M.makeScale(t.s, t.s, t.s).setPosition(t.x, t.y, t.z)));
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}
