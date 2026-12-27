import * as THREE from 'three';
import type { GameView, Quality, Sim, ViewOptions } from '../contracts.ts';
import { DT } from '../sim/params.ts';
import { makeFlockLayer } from './flock.ts';
import { makeLive } from './ground.ts';
import type { Layer } from './layers.ts';
import { LightRig } from './light.ts';
import { makeWorldLayer, SHADOW_REACH } from './world.ts';

const LEVELS: Record<Quality, { ratio: number; pixels: number; shadow: number; soft: number }> = {
  low: { ratio: 1.5, pixels: 1.0e6, shadow: 1024, soft: 1 },
  medium: { ratio: 2, pixels: 2.8e6, shadow: 2048, soft: 1.4 },
  high: { ratio: 2.5, pixels: 5.5e6, shadow: 4096, soft: 1.8 },
};
// Colours pass straight through, so dyes stay as strong as they were mixed; only the very brightest tones roll off.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    float peak = max( color.r, max( color.g, color.b ) );
    if ( peak < .72 ) return color;
    float top = 1. - .0784 / ( peak - .44 );
    color *= top / peak;
    return mix( color, vec3( top ), 1. - 1. / ( .12 * ( peak - top ) + 1. ) );
  }`,
);

const clamp = (a: number, b: number, x: number) => Math.max(a, Math.min(b, x));
const ease = (t: number) => t * t * (3 - 2 * t);

export function createGameView(canvas: HTMLCanvasElement, quality: Quality): GameView {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.CustomToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color();
  const fog = (scene.fog = new THREE.Fog(0xffffff, 1, 1000));
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 5, 900);
  const live = makeLive();

  let q = quality, width = Math.max(1, canvas.clientWidth || 960), height = Math.max(1, canvas.clientHeight || 540), dpr = 1;
  let sim: Sim | null = null, opts: ViewOptions = {}, rig: LightRig | null = null, layers: Layer[] = [];
  let lost = false, drift = 0, covered = 0, turned = false;
  /** CSS pixels kept free at the top for the score card. */
  const barTop = () => Math.min(height * 0.3, covered || Math.min(64, height * 0.09));

  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
  };
  // three.js puts its own state back first (it listened first); everything else is sent to the card again on the next frame.
  const onBack = () => {
    lost = false;
    applySize();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onBack);

  function applySize(): void {
    const l = LEVELS[q];
    let r = Math.min(dpr, l.ratio);
    r = Math.min(r, Math.sqrt(l.pixels / (width * height)));
    renderer.setPixelRatio(r);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    frame();
  }

  function aim(tx: number, tz: number, pitch: number, dist: number, turn = 0): void {
    camera.position.set(tx + Math.sin(turn) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, tz + Math.cos(turn) * Math.cos(pitch) * dist);
    camera.up.set(0, 1, 0);
    camera.lookAt(tx, 0, tz);
    camera.updateMatrixWorld();
  }

  /** The camera position for one downward angle, and how many times too tall the picture would be if its width just fitted. */
  function fit(pitch: number, ty: number): { at: THREE.Vector3; slack: number } {
    // Across the screen, and away from the camera. On a tall screen the field lies on its side.
    const { w, h } = sim!.map, across = turned ? h : w, away = turned ? w : h;
    const edge = 1.02, up = ty * (1 - (2 * barTop()) / height), down = ty * 0.985, side = ty * (width / height) * 0.985;
    // In camera space (right, up, forward) each corner must lie inside the four side planes.
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    let r = -1e9, l = 1e9, t = -1e9, b = 1e9;
    for (const x of [-edge, across + edge])
      for (const z of [-edge, away + edge])
        for (const y of [0, z < 0 ? 2.2 : 0]) {
          const u = y * cp - z * sp, f = -y * sp - z * cp;
          r = Math.max(r, x - side * f); l = Math.min(l, x + side * f);
          t = Math.max(t, u - up * f); b = Math.min(b, u + down * f);
        }
    const fh = (l - r) / (2 * side), fv = (b - t) / (up + down), f = Math.min(fh, fv);
    // Split any slack evenly.
    const x = (r + side * f + l - side * f) / 2, u = (t + up * f + b - down * f) / 2;
    // Back to the world: position = x right + u up + f forward.
    return { at: new THREE.Vector3(x, u * cp - f * sp, -u * sp - f * cp), slack: fv - fh };
  }

  /** Put the camera where the whole field just fits under the score bar. */
  function frame(): void {
    const a = width / height;
    turned = !!sim && opts.camera !== 'menu' && a < 0.85 && sim.map.w > sim.map.h * 1.15;
    camera.fov = a > 1.2 ? 30 : 30 + 10 * clamp(0, 1, (1.2 - a) / 0.7);
    camera.near = 5;
    camera.far = 900;
    camera.updateProjectionMatrix();
    if (sim && opts.camera !== 'menu') {
      const ty = Math.tan((camera.fov * Math.PI) / 360), rad = Math.PI / 180;
      // Look down just steeply enough to fill the screen from top to bottom, within what looks right.
      let lo = 46 * rad, hi = (57 + 15 * clamp(0, 1, (1.6 - a) / 0.5)) * rad;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (fit(mid, ty).slack > 0) lo = mid; else hi = mid;
      }
      const pitch = (lo + hi) / 2, p = fit(pitch, ty).at;
      if (turned) p.set(sim.map.w - p.z, p.y, p.x);
      camera.position.copy(p);
      camera.rotation.set(-pitch, turned ? -Math.PI / 2 : 0, 0, 'YXZ');
      camera.updateMatrixWorld();
    }
    fog.near = 260;
    fog.far = 900;
  }

  function menuCamera(dt: number): void {
    const { w, h } = sim!.map, a = width / height;
    drift += dt * (opts.reducedMotion ? 0 : 1);
    const s = Math.sin(drift * 0.045), c = Math.cos(drift * 0.031);
    aim(w / 2 + s * w * 0.2, h * 0.5 + c * h * 0.13 - 2, ((37 + 3 * c) * Math.PI) / 180, (a > 1 ? 62 : 78) + 7 * Math.sin(drift * 0.023), s * 0.22);
    fog.near = 70;
    fog.far = 330;
  }

  function drop(): void {
    for (const l of layers) l.dispose();
    layers = [];
    rig?.dispose();
    rig = null;
    sim = null;
    renderer.renderLists.dispose();
  }

  const ray = new THREE.Vector3();
  applySize();

  return {
    setMatch(next, o = {}) {
      drop();
      sim = next;
      opts = o;
      rig = new LightRig(scene, sim.map.w, sim.map.h, SHADOW_REACH);
      rig.setShadow(LEVELS[q].shadow, LEVELS[q].soft);
      layers = [makeWorldLayer(scene, sim, opts, q, live, rig), makeFlockLayer(scene, sim, opts, q)];
      frame();
      if (opts.camera === 'menu') menuCamera(0);
    },
    render(alpha, dt) {
      if (lost || !sim || !rig) return;
      if (opts.camera === 'menu') menuCamera(dt);
      // Over the last minute the sun goes down.
      const left = sim.timeLeft - alpha * DT, span = Math.max(1, sim.p.sundownSeconds);
      const setting = opts.camera !== 'menu' && sim.p.sundownSeconds >= 1;
      rig.apply(opts.mood ?? 'day', setting ? ease(clamp(0, 1, 1.06 - left / span)) : 0, turned ? -Math.PI / 2 : 0);
      (scene.background as THREE.Color).copy(rig.haze);
      fog.color.copy(rig.haze);
      renderer.toneMappingExposure = rig.exposure;
      live.uSun.value.copy(rig.dir);
      live.uSunColour.value.copy(rig.sun.color).multiplyScalar(rig.sun.intensity);
      for (const l of layers) l.update(alpha, dt);
      renderer.render(scene, camera);
    },
    onTick(s) {
      for (const l of layers) l.onTick(s);
    },
    get turned() {
      return turned;
    },
    resize(w, h, pixelRatio, top = 0) {
      covered = top;
      width = Math.max(1, w);
      height = Math.max(1, h);
      dpr = pixelRatio;
      applySize();
    },
    setQuality(next) {
      if (next === q) return;
      q = next;
      rig?.setShadow(LEVELS[q].shadow, LEVELS[q].soft);
      for (const l of layers) l.setQuality(q);
      applySize();
    },
    toScreen(x, y) {
      ray.set(x, 0, y).project(camera);
      return { x: ((ray.x + 1) / 2) * width, y: ((1 - ray.y) / 2) * height };
    },
    toWorld(sx, sy) {
      ray.set((sx / width) * 2 - 1, 1 - (sy / height) * 2, 0.5).unproject(camera).sub(camera.position);
      // A point above the horizon has no ground beneath it: use the far distance.
      const k = ray.y < -1e-6 ? -camera.position.y / ray.y : 1e4;
      return { x: camera.position.x + ray.x * k, y: camera.position.z + ray.z * k };
    },
    dispose() {
      drop();
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onBack);
      renderer.dispose();
    },
  };
}
