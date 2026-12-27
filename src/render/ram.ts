/** The four rams, with their flags, bells and the white rings on the ground beneath them. */
import * as THREE from 'three';
import { FLOCKS, type Quality, type Sim, type ViewOptions } from '../contracts.ts';
import type { Effects } from './effects.ts';
import { DYE, FLEECE, HIDE, Shape } from './wool.ts';

type V3 = [number, number, number];
const HORN: V3 = [0.74, 0.6, 0.42], STRAW: V3 = [0.78, 0.56, 0.28], AMBER: V3 = [0.85, 0.36, 0.01];
const PINK: V3 = [0.85, 0.12, 0.18], PETAL: V3 = [0.9, 0.86, 0.78], LEAF: V3 = [0.09, 0.22, 0.03];
const NECK: V3 = [0.95, 1.85, 0], BELL_AT: V3 = [1.62, 1.5, 0], FLOWERS = 11;

/** Horn beads: a curl that starts on the brow, goes over and back, down behind the cheek and forward again. */
function horns(s: Shape, colour: number): void {
  const huge = colour === 1, grand = huge ? 1.32 : colour === 0 ? 0.92 : 0.98, beads = huge ? 19 : 15;
  for (const side of [-1, 1])
    for (let i = 0; i < beads; i++) {
      const t = i / (beads - 1), a = 1.15 + t * (huge ? 5.9 : 5.2), r = (0.66 - 0.42 * t) * grand;
      const x = 1.12 + Math.cos(a) * r - 0.1 * grand + t * 0.16, y = 2.2 + Math.sin(a) * r * 1.12 + (grand - 0.95) * 0.35 - t * 0.12;
      const z = side * (0.26 + 0.62 * grand * Math.sin(Math.min(1, t * 1.5) * 1.57) + t * 0.12);
      const b = (0.225 - 0.135 * t) * grand;
      s.ball([x, y, z], [b, b, b], 9, 6, () => (i % 2 ? HORN : HORN.map((c) => c * 0.9)));
    }
}

function woolPaint(c: V3): (p: V3, v: number) => number[] {
  return (p, v) => { const k = (1.08 + v * 0.22) * (0.76 + 0.24 * Math.min(1, Math.max(0, (p[1] - 0.5) / 0.9))); return c.map((q) => q * k); };
}

