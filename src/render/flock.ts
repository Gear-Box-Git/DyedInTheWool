/**
 * Every sheep in the match. All of them share one small data texture, written once a frame; the graphics
 * card does the walking, grazing, swimming and jostling. A sheep is drawn with more or fewer cells of wool
 * depending on how big it is on screen.
 */
import * as THREE from 'three';
import type { Quality, Sim, ViewOptions } from '../contracts.ts';
import { LOOSE } from '../sim/sim.ts';
import { Effects } from './effects.ts';
import type { Layer, MakeLayer } from './layers.ts';
import { Rams } from './ram.ts';
import { DYE, FLEECE, HIDE, Shape } from './wool.ts';

/** Sheep per row of the data texture, and texels per sheep. */
const ROW = 64, TEXELS = 4;

const VERTEX_HEAD = /* glsl */ `
attribute vec4 aPart; // which part, side or leg, shade, wool
attribute float aId;
uniform highp sampler2D uFlock;
uniform vec3 uDye[5];
uniform float uTime;
varying vec3 vWool;
varying vec4 vMark;
flat varying float vFlock;
vec3 shNormal;
vec2 turn2(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
vec3 sheepPoint(vec3 p, vec3 n) {
  int id = int(aId + 0.5);
  ivec2 at = ivec2((id % ${ROW}) * ${TEXELS}, id / ${ROW});
  vec4 A = texelFetch(uFlock, at, 0);                 // x, z, heading
  vec4 B = texelFetch(uFlock, at + ivec2(1, 0), 0);   // step phase, step size, pop, graze
  vec4 C = texelFetch(uFlock, at + ivec2(2, 0), 0);   // colour, dye, size, quirk
  vec4 D = texelFetch(uFlock, at + ivec2(3, 0), 0);   // head turn, swim, shoved, crowded
  float quirk = C.w, part = aPart.x, step_ = B.y;
  int flock = int(C.x + 0.5);
  vMark = vec4(0.0);

  if (part > 2.5) {
    // Legs: diagonal pairs swing together, and a foot lifts as it comes forward.
    float w = B.x + (aPart.y > 0.0 ? 0.0 : 3.14159);
    vec3 hip = vec3(sign(p.x + 0.06) * 0.3 - 0.06, 0.46, 0.0);
    vec3 r = p - hip;
    r.y *= 1.0 - 0.3 * step_ * max(0.0, cos(w)) - 0.45 * D.y;
    r.xy = turn2(r.xy, sin(w) * 0.75 * step_ - 0.12 * D.z);
    p = hip + r;
    n.xy = turn2(n.xy, sin(w) * 0.75 * step_);
  } else {
    if (part > 0.5) {
      if (part > 1.5) {
        // Ears: x runs along the ear, z across it. Each flock wears its own shape.
        float side = aPart.y;
        vec3 shape = flock == 0 ? vec3(0.27, 0.075, 0.0)     // straight out
                   : flock == 1 ? vec3(0.34, 0.085, 1.05)    // pricked up
                   : flock == 2 ? vec3(0.38, 0.12, -1.0)     // lop
                   : flock == 3 ? vec3(0.2, 0.15, 0.55)      // small and round
                   : vec3(0.25, 0.07, -0.12);
        float flick = sin(uTime * 9.0 + quirk * 90.0) * smoothstep(0.93, 1.0, sin(uTime * 0.9 + quirk * 50.0 + side)) * 0.4;
        vec3 e = vec3(p.z * shape.y, p.y * 0.05, p.x * shape.x);
        e.zy = turn2(e.zy, shape.z + flick);
        vec3 en = vec3(n.z, n.y, n.x);
        en.zy = turn2(en.zy, shape.z + flick);
        p = vec3(0.7, 0.83, side * 0.12) + e * vec3(1.0, 1.0, side);
        n = en * vec3(1.0, 1.0, side);
      }
      // The head turns about the neck, dips to graze, and nods with each step.
      vec3 neck = vec3(0.42, 0.68, 0.0);
      vec3 r = p - neck;
      float dip = -1.05 * B.w - 0.1 * step_ * sin(B.x * 2.0) - 0.12 * D.z + 0.3 * D.y;
      r.xy = turn2(r.xy, dip); n.xy = turn2(n.xy, dip);
      r.xz = turn2(r.xz, D.x); n.xz = turn2(n.xz, D.x);
      p = neck + r + vec3(0.1, -0.2, 0.0) * B.w;
    } else {
      vMark = vec4(p - vec3(-0.08, 0.64, 0.0), 1.0);
      // Wool wobbles a little after each step.
      p.y += (p.y - 0.5) * 0.09 * step_ * sin(B.x * 2.0 + 1.0);
    }
    float roll = (sin(B.x) * 0.07 * step_) + sin(uTime * (19.0 + quirk * 8.0) + quirk * 40.0) * 0.13 * D.z;
    vec2 q = turn2(p.zy - vec2(0.0, 0.4), roll); p.z = q.x; p.y = q.y + 0.4;
    float pitch = -0.07 * step_ + 0.05 * step_ * sin(B.x * 2.0) + 0.06 * D.z;
    q = turn2(p.xy - vec2(0.0, 0.4), pitch); p.x = q.x; p.y = q.y + 0.4;
    p.y += 0.07 * step_ * abs(sin(B.x));
  }
  // Pop: squash down and out, then spring back.
  p *= vec3(1.0 + B.z * 0.55, 1.0 - B.z * 0.7, 1.0 + B.z * 0.55);
  n.y *= 1.0 + B.z;
  float size = C.z;
  p.xz += D.z * 0.05 * vec2(sin(uTime * 13.0 + quirk * 60.0), sin(uTime * 11.0 + quirk * 80.0));
  p *= size;
  p.y -= D.y * (0.58 - 0.035 * sin(uTime * 3.0 + quirk * 30.0));

  // Colour.
  // Pale but plainly dyed for most of the way down. Only the last moment before a sheep turns is white.
  float t = mix(0.62 * smoothstep(-0.03, 0.14, C.y) * step(0.001, C.y), 1.0, C.y * C.y);
  vec3 wool = mix(uDye[4], uDye[flock], t);
  wool *= 0.86 + 0.28 * fract(quirk * 7.31);
  wool += vec3(0.02, 0.012, 0.0) * (fract(quirk * 13.7) - 0.5);
  // In a crowd light only reaches the backs, so every sheep keeps a dark edge of its own.
  float low = 1.0 - smoothstep(mix(0.1, 0.5, D.w), mix(0.75, 1.02, D.w), p.y / size);
  float shade = aPart.z * (1.0 - low * (0.25 + 0.5 * D.w)) * (1.0 + 0.1 * D.w);
  vWool = mix(vec3(${HIDE.join(',')}), wool, aPart.w) * shade;
  vMark.w *= t;
  vFlock = float(flock);

  // Packed sheep settle every which way, or a flock looks like a ploughed field.
  float mess = D.w * (1.0 - 0.6 * step_);
  vec2 h = turn2(A.zw, (fract(quirk * 23.7) - 0.5) * 1.3 * mess);
  A.xy += vec2(fract(quirk * 41.3) - 0.5, fract(quirk * 57.9) - 0.5) * 0.42 * mess;
  shNormal = normalize(vec3(n.x * h.x - n.z * h.y, n.y, n.x * h.y + n.z * h.x));
  return vec3(A.x + p.x * h.x - p.z * h.y, p.y, A.y + p.x * h.y + p.z * h.x);
}
`;
const MARKS = /* glsl */ `
// Dark marks on the warm dyes, pale ones on the cool, so white still means losing.
float woolMark(vec3 p, float flock) {
  if (flock > 3.5 || p.y < -0.2) return 0.0;
  if (flock < 0.5) return step(abs(p.x), 0.17);                                  // Madder: one broad band
  if (flock < 1.5) return step(abs(abs(p.z) - 0.2), 0.085);                      // Woad: two stripes nose to tail
  if (flock < 2.5) return step(length(vec2(p.x, p.z * 1.1)), 0.3);               // Weld: one big spot
  return max(step(abs(p.x), 0.11) * step(abs(p.z), 0.4), step(abs(p.z), 0.1) * step(abs(p.x), 0.5)); // Orchil: a cross
}
`;

