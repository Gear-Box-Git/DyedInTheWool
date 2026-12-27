import * as THREE from 'three';
import type { Mood } from '../contracts.ts';

/** Everything that decides the light at one moment. Angles in degrees, colours in sRGB. */
export interface LightLook {
  /** Compass direction the sun shines from: 0 is the right of the screen, 90 the top, 180 the left, 270 the front. */
  from: number;
  height: number;
  sun: string;
  sunPower: number;
  sky: string;
  bounce: string;
  fill: number;
  haze: string;
  exposure: number;
  /** 0 to 1: how brightly cottage windows are lit. */
  lamps: number;
}

/** One table for all light. Each match slides from `day` to `dusk` over its last minute. */
export const MOODS = {
  day: {
    from: 208, height: 48, sun: '#fff0d2', sunPower: 3.15, sky: '#dbe8ff', bounce: '#8f9a5c', fill: 1.0,
    haze: '#a9c3a0', exposure: 1.0, lamps: 0,
  },
  dusk: {
    from: 195, height: 23, sun: '#ffcf90', sunPower: 5.2, sky: '#c3cdf2', bounce: '#8a7040', fill: 0.95,
    haze: '#c9a878', exposure: 1.0, lamps: 1,
  },
  /** Cool early light for the high hills at the start of the drove. */
  dawn: {
    from: 205, height: 33, sun: '#ffe2c0', sunPower: 3.5, sky: '#cfdcff', bounce: '#80905e', fill: 1.05,
    haze: '#b9c8cc', exposure: 1.0, lamps: 0.35,
  },
  /** Clear bright light for the coast at the end of it. */
  sea: {
    from: 200, height: 55, sun: '#fff6e2', sunPower: 3.1, sky: '#d6efff', bounce: '#a7a07a', fill: 1.15,
    haze: '#a8d0d8', exposure: 1.02, lamps: 0,
  },
  /** The long afternoon before the sea. */
  late: {
    from: 202, height: 34, sun: '#ffdfae', sunPower: 4.0, sky: '#cfd8f4', bounce: '#8e8550', fill: 0.98,
    haze: '#bdb98e', exposure: 1.0, lamps: 0.45,
  },
} satisfies Record<Mood, LightLook>;

const A = new THREE.Color(), B = new THREE.Color();
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The sun, the sky and the single shadow map, fitted tightly to the map. */
export class LightRig {
  readonly sun = new THREE.DirectionalLight();
  readonly sky = new THREE.HemisphereLight();
  /** Unit vector towards the sun. */
  readonly dir = new THREE.Vector3(0, 1, 0);
  readonly haze = new THREE.Color();
  exposure = 1;
  lamps = 0;
  private readonly box: THREE.Vector3[] = [];
  private last = -1;
  private lastMood = '';
  private lastTurn = 0;

  constructor(scene: THREE.Scene, w: number, h: number, margin: number) {
    for (const x of [-margin, w + margin])
      for (const z of [-margin, h + margin]) for (const y of [-1, 6]) this.box.push(new THREE.Vector3(x, y, z));
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.09;
    this.sun.shadow.intensity = 0.84;
    scene.add(this.sun, this.sun.target, this.sky);
  }

  setShadow(size: number, soft: number): void {
    const s = this.sun.shadow;
    s.radius = soft;
    if (s.mapSize.x === size) return;
    s.mapSize.set(size, size);
    s.map?.dispose();
    s.map = null;
  }

  /** t is 0 for the mood's own light, 1 for full sundown.
   *  `turn` is how far the camera has swung round, so the sun always stands to the upper left of the picture. */
  apply(mood: Mood, t: number, turn = 0): void {
    if (t === this.last && mood === this.lastMood && turn === this.lastTurn) return;
    this.lastTurn = turn;
    this.last = t;
    this.lastMood = mood;
    const a: LightLook = MOODS[mood], b: LightLook = MOODS.dusk;
    const az = (lerp(a.from, b.from, t) * Math.PI) / 180 + turn, el = (lerp(a.height, b.height, t) * Math.PI) / 180;
    this.dir.set(Math.cos(az) * Math.cos(el), Math.sin(el), -Math.sin(az) * Math.cos(el));
    const mixTo = (out: THREE.Color, p: string, q: string) => out.copy(A.set(p)).lerp(B.set(q), t);
    mixTo(this.sun.color, a.sun, b.sun);
    mixTo(this.sky.color, a.sky, b.sky);
    mixTo(this.sky.groundColor, a.bounce, b.bounce);
    mixTo(this.haze, a.haze, b.haze);
    this.sun.intensity = lerp(a.sunPower, b.sunPower, t);
    this.sky.intensity = lerp(a.fill, b.fill, t);
    this.exposure = lerp(a.exposure, b.exposure, t);
    this.lamps = lerp(a.lamps, b.lamps, t);
    this.fit();
  }

  private fit(): void {
    const { sun, dir, box } = this, cam = sun.shadow.camera;
    const c = new THREE.Vector3();
    for (const p of box) c.addScaledVector(p, 1 / box.length);
    sun.target.position.copy(c);
    sun.position.copy(c).addScaledVector(dir, 200);
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    const view = new THREE.Matrix4().lookAt(sun.position, c, new THREE.Vector3(0, 1, 0));
    const inv = new THREE.Matrix4().copy(view).transpose();
    let l = 1e9, r = -1e9, b = 1e9, t = -1e9, n = 1e9, f = -1e9;
    const v = new THREE.Vector3();
    for (const p of box) {
      v.copy(p).sub(sun.position).applyMatrix4(inv);
      l = Math.min(l, v.x); r = Math.max(r, v.x); b = Math.min(b, v.y); t = Math.max(t, v.y);
      n = Math.min(n, -v.z); f = Math.max(f, -v.z);
    }
    cam.left = l; cam.right = r; cam.bottom = b; cam.top = t; cam.near = Math.max(1, n - 30); cam.far = f + 5;
    cam.updateProjectionMatrix();
  }

  dispose(): void {
    this.sun.shadow.map?.dispose();
    this.sun.dispose();
    this.sky.dispose();
    this.sun.removeFromParent();
    this.sun.target.removeFromParent();
    this.sky.removeFromParent();
  }
}