interface Parts { body: Shape; head: Shape; leg: Shape; bell: Shape; flowers: Shape | null }
const partCache = new Map<number, Parts>();
function parts(colour: number): Parts {
  const had = partCache.get(colour);
  if (had) return had;
  const dye = DYE[colour], wool = woolPaint(dye);
  const body = new Shape(3), head = new Shape(3), leg = new Shape(3), bell = new Shape(3);
  body.wool({
    cells: 120, seed: 12, at: [-0.12, 1.42, 0], size: [1.38, 0.99, 1.02], rough: 0.05, soft: 0.5, blend: 0.22, tilt: 0.4, seam: 0.14, puff: 0.09,
    bend: ([x, y, z]) => { const w = 1 - 0.12 * x - 0.05 * x * x; return [x, y * w + x * 0.05, z * w]; },
  }, wool);
  body.wool({ cells: 60, seed: 21, at: [0.86, 1.72, 0], size: [0.7, 0.84, 0.74], rough: 0.06, soft: 0.5, blend: 0.22, tilt: 0.4, seam: 0.14, puff: 0.09 }, wool);
  body.wool({ cells: 12, seed: 4, at: [-1.52, 1.6, 0], size: [0.24, 0.26, 0.24], soft: 0.6, blend: 0.4 }, wool);
  if (colour === 3) {
    // Wool beads, a full string of them.
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2, x = 1.02 + Math.cos(a) * 0.64, z = Math.sin(a) * 0.8;
      body.wool({ cells: 16, seed: i + 1, at: [x, 1.64 - Math.cos(a) * 0.2, z], size: [0.18, 0.18, 0.18], soft: 0.7, blend: 0.7 }, (_p, v) => FLEECE.map((c) => c * (0.92 + v * 0.12)));
    }
  }

  // A long dark face, tipped a little forward.
  head.ball([1.5, 2.12, 0], [0.4, 0.52, 0.38], 14, 10, (p) => HIDE.map((c) => c * (p[0] > 1.6 ? 1.25 : 1)), 0.62);
  head.wool({ cells: 44, seed: 8, at: [1.17, 2.62, 0], size: [0.46, 0.33, 0.44], rough: 0.08, soft: 0.5, blend: 0.25, tilt: 0.3, seam: 0.12, puff: 0.09 }, wool);
  for (const side of [-1, 1]) {
    head.ball([1.62, 2.3, side * 0.31], [0.115, 0.125, 0.075], 10, 7, () => AMBER);
    head.ball([1.655, 2.305, side * 0.358], [0.05, 0.085, 0.045], 8, 5, () => [0.004, 0.003, 0.003]);
    head.ball([1.69, 2.345, side * 0.388], [0.02, 0.02, 0.015], 5, 4, () => [0.9, 0.9, 0.85]);
    if (colour !== 1) {
      const ear: V3 = [1.32, 2.3 - (colour === 2 ? 0.14 : 0), side * 0.45];
      head.ball(ear, [0.09, colour === 2 ? 0.2 : 0.07, 0.2], 7, 5, () => HIDE.map((c) => c * 1.3));
    }
  }
  horns(head, colour);
  let flowers: Shape | null = null;
  if (colour === 0) {
    const brim = (_p: V3) => STRAW, tan = (_p: V3) => STRAW.map((c) => c * 1.12);
    head.turned([1.2, 2.9, 0], [[0.3, 0.62], [0.36, 0.56], [0.5, 0.06]], 22, tan);
    head.turned([1.2, 2.9, 0], [[0, 0.625], [0.3, 0.62]], 22, tan);
    head.turned([1.2, 2.9, 0], [[0.455, 0.2], [0.51, 0.05]], 22, () => DYE[0].map((c) => c * 0.8));
    head.turned([1.2, 2.9, 0], [[0.48, 0.07], [0.8, 0.0], [1.02, 0.07], [1.03, 0.035], [0.8, -0.05], [0.3, 0]], 26, brim);
  }
  if (colour === 2) {
    flowers = new Shape(3);
    for (let i = 0; i < 9; i++) {
      const a = ((i + 0.5) / 9) * Math.PI * 2;
      head.ball([1.2 + Math.cos(a) * 0.43, 2.76, Math.sin(a) * 0.43], [0.13, 0.05, 0.13], 6, 4, () => LEAF);
    }
    // In the order they get eaten.
    for (let k = 0; k < FLOWERS; k++) {
      const i = (k * 4 + 7) % FLOWERS, a = (i / FLOWERS) * Math.PI * 2, x = 1.2 + Math.cos(a) * 0.47, z = Math.sin(a) * 0.47;
      const c = i % 2 ? PINK : PETAL;
      flowers.wool({ cells: 16, seed: 30 + i, at: [x, 2.88, z], size: [0.16, 0.145, 0.16], soft: 0.7, blend: 0.75 }, (_p, v) => c.map((q) => q * (0.92 + v * 0.12)));
    }
  }

  leg.turned([0, -0.78, 0], [[0.22, 0.8], [0.19, 0.1], [0.2, 0]], 10, (_p, r) => HIDE.map((c) => c * (r === 0 ? 1.1 : r === 1 ? 1 : 0.6)));

  const brass = (_p: V3, r: number): V3 => ([[0.95, 0.6, 0.16], [1, 0.72, 0.28], [0.8, 0.44, 0.07], [0.5, 0.24, 0.02], [0.9, 0.55, 0.1], [0.75, 0.4, 0.05], [0.12, 0.05, 0.01], [0.08, 0.04, 0.01]] as V3[])[r];
  bell.turned([0, 0, 0], [[0, 0.02], [0.13, 0], [0.18, -0.16], [0.26, -0.42], [0.335, -0.56], [0.345, -0.63], [0.29, -0.63], [0, -0.3]], 16, brass);
  bell.ball([0, -0.64, 0], [0.085, 0.085, 0.085], 8, 6, () => [0.35, 0.17, 0.02]);
  const p = { body, head, leg, bell, flowers };
  partCache.set(colour, p);
  return p;
}