interface Lod { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; id: THREE.InstancedBufferAttribute; ids: Float32Array; n: number }

/** Cells of wool on the body and tuft, then how finely head, ears and legs are cut. */
const DETAIL = [
  { body: 200, tuft: 40, head: [10, 7], ear: [6, 4], leg: 6 },
  { body: 64, tuft: 14, head: [7, 5], ear: [4, 3], leg: 4 },
  { body: 34, tuft: 8, head: [5, 3], ear: [3, 2], leg: 3 },
  { body: 16, tuft: 0, head: [4, 3], ear: [0, 0], leg: 0 },
  // A few pixels tall: no legs, and the plainest head.
  { body: 24, tuft: 6, head: [4, 3], ear: [0, 0], leg: 0 },
] as const;

export function sheepGeometry(level: 0 | 1 | 2 | 3 | 4): THREE.InstancedBufferGeometry {
  const d = DETAIL[level], s = new Shape(4), slim = level === 3 ? 0.95 : 1;
  s.wool(
    {
      cells: d.body, seed: 3, at: [-0.08, 0.64, 0], size: [0.62 * slim, 0.43 * slim, 0.46 * slim], rough: level === 0 ? 0.06 : 0.09,
      soft: 0.5, blend: 0.12, tilt: level === 2 ? 0.45 : 0.62, puff: level === 0 ? 0.13 : 0, seam: 0.2,
      // Fuller behind than in front, and flatter underneath.
      bend: ([x, y, z]) => { const w = 1 - 0.1 * x - 0.06 * x * x; return [x, y < 0 ? y * 0.9 : y * w, z * w]; },
    },
    (_p, v) => [0, 0, 0.9 + v * 0.17, 1],
  );
  if (d.tuft) s.wool({ cells: d.tuft, seed: 5, at: [0.58, 0.97, 0], size: [0.2, 0.155, 0.185], rough: 0.1, soft: 0.6, blend: 0.15, tilt: 0.5 }, (_p, v) => [1, 0, 0.95 + v * 0.15, 1]);
  s.ball([0.72, 0.79, 0], [0.155, 0.225, 0.145], d.head[0], d.head[1], () => [1, 0, 1, 0], 0.55);
  if (d.ear[0]) {
    for (const side of [-1, 1]) {
      const from = s.pos.length;
      s.ball([0.5, 0, 0], [0.55, 1, 1], d.ear[0], d.ear[1], () => [2, side, 1.15, 0]);
      // The left ear is a mirror image, so its triangles must be wound the other way.
      if (side > 0) flip(s, from);
    }
  }
  if (d.leg) {
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        s.turned([x * 0.3 - 0.06, 0, z * 0.21], [[0.075, 0.5], [0.062, 0]], d.leg, (_p, r) => [3, x * z, r ? 0.8 : 1.1, 0]);
  }
  return s.fill(new THREE.InstancedBufferGeometry(), 'aPart');
}
function flip(s: Shape, from: number): void {
  for (const [a, w] of [[s.pos, 3], [s.nor, 3], [s.extra, 4]] as const) {
    const start = (from / 3) * w;
    for (let i = start; i < a.length; i += w * 3)
      for (let k = 0; k < w; k++) { const t = a[i + w + k]; a[i + w + k] = a[i + 2 * w + k]; a[i + 2 * w + k] = t; }
  }
}

