import { arc, blob, halfTurn } from '../maps/shape.ts';
import type { Pt } from '../sim/mapdef.ts';
import { four, level, type DroveLevel } from './level.ts';

/** A dyke with a plank or two over it: a strip of water from the top hedge to the bottom one, `gaps` left dry. */
const dyke = (x: number, h: number, ...gaps: [number, number][]): Pt[][] => {
  const out: Pt[][] = [];
  let y = 0;
  for (const [a, b] of [...gaps, [h, h]]) {
    if (a > y) out.push([[x - 2.2, y], [x + 1.8, y], [x + 2.4, (y + a) / 2], [x + 2, a], [x - 2, a], [x - 1.8, (y + a) / 2]]);
    y = b;
  }
  return out;
};
const cottage = (x: number, y: number, w = 11) => ({ x, y, w, h: 7 });
const pond = (x: number, y: number, r: number) => blob(x, y, r * 1.15, r, [1, 1.08, 0.95, 1.05, 0.92]);

/** The road back from the sea to the hills, in order. It takes for granted that you know how to surround somebody. */
export const THE_ROAD_HOME: DroveLevel[] = [
  level({
    id: 'about-turn', name: 'About Turn', place: 'The Strand',
    teach: 'Strays like a dead end, so look into every bay on your way along the beach.',
    hints: [[1, 'That was the sea. Home is the other way.'], [14, 'The bays go right down to the water. So do the sheep.']],
    secs: 100, you: 40, loose: 480,
    land: {
      w: 108, h: 60, spawns: four([10, 13]),
      water: [[[0, 60], [0, 52], [14, 50.5], [30, 53], [47, 50], [63, 52.5], [80, 50], [94, 52], [108, 49.5], [108, 60]]],
      walls: [[[22, 20], [23, 34], [21, 52]], [[42, 24], [41, 38], [43, 51]], [[62, 20], [63, 36], [61, 52]], [[82, 24], [81, 38], [83, 51]]],
      trees: [[30, 6], [54, 8], [74, 5], [101, 36]],
    },
    goal: { kind: 'fold', n: 330, fold: { kind: 'circle', x: 96, y: 13, r: 11 } }, stars: ['time', 60, 42],
  }),
  level({
    id: 'cockle-sands', name: 'Cockle Sands', place: 'The Strand',
    teach: 'The sands are wide and full of strays, and every so often they are the sea.',
    hints: [[1, 'The best of them are out on the sand. Be quick.'], [19, 'Water soon. It is not personal.']],
    secs: 120, you: 90, loose: 640, rivals: [{ flock: 60, bot: 0 }],
    land: {
      base: 'sea', w: 116, h: 62, spawns: four([16, 31], [100, 31]),
      land: [blob(17, 31, 16, 25, [1, 1.03, 0.97, 1.02]), blob(99, 31, 16, 25, [1, 0.97, 1.04]), blob(58, 31, 10, 8, [1, 1.05, 0.95])],
      paths: [{ pts: [[28, 15], [44, 12], [58, 14], [73, 11], [88, 15]], r: 6 }, { pts: [[28, 47], [43, 50], [58, 47], [72, 51], [88, 47]], r: 6 }, { pts: [[58, 14], [57, 31], [58, 47]], r: 6 }],
      tide: { every: 36, move: 4, hold: 6 },
      trees: [[8, 24], [108, 38]],
    },
    goal: { kind: 'hold', n: 560 }, stars: ['time', 70, 48],
  }),
  level({
    id: 'stepping-stones', name: 'Stepping Stones', place: 'The Strand',
    teach: 'The sand is dry for about as long as it takes to read this, so once you set off, keep going.',
    hints: [[1, 'Off you go. Do not stop to admire the islands.'], [16, 'Anyone caught out swims to the nearest island and waits there.']],
    secs: 130, you: 230,
    land: {
      base: 'sea', w: 120, h: 62, spawns: four([14, 47]),
      land: [blob(15, 46, 13, 12.5, [1, 1.04, 0.97]), blob(38, 18, 11.5, 11, [1, 0.96, 1.04]), blob(62, 44, 11.5, 11, [1.03, 0.98]), blob(83, 17, 11.5, 11, [1, 1.05, 0.96]), blob(105, 43, 13.5, 14, [1, 0.98, 1.03])],
      paths: [{ pts: [[21, 38], [26, 32], [32, 26]], r: 2.8 }, { pts: [[44, 25], [51, 31], [56, 37]], r: 2.8 }, { pts: [[68, 37], [72, 30], [77, 24]], r: 2.8 }, { pts: [[89, 24], [95, 28], [100, 34]], r: 2.8 }],
      tide: { every: 26, move: 3, hold: 9 },
      trees: [[8, 52], [38, 11], [112, 50]],
    },
    goal: { kind: 'fold', n: 224, fold: { kind: 'circle', x: 105, y: 43, r: 10.5 } }, stars: ['time', 60, 40],
  }),
  level({
    id: 'island-living', name: 'Island Living', place: 'The Strand',
    teach: 'With the tide in nobody can reach you, and with the tide out you only have two doors to mind.',
    hints: [[1, 'Stay on the island. They will come to you, a few at a time.'], [30, 'The water has shut the doors. See to whoever is still inside.']],
    secs: 110, you: 420, rivals: [{ flock: 320, bot: 1 }, { flock: 320, bot: 0 }],
    land: {
      base: 'sea', w: 120, h: 64, spawns: four([60, 32], [14, 32], [106, 32]),
      land: [blob(60, 32, 17, 15, [1, 1.04, 0.97, 1.02]), blob(15, 32, 15, 27, [1, 1.02, 0.98]), blob(105, 32, 15, 27, [1, 0.98, 1.03])],
      paths: [{ pts: [[27, 21], [34, 20], [40, 24], [48, 26]], r: 2.8 }, { pts: [[93, 43], [86, 44], [80, 40], [72, 38]], r: 2.8 }],
      tide: { every: 30, move: 4, hold: 9 },
      trees: [[60, 22], [8, 16], [112, 48]],
    },
    goal: { kind: 'turn', n: 130 }, stars: ['time', 55, 22],
  }),
  level({
    id: 'three-ditches', name: 'Three Ditches', place: 'Fenny Levels',
    teach: 'Every plank over a ditch is a gate, and there is always another ditch to fall back behind.',
    hints: [[1, 'Do not cross. Stand at your end of the plank.'], [25, 'Losing? Go back one ditch and start again.']],
    secs: 120, you: 500, rivals: [{ flock: 680, bot: 1 }],
    land: {
      w: 116, h: 60, spawns: four([48, 30], [100, 30]),
      water: [...dyke(30, 60, [13, 20]), ...dyke(58, 60, [38, 45]), ...dyke(84, 60, [14, 21])],
      trees: [[8, 8], [18, 50], [44, 8], [70, 53], [72, 7], [108, 8], [104, 54]],
    },
    goal: { kind: 'turn', n: 200 }, stars: ['time', 75, 50],
  }),
  level({
    id: 'duck-ponds', name: 'The Duck Ponds', place: 'Fenny Levels',
    teach: 'A flock among ponds is all edges, so catch theirs while it is strung out and keep yours together.',
    hints: [[1, 'Pick up strays, but not a fight. Not yet.'], [40, 'Theirs has gone thin. Go through the middle of it.']],
    secs: 130, you: 150, loose: 620, rivals: [{ flock: 150, bot: 1 }, { flock: 150, bot: 1 }],
    land: {
      w: 116, h: 65, spawns: four([10, 32], [104, 12], [104, 53]),
      water: [pond(26, 15, 6), pond(26, 49, 6), pond(43, 32, 7), pond(59, 12, 6.5), pond(60, 53, 6.5), pond(76, 32, 7), pond(90, 16, 5), pond(91, 48, 5)],
      trees: [[8, 7], [43, 12], [44, 54], [74, 7], [108, 32], [9, 58]],
    },
    goal: { kind: 'most' }, stars: ['size', 600, 850],
  }),
  level({
    id: 'the-oxbow', name: 'The Oxbow', place: 'Fenny Levels',
    teach: 'A field with the river all round it is a bottle, and you are the cork.',
    hints: [[1, 'One way in, one way out. Fill it.'], [18, 'Now all the way in. Every last one.']],
    secs: 100, you: 520, rivals: [{ flock: 360, bot: 0 }],
    land: {
      w: 108, h: 60, spawns: four([20, 30], [80, 30]),
      water: [[[47, 19], [58, 8], [76, 5], [95, 7], [103, 17], [104, 42], [95, 53], [76, 55], [58, 52], [47, 41], [52, 37], [62, 46], [77, 49], [91, 47], [98, 39], [97, 20], [91, 13], [77, 11], [62, 14], [52, 23]]],
      trees: [[9, 8], [31, 6], [8, 52], [34, 53], [70, 22], [88, 39]],
    },
    goal: { kind: 'wipe' }, stars: ['time', 60, 38],
  }),
  level({
    id: 'two-bridges', name: 'Two Bridges', place: 'Fenny Levels',
    teach: 'They can only mind one bridge at a time, so cross by the one they are not looking at.',
    hints: [[1, 'Show yourself at the near bridge, then use the far one.'], [30, 'A flock halfway over a bridge is facing the wrong way.']],
    secs: 120, you: 480, rivals: [{ flock: 520, bot: 1 }],
    land: {
      w: 116, h: 64, spawns: four([22, 20], [92, 44]),
      water: [[[54, 0], [63, 0], [62, 9], [55, 9]], [[54, 15.5], [61, 15.5], [66, 25], [65, 38], [61, 48.5], [54, 48.5], [58, 38], [58, 26]], [[54, 55], [61, 55], [63, 64], [55, 64]]],
      woods: [blob(38, 33, 8, 7, [1, 1.06, 0.94])], houses: [{ x: 84, y: 14, w: 10, h: 7 }],
      trees: [[8, 8], [12, 55], [40, 57], [76, 58], [106, 9], [108, 56]],
    },
    goal: { kind: 'turn', n: 260 }, stars: ['time', 70, 42],
  }),
  level({
    id: 'the-snail', name: 'The Snail', place: 'Snail Down',
    teach: 'Whoever built this fold did not want to be visited, so ring the bell and keep turning.',
    hints: [[1, 'In at the left, round, and in again.'], [9, '{bell}. It is a long way round.']],
    secs: 60, you: 220, loose: 260, params: { bellCooldown: 8 },
    land: {
      w: 112, h: 64, spawns: four([12, 54]),
      walls: [arc(62, 32, 28.5, 8.8, 23.2), arc(62, 32, 20.5, 1.1, 14.9), arc(62, 32, 12.5, 9.4, 22.6), [[62, 3.5], [62, 11.5]], [[62, 44.5], [62, 52.5]]],
      trees: [[9, 9], [24, 5], [102, 7], [104, 57], [18, 32]],
    },
    goal: { kind: 'fold', n: 230, fold: { kind: 'circle', x: 62, y: 32, r: 10.5 } }, stars: ['time', 40, 26],
  }),
  level({
    id: 'four-yards', name: 'Four Yards', place: 'Snail Down',
    teach: 'Clear one yard at a time and leave by the gate you came in, before somebody else finds it.',
    hints: [[1, 'Everyone wants the same four yards.'], [30, 'If they are in a yard, you could always be in the gate.']],
    secs: 130, you: 80, loose: 800, rivals: [{ flock: 80, bot: 1 }, { flock: 80, bot: 0 }],
    land: {
      w: 116, h: 66, spawns: four([58, 33], [8, 33], [108, 33]),
      walls: [
        [[16, 8], [46, 7], [47, 15]], [[47, 22], [46, 27], [32, 26]], [[25, 26], [15, 27], [16, 8]],
        ...[[[16, 8], [46, 7], [47, 15]], [[47, 22], [46, 27], [32, 26]], [[25, 26], [15, 27], [16, 8]]].map((p) => halfTurn(116, 66, p as Pt[])),
        [[70, 15], [70, 7], [101, 8]], [[101, 8], [100, 27], [91, 26]], [[84, 26], [70, 27], [70, 22]],
        ...[[[70, 15], [70, 7], [101, 8]], [[101, 8], [100, 27], [91, 26]], [[84, 26], [70, 27], [70, 22]]].map((p) => halfTurn(116, 66, p as Pt[])),
      ],
      houses: [{ x: 27, y: 13, w: 8, h: 6 }, { x: 89, y: 53, w: 8, h: 6 }],
      trees: [[58, 5], [58, 61], [6, 6], [110, 60], [85, 15], [32, 52]],
    },
    goal: { kind: 'hold', n: 560 }, stars: ['time', 80, 55],
  }),
  level({
    id: 'the-maze', name: 'Somebody\'s Maze', place: 'Snail Down',
    teach: 'In a maze a big flock is only a long one, and its tail is never far from a corner.',
    hints: [[1, 'It belongs to the big house. They are away.'], [20, 'Lead them round a corner and meet their back end.']],
    secs: 130, you: 420, rivals: [{ flock: 480, bot: 1 }],
    land: {
      w: 116, h: 64, spawns: four([10, 10], [106, 54]),
      walls: [
        [[20, 0], [20, 17], [38, 17]], [[0, 32], [20, 32], [20, 48]], [[38, 32], [38, 48]],
        [[38, 64], [38, 57]], [[48, 0], [48, 8]], [[48, 17], [58, 17], [58, 32], [48, 32]],
        [[96, 64], [96, 47], [78, 47]], [[116, 32], [96, 32], [96, 16]], [[78, 32], [78, 16]],
        [[78, 0], [78, 7]], [[68, 64], [68, 56]], [[68, 47], [58, 47], [58, 32], [68, 32]],
      ],
      trees: [[30, 7], [86, 57], [10, 56], [106, 8]],
    },
    goal: { kind: 'turn', n: 240 }, stars: ['time', 80, 45],
  }),
  level({
    id: 'high-street', name: 'The High Street', place: 'Long Lonnen',
    teach: 'Leave the street by one alley, come back by the next, and you are behind them.',
    hints: [[1, 'They have the street. You can have the back gardens.'], [16, 'Now down an alley and into their backs.']],
    secs: 100, you: 460, rivals: [{ flock: 440, bot: 'idle' }],
    land: {
      w: 120, h: 62, spawns: four([14, 31], [70, 31]),
      houses: [...[33, 50, 67, 84, 101].flatMap((x) => [cottage(x, 18.5), cottage(x, 43.5)])],
      walls: [[[27, 5], [60, 4]], [[67, 4], [106, 5]], [[27, 57], [74, 58]], [[81, 58], [106, 57]]],
      trees: [[8, 8], [9, 54], [112, 12], [113, 50], [58, 26], [92, 36]],
    },
    goal: { kind: 'turn', n: 230 }, stars: ['time', 45, 32],
  }),
  level({
    id: 'crossroads', name: 'Four Lanes End', place: 'Long Lonnen',
    teach: 'Everybody has to come through the middle, so be the one who arrives second.',
    hints: [[1, 'One field each. Clear yours first.'], [35, 'Listen for an argument at the crossroads. Then join in.']],
    secs: 150, you: 120, loose: 900, rivals: [{ flock: 120, bot: 1 }, { flock: 120, bot: 1 }, { flock: 120, bot: 0 }],
    land: {
      w: 120, h: 68, spawns: four([11, 34], [109, 34], [60, 9], [60, 59]),
      walls: [[[8, 0], [26, 13], [49, 27]], [[112, 0], [94, 13], [71, 27]], [[8, 68], [26, 55], [49, 41]], [[112, 68], [94, 55], [71, 41]]],
      trees: [[60, 34], [26, 34], [94, 34], [36, 7], [84, 61], [84, 7], [36, 61]],
    },
    goal: { kind: 'most' }, stars: ['size', 700, 950],
  }),
  level({
    id: 'hagg-wood', name: 'Hagg Wood', place: 'Long Lonnen',
    teach: 'A wood is all corners, and you can come out of it anywhere you like.',
    hints: [[1, 'Strays collect in the clearing. So do rivals.'], [40, 'Take a different ride back. They will be waiting on this one.']],
    secs: 150, you: 120, loose: 850, rivals: [{ flock: 120, bot: 1 }, { flock: 120, bot: 1 }],
    land: {
      w: 120, h: 68, spawns: four([10, 58], [110, 58], [60, 7]),
      woods: [blob(31, 19, 17, 8.5, [1, 1.06, 0.93, 1.04]), blob(89, 19, 17, 8.5, [1.04, 0.95, 1.05]), blob(24, 42, 10, 8, [1, 0.94, 1.06]), blob(96, 42, 10, 8, [1.05, 0.95]), blob(60, 55, 20, 6.5, [1, 1.05, 0.94, 1.03])],
      trees: [[60, 33], [48, 36], [73, 31], [7, 8], [113, 7], [30, 62], [92, 63]],
    },
    goal: { kind: 'hold', n: 700 }, stars: ['time', 110, 75],
  }),
  level({
    id: 'both-ends', name: 'Piggy in the Middle', place: 'Cold Rigg',
    teach: 'With one flock on each side of you, finish the first before the second turns up.',
    hints: [[1, 'Pick one. Go now.'], [22, 'The other one is on its way.']],
    secs: 120, you: 480, rivals: [{ flock: 320, bot: 1 }, { flock: 320, bot: 1 }],
    land: {
      w: 124, h: 60, spawns: four([62, 30], [14, 30], [110, 30]),
      water: [[[34, 0], [90, 0], [84, 9], [73, 15], [52, 14], [41, 10]], [[34, 60], [41, 51], [52, 45], [72, 46], [84, 50], [90, 60]]],
      trees: [[8, 8], [24, 6], [9, 53], [26, 54], [100, 7], [116, 9], [98, 54], [115, 52]],
    },
    goal: { kind: 'turn', n: 330 }, stars: ['time', 60, 30],
  }),
  level({
    id: 'toll-gates', name: 'Toll Gates', place: 'Cold Rigg',
    teach: 'There is somebody in every gate, and you will need their sheep as well as your own.',
    hints: [[1, 'Do not just push past. Bring them along.'], [30, 'Short? Whoever is left behind you still counts.']],
    secs: 130, you: 340, rivals: [{ flock: 110, bot: 'idle' }, { flock: 130, bot: 'idle' }, { flock: 150, bot: 'idle' }],
    land: {
      w: 120, h: 66, spawns: four([12, 54], [36, 45], [63, 22], [88, 44]),
      walls: [[[34, 0], [36, 22], [35, 40]], [[35, 50], [36, 66]], [[63, 0], [62, 17]], [[62, 27], [64, 46], [62, 66]], [[88, 0], [89, 22], [87, 39]], [[87, 49], [88, 66]]],
      houses: [{ x: 25, y: 40, w: 7, h: 6 }, { x: 72, y: 13, w: 7, h: 6 }],
      trees: [[8, 9], [22, 16], [48, 58], [49, 8], [76, 57], [111, 58]],
    },
    goal: { kind: 'fold', n: 400, fold: { kind: 'circle', x: 105, y: 16, r: 14 } }, stars: ['time', 70, 45],
  }),
  level({
    id: 'three-to-one', name: 'Three to One', place: 'Cold Rigg',
    teach: 'Three small flocks are only a big one if you let them meet, so take them one at a time.',
    hints: [[1, 'Pick the nearest and go and see it.'], [35, 'Too many at once? The fold in the middle has only two gates.']],
    secs: 100, you: 420, rivals: [{ flock: 280, bot: 1 }, { flock: 280, bot: 1 }, { flock: 280, bot: 1 }],
    land: {
      w: 120, h: 68, spawns: four([60, 34], [14, 14], [106, 14], [60, 8]),
      walls: [arc(60, 34, 17, 0.7, 7.3), arc(60, 34, 17, 8.7, 15.3), [[0, 40], [16, 41], [26, 47]], [[120, 40], [104, 41], [94, 47]]],
      trees: [[36, 7], [84, 7], [8, 60], [112, 60], [36, 61]],
    },
    goal: { kind: 'turn', n: 280 }, stars: ['time', 60, 35],
  }),
  level({
    id: 'last-of-the-light', name: 'Last of the Light', place: 'Cold Rigg',
    teach: 'The sun is already going, every shove counts double, and yours is the smallest flock on the hill.',
    hints: [[1, 'Strays first, and quickly.'], [30, 'Small is quick. Bite a corner off somebody.']],
    secs: 90, you: 170, loose: 640, rivals: [{ flock: 190, bot: 0 }, { flock: 190, bot: 0 }], params: { sundownSeconds: 90 },
    land: {
      w: 116, h: 65, spawns: four([14, 32], [94, 13], [94, 53]),
      walls: [[[30, 0], [33, 12], [28, 21]], [[30, 65], [33, 53], [28, 44]], [[60, 22], [57, 32], [61, 43]], [[116, 33], [98, 32], [84, 34]]],
      houses: [{ x: 46, y: 9, w: 9, h: 6.5 }],
      trees: [[8, 8], [9, 57], [47, 56], [70, 7], [73, 58], [44, 32]],
    },
    goal: { kind: 'most' }, stars: ['size', 550, 800],
  }),
  level({
    id: 'the-top-gate', name: 'The Top Gate', place: 'High Fell',
    teach: 'Two gates into the yard, one flock inside it, and no reason to use only one gate.',
    hints: [[1, 'Somebody has moved in while you were away.'], [25, 'Walk in at one gate and out at the other. Then back.']],
    secs: 120, you: 620, rivals: [{ flock: 400, bot: 0 }],
    land: {
      w: 116, h: 65, spawns: four([14, 50], [76, 30]),
      walls: [[[52, 29], [51, 10], [74, 8], [99, 10], [101, 28]], [[101, 37], [100, 52], [76, 55], [53, 53], [52, 38]], [[0, 30], [18, 28], [30, 20]]],
      houses: [{ x: 76, y: 15, w: 10, h: 7 }],
      trees: [[9, 9], [30, 7], [36, 57], [110, 8], [109, 58], [64, 46], [90, 45]],
    },
    goal: { kind: 'wipe' }, stars: ['time', 70, 45],
  }),
  level({
    id: 'home', name: 'Home', place: 'High Fell',
    teach: 'The gate is open and the lamp is lit, so bring in as many as the yard will hold.',
    hints: [[1, 'Everybody wants to be home by dark.'], [60, 'Enough? Then up to the house with them.'], [140, 'Supper in a minute. Do not be late.']],
    secs: 180, you: 120, loose: 1450, rivals: [{ flock: 100, bot: 2 }, { flock: 100, bot: 2 }, { flock: 100, bot: 2 }], params: { sundownSeconds: 50 },
    land: {
      w: 124, h: 70, spawns: four([13, 58], [64, 60], [16, 14], [110, 60]),
      water: [[[0, 31], [13, 33], [25, 31.5], [25, 36.5], [12, 38.5], [0, 37]], [[34, 32], [47, 35], [58, 33.5], [58, 38.5], [47, 40.5], [34, 37]]],
      walls: [[[72, 0], [70, 14], [71, 22]], [[71, 32], [73, 41], [86, 43]], [[96, 43], [112, 42], [124, 44]], [[42, 8], [52, 14], [54, 24]]],
      houses: [{ x: 98, y: 6.5, w: 13, h: 7.5 }, { x: 116, y: 13, w: 7, h: 6 }],
      trees: [[8, 6], [30, 6], [60, 6], [30, 52], [46, 63], [82, 55], [98, 64], [118, 36], [6, 47]],
    },
    goal: { kind: 'fold', n: 700, fold: { kind: 'circle', x: 95, y: 26, r: 15 } }, stars: ['time', 140, 95],
  }),
];