/** One ram without its flag or ring. Faces +x, stands on y = 0. */
export class RamModel {
  readonly root = new THREE.Group();
  readonly head = new THREE.Group();
  readonly bell = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly legs: THREE.Mesh[] = [];
  private readonly brass: THREE.MeshPhongMaterial;
  private readonly trash: { dispose(): void }[] = [];
  private readonly flowers: THREE.Mesh | null = null;

  constructor(colour: number) {
    const p = parts(colour);
    const cloth = new THREE.MeshLambertMaterial({ vertexColors: true });
    const gloss = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 28, specular: 0x1c1a18 });
    this.brass = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0xffd890, emissive: 0xffb030, emissiveIntensity: 0 });
    this.trash.push(cloth, gloss, this.brass);
    const mesh = (s: Shape, m: THREE.Material, shadows = true) => {
      const g = s.fill(new THREE.BufferGeometry(), 'color');
      this.trash.push(g);
      const q = new THREE.Mesh(g, m);
      q.castShadow = shadows;
      q.receiveShadow = true;
      return q;
    };
    this.torso.add(mesh(p.body, cloth));
    const h = mesh(p.head, gloss);
    h.position.set(-NECK[0], -NECK[1], -NECK[2]);
    this.head.position.set(...NECK);
    this.head.add(h);
    if (p.flowers) {
      this.flowers = mesh(p.flowers, cloth);
      this.flowers.position.copy(h.position);
      this.head.add(this.flowers);
    }
    this.bell.position.set(...BELL_AT);
    this.bell.add(mesh(p.bell, this.brass));
    this.torso.add(this.head, this.bell);
    this.root.add(this.torso);
    for (const x of [0.62, -0.78])
      for (const z of [0.42, -0.42]) {
        const l = mesh(p.leg, cloth);
        if (this.legs.length) { l.geometry.dispose(); l.geometry = this.legs[0].geometry; }
        l.position.set(x, 0.78, z);
        this.legs.push(l);
        this.root.add(l);
      }
  }

  /** How many flowers are left on the crown. */
  set crown(n: number) {
    if (!this.flowers) return;
    const per = this.flowers.geometry.index!.count / FLOWERS;
    this.flowers.geometry.setDrawRange(Math.round((FLOWERS - n) * per), Infinity);
  }
  /** How brightly the bell shines, 0 to 1. */
  set shine(v: number) { this.brass.emissiveIntensity = v * 0.9; }

  /** step: where in its stride. gait: 0 standing, 1 trotting. look and nod turn the head. */
  pose(step: number, gait: number, look: number, nod: number, swingX: number, swingZ: number, breath: number): void {
    const s = Math.sin(step);
    this.legs.forEach((l, i) => {
      const w = step + (i === 0 || i === 3 ? 0 : Math.PI);
      l.rotation.z = Math.sin(w) * 0.62 * gait;
      l.position.y = 0.78 + Math.max(0, Math.cos(w)) * 0.13 * gait;
    });
    this.torso.position.y = Math.abs(s) * 0.12 * gait;
    this.torso.rotation.set(s * 0.045 * gait, 0, Math.sin(step * 2) * 0.03 * gait);
    this.torso.scale.set(1, 1 + breath * 0.012, 1 + breath * 0.008);
    this.head.rotation.set(0, look, nod + Math.sin(step * 2 + 0.6) * 0.07 * gait, 'YZX');
    this.bell.rotation.set(swingX, 0, swingZ);
  }

  dispose(): void { for (const t of this.trash) t.dispose(); }
}