export class FlockLayer implements Layer {
  private readonly scene: THREE.Scene;
  private readonly sim: Sim;
  private readonly opts: ViewOptions;
  readonly effects: Effects;
  readonly rams: Rams;
  /** Sheep drawn at each level last frame, near to far. */
  readonly drawn = [0, 0, 0, 0];

  private readonly data: Float32Array;
  private readonly tex: THREE.DataTexture;
  private readonly uniforms: Record<string, THREE.IUniform>;
  private readonly lods: Lod[] = [];
  private readonly shadow: Lod;
  private readonly blob: Lod;
  private readonly trash: { dispose(): void }[] = [];

  /** Where each sheep is drawn, a breath behind where it is, so a jostled crowd sways instead of buzzing. */
  private readonly fx: Float32Array;
  private readonly fy: Float32Array;
  private readonly lx: Float32Array;
  private readonly ly: Float32Array;
  private readonly sx: Float32Array;
  private readonly sy: Float32Array;
  private readonly dye: Float32Array;
  private readonly popAge: Float32Array;
  private readonly popSize: Float32Array;
  private readonly size: Float32Array;
  private time = 0;
  private budget = 0;
  /** Ticks since the last drawn frame. */
  private behind = 0;

  private readonly camera = { ready: false, m: new THREE.Matrix4(), persp: true, px: 1 };
  private near = 60;
  private mid = 18;
  private far = 8;

