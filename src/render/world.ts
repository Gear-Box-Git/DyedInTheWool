import * as THREE from 'three';
import type { Quality, Sim, ViewOptions } from '../contracts.ts';
import { tideLevel, tideWarning } from '../sim/mapdef.ts';
import { DT } from '../sim/params.ts';
import { Rng } from '../sim/rng.ts';
import { Builder, ico, paintMaterial, type V3 } from './build.ts';
import { buildCottage } from './cottages.ts';
import { buildFold, foldFloor } from './fold.ts';
import { makeGround, makeTufts, type Live } from './ground.ts';
import { Land, noiseTexture } from './land.ts';
import type { Layer } from './layers.ts';
import type { LightRig } from './light.ts';
import { around, boatGeometry, buildAround, makeHedge, outerWalls } from './scenery.ts';
import { makeTrees } from './trees.ts';
import { buildWall } from './walls.ts';

/** How far past the border real shadows reach. */
export const SHADOW_REACH = 22;

/** The land itself: ground, water, walls, cottages, trees and what lies beyond the hedge. */
export function makeWorldLayer(scene: THREE.Scene, sim: Sim, opts: ViewOptions, quality: Quality, live: Live, rig: LightRig): Layer {
  const { map } = sim;
  const root = new THREE.Group();
  root.name = 'world';
  scene.add(root);
  const land = new Land(map), noise = noiseTexture();
  const lamps = new THREE.MeshLambertMaterial({ color: '#53626b', emissive: '#ffb14a', emissiveIntensity: 0 });
  let boats: THREE.InstancedMesh | null = null, boatAt: V3[] = [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), E = new THREE.Euler();

  function build(q: Quality): void {
    // The same land every time for the same map.
    let seed = 17;
    for (const ch of map.id) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) | 0;
    const rng = new Rng(seed);
    const runs = outerWalls(land, rng), far = around(land, rng, q, runs, noise.at);

    root.add(makeGround(land, noise.tex, live, q), ...makeTufts(land, rng, noise.at, live, q));

    const paint = new Builder(), glass = new Builder(), beyond = new Builder(), smoke: V3[] = [];
    for (const w of map.walls ?? []) buildWall(paint, rng, w, q === 'low' ? 1 : 3, () => 0);
    for (const h of map.houses ?? []) buildCottage(paint, glass, smoke, rng, h, 0, q === 'low');
    if (map.fold) { buildFold(paint, rng, map.fold); root.add(foldFloor(map.fold, noise.tex)); }
    buildAround(beyond, glass, smoke, land, rng, runs, far.houses, q);
    const mat = paintMaterial();
    for (const b of [paint, beyond]) {
      if (b.empty) continue;
      const m = new THREE.Mesh(b.geometry(), mat);
      m.castShadow = m.receiveShadow = true;
      root.add(m);
    }
    if (!glass.empty) root.add(new THREE.Mesh(glass.geometry(), lamps));
    if (smoke.length && !opts.reducedMotion) root.add(makeSmoke(smoke, live, q));
    // One at a time: three.js complains when a map has no trees and it is handed nothing.
    for (const t of makeTrees(land, rng, q, live, far.trees, SHADOW_REACH)) root.add(t);
    if (land.sea) {
      boatAt = [];
      for (let i = 0; i < 40 && boatAt.length < 3; i++) {
        const x = rng.range(-22, map.w + 22), y = rng.range(-24, map.h + 6), o = land.outside(x, y);
        if (o > 5 && land.shore(x, y) < -8 && boatAt.every((b) => Math.hypot(b[0] - x, b[1] - y) > 25)) boatAt.push([x, y, rng.range(-0.9, 0.9)]);
      }
      if (boatAt.length) {
        boats = new THREE.InstancedMesh(boatGeometry(rng), mat, boatAt.length);
        boats.castShadow = true;
        boats.frustumCulled = false;
        root.add(boats);
      }
    } else {
      const hedge = makeHedge(land, rng, q, runs);
      if (hedge) root.add(hedge);
    }
  }
  function clear(): void {
    const seen = new Set<{ dispose(): void }>();
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      seen.add(o.geometry);
      if (o.material !== lamps) seen.add(o.material as THREE.Material);
      if (o instanceof THREE.InstancedMesh) seen.add(o);
    });
    for (const s of seen) s.dispose();
    root.clear();
    boats = null;
  }
  build(quality);

  let q = quality, damp = 0;
  return {
    update(alpha, dt) {
      if (!opts.reducedMotion) live.uTime.value += Math.min(dt, 0.1);
      else live.uTime.value += Math.min(dt, 0.1) * 0.25;
      if (map.tide) {
        const t = Math.max(0, sim.time - DT + alpha * DT), lv = tideLevel(map.tide, t), left = tideWarning(map.tide, t);
        live.uSink.value = lv * (land.pathR + 1);
        const warn = lv > 0 ? 0 : left > 0 && left < 6 ? 1 - left / 6 : 0;
        live.uWarn.value = lv > 0 ? Math.max(0, 1 - lv * 3) : warn;
        // Paths dry out slowly once the water has gone.
        damp = lv > 0 ? 1 : Math.max(0, damp - dt / 9);
        live.uWet.value = Math.max(damp, Math.min(1, warn * 1.6));
      } else live.uSink.value = live.uWet.value = live.uWarn.value = 0;
      lamps.emissiveIntensity = rig.lamps * 1.5;
      if (boats) {
        const t = live.uTime.value;
        boatAt.forEach(([x, z, a], i) => {
          M.compose(P.set(x, 0.05 + Math.sin(t * 1.1 + i * 2) * 0.09, z), Q.setFromEuler(E.set(Math.sin(t * 0.9 + i) * 0.06, a, Math.sin(t * 1.2 + i * 3) * 0.04)), S);
          boats!.setMatrixAt(i, M);
        });
        boats.instanceMatrix.needsUpdate = true;
      }
    },
    onTick() {},
    setQuality(next) {
      if (next === q) return;
      q = next;
      clear();
      build(q);
    },
    dispose() {
      clear();
      lamps.dispose();
      land.dispose();
      noise.tex.dispose();
      root.removeFromParent();
    },
  };
}

/** Puffs that rise from the chimneys, swell and fade out by shrinking. */
function makeSmoke(from: V3[], live: Live, q: Quality): THREE.InstancedMesh {
  const per = q === 'low' ? 4 : 8, { v, f } = ico(q === 'low' ? 0 : 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(v.flat(), 3));
  g.setIndex(f.flat());
  const m = new THREE.MeshLambertMaterial({ color: '#e4e0d8', transparent: true, opacity: 0.5, depthWrite: false });
  m.customProgramCacheKey = () => 'smoke';
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = live.uTime;
    s.vertexShader = s.vertexShader.replace('void main() {', 'uniform float uTime;\nvoid main() {').replace('#include <begin_vertex>', /* glsl */ `
      float id = float( gl_InstanceID );
      float a = fract( uTime * .11 + id / ${per}. + fract( floor( id / ${per}. ) * .37 ) );
      float size = ( .1 + .5 * a ) * smoothstep( 1., .55, a ) * smoothstep( 0., .06, a );
      vec3 transformed = position * size + vec3( a * a * 2.6 + .2 * sin( a * 9. + id ), a * 3.4, -.3 * a );`);
  };
  const mesh = new THREE.InstancedMesh(g, m, from.length * per), M = new THREE.Matrix4();
  from.forEach((p, i) => {
    for (let k = 0; k < per; k++) mesh.setMatrixAt(i * per + k, M.makeTranslation(...p));
  });
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}