/** Paint a flag: white borders, the flock's own device, and a number when two rams share a colour. */
function flagTexture(colour: number, number: number): THREE.CanvasTexture {
  const c = document.createElement('canvas'), W = (c.width = 320), H = (c.height = 192), g = c.getContext('2d')!;
  const dye = '#' + new THREE.Color(...DYE[colour]).multiplyScalar(1.35).getHexString(), white = '#fbf7ea';
  g.fillStyle = dye; g.fillRect(0, 0, W, H);
  g.fillStyle = g.strokeStyle = white;
  const mx = number ? W * 0.62 : W * 0.5, my = H / 2;
  if (colour === 0) g.fillRect(mx - 26, 0, 52, H);
  else if (colour === 1) {
    g.lineWidth = 15; g.lineJoin = 'round';
    for (const y of [my - 22, my + 22]) {
      g.beginPath();
      for (let x = -10; x <= W + 10; x += 5) g.lineTo(x, y + Math.sin((x / W) * Math.PI * 5) * 11);
      g.stroke();
    }
  } else if (colour === 2) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.beginPath(); g.arc(mx + Math.cos(a) * 31, my + Math.sin(a) * 31, 17, 0, 7); g.fill();
    }
    g.beginPath(); g.arc(mx, my, 24, 0, 7); g.fill();
    g.fillStyle = '#c9252b'; g.beginPath(); g.arc(mx, my, 15, 0, 7); g.fill();
  } else {
    for (const x of number ? [mx - 26, mx + 40] : [mx - 88, mx, mx + 88]) {
      g.beginPath(); g.moveTo(x, my - 46); g.lineTo(x + 32, my); g.lineTo(x, my + 46); g.lineTo(x - 32, my); g.fill();
    }
  }
  g.fillStyle = white;
  if (number % 2 === 0) { g.fillRect(0, 0, 12, H); g.fillRect(number ? W : W - 20, 0, 20, H); }
  g.fillRect(0, 0, W, 27); g.fillRect(0, H - 27, W, 27);
  if (number) {
    g.fillStyle = white; g.beginPath(); g.arc(68, my, 56, 0, 7); g.fill();
    g.fillStyle = '#201a14'; g.font = '900 92px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(number), 68, my + 5);
    if (number % 2 === 0) {
      // A swallow tail.
      g.globalCompositeOperation = 'destination-out';
      g.beginPath(); g.moveTo(W + 1, 14); g.lineTo(W - 74, my); g.lineTo(W + 1, H - 14); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const FLAG_W = 3.1, FLAG_H = 1.85, POLE = 4.1;
class Flag {
  readonly root = new THREE.Group();
  private readonly uniforms = { uTime: { value: 0 }, uGust: { value: 0.3 }, uDroop: { value: 0 } };
  private readonly cloth: THREE.MeshLambertMaterial;
  private readonly trash: { dispose(): void }[] = [];

  constructor(colour: number, number: number) {
    const map = flagTexture(colour, number);
    this.cloth = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.5, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.4 });
    const wave = (s: THREE.WebGLProgramParametersWithUniforms) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime, uGust, uDroop;\nfloat ripple(float x, float y) { return sin(x * 2.3 - uTime * (4.0 + uGust * 3.0) + y * 0.5) * (0.07 + 0.09 * uGust) * x; }')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(-(ripple(position.x + 0.05, position.y) - ripple(position.x - 0.05, position.y)) * 10.0, 0.0, 1.0));')
        .replace('#include <begin_vertex>', `vec3 transformed = position;
          transformed.z += ripple(position.x, position.y);
          transformed.y += sin(position.x * 1.9 - uTime * 3.4) * 0.05 * position.x - position.x * position.x * (0.012 + 0.1 * uDroop);
          transformed.x *= 0.98 - 0.35 * uDroop;`);
    };
    this.cloth.onBeforeCompile = wave;
    this.cloth.customProgramCacheKey = () => 'flag';
    const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    depth.onBeforeCompile = wave;
    depth.customProgramCacheKey = () => 'flag-depth';
    const sheet = new THREE.PlaneGeometry(FLAG_W, FLAG_H, 16, 2).translate(FLAG_W / 2, POLE - FLAG_H / 2 - 0.08, 0);
    const cloth = new THREE.Mesh(sheet, this.cloth);
    cloth.castShadow = true;
    cloth.customDepthMaterial = depth;
    const s = new Shape(3);
    s.turned([0, 0, 0], [[0.055, POLE], [0.065, -0.3]], 8, () => [0.62, 0.36, 0.09]);
    s.ball([0, POLE + 0.1, 0], [0.14, 0.14, 0.14], 10, 7, () => [0.95, 0.6, 0.16]);
    const brass = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 50, specular: 0xffd890 });
    const pole = new THREE.Mesh(s.fill(new THREE.BufferGeometry(), 'color'), brass);
    pole.castShadow = true;
    if (number === 2) {
      // The second ram also flies a little white pennant, readable when the number is not.
      const p = new THREE.BufferGeometry();
      p.setAttribute('position', new THREE.Float32BufferAttribute([0, POLE + 0.95, 0, 0, POLE + 0.25, 0, 1.5, POLE + 0.6, 0], 3));
      p.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
      p.setAttribute('color', new THREE.Float32BufferAttribute(new Array(9).fill(0.95), 3));
      const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x777777 });
      const mast = new Shape(3).turned([0, POLE, 0], [[0.04, 1.0], [0.05, 0]], 6, () => [0.62, 0.36, 0.09]).fill(new THREE.BufferGeometry(), 'color');
      this.root.add(new THREE.Mesh(p, m), new THREE.Mesh(mast, brass));
      this.trash.push(p, m, mast);
    }
    this.root.add(cloth, pole);
    this.trash.push(map, this.cloth, depth, sheet, brass, pole.geometry);
  }
  update(time: number, gust: number, down: number): void {
    this.uniforms.uTime.value = time;
    this.uniforms.uGust.value = gust;
    this.uniforms.uDroop.value = down;
  }
  /** A beaten flock flies plain white. */
  surrender(): void {
    this.cloth.map = this.cloth.emissiveMap = blank();
    this.cloth.needsUpdate = true;
  }
  dispose(): void { for (const t of this.trash) t.dispose(); }
}
let white: THREE.DataTexture | null = null;
function blank(): THREE.DataTexture {
  if (!white) { white = new THREE.DataTexture(new Uint8Array([244, 240, 228, 255]), 1, 1); white.colorSpace = THREE.SRGBColorSpace; white.needsUpdate = true; }
  return white;
}

