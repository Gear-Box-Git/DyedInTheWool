import type * as THREE from 'three';
import type { Quality, Sim, ViewOptions } from '../contracts.ts';

/**
 * A slice of the picture that owns its own meshes. The view (view.ts) makes one of each per match.
 * World space: sim x is three x, sim y is three z, up is three y, one unit is one sheep.
 */
export interface Layer {
  /** Once per drawn frame. Positions are drawn between sim.px/py (last tick) and sim.x/y (this tick) by alpha. */
  update(alpha: number, dt: number): void;
  /** Once per tick, just after it ran. */
  onTick(sim: Sim): void;
  setQuality(q: Quality): void;
  dispose(): void;
}
export type MakeLayer = (scene: THREE.Scene, sim: Sim, opts: ViewOptions, quality: Quality) => Layer;
