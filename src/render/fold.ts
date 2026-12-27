import * as THREE from 'three';
import type { Fold } from '../sim/mapdef.ts';
import type { Rng } from '../sim/rng.ts';
import { rgb, shade, type Builder } from './build.ts';

const WOOD = rgb('#a5835a'), CHALK = rgb('#f4efe0'), STRAW = ['#e2c67c', '#d3b262', '#efdca0'].map(rgb);

/** Walk once round the edge of the fold. Gives a place and the direction of travel. */
function edge(f: Fold): { length: number; at: (s: number) => [number, number, number, number] } {
  if (f.kind === 'circle') {
    const length = 2 * Math.PI * f.r;
    return { length, at: (s) => { const a = s / f.r; return [f.x + Math.cos(a) * f.r, f.y + Math.sin(a) * f.r, -Math.sin(a), Math.cos(a)]; } };
  }
  const { w, h } = f, x = f.x - w / 2, y = f.y - h / 2;
  return {
    length: 2 * (w + h),
    at: (s) => {
      if (s < w) return [x + s, y, 1, 0];
      if (s < w + h) return [x + w, y + s - w, 0, 1];
      if (s < 2 * w + h) return [x + w - (s - w - h), y + h, -1, 0];
      return [x, y + h - (s - 2 * w - h), 0, -1];
    },
  };
}

/**
 * The place a level asks you to fill: stakes with whitewashed tops, tall enough to show above a full fold, a few
 * lengths of hurdle, and straw. Sheep walk through it freely, so the hurdles are short and leave wide gaps.
 */
export function buildFold(b: Builder, rng: Rng, f: Fold): void {
  const e = edge(f), corners = f.kind === 'rect' ? [0, f.w, f.w + f.h, 2 * f.w + f.h] : [], n = Math.max(8, Math.round(e.length / 3.1));
  const stake = (s: number) => {
    const [x, z] = e.at((s + e.length) % e.length), bx = rng.range(-0.08, 0.08), high = rng.range(1.5, 1.65);
    b.pole(x, -0.1, high, z, 0.13, 0.11, 6, WOOD, shade(WOOD, 0.55), bx, 0);
    b.pole(x + bx, high, high + 0.42, z, 0.17, 0.15, 6, CHALK, shade(CHALK, 0.85));
    b.ball(rng, x + bx, high + 0.42, z, 0.16, 0.1, 0.16, CHALK, CHALK, 0, 0);
  };
  const hurdle = (s: number, long: number) => {
    for (const y of [0.3, 0.62, 0.94]) {
      const [x0, z0, dx, dz] = e.at((s + e.length) % e.length), k = shade(WOOD, rng.range(0.85, 1.12)), dip = rng.range(-0.04, 0.04);
      const p = (t: number, o: number, up: number): [number, number, number] => [x0 + dx * t - dz * o, y + up + dip * t, z0 + dz * t + dx * o];
      b.hexa([p(0, -0.05, 0), p(long, -0.05, 0), p(long, 0.05, 0), p(0, 0.05, 0), p(0, -0.05, 0.12), p(long, -0.05, 0.12), p(long, 0.05, 0.12), p(0, 0.05, 0.12)], k, shade(k, 0.7));
    }
  };
  if (corners.length) {
    // Hurdles meet at the corners, with stakes between.
    corners.forEach((c, i) => {
      const next = corners[i + 1] ?? e.length, run = next - c, long = Math.min(2.6, run * 0.25), m = Math.max(2, Math.round(run / 3.4));
      hurdle(c, long); stake(c); stake(c + long);
      hurdle(next - long, long); stake(next - long);
      for (let k = 1; k < m; k++) { const s = c + (run * k) / m; if (s - c > long + 1.2 && next - s > long + 1.2) stake(s); }
    });
  } else {
    for (let i = 0; i < n; i++) stake((i / n) * e.length);
    for (let i = 0; i < n; i += Math.max(3, Math.round(n / 5))) {
      // A straight rail across a short piece of the round.
      const a = e.at((i / n) * e.length), c = e.at(((i + 1) / n) * e.length), long = Math.hypot(c[0] - a[0], c[1] - a[1]);
      for (const y of [0.3, 0.62, 0.94]) {
        const k = shade(WOOD, rng.range(0.85, 1.12)), dx = (c[0] - a[0]) / long, dz = (c[1] - a[1]) / long;
        const p = (q: number[], o: number, up: number): [number, number, number] => [q[0] - dz * o, y + up, q[1] + dx * o];
        b.hexa([p(a, -0.05, 0), p(c, -0.05, 0), p(c, 0.05, 0), p(a, 0.05, 0), p(a, -0.05, 0.12), p(c, -0.05, 0.12), p(c, 0.05, 0.12), p(a, 0.05, 0.12)], k, shade(k, 0.7));
      }
    }
  }
  // Loose straw.
  const rx = f.kind === 'circle' ? f.r : f.w / 2, ry = f.kind === 'circle' ? f.r : f.h / 2;
  for (let i = 0, many = Math.min(420, Math.round(rx * ry * 4)); i < many; i++) {
    const u = rng.range(-1, 1), v = rng.range(-1, 1);
    if (f.kind === 'circle' && u * u + v * v > 0.95) continue;
    const x = f.x + u * rx * 0.96, z = f.y + v * ry * 0.96, a = rng.next() * 6.283, l = rng.range(0.25, 0.55), w = 0.05, y = rng.range(0.05, 0.12);
    const dx = Math.cos(a) * l, dz = Math.sin(a) * l, ox = -Math.sin(a) * w, oz = Math.cos(a) * w, k = STRAW[rng.int(3)];
    b.quad([x - dx - ox, y, z - dz - oz], [x + dx - ox, y + 0.05, z + dz - oz], [x + dx + ox, y + 0.05, z + dz + oz], [x - dx + ox, y, z - dz + oz], k, [x, -5, z]);
  }
}