const RING = /* glsl */ `
  uniform float uSolid, uFill, uMine, uFlash, uFade, uLoud; uniform vec3 uTint; varying vec2 vAt;
  float band(float d, float r, float w) { float e = fwidth(d); return 1.0 - smoothstep(w - e, w + e, abs(d - r)); }
  void main() {
    float d = length(vAt);
    float turn = atan(vAt.x, -vAt.y) / 6.28318; turn = turn < 0.0 ? turn + 1.0 : turn;
    float wide = mix(0.12, 0.17, uMine) * uLoud * (1.0 + uFlash * 0.5);
    float lit = uFill >= 1.0 ? 1.0 : step(turn, uFill);
    float a = band(d, 2.25, wide) * mix(0.34, 1.0, lit);
    vec3 c = mix(vec3(1.0), vec3(1.0, 0.86, 0.5), uFlash);
    // Yours has a coloured edge and a soft light inside it.
    float rim = band(d, 2.25 + wide + 0.13 * uLoud, 0.075 * uLoud) * uMine;
    float inner = uSolid * uMine * step(d, 2.25) * 0.2 * smoothstep(0.9, 2.25, d);
    // A dark hairline keeps the ring clear of pale wool.
    float shade = band(d, 2.25, wide + 0.05) * 0.4;
    c = mix(uTint, c, step(rim, a)); 
    float all = max(max(a, rim), inner);
    c = mix(vec3(0.03, 0.03, 0.02), c, clamp(all / max(all, shade), 0.0, 1.0));
    gl_FragColor = vec4(c, max(all, shade) * uFade);
    if (gl_FragColor.a < 0.01) discard;
    #include <colorspace_fragment>
  }`;

interface One {
  model: RamModel; flag: Flag; ring: THREE.Mesh; ghost: THREE.Mesh; blob: THREE.Mesh; dials: Record<string, THREE.IUniform>;
  x: number; y: number; vx: number; vy: number; hx: number; hy: number; step: number; gait: number; look: number; nod: number;
  sx: number; sz: number; dsx: number; dsz: number; rung: number; ready: number; full: boolean; out: number; gone: boolean; crown: number; mine: boolean;
}