  constructor(scene: THREE.Scene, sim: Sim, opts: ViewOptions, quality: Quality) {
    this.scene = scene;
    this.sim = sim;
    this.opts = opts;
    const n = sim.n, rows = Math.max(1, Math.ceil(n / ROW));
    this.data = new Float32Array(rows * ROW * TEXELS * 4);
    this.tex = new THREE.DataTexture(this.data, ROW * TEXELS, rows, THREE.RGBAFormat, THREE.FloatType);
    this.trash.push(this.tex);
    this.uniforms = {
      uFlock: { value: this.tex },
      uDye: { value: [...DYE, FLEECE].map((c, i) => new THREE.Vector3(...c).multiplyScalar(opts.patterns ? [0.8, 1.35, 1, 0.5, 1][i] : 1)) },
      uTime: { value: 0 },
    };
    const f = () => new Float32Array(n);
    this.fx = f(); this.fy = f(); this.lx = f(); this.ly = f(); this.sx = f(); this.sy = f(); this.dye = f(); this.popAge = f().fill(9); this.popSize = f(); this.size = f();
    const d = this.data;
    for (let i = 0; i < n; i++) {
      const o = i * 16, a = sim.quirk[i] * 40;
      const r = sim.colour[i] === LOOSE ? null : this.ramNear(i);
      let hx = Math.cos(a), hy = Math.sin(a);
      if (r) { const l = Math.hypot(r.x - sim.x[i], r.y - sim.y[i]) || 1; hx = (r.x - sim.x[i]) / l; hy = (r.y - sim.y[i]) / l; }
      d[o + 2] = hx; d[o + 3] = hy;
      d[o + 4] = sim.quirk[i] * 31;
      this.fx[i] = this.lx[i] = sim.x[i]; this.fy[i] = this.ly[i] = sim.y[i];
      this.dye[i] = sim.dye[i];
      this.size[i] = 0.88 + ((sim.quirk[i] * 17.3) % 1) * 0.22;
    }

    const wool = this.woolMaterial(), bare = new THREE.MeshBasicMaterial();
    const depth = new THREE.MeshDepthMaterial();
    depth.onBeforeCompile = (s) => this.inject(s, true);
    depth.customProgramCacheKey = () => 'sheep-depth';
    this.trash.push(wool, bare, depth);
    for (const level of [0, 1, 2, 4] as const) {
      const l = this.lod(sheepGeometry(level), wool, n);
      l.mesh.receiveShadow = true;
      this.lods.push(l);
    }
    // Shadows come from a plainer sheep that is never seen itself.
    this.shadow = this.lod(sheepGeometry(3), bare, n);
    const sm = this.shadow.mesh, sg = this.shadow.geo;
    sm.castShadow = true;
    sm.customDepthMaterial = depth;
    sm.onBeforeShadow = () => { sg.instanceCount = this.shadow.n; };
    sm.onBeforeRender = () => { sg.instanceCount = 0; };
    this.blob = this.lod(blobGeometry(), this.blobMaterial(), n);
    this.blob.mesh.renderOrder = 1;
    // The camera is learnt while drawing, and used to sort the next frame.
    this.lods[0].mesh.onBeforeRender = (r, _s, cam) => this.look(r, cam);

    this.effects = new Effects(scene, !!opts.reducedMotion);
    this.rams = new Rams(scene, sim, opts, this.effects);
    this.setQuality(quality);
  }

