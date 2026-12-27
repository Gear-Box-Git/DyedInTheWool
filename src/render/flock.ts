import * as THREE from 'three';
import { FLOCKS, WOOL } from '../contracts.ts';
import type { MakeLayer } from './layers.ts';

/** STUB: plain eggs, only so the land can be judged with a flock on it. The real one replaces this file. */
export const makeFlockLayer: MakeLayer = (scene, sim) => {
  const g = new THREE.IcosahedronGeometry(0.5, 1).scale(1.15, 0.95, 0.9).translate(0, 0.6, 0);
  const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial(), sim.n);
  const rams = new THREE.InstancedMesh(g, m.material, sim.rams.length);
  const M = new THREE.Matrix4(), C = new THREE.Color(), W = new THREE.Color(WOOL), K = FLOCKS.map((f) => new THREE.Color(f.css));
  for (const x of [m, rams]) {
    x.castShadow = x.receiveShadow = true;
    x.frustumCulled = false;
    scene.add(x);
  }
  return {
    update(a) {
      for (let i = 0; i < sim.n; i++) {
        m.setMatrixAt(i, M.makeRotationY(sim.quirk[i] * 6.28).setPosition(sim.px[i] + (sim.x[i] - sim.px[i]) * a, sim.swimming[i] ? -0.4 : 0, sim.py[i] + (sim.y[i] - sim.py[i]) * a));
        m.setColorAt(i, sim.colour[i] > 3 ? W : C.copy(W).lerp(K[sim.colour[i]], sim.dye[i]));
      }
      sim.rams.forEach((r, i) => {
        rams.setMatrixAt(i, M.makeScale(2, 2, 2).setPosition(r.x, 0, r.y));
        rams.setColorAt(i, K[r.colour]);
      });
      for (const x of [m, rams]) {
        x.instanceMatrix.needsUpdate = true;
        if (x.instanceColor) x.instanceColor.needsUpdate = true;
      }
    },
    onTick() {},
    setQuality() {},
    dispose() {
      for (const x of [m, rams]) { x.removeFromParent(); x.dispose(); }
      g.dispose();
      (m.material as THREE.Material).dispose();
    },
  };
};
