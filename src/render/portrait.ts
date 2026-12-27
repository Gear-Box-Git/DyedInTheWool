/** Pictures of the four rams for the menus, drawn once with a small renderer that is then thrown away. */
import * as THREE from 'three';
import { RamModel } from './ram.ts';

export interface Portraits { get(colour: number): string; dispose(): void }

/** Square pictures, `size` pixels a side, on a clear background. */
export function createPortraits(size: number): Portraits {
  let shots: string[] | null = null;
  const draw = (): string[] => {
    const canvas = document.createElement('canvas');
    const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(size, size, false);
    r.setClearColor(0, 0);
    r.shadowMap.enabled = true;
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, 1, 40);
    const sun = new THREE.DirectionalLight(0xfff0d8, 3.1);
    sun.position.set(-5, 8, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 25 });
    sun.shadow.normalBias = 0.03;
    scene.add(sun, new THREE.HemisphereLight(0xdfe9ff, 0x8a8a55, 1.5));
    const out = [0, 1, 2, 3].map((c) => {
      const ram = new RamModel(c), left = c % 2 === 0;
      ram.pose(0, 0, left ? 0.12 : -0.12, 0.03, 0, 0, 0);
      ram.root.rotation.y = left ? -2.2 : -0.94;
      scene.add(ram.root);
      cam.position.set(0, 2.9, 10.6);
      cam.lookAt(left ? -0.12 : 0.12, c === 0 || c === 1 ? 1.78 : 1.6, 0);
      r.render(scene, cam);
      scene.remove(ram.root);
      ram.dispose();
      return canvas.toDataURL('image/png');
    });
    sun.dispose();
    r.dispose();
    r.forceContextLoss();
    return out;
  };
  return {
    get(colour) { return (shots ??= draw())[colour] ?? shots[0]; },
    dispose() { shots = null; },
  };
}
