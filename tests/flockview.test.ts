import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MAPS } from '../src/maps.ts';
import { FlockLayer, sheepGeometry } from '../src/render/flock.ts';
import { DT } from '../src/sim/params.ts';
import { Sim } from '../src/sim/sim.ts';

beforeAll(() => {
  const pen = new Proxy({}, { get: () => () => {}, set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
});
const still = { x: 0, y: 0, bell: false };
const make = (o = {}) => new Sim({ map: MAPS[0], rams: [{ colour: 0, spawn: 0 }, { colour: 2, spawn: 1 }], seed: 4, start: 220, loose: 150, ...o });
const dataOf = (l: FlockLayer) => (l as unknown as { data: Float32Array }).data;

describe('sheep picture', () => {
  it('builds closed, cheap sheep', () => {
    const tris = ([0, 1, 2, 3] as const).map((l) => sheepGeometry(l).index!.count / 3);
    expect(tris[0]).toBeLessThan(2000);
    expect(tris[1]).toBeLessThan(560);
    expect(tris[2]).toBeLessThan(260);
    expect(tris[3]).toBeLessThan(110);
    for (const v of sheepGeometry(0).getAttribute('normal').array) expect(Number.isFinite(v)).toBe(true);
  });

  it('keeps a resting flock facing the same way', () => {
    const sim = make(), layer = new FlockLayer(new THREE.Scene(), sim, {}, 'high');
    const run = (s: number) => { for (let i = 0; i < s / DT; i++) { sim.step([still, still]); layer.onTick(sim); layer.update(0.5, DT / 2); layer.update(1, DT / 2); } };
    run(12);
    const d = dataOf(layer), before = d.slice();
    run(2);
    let turned = 0;
    for (let i = 0; i < 440; i++) {
      const o = i * 16;
      if (d[o + 2] * before[o + 2] + d[o + 3] * before[o + 3] < 0.94) turned++;
    }
    expect(turned).toBeLessThan(440 * 0.03);
  });

  it('survives a rung bell, a lost flock and being taken down', () => {
    const scene = new THREE.Scene(), sim = make({ start: [260, 0], loose: 0 });
    const layer = new FlockLayer(scene, sim, { mine: [0], reducedMotion: true }, 'low');
    for (let i = 0; i < 40; i++) { sim.step([{ x: 127, y: 0, bell: true }, still]); layer.onTick(sim); layer.update(1, DT); }
    for (const v of dataOf(layer)) expect(Number.isFinite(v)).toBe(true);
    layer.dispose();
    expect(scene.children.length).toBe(0);
  });
});
