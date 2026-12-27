import type { MapDef } from './sim/mapdef.ts';

/** Every battle map, in menu order. */
export const MAPS: MapDef[] = [
  {
    id: 'home-hill',
    name: 'Home Hill',
    blurb: 'Stone walls, two gates and a lot of loose sheep.',
    w: 112, h: 63, base: 'grass', loose: 1800, start: 60,
    walls: [
      [[40, 0], [39, 9], [35, 19], [47, 22]],
      [[44, 42], [62, 39]],
      [[44, 42], [45, 63]],
      [[80, 0], [81, 22], [92, 26]],
      [[99, 26], [112, 25]],
    ],
    houses: [{ x: 60, y: 12, w: 8, h: 6 }],
    trees: [[14, 12], [20, 10], [66, 52], [98, 54], [52, 8]],
    spawns: [[15, 34], [96, 40], [98, 10], [24, 56]],
  },
];