  private ramNear(i: number): { x: number; y: number } | null {
    let best = null, bd = Infinity;
    for (const r of this.sim.rams) {
      if (r.colour !== this.sim.colour[i]) continue;
      const d = (r.x - this.sim.x[i]) ** 2 + (r.y - this.sim.y[i]) ** 2;
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }

  private lod(geo: THREE.InstancedBufferGeometry, mat: THREE.Material, n: number): Lod {
    const ids = new Float32Array(Math.max(1, n)), id = new THREE.InstancedBufferAttribute(ids, 1);
    id.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aId', id);
    geo.instanceCount = 0;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    this.trash.push(geo);
    return { mesh, geo, id, ids, n: 0 };
  }

  private inject(s: THREE.WebGLProgramParametersWithUniforms, depthOnly: boolean): void {
    Object.assign(s.uniforms, this.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`);
    if (depthOnly) {
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = sheepPoint(position, vec3(0.0, 1.0, 0.0));');
      return;
    }
    s.vertexShader = s.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 shPoint = sheepPoint(position, normal); vec3 objectNormal = shNormal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = shPoint;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWool;\nvarying vec4 vMark;\nflat varying float vFlock;\n${this.opts.patterns ? MARKS : ''}`)
      .replace('#include <color_fragment>', `diffuseColor.rgb = vWool;${this.opts.patterns
        ? ' if (vMark.w > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, mod(vFlock, 2.0) < 0.5 ? vec3(0.07, 0.02, 0.01) : vec3(0.8, 0.77, 0.7), woolMark(vMark.xyz, vFlock) * vMark.w);' : ''}`);
  }

  private woolMaterial(): THREE.Material {
    const m = new THREE.MeshLambertMaterial();
    m.onBeforeCompile = (s) => this.inject(s, false);
    m.customProgramCacheKey = () => `sheep-${this.opts.patterns ? 'marked' : 'plain'}`;
    return m;
  }

  private blobMaterial(): THREE.Material {
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: /* glsl */ `
        attribute float aId; uniform highp sampler2D uFlock; varying vec3 vAt;
        void main() {
          int id = int(aId + 0.5); ivec2 at = ivec2((id % ${ROW}) * ${TEXELS}, id / ${ROW});
          vec4 A = texelFetch(uFlock, at, 0), D = texelFetch(uFlock, at + ivec2(3, 0), 0);
          vAt = vec3(position.xz, 1.0 - D.y);
          vec2 p = position.xz * vec2(1.0, 0.68);
          p = vec2(p.x * A.z - p.y * A.w, p.x * A.w + p.y * A.z) + vec2(0.16, 0.12);
          gl_Position = projectionMatrix * viewMatrix * vec4(A.x + p.x, 0.05, A.y + p.y, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vAt;
        void main() { float d = length(vAt.xy); gl_FragColor = vec4(0.02, 0.04, 0.01, 0.55 * vAt.z * (1.0 - smoothstep(0.45, 1.0, d))); }`,
    });
    this.trash.push(m);
    return m;
  }

  private look(r: THREE.WebGLRenderer, cam: THREE.Camera): void {
    const c = this.camera;
    c.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const target = r.getRenderTarget();
    c.px = (cam.projectionMatrix.elements[5] * (target ? target.height : r.domElement.height)) / 2;
    c.ready = true;
    this.rams.pixels = c.px;
    this.rams.view.copy(c.m);
    const right = cam.matrixWorld.elements;
    this.rams.turn = Math.atan2(-right[2], right[0]);
    this.rams.tilt = Math.max(0, Math.asin(Math.min(1, right[9])) - 0.85);
  }

  setQuality(q: Quality): void {
    // Screen height in pixels of one world unit at which a sheep earns its next level of detail.
    this.near = q === 'high' ? 34 : q === 'medium' ? 52 : 90;
    this.mid = q === 'high' ? 11 : q === 'medium' ? 17 : 30;
    this.far = q === 'high' ? 5 : q === 'medium' ? 8 : 14;
    this.shadow.mesh.visible = q !== 'low';
    this.blob.mesh.visible = q === 'low';
    this.rams.setQuality(q);
    this.effects.setQuality(q);
  }

  onTick(sim: Sim): void {
    // Nobody has been watching for a while (a hidden tab, or a skip): do not save up puffs and waves for later.
    if (++this.behind > ASLEEP) { this.rams.onTick(sim, true); return; }
    const calmDown = this.opts.reducedMotion;
    let turns = 0;
    for (const e of sim.events) if (e.type === 'turn' || e.type === 'join') turns++;
    // However many turn at once, only so many puffs of dye are thrown.
    this.budget = Math.min(90, this.budget + 14);
    const each = turns > 30 ? 1 : turns > 10 ? 2 : 4;
    for (const e of sim.events) {
      if (e.type === 'turn' || e.type === 'join') {
        const hard = e.type === 'turn';
        this.popAge[e.id] = 0;
        this.popSize[e.id] = calmDown ? 0 : hard ? 0.42 : 0.2;
        this.dye[e.id] = 0;
        const k = Math.min(this.budget, hard ? each : Math.min(2, each));
        if (k > 0 && !calmDown) { this.budget -= k; this.effects.puff(e.x, 0.8, e.y, DYE[e.colour], k, hard ? 1 : 0.7); }
      }
    }
    // Hooves kick up a little turf when a flock runs, and swimmers leave ripples.
    if (!calmDown && sim.n) {
      for (let k = 0; k < 14; k++) {
        const i = (sim.tick * 131 + k * 997) % sim.n;
        const v = Math.abs(sim.vx[i]) + Math.abs(sim.vy[i]);
        if (sim.swimming[i]) this.effects.puff(sim.x[i], 0.05, sim.y[i], SPRAY, 1, 0.55);
        else if (sim.running[i] && v > 7) this.effects.puff(sim.x[i], 0.15, sim.y[i], DUST, 1, 0.75);
      }
    }
    this.rams.onTick(sim);
  }

  update(alpha: number, dt: number): void {
    if (this.behind > ASLEEP) this.wake();
    this.behind = 0;
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    this.rams.update(alpha, dt, this.time);
    this.write(alpha, dt);
    this.tex.needsUpdate = true;
    this.effects.update(dt);
  }

  /** Carry on from how things stand now, instead of sliding there from where they were last seen. */
  private wake(): void {
    const { sim, data: d } = this;
    this.effects.clear();
    for (let i = 0; i < sim.n; i++) {
      const o = i * 16, v = Math.hypot(sim.vx[i], sim.vy[i]);
      this.fx[i] = this.lx[i] = sim.x[i]; this.fy[i] = this.ly[i] = sim.y[i];
      this.sx[i] = sim.vx[i]; this.sy[i] = sim.vy[i];
      if (v > 0.7) { d[o + 2] = sim.vx[i] / v; d[o + 3] = sim.vy[i] / v; }
      this.dye[i] = sim.colour[i] === LOOSE ? 0 : sim.dye[i];
      this.popAge[i] = 9;
      d[o + 13] = sim.swimming[i];
    }
  }

  /** The only per-sheep work done outside the graphics card. */
  private write(alpha: number, dt: number): void {
    const { sim, data: d, fx, fy, lx, ly, sx, sy, dye, popAge, popSize, size, lods, camera, shadow, time } = this;
    const { x, y, px, py, wx, wy, jam, press, colour, calm, quirk, swimming, friends } = sim;
    const e = camera.m.elements, m0 = e[0], m1 = e[1], m3 = e[3], m8 = e[8], m9 = e[9], m11 = e[11], m12 = e[12], m13 = e[13], m15 = e[15];
    const ready = camera.ready, scale = camera.px, near = this.near, mid = this.mid, tiny = this.far;
    const ids0 = lods[0].ids, ids1 = lods[1].ids, ids2 = lods[2].ids, ids3 = lods[3].ids, idsS = shadow.ids;
    let n0 = 0, n1 = 0, n2 = 0, n3 = 0, nS = 0;
    const live = dt > 1e-5, inv = live ? 1 / dt : 0;
    const kv = live ? 1 - Math.exp(-dt * 7) : 0, kf = 1 - Math.exp(-dt * 18), ks = 1 - Math.exp(-dt * 5), kq = 1 - Math.exp(-dt * 10), kd = 1 - Math.exp(-dt * 6);
    const spots = this.rams.places, ns = spots.length;
    for (let i = 0, n = sim.n; i < n; i++) {
      const o = i * 16;
      let ix = px[i] + (x[i] - px[i]) * alpha, iy = py[i] + (y[i] - py[i]) * alpha;
      const gx = ix - fx[i], gy = iy - fy[i];
      if (gx * gx + gy * gy < 9) { ix = fx[i] + gx * kf; iy = fy[i] + gy * kf; }
      fx[i] = ix; fy[i] = iy;
      // Sheep stand a little further back from a ram than they really are, so its ring can be seen.
      for (let k = 0; k < ns; k += 2) {
        const ex = ix - spots[k], ey = iy - spots[k + 1], dd = ex * ex + ey * ey;
        if (dd < 12.25 && dd > 0.04) {
          const far = Math.sqrt(dd), m = ((3.5 - far) * (far < 1.7 ? far / 1.7 : 1) * 0.42) / far;
          ix += ex * m; iy += ey * m;
        }
      }
      let mx = ix - lx[i], my = iy - ly[i];
      lx[i] = ix; ly[i] = iy;
      // A jump this long is a new position, not a stride.
      if (mx * mx + my * my > 9) { mx = 0; my = 0; }
      const vx = (sx[i] += (mx * inv - sx[i]) * kv), vy = (sy[i] += (my * inv - sy[i]) * kv);
      const speed = Math.sqrt(vx * vx + vy * vy);
      const c = colour[i], loose = c === LOOSE, q = quirk[i], swim = swimming[i], shoved = press[i];

      // Face the way it is really going, or the way it is pushing. At rest it keeps facing where it did.
      const push = loose || swim ? 0 : Math.min(1, jam[i] * 0.8 + shoved * 2) * 1.6;
      let tx = vx + wx[i] * push, ty = vy + wy[i] * push;
      const tl = Math.sqrt(tx * tx + ty * ty);
      let hx = d[o + 2], hy = d[o + 3], veer = 0;
      if (tl > (loose ? 0.25 : 0.7) && live) {
        tx /= tl; ty /= tl;
        veer = hx * ty - hy * tx;
        const facing = hx * tx + hy * ty;
        // Small disagreements inside a packed flock are ignored, so nobody twitches.
        if (facing < 0.995) {
          let k = dt * Math.min(9, 1.2 + tl * 1.3);
          if (k > 0.5) k = 0.5;
          if (facing < -0.9) { const s = veer < 0 ? -1 : 1; tx = -hy * s; ty = hx * s; }
          hx += (tx - hx) * k; hy += (ty - hy) * k;
          const l = 1 / Math.sqrt(hx * hx + hy * hy);
          hx *= l; hy *= l;
        }
      }
      d[o] = ix; d[o + 1] = iy; d[o + 2] = hx; d[o + 3] = hy;

      const still = speed < 0.35;
      const gait = still ? 0 : speed > 3.4 ? 1 : 0.25 + speed * 0.22;
      const stride = d[o + 5] + (gait - d[o + 5]) * kq;
      let ph = d[o + 4] + (speed * dt * 5.2) / (0.75 + speed * 0.09);
      if (ph > 6283.18) ph -= 6283.18;
      d[o + 4] = ph;
      d[o + 5] = stride;
      let pop = 0;
      const age = popAge[i];
      if (age < 0.8) {
        popAge[i] = age + dt;
        // Up first, then a few shrinking wobbles.
        pop = -popSize[i] * Math.exp(-age * 5.5) * Math.sin(age * 17 + 0.25);
      }
      d[o + 6] = pop;
      const mood = Math.sin(time * (0.22 + q * 0.16) + q * 97);
      const graze = !still || swim ? 0 : loose ? (mood > -0.35 ? 1 : 0) : calm[i] > 4 && mood > 0.86 ? 1 : 0;
      d[o + 7] += (graze - d[o + 7]) * ks * 0.7;

      let dy = dye[i];
      dy += ((loose ? 0 : sim.dye[i]) - dy) * kd;
      dye[i] = dy;
      d[o + 8] = loose ? 4 : c; d[o + 9] = dy; d[o + 10] = size[i]; d[o + 11] = q;

      const glance = still ? Math.sin(time * 0.6 + q * 61) * (graze ? 0.25 : 0.6) : veer * 0.8;
      d[o + 12] += (glance - d[o + 12]) * ks * 0.8;
      d[o + 13] += (swim - d[o + 13]) * ks;
      d[o + 14] += ((shoved > 1 ? 1 : shoved) - d[o + 14]) * kq;
      const fr = friends[i];
      d[o + 15] += ((fr > 5 ? 1 : fr / 5) - d[o + 15]) * ks;

      // How big is it on screen, and is it on screen at all?
      let big = 20;
      if (ready) {
        const w = m3 * ix + m11 * iy + m15;
        if (w <= 0) continue;
        const cx = m0 * ix + m8 * iy + m12, cy = m1 * ix + m9 * iy + m13, edge = w * 1.06 + 3;
        if (cx > edge || cx < -edge || cy > edge || cy < -edge) continue;
        big = scale / w;
      }
      if (big > near) ids0[n0++] = i; else if (big > mid) ids1[n1++] = i; else if (big > tiny) ids2[n2++] = i; else ids3[n3++] = i;
      idsS[nS++] = i;
    }
    this.show(lods[0], n0); this.show(lods[1], n1); this.show(lods[2], n2); this.show(lods[3], n3);
    if (this.shadow.mesh.visible) this.show(this.shadow, nS);
    if (this.blob.mesh.visible) { this.blob.ids.set(idsS.subarray(0, nS)); this.show(this.blob, nS); }
    this.drawn[0] = n0; this.drawn[1] = n1; this.drawn[2] = n2; this.drawn[3] = n3;
  }

  private show(l: Lod, n: number): void {
    l.n = n;
    l.geo.instanceCount = n;
    if (!n) return;
    l.id.clearUpdateRanges();
    l.id.addUpdateRange(0, n);
    l.id.needsUpdate = true;
  }

  dispose(): void {
    for (const l of [...this.lods, this.shadow, this.blob]) this.scene.remove(l.mesh);
    for (const t of this.trash) t.dispose();
    this.rams.dispose();
    this.effects.dispose();
  }
}
/** More ticks than this without a picture and it is not worth catching up smoothly. */
const ASLEEP = 12;
const DUST: [number, number, number] = [0.42, 0.36, 0.2];
const SPRAY: [number, number, number] = [0.75, 0.88, 0.92];

function blobGeometry(): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0, -1], 3));
  return g;
}

export const makeFlockLayer: MakeLayer = (scene, sim, opts, quality) => new FlockLayer(scene, sim, opts, quality);