export class Rams {
  private readonly scene: THREE.Scene;
  private readonly sim: Sim;
  private readonly effects: Effects;
  private readonly calm: boolean;
  private readonly all: One[] = [];
  private readonly trash: { dispose(): void }[] = [];
  /** Pixels per world unit one unit away, and the camera, as of the last frame. */
  pixels = 0;
  readonly view = new THREE.Matrix4();
  /** Where each ram is drawn this frame: x, y, x, y... */
  readonly places: number[] = [];
  /** Rams grow a little when the whole field is small on screen. */
  private big = 1;
  /** Which way the camera faces, so flags are seen from the front. */
  turn = 0;
  /** How far flags lean back to face a camera that looks steeply down. */
  tilt = 0;

  constructor(scene: THREE.Scene, sim: Sim, opts: ViewOptions, effects: Effects) {
    this.scene = scene; this.sim = sim; this.effects = effects; this.calm = !!opts.reducedMotion; this.lead = opts.lead;
    const quad = new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2);
    this.trash.push(quad);
    sim.rams.forEach((r, i) => {
      const mates = sim.rams.filter((o) => o.colour === r.colour), number = mates.length > 1 ? mates.indexOf(r) + 1 : 0;
      const model = new RamModel(r.colour), flag = new Flag(r.colour, number), mine = !!opts.mine?.includes(i);
      const dials = {
        uFill: { value: 1 }, uMine: { value: mine ? 1 : 0 }, uFlash: { value: 0 }, uFade: { value: 1 }, uSolid: { value: 1 }, uLoud: { value: 1 },
        uTint: { value: new THREE.Color(FLOCKS[r.colour].css) },
      };
      const vertexShader = 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
      // Tested against depth as if it stood clear of the sheep, so they cannot hide it but the ram still does.
      const lifted = vertexShader.replace('; }', '; float rise = 1.3 / max(0.3, viewMatrix[1][2]); vec4 up = projectionMatrix * (modelViewMatrix * vec4(position, 1.0) + vec4(0.0, 0.0, rise, 0.0)); gl_Position.z = up.z / up.w * gl_Position.w; }');
      const over = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 };
      const solid = new THREE.ShaderMaterial({ ...over, uniforms: dials, vertexShader, fragmentShader: RING });
      // Drawn again faintly through whatever stands in front, so a ring is never lost in a crowd.
      const faint = new THREE.ShaderMaterial({ ...over, uniforms: { ...dials, uSolid: { value: 0 }, uFade: { value: mine ? 0.9 : 0.7 } }, vertexShader: lifted, fragmentShader: RING });
      const dark = new THREE.ShaderMaterial({
        ...over, vertexShader,
        fragmentShader: 'varying vec2 vAt; void main() { gl_FragColor = vec4(0.02, 0.04, 0.01, 0.6 * (1.0 - smoothstep(0.5, 1.7, length(vAt * vec2(0.9, 1.35))))); }',
      });
      const ring = new THREE.Mesh(quad, solid), ghost = new THREE.Mesh(quad, faint), blob = new THREE.Mesh(quad, dark);
      ring.renderOrder = 3; ghost.renderOrder = 5; blob.renderOrder = 2;
      ring.position.y = ghost.position.y = 0.08; blob.position.y = 0.06;
      this.trash.push(model, flag, solid, faint, dark);
      scene.add(model.root, flag.root, ring, ghost, blob);
      this.all.push({
        model, flag, ring, ghost, blob, dials, x: r.x, y: r.y, vx: 0, vy: 0, hx: r.hx, hy: r.hy, step: 0, gait: 0, look: 0, nod: 0,
        sx: 0, sz: 0, dsx: 0, dsz: 0, rung: 9, ready: 9, full: true, out: 0, gone: false, crown: FLOWERS, mine,
      });
    });
    this.last = sim.rams.map((r) => [r.x, r.y]);
    this.now = sim.rams.map((r) => [r.x, r.y]);
  }
  private readonly lead: ViewOptions['lead'];
  /** The ram that `lead` speaks for, once it has. */
  private led = -1;
  /** Rams do not remember their last position, so it is kept here for drawing between ticks. */
  private last: number[][];
  private now: number[][];

  setQuality(q: Quality): void { for (const a of this.all) a.blob.visible = q === 'low'; }

  /** `unseen`: nobody is watching, so only what lasts matters. */
  onTick(sim: Sim, unseen = false): void {
    sim.rams.forEach((r, i) => {
      this.last[i][0] = this.now[i][0]; this.last[i][1] = this.now[i][1];
      this.now[i][0] = r.x; this.now[i][1] = r.y;
    });
    for (const e of sim.events) {
      if (e.type === 'bell') {
        if (!unseen && e.ram !== this.led) this.ring(e.ram, e.x, e.y);
      } else if (e.type === 'out') {
        sim.rams.forEach((r, i) => {
          if (r.colour !== e.colour || this.all[i].gone) return;
          this.all[i].gone = true;
          this.all[i].flag.surrender();
          this.effects.puff(r.x, 1.6, r.y, FLEECE, this.calm ? 6 : 26, 1.8);
        });
      } else if (e.type === 'phase' && (e.phase === 'shove' || e.phase === 'sundown')) this.nibble();
    }
    if (sim.tick === Math.floor(sim.p.matchSeconds * 15)) this.nibble();
  }
  private ring(i: number, x: number, y: number): void {
    const a = this.all[i];
    a.rung = 0;
    a.dsz += 11; a.dsx += 5;
    this.effects.wave(x, y, DYE[this.sim.rams[i].colour], 15);
  }
  /** Weld has another bite of its crown. */
  private nibble(): void {
    this.all.forEach((a, i) => {
      if (this.sim.rams[i].colour !== 2 || a.gone) return;
      a.crown--;
      a.model.crown = a.crown;
      a.nod = -0.5;
      this.effects.puff(a.x + a.hx * 1.3, 2.7, a.y + a.hy * 1.3, a.crown % 2 ? PINK : PETAL, 5, 0.7);
    });
  }

  update(alpha: number, dt: number, time: number): void {
    const { sim } = this, k = (rate: number) => 1 - Math.exp(-dt * rate), lead = this.lead?.(alpha, dt);
    if (lead) { this.led = lead.ram; if (lead.rang) this.ring(lead.ram, lead.x, lead.y); }
    this.all.forEach((a, i) => {
      const r = sim.rams[i], l = this.last[i], n = this.now[i];
      // Someone may have moved the ram between ticks; follow the sim if so.
      if (Math.abs(n[0] - r.x) + Math.abs(n[1] - r.y) > 0.001) { n[0] = l[0] = r.x; n[1] = l[1] = r.y; }
      const own = lead?.ram === i ? lead : null, x = own ? own.x : l[0] + (n[0] - l[0]) * alpha, y = own ? own.y : l[1] + (n[1] - l[1]) * alpha, face = own ?? r;
      const mx = x - a.x, my = y - a.y;
      a.x = this.places[i * 2] = x; a.y = this.places[i * 2 + 1] = y;
      const far = mx * mx + my * my > 25, vx = dt > 1e-5 && !far ? mx / dt : 0, vy = dt > 1e-5 && !far ? my / dt : 0;
      const ax = vx - a.vx, ay = vy - a.vy;
      a.vx += ax * k(14); a.vy += ay * k(14);
      const speed = Math.hypot(a.vx, a.vy);

      const cross = a.hx * face.hy - a.hy * face.hx, facing = a.hx * face.hx + a.hy * face.hy;
      const by = Math.atan2(cross, facing) * k(11), c = Math.cos(by), s = Math.sin(by);
      const hx = a.hx * c - a.hy * s; a.hy = a.hx * s + a.hy * c; a.hx = hx;
      a.gait += (Math.min(1, speed / 5) - a.gait) * k(9);
      a.step = (a.step + speed * dt * 1.55) % (Math.PI * 200);
      // The head leads a turn. Standing still, it has a look about.
      const want = speed > 1 ? Math.max(-0.7, Math.min(0.7, -Math.atan2(cross, facing) * 1.4)) : Math.sin(time * 0.7 + i * 2) * Math.sin(time * 0.31 + i) * 0.7;
      a.look += (want - a.look) * k(6);
      a.nod += ((a.gone ? -0.5 : 0) - a.nod) * k(3);

      // The bell hangs free: it swings when the ram speeds up, slows down or rings it.
      const fx = ax * hx + ay * a.hy, fz = -ax * a.hy + ay * hx, h = Math.min(dt, 0.04);
      a.dsz += (-a.sz * 95 - a.dsz * 3.2 - fx * 1.1 + Math.sin(a.step * 2) * a.gait * 14) * h;
      a.dsx += (-a.sx * 95 - a.dsx * 3.2 + fz * 1.1) * h;
      if (r.run > 0) a.dsz += Math.sin(time * 15) * 60 * h;
      a.sz = Math.max(-0.75, Math.min(0.95, a.sz + a.dsz * h)); a.sx = Math.max(-0.7, Math.min(0.7, a.sx + a.dsx * h));
      a.rung += dt; a.ready += dt;
      const ring = Math.exp(-a.rung * 2.6);

      const m = a.model;
      m.root.position.set(x, 0, y);
      m.root.scale.setScalar(this.big);
      m.root.rotation.y = -Math.atan2(a.hy, a.hx);
      m.pose(a.step, a.gait, a.look, a.nod, a.sx, a.sz, Math.sin(time * 1.9 + i));
      m.shine = Math.min(1, ring * (0.75 + 0.25 * Math.sin(a.rung * 40)) + (r.run > 0 ? 0.25 : 0) + Math.exp(-a.ready * 4) * 0.8);

      // On small screens flags and rings are drawn a bit larger, so nobody loses their ram.
      const e = this.view.elements, w = e[3] * x + e[11] * y + e[15], px = this.pixels && w > 0 ? this.pixels / w : 20;
      const loud = Math.max(1, Math.min(1.75, 15 / px));
      if (!i) this.big = Math.min(1.3, Math.sqrt(loud));
      a.out += ((a.gone ? 1 : 0) - a.out) * k(2);
      a.flag.root.position.set(x - a.hx * 0.45, 2.15 * this.big + Math.abs(Math.sin(a.step)) * 0.12 * a.gait, y - a.hy * 0.45);
      a.flag.root.scale.setScalar(loud * (1 - 0.2 * a.out));
      a.flag.root.rotation.set(-this.tilt, this.turn + Math.sin(time * 0.5 + i) * 0.13, -0.05 - (a.vx * Math.cos(this.turn) - a.vy * Math.sin(this.turn)) * 0.012, 'YXZ');
      a.flag.update(time + i * 3, Math.min(1, 0.25 + speed / 11), a.out * 0.6);

      const whole = sim.p.bellSeconds + sim.p.bellCooldown, fill = r.cool <= 0 ? 1 : 1 - r.cool / whole;
      if (fill >= 1 && !a.full) a.ready = 0;
      a.full = fill >= 1;
      const u = a.dials;
      u.uFill.value = a.gone ? 0 : fill;
      u.uFlash.value = Math.max(ring, Math.exp(-a.ready * 3.5));
      u.uFade.value = 1 - 0.6 * a.out;
      u.uLoud.value = Math.sqrt(loud);
      const grow = Math.min(1.35, Math.sqrt(loud)) * (1 + (this.calm ? 0 : 0.12 * ring * Math.sin(a.rung * 14) + 0.1 * Math.exp(-a.ready * 5)));
      for (const q of [a.ring, a.ghost]) { q.position.x = x; q.position.z = y; q.rotation.y = this.turn; q.scale.set(grow, 1, grow); }
      a.blob.position.x = x; a.blob.position.z = y; a.blob.rotation.y = m.root.rotation.y;
    });
  }

  dispose(): void {
    for (const a of this.all) this.scene.remove(a.model.root, a.flag.root, a.ring, a.ghost, a.blob);
    for (const t of this.trash) t.dispose();
  }
}