/** Trodden straw on the ground with a line of chalk round it. */
export function foldFloor(f: Fold, noise: THREE.Texture): THREE.Mesh {
  const hx = f.kind === 'circle' ? f.r : f.w / 2, hy = f.kind === 'circle' ? f.r : f.h / 2;
  const g = new THREE.PlaneGeometry(2 * hx + 3, 2 * hy + 3).rotateX(-Math.PI / 2);
  const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.customProgramCacheKey = () => 'fold';
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: noise };
    s.uniforms.uHalf = { value: new THREE.Vector3(hx, hy, f.kind === 'circle' ? f.r : 0.4) };
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 vAt;\nvoid main() {\n vAt = position.xz;');
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'varying vec2 vAt; uniform sampler2D uNoise; uniform vec3 uHalf;\nvoid main() {')
      .replace('#include <color_fragment>', /* glsl */ `
        vec2 q = abs( vAt ) - uHalf.xy + uHalf.z;
        float d = uHalf.z - length( max( q, 0. ) ) - min( max( q.x, q.y ), 0. );
        vec4 n = texture2D( uNoise, vAt * .06 );
        float straw = smoothstep( -.1, .9, d + ( n.b - .5 ) * 1.6 ) * ( .5 + .42 * smoothstep( .3, .7, n.g ) );
        float chalk = smoothstep( .34, .22, abs( d + ( n.a - .5 ) * .14 ) ) * smoothstep( .12, .34, n.a + n.b * .3 );
        diffuseColor.rgb = mix( mix( vec3( .52, .37, .13 ), vec3( .74, .57, .25 ), n.a ), vec3( .93, .91, .84 ), chalk );
        diffuseColor.a = max( straw, chalk * .92 );`);
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(f.x, 0.02, f.y);
  mesh.receiveShadow = true;
  return mesh;
}
