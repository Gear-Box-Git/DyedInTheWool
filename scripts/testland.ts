import { MAPS } from '../src/maps.ts';
import type { MapDef } from '../src/sim/mapdef.ts';

const blob = (x: number, y: number, rx: number, ry: number, k = 14): [number, number][] =>
  Array.from({ length: k }, (_, i) => [x + rx * Math.cos((i / k) * 6.2832), y + ry * Math.sin((i / k) * 6.2832)]);
const base = { blurb: '', w: 112, h: 63, loose: 1800, start: 60 };
/** The real maps under their own ids, and some plain stand-ins with the shapes the concept asks for. */
export const LAND: Record<string, MapDef> = {
  ...Object.fromEntries(MAPS.map((m) => [m.id, m])),
  hill: MAPS[0],
  open: { ...base, id: 'open', name: 'Open', base: 'grass', spawns: [[18, 32], [94, 32], [56, 9], [56, 54]] },
  ford: {
    ...base, id: 'ford', name: 'Fords', base: 'grass',
    water: [[[53, 0], [59, 0], [59, 9], [53, 9]], [[53, 17], [59, 17], [60, 28], [54, 28]], [[54, 36], [60, 36], [59, 46], [53, 46]], [[53, 54], [59, 54], [59, 63], [53, 63]]],
    spawns: [[18, 32], [94, 32], [18, 10], [94, 53]],
  },
  tide: {
    ...base, id: 'tide', name: 'Tide', base: 'sea', loose: 1300,
    land: [blob(27, 20, 20, 14), blob(85, 20, 20, 14), blob(27, 47, 20, 12), blob(85, 47, 20, 12)],
    paths: [{ pts: [[38, 20], [74, 20]], r: 4 }, { pts: [[38, 47], [74, 47]], r: 4 }, { pts: [[27, 28], [27, 40]], r: 5 }, { pts: [[85, 28], [85, 40]], r: 5 }],
    tide: { every: 60, move: 3, hold: 9 }, spawns: [[24, 20], [88, 47], [88, 20], [24, 47]],
  },
  town: {
    ...base, id: 'town', name: 'Town', base: 'grass', loose: 1500,
    houses: [28, 47, 65, 84].flatMap((x) => [14, 31.5, 49].map((y) => ({ x, y, w: 10, h: 8 }))),
    spawns: [[10, 32], [102, 32], [56, 6], [56, 57]],
  },
  wood: { ...base, id: 'wood', name: 'Wood', base: 'grass', loose: 1500, woods: [blob(56, 32, 22, 15, 20)], spawns: [[14, 32], [98, 32], [56, 7], [56, 56]] },
};
