import type { MapDef, Pt } from '../sim/mapdef.ts';
import { arc, blob, halfTurn } from './shape.ts';

/** The field in the big concept picture: walls left and right, a cottage in the middle, a lane along the back. */
const homeHill: MapDef = {
  id: 'home-hill',
  name: 'Home Hill',
  blurb: 'Stone walls, two gates and a lot of loose sheep.',
  w: 120, h: 68, base: 'grass', loose: 2300, start: 60,
  walls: [
    // The back wall, with a gate behind the cottage and a way round at either end.
    [[12, 11.5], [37, 12], [56, 11]],
    [[63, 11], [85, 10], [108, 9.5]],
    // The crooked wall on the left.
    [[37, 12], [36.5, 20], [31, 30], [51, 33.5]],
    // The low corner, front and centre.
    [[72, 45.5], [51, 49.5], [54, 68]],
    // The yard on the right and its gate.
    [[85, 10], [86, 31], [99, 35.5]],
    [[106, 35.5], [120, 34]],
  ],
  houses: [{ x: 67, y: 22, w: 9, h: 6.5 }, { x: 97, y: 16, w: 8, h: 6 }],
  trees: [
    [7, 5.5], [21, 4], [33, 5], [49, 4.5], [73, 3.5], [92, 4], [114, 5],
    [6, 21], [23, 17], [47, 19], [44, 23], [115, 17], [68, 60], [110, 61],
  ],
  spawns: [[15, 34], [98, 54], [106, 24], [36, 60]],
};

/** A river down the middle in four pools. The land is the same for both banks after half a turn. */
const pool1: Pt[] = [[54, 0], [66, 0], [66.5, 9], [62, 14.5], [50, 15], [54, 9.5]];
const pool2: Pt[] = [[49, 21.5], [61, 21], [65, 30.5], [53, 31]];
const threeFords: MapDef = {
  id: 'three-fords',
  name: 'Three Fords',
  blurb: 'Hold a crossing and you hold back a bigger flock. There are always two more.',
  w: 120, h: 68, base: 'grass', loose: 2500, start: 60,
  water: [pool1, pool2, halfTurn(120, 68, pool2), halfTurn(120, 68, pool1)],
  trees: [
    [10, 7], [31, 5], [42, 10], [83, 6], [97, 11], [112, 5], [5, 47], [27, 25],
    [110, 61], [89, 63], [78, 58], [37, 62], [23, 57], [8, 63], [115, 21], [93, 43],
  ],
  spawns: [[16, 40], [104, 28], [88, 54], [32, 14]],
};

const lowTide: MapDef = {
  id: 'low-tide',
  name: 'Low Tide',
  blurb: 'The sand paths flood every 60 seconds. A flock caught halfway is cut in two.',
  w: 124, h: 70, base: 'sea', loose: 1500, start: 60,
  land: [
    blob(62, 35, 17.5, 13, [1, 1.05, 1, 0.96, 1.02]),
    blob(21, 53, 19.5, 15, [1, 0.97, 1.04, 1, 1.02]),
    blob(103, 17, 19.5, 15, [1, 1.02, 0.97, 1.03, 1]),
    blob(21, 16.5, 19, 14, [1.02, 1, 1.04, 0.97]),
    blob(103, 53.5, 19, 14, [1, 1.03, 0.98, 1.02]),
  ],
  paths: [
    { pts: [[33, 22], [41, 27], [50, 30]], r: 3.3 },
    { pts: [[33, 47], [41, 44.5], [50, 40]], r: 3.3 },
    { pts: [[91, 48], [83, 43], [74, 40]], r: 3.3 },
    { pts: [[91, 23], [83, 25.5], [74, 30]], r: 3.3 },
    { pts: [[17, 26], [14, 35], [17, 43]], r: 3.3 },
    { pts: [[107, 44], [110, 35], [107, 27]], r: 3.3 },
  ],
  tide: { every: 60, move: 4, hold: 8 },
  spawns: [[20, 53], [104, 17], [20, 16], [104, 54]],
};

/** Four rows of cottages about a market place. */
const row = (y: number, xs: number[]) => xs.map((x) => ({ x, y, w: 10.5, h: 7 }));
const marketDay: MapDef = {
  id: 'market-day',
  name: 'Market Day',
  blurb: 'Streets split your flock into streams, and every corner is a chance to come up behind.',
  w: 120, h: 68, base: 'grass', loose: 2000, start: 60,
  houses: [
    ...row(11.5, [15, 33, 51, 69, 87, 105]),
    ...row(24.5, [24, 42, 78, 96]),
    ...row(43.5, [24, 42, 78, 96]),
    ...row(56.5, [15, 33, 51, 69, 87, 105]),
  ],
  trees: [[60, 34], [26, 3.5], [78, 3], [112, 4], [42, 65], [94, 64.5], [8, 64]],
  spawns: [[10, 34], [110, 34], [60, 18.5], [60, 49.5]],
};

const roundWood: MapDef = {
  id: 'round-wood',
  name: 'Round Wood',
  blurb: 'One big wood, two ways round. Pick a side and commit, or leave your back open.',
  w: 124, h: 70, base: 'grass', loose: 2700, start: 60,
  woods: [blob(62, 35, 37, 14.5, [1, 1.04, 0.92, 1.05, 0.98, 0.74, 0.97, 1.03])],
  trees: [[8, 5], [18, 8], [40, 6], [73, 5], [85, 9], [103, 4], [115, 9], [6, 62], [29, 64], [96, 63], [117, 60]],
  spawns: [[20, 15], [104, 55], [104, 15], [20, 55]],
};

/** A stell is a round stone fold. Walls outside it lead you in, or past. */
const spoke: Pt[] = [[0, 21], [16, 20], [26, 25]];
const oldStell: MapDef = {
  id: 'old-stell',
  name: 'The Old Stell',
  blurb: 'The best grass is inside the ring. So are four ways to be surprised.',
  w: 120, h: 68, base: 'grass', loose: 2500, start: 60,
  walls: [
    arc(60, 34, 19, 0.95, 3.05), arc(60, 34, 19, 4.95, 7.05), arc(60, 34, 19, 8.95, 11.05), arc(60, 34, 19, 12.95, 15.05),
    spoke, halfTurn(120, 68, spoke),
    [[87, 0], [86, 9], [92, 17]], halfTurn(120, 68, [[87, 0], [86, 9], [92, 17]]),
  ],
  trees: [[60, 34], [8, 7], [30, 6], [112, 8], [8, 60], [90, 62], [112, 61], [102, 24], [18, 44]],
  spawns: [[20, 11], [100, 57], [106, 13], [14, 55]],
};

export const BATTLE_MAPS: MapDef[] = [homeHill, threeFords, lowTide, marketDay, roundWood, oldStell];
