import type { MapDef, Pt } from '../src/sim/mapdef.ts';

/** Rough maps for looking at the land. Not part of the game. */
const blob = (x: number, y: number, rx: number, ry: number, n = 22, k = 0.12, ph = 0): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, m = 1 + k * Math.sin(a * 3 + ph) + k * 0.5 * Math.sin(a * 5 + ph * 2);
    return [x + Math.cos(a) * rx * m, y + Math.sin(a) * ry * m];
  });

export const DEV_MAPS: MapDef[] = [
  {
    id: 'dev-river', name: 'River', blurb: '', w: 112, h: 63, base: 'grass', loose: 700, start: 700,
    water: [
      [[50, 0], [59, 0], [60, 12], [57, 14], [51, 13.5], [47, 11]],
      [[41, 17.5], [51, 17], [55, 27], [47, 27.5], [42, 24]],
      [[48, 31], [58, 31], [66, 38], [68, 47], [56, 47.5], [55, 40]],
      [[56, 51], [67, 51], [63, 57], [64, 63], [50, 63], [50, 57]],
    ],
    trees: [[20, 6], [88, 8], [98, 52]],
    spawns: [[24, 32], [90, 32], [20, 12], [94, 52]],
  },
  {
    id: 'dev-tide', name: 'Tide', blurb: '', w: 112, h: 63, base: 'sea', loose: 500, start: 550,
    land: [blob(56, 31, 17, 11, 26, 0.08), blob(20, 14, 13, 8, 22, 0.08, 1), blob(90, 14, 14, 9, 22, 0.08, 2), blob(17, 47, 14, 11, 22, 0.08, 3), blob(94, 47, 14, 11, 22, 0.08, 4)],
    paths: [{ pts: [[26, 18], [36, 22], [46, 26]], r: 2.6 }, { pts: [[80, 18], [66, 26]], r: 2.6 }, { pts: [[24, 42], [44, 34]], r: 2.6 }, { pts: [[86, 42], [68, 35]], r: 2.6 }, { pts: [[18, 18], [17, 40]], r: 2.4 }],
    tide: { every: 50, move: 4, hold: 10 },
    trees: [[52, 26], [94, 10]],
    spawns: [[18, 47], [94, 47], [90, 14], [20, 14]],
  },
  {
    id: 'dev-town', name: 'Town', blurb: '', w: 112, h: 63, base: 'grass', loose: 600, start: 600,
    houses: [0, 1, 2, 3].flatMap((r) => [0, 1, 2, 3, 4, 5].map((c) => ({ x: 12 + c * 17.5 + (r % 2) * 3, y: 9 + r * 14.5, w: 8 + (c % 3), h: 5.5 + (r % 2) }))).filter((h) => h.x < 108),
    trees: [[4, 30], [109, 40]],
    spawns: [[20, 30], [92, 30], [20, 58], [92, 4]],
  },
  {
    id: 'dev-wood', name: 'Wood', blurb: '', w: 112, h: 63, base: 'grass', loose: 600, start: 700,
    woods: [blob(56, 31, 29, 13, 28, 0.09, 1), blob(10, 8, 5, 4, 12), blob(103, 55, 4, 4, 12)],
    trees: [[96, 12]],
    spawns: [[14, 32], [98, 32], [56, 6], [56, 58]],
  },
  {
    id: 'dev-ring', name: 'Lane', blurb: '', w: 48, h: 27, base: 'grass', loose: 0, start: 90,
    walls: [[[0, 11], [14, 10], [24, 9], [48, 9]], [[0, 20.5], [16, 18.5], [22, 17], [48, 17]]],
    houses: [{ x: 6, y: 4, w: 6, h: 4 }], trees: [[19, 4.5], [29, 4], [35, 5.5], [42, 5]],
    spawns: [[8, 15], [44, 13], [40, 22], [10, 24]],
  },
];
