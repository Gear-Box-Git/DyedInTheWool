/** Tufts of dyed wool, turf and spray, and the wave that runs out from a rung bell. All pooled: nothing is made mid-match. */
import * as THREE from 'three';
import type { Quality } from '../contracts.ts';
import { dice } from './wool.ts';

const TUFTS = 512, WAVES = 8, LIFE = 0.85, WAVE_LIFE = 1.15;
type RGB = readonly [number, number, number];

export class Effects {
  private readonly scene: THREE.Scene;
  private readonly calm: boolean;
  private readonly time = { value: 0 };
  private readonly tufts: THREE.Mesh;
  private readonly from: THREE.InstancedBufferAttribute;
  private readonly push: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  private next = 0;
  private lo = TUFTS;
  private hi = 0;
  private last = -9;
  private share = 1;
  private readonly rnd = dice(41);

  private readonly waves: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; born: number; reach: number }[] = [];
  private nextWave = 0;
  private readonly quad: THREE.BufferGeometry;

  constructor(scene: THREE.Scene, calm: boolean) {
    this.scene = scene;
    this.calm = calm;
    const base = new THREE.IcosahedronGeometry(1, 0), geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('normal', base.getAttribute('normal'));
    const make = (w: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(TUFTS * w), w);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.from = make(4); this.push = make(4); this.tint = make(3);
    for (let i = 0; i < TUFTS; i++) this.from.setW(i, -99);
    geo.setAttribute('aFrom', this.from);
    geo.setAttribute('aPush', this.push);
    geo.setAttribute('aTint', this.tint);
    geo.instanceCount = TUFTS;
    const mat = new THREE.MeshLambertMaterial();
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 aFrom; attribute vec4 aPush; attribute vec3 aTint; uniform float uTime; varying vec3 vTint;`)
        .replace('#include <begin_vertex>', `
          float age = uTime - aFrom.w, k = age / ${LIFE.toFixed(2)};
          float big = k < 0.0 || k > 1.0 ? 0.0 : aPush.w * min(1.0, 0.5 + age * 9.0) * (1.0 - k * k);
          vTint = aTint;
          vec3 at = aFrom.xyz + aPush.xyz * (1.0 - exp(-age * 3.2)) / 3.2;
          at.y = max(at.y - 2.6 * age * age, 0.06);
          vec3 transformed = at + position * vec3(1.0, 0.8, 1.0) * big;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint;');
    };
    mat.customProgramCacheKey = () => 'tufts';
    this.tufts = new THREE.Mesh(geo, mat);
    this.tufts.frustumCulled = false;
    this.tufts.visible = false;
    scene.add(this.tufts);

    this.quad = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    for (let i = 0; i < WAVES; i++) {
      const wm = new THREE.ShaderMaterial({
        uniforms: { uK: { value: 0 }, uTint: { value: new THREE.Color() } },
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
        vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform float uK; uniform vec3 uTint; varying vec2 vAt;
          void main() {
            float d = length(vAt), r = 1.0 - pow(1.0 - uK, 2.2), fade = 1.0 - uK;
            float edge = fwidth(d) + 0.004;
            float a = 0.0;
            for (int i = 0; i < 3; i++) {
              float ri = r - float(i) * 0.13, wide = 0.016 - float(i) * 0.003;
              if (ri > 0.0) a = max(a, (1.0 - smoothstep(wide, wide + edge, abs(d - ri))) * (1.0 - float(i) * 0.28));
            }
            float glow = smoothstep(r - 0.35, r, d) * step(d, r) * 0.22;
            gl_FragColor = vec4(mix(uTint, vec3(1.0, 0.98, 0.9), step(0.05, a)), max(a, glow) * fade);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      });
      const mesh = new THREE.Mesh(this.quad, wm);
      mesh.visible = false;
      mesh.renderOrder = 4;
      scene.add(mesh);
      this.waves.push({ mesh, mat: wm, born: -9, reach: 1 });
    }
  }

  /** Throw `n` tufts from a point. `force` 1 is a proper pop. */
  puff(x: number, y: number, z: number, tint: RGB, n: number, force = 1): void {
    const r = this.rnd;
    for (let k = 0; k < n; k++) {
      if (this.share < 1 && r() > this.share) continue;
      const i = this.next;
      this.next = (i + 1) % TUFTS;
      const a = r() * 6.283, out = (1 + r() * 2.2) * force;
      this.from.setXYZW(i, x + Math.cos(a) * 0.2, y, z + Math.sin(a) * 0.2, this.time.value);
      this.push.setXYZW(i, Math.cos(a) * out, (2.6 + r() * 2.6) * force, Math.sin(a) * out, (0.07 + r() * 0.08) * (0.5 + force * 0.5));
      const s = 0.85 + r() * 0.4;
      this.tint.setXYZ(i, tint[0] * s + 0.02, tint[1] * s + 0.02, tint[2] * s + 0.02);
      this.lo = Math.min(this.lo, i);
      this.hi = Math.max(this.hi, i + 1);
      this.last = this.time.value;
    }
  }

  wave(x: number, z: number, tint: RGB, reach: number): void {
    const w = this.waves[this.nextWave];
    this.nextWave = (this.nextWave + 1) % WAVES;
    w.born = this.time.value;
    w.reach = this.calm ? reach * 0.5 : reach;
    w.mesh.position.set(x, 0.09, z);
    w.mesh.scale.setScalar(w.reach);
    w.mat.uniforms.uTint.value.setRGB(...tint);
  }

  /** Forget everything in the air. */
  clear(): void {
    this.last = -9;
    for (const w of this.waves) w.born = -9;
  }

  setQuality(q: Quality): void { this.share = q === 'low' ? 0.5 : 1; }

  update(dt: number): void {
    // Send only what was thrown since the last frame.
    if (this.hi > this.lo) {
      for (const a of [this.from, this.push, this.tint]) {
        a.clearUpdateRanges();
        a.addUpdateRange(this.lo * a.itemSize, (this.hi - this.lo) * a.itemSize);
        a.needsUpdate = true;
      }
      this.lo = TUFTS; this.hi = 0;
    }
    this.time.value += dt;
    this.tufts.visible = this.time.value - this.last < LIFE;
    for (const w of this.waves) {
      const k = (this.time.value - w.born) / WAVE_LIFE;
      w.mesh.visible = k >= 0 && k < 1;
      if (w.mesh.visible) w.mat.uniforms.uK.value = k;
    }
  }

  dispose(): void {
    this.scene.remove(this.tufts);
    this.tufts.geometry.dispose();
    (this.tufts.material as THREE.Material).dispose();
    for (const w of this.waves) { this.scene.remove(w.mesh); w.mat.dispose(); }
    this.quad.dispose();
  }
}
