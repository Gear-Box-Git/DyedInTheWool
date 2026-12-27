import { FLOCKS, type BotLevel, type Driver, type MatchConfig, type Mood, type Seat } from '../contracts.ts';
import { blob } from '../maps/shape.ts';
import type { Fold, MapDef, Pt } from '../sim/mapdef.ts';
import type { Params } from '../sim/params.ts';
import type { Sim } from '../sim/sim.ts';

export type DroveGoal =
  /** Have n sheep of your colour at one moment. */
  | { kind: 'hold'; n: number }
  /** Win n sheep off rivals, counted as how far above your starting flock you are. Only for levels with no loose sheep. */
  | { kind: 'turn'; n: number }
  /** Leave one rival (or all of them) without a sheep. `rival` is a seat number. */
  | { kind: 'wipe'; rival?: number }
  /** Have n of your sheep inside the marked ground at one moment. */
  | { kind: 'fold'; n: number; fold: Fold }
  /** Still have n sheep when time runs out. */
  | { kind: 'outlast'; n: number }
  /** Have more than anyone else when time runs out. */
  | { kind: 'most' };

/** Reach `two` for two stars and `three` for three. Time: seconds taken, fewer is better. Size: sheep you hold, more is better. */
export interface DroveStars { by: 'time' | 'size'; two: number; three: number }

export interface DroveLevel {
  id: string;
  name: string;
  place: string;
  /** One sentence shown before you start. */
  teach: string;
  /** Said during the level, at so many seconds. {walk} and {bell} become the words for whatever is steering (words.ts). */
  hints?: { at: number; text: string }[];
  /** Seat 0 is the player. */
  config: (seed: number, colour?: number) => MatchConfig;
  goal: DroveGoal;
  stars: DroveStars;
}
export interface DroveVerdict { state: 'playing' | 'won' | 'lost'; progress: number; text: string }

interface Plan {
  id: string;
  name: string;
  place: string;
  teach: string;
  hints?: [number, string][];
  /** Seconds before it is over. */
  secs: number;
  land: Omit<MapDef, 'id' | 'name' | 'blurb' | 'loose' | 'start' | 'base'> & { base?: MapDef['base'] };
  you: number;
  loose?: number;
  rivals?: { flock: number; bot: BotLevel | 'idle' }[];
  params?: Partial<Params>;
  goal: DroveGoal;
  stars: [DroveStars['by'], number, number];
}

function level(p: Plan): DroveLevel {
  const rivals = p.rivals ?? [], fold = p.goal.kind === 'fold' ? p.goal.fold : undefined;
  const map: MapDef = { base: 'grass', ...p.land, id: `drove-${p.id}`, name: p.name, blurb: p.teach, loose: p.loose ?? 0, start: p.you };
  if (fold) map.fold = fold;
  return {
    id: p.id, name: p.name, place: p.place, teach: p.teach, goal: p.goal,
    stars: { by: p.stars[0], two: p.stars[1], three: p.stars[2] },
    ...(p.hints ? { hints: p.hints.map(([at, text]) => ({ at, text })) } : {}),
    config: (seed, colour = 0) => {
      const others = [0, 1, 2, 3].filter((c) => c !== colour);
      const seat = (c: number, spawn: number, driver: Driver): Seat => ({ colour: c, spawn, driver, name: FLOCKS[c].name });
      return {
        map, seed, loose: p.loose ?? 0, start: [p.you, ...rivals.map((r) => r.flock)],
        seats: [
          seat(colour, 0, { kind: 'human', device: 'any' }),
          ...rivals.map((r, i) => seat(others[i], i + 1, r.bot === 'idle' ? { kind: 'idle' } : { kind: 'bot', level: r.bot })),
        ],
        // Levels are short, so the usual three acts are off unless the level is about them.
        params: { matchSeconds: p.secs, gatherSeconds: 0, sundownSeconds: 0, ...p.params },
      };
    },
  };
}

const four = (a: Pt, b: Pt = a, c: Pt = b, d: Pt = c): Pt[] => [a, b, c, d];
const house = (x: number, y: number) => ({ x, y, w: 10, h: 7 });

const river1: Pt[] = [[50, 0], [61, 0], [62, 12], [57, 25], [46, 25.5], [51, 12]];
const river2: Pt[] = [[45.5, 33], [56.5, 32.5], [57, 46], [63, 60], [51, 60], [46, 46]];

/** The road from the hills to the sea, in order. */
export const DROVE: DroveLevel[] = [
  level({
    id: 'first-light', name: 'First Light', place: 'High Fell',
    teach: 'Walk, and your sheep come too. Touch a white one and it joins them.',
    hints: [[0.3, '{walk}'], [4, 'Pick up white ones on your way to the fold.'], [16, 'A few short? Fetch some more white ones and come back.']],
    secs: 90, you: 30, loose: 300,
    land: {
      w: 72, h: 41, spawns: four([11, 30]),
      walls: [[[13, 9], [28, 7], [33, 0]], [[40, 41], [42, 33], [51, 30]]],
      trees: [[7, 15], [22, 14], [36, 35], [65, 34], [33, 20], [46, 5]],
    },
    goal: { kind: 'fold', n: 140, fold: { kind: 'circle', x: 58, y: 13, r: 8 } }, stars: ['time', 45, 24],
  }),
  level({
    id: 'strays', name: 'Strays', place: 'High Fell',
    teach: 'A big flock sweeps up strays on every side, so go where the white ones are thickest.',
    hints: [[1, 'The more you have, the faster it goes.'], [22, 'Look in the corners. There is always one behind a wall.']],
    secs: 110, you: 12, loose: 560,
    land: {
      w: 92, h: 52, spawns: four([13, 26]), water: [blob(50, 28, 9, 6.5, [1, 1.08, 0.94, 1.04, 0.9])],
      walls: [[[62, 0], [60, 13], [68, 19], [79, 18]], [[24, 52], [26, 41], [36, 38]]],
      houses: [{ x: 80, y: 8, w: 9, h: 6.5 }],
      trees: [[24, 8], [44, 44], [70, 7], [84, 43], [7, 45], [41, 14]],
    },
    goal: { kind: 'hold', n: 400 }, stars: ['time', 75, 45],
  }),
  level({
    id: 'long-way-round', name: 'The Long Way Round', place: 'High Fell',
    teach: 'Your flock always takes the shortest way to you, round walls and through gaps.',
    hints: [[1, 'Walls stop you and them alike. Everything else is a suggestion.'], [24, 'Go right to the end. The stragglers know the way.']],
    secs: 100, you: 200,
    land: {
      w: 96, h: 54, spawns: four([11, 12]),
      walls: [[[26, 0], [27, 20], [25, 43]], [[48, 54], [47, 30], [49, 10]], [[70, 0], [69, 24], [71, 43]]],
      trees: [[8, 44], [36, 8], [38, 47], [58, 5], [60, 40], [88, 8]],
    },
    goal: { kind: 'fold', n: 180, fold: { kind: 'rect', x: 84, y: 23, w: 17, h: 19 } }, stars: ['time', 45, 32],
  }),
  level({
    id: 'in-the-way', name: 'In the Way', place: 'High Fell',
    teach: 'A sheep that cannot reach you shoves whoever is stopping it, until they fade and turn.',
    hints: [[1, 'Walk right through them and stand in the fold.'], [16, 'Your ram passes through anybody. Your sheep have to push.']],
    secs: 100, you: 380, rivals: [{ flock: 190, bot: 'idle' }],
    land: {
      w: 96, h: 54, spawns: four([16, 27], [50, 27]),
      walls: [[[38, 0], [39, 18], [44, 21], [60, 21], [63, 0]], [[38, 54], [39, 36], [44, 33], [60, 33], [63, 54]]],
      trees: [[10, 8], [26, 46], [74, 7], [90, 47]],
    },
    goal: { kind: 'fold', n: 240, fold: { kind: 'circle', x: 81, y: 27, r: 12 } }, stars: ['time', 40, 24],
  }),
  level({
    id: 'straight-through', name: 'Straight Through', place: 'Bleaberry Top',
    teach: 'Stop well past a rival flock and yours will pour round both sides to follow.',
    hints: [[1, 'Do not stop at the front. Go through and out the back.'], [9, 'Now they are behind them too. Walk back through.']],
    secs: 90, you: 420, rivals: [{ flock: 380, bot: 'idle' }],
    land: { w: 104, h: 58, woods: [[[91, 0], [89, 5], [93, 10], [98, 11], [104, 13], [104, 0]]], spawns: four([20, 29], [54, 29]), trees: [[8, 8], [40, 6], [96, 50], [28, 52]], walls: [[[70, 0], [72, 6]], [[74, 58], [72, 52]]] },
    goal: { kind: 'turn', n: 135 }, stars: ['time', 45, 20],
  }),
  level({
    id: 'close-the-ring', name: 'Close the Ring', place: 'Bleaberry Top',
    teach: 'Once your flock is round the far side, turn back into the middle and shut them in.',
    hints: [[1, 'Go through, wait until they are half round, then come back.'], [30, 'Stand by the other ram. It hates that.']],
    secs: 100, you: 480, rivals: [{ flock: 300, bot: 0 }],
    land: { w: 104, h: 58, houses: [{ x: 9, y: 9, w: 9, h: 6.5 }], water: [[[86, 58], [86, 53], [91, 48], [97, 46], [104, 47], [104, 58]]], spawns: four([18, 34], [60, 27]), trees: [[21, 6], [34, 7], [94, 8], [82, 51], [46, 52]], walls: [[[0, 20], [10, 22], [16, 18]]] },
    goal: { kind: 'turn', n: 200 }, stars: ['time', 50, 25],
  }),
  level({
    id: 'mind-the-gap', name: 'Mind the Gap', place: 'Slaty Gate',
    teach: 'A gate lets a big flock through a few at a time, and your whole flock can lean on those few.',
    hints: [[1, 'There are more of them. Stay this side and stand in the gate.'], [16, 'Hold the gate. They have to queue.']],
    secs: 110, you: 480, rivals: [{ flock: 620, bot: 1 }],
    land: {
      w: 112, h: 63, spawns: four([34, 34], [90, 28]),
      walls: [[[57, 0], [54, 14], [56, 28.5]], [[57, 35.5], [60, 48], [57, 63]], [[0, 15], [14, 13], [23, 0]]],
      houses: [{ x: 97, y: 9, w: 10, h: 7 }],
      trees: [[8, 7], [38, 6], [12, 55], [72, 7], [104, 20], [99, 55], [30, 57], [68, 57]],
    },
    goal: { kind: 'turn', n: 150 }, stars: ['time', 65, 40],
  }),
  level({
    id: 'catch-your-breath', name: 'Catch Your Breath', place: 'Slaty Gate',
    teach: 'Pale sheep get their colour back when they are packed in with friends and left alone.',
    hints: [[1, 'You are outnumbered. Keep moving and keep together.'], [22, 'When they go pale, take them off somewhere quiet.']],
    secs: 75, you: 360, rivals: [{ flock: 460, bot: 1 }],
    land: {
      woods: [[[0, 50], [8, 49], [15, 52], [18, 58], [16, 63], [0, 63]]], houses: [{ x: 101, y: 9, w: 9, h: 6.5 }],
      w: 112, h: 63, spawns: four([24, 32], [88, 32]),
      walls: [[[36, 16], [52, 14], [56, 24]], [[56, 39], [60, 49], [76, 47]]],
      trees: [[56, 31], [9, 8], [80, 7], [104, 54], [28, 56]],
    },
    goal: { kind: 'outlast', n: 150 }, stars: ['size', 210, 290],
  }),
  level({
    id: 'dinner-bell', name: 'The Dinner Bell', place: 'Slaty Gate',
    teach: 'Ring the bell and your flock runs at double speed for three seconds. Then it needs a rest.',
    hints: [[0.5, '{bell} to ring. You are late, so ring it now.'], [10.2, 'The bell is ready again. {bell}.'], [20.2, 'And again. They like it really.']],
    secs: 35, you: 150, params: { bellCooldown: 7 },
    land: {
      houses: [{ x: 46, y: 5, w: 9, h: 6.5 }], 
      w: 120, h: 60, spawns: four([10, 10]),
      walls: [[[0, 20], [40, 21], [103, 20]], [[17, 41], [70, 40], [120, 41]]],
      trees: [[24, 4], [66, 5], [96, 5], [54, 30], [104, 52], [30, 54]],
    },
    goal: { kind: 'fold', n: 120, fold: { kind: 'rect', x: 72, y: 50.5, w: 22, h: 15 } }, stars: ['time', 34, 32],
  }),
  level({
    id: 'both-sides', name: 'Backs to the Water', place: 'Otter Beck',
    teach: 'A tarn is half a ring already. Bring your flock round the open side and close the other half.',
    hints: [[1, 'Go all the way round them, from shore to shore.'], [15, 'Is your flock right round? Then walk into the middle.']],
    secs: 90, you: 560, rivals: [{ flock: 420, bot: 'idle' }],
    land: {
      w: 108, h: 60, spawns: four([26, 32], [83, 30]), water: [blob(59, 30, 12, 15, [1, 1.05, 0.95, 1.06, 1, 0.93, 1.02])],
      walls: [[[0, 45], [12, 46], [17, 60]], [[88, 0], [90, 8], [108, 11]]],
      trees: [[9, 8], [36, 5], [98, 5], [102, 53], [44, 56], [70, 57], [56, 6], [32, 53]],
    },
    goal: { kind: 'turn', n: 210 }, stars: ['time', 40, 25],
  }),
  level({
    id: 'hold-the-ford', name: 'Hold the Ford', place: 'Otter Beck',
    teach: 'Whoever stands in the crossing has a whole flock behind them, against a few at a time.',
    hints: [[1, 'Go and stand in the ford, and stay there.'], [30, 'Do not go visiting. Let them come.']],
    secs: 100, you: 400, rivals: [{ flock: 800, bot: 1 }],
    land: { w: 108, h: 60, spawns: four([28, 30], [80, 30]), water: [river1, river2], trees: [[10, 7], [36, 9], [72, 6], [98, 10], [94, 52], [14, 52], [70, 53]] },
    goal: { kind: 'turn', n: 300 }, stars: ['time', 70, 45],
  }),
  level({
    id: 'market-morning', name: 'Market Morning', place: 'Little Tupping',
    teach: 'Streets break a flock into streams, and a stream has no back to it.',
    hints: [[1, 'Pick up the strays between the cottages.'], [35, 'Come round the corner behind them.']],
    secs: 140, you: 150, loose: 750, rivals: [{ flock: 150, bot: 1 }],
    land: {
      w: 112, h: 63, spawns: four([9, 32], [103, 32]),
      houses: [house(22, 12), house(40, 12), house(72, 12), house(90, 12), house(31, 24), house(81, 24), house(31, 40), house(81, 40), house(22, 52), house(40, 52), house(72, 52), house(90, 52)],
      trees: [[56, 32], [56, 6], [7, 6], [106, 57]],
    },
    goal: { kind: 'hold', n: 600 }, stars: ['time', 90, 55],
  }),
  level({
    id: 'round-the-wood', name: 'Round the Wood', place: 'Little Tupping',
    teach: 'There are two ways round a wood, and whoever is chasing has only picked one.',
    hints: [[1, 'Go round one side and catch their tail on the other.'], [40, 'If they follow you, keep going. Tails are soft.']],
    secs: 150, you: 560, rivals: [{ flock: 500, bot: 1 }],
    land: {
      houses: [{ x: 9, y: 58, w: 9, h: 6.5 }], 
      w: 116, h: 65, spawns: four([14, 32], [102, 32]),
      woods: [blob(58, 32, 27, 11.5, [1, 1.05, 0.93, 1.04, 0.97, 0.88, 1, 1.05])],
      trees: [[8, 7], [30, 6], [64, 5], [92, 8], [108, 58], [82, 59], [22, 60]],
    },
    goal: { kind: 'turn', n: 220 }, stars: ['time', 90, 45],
  }),
  level({
    id: 'small-beginnings', name: 'Small Beginnings', place: 'Drovers Cross',
    teach: 'A small flock shoves harder than a big one, and it only has to win one corner at a time.',
    hints: [[1, 'Forty sheep is plenty. Go and find some more.'], [40, 'Nibble the edges. Never the middle.']],
    secs: 160, you: 40, loose: 800, rivals: [{ flock: 150, bot: 1 }],
    land: {
      w: 116, h: 65, spawns: four([13, 52], [98, 16]),
      walls: [[[0, 32], [18, 34], [32, 40]], [[39, 44], [46, 50], [47, 65]], [[70, 0], [68, 16], [80, 28]]],
      trees: [[10, 9], [30, 14], [58, 8], [108, 40], [84, 58], [60, 44], [26, 58]],
    },
    goal: { kind: 'hold', n: 620 }, stars: ['time', 120, 85],
  }),
  level({
    id: 'let-them-argue', name: 'Let Them Argue', place: 'Drovers Cross',
    teach: 'Two rivals who meet each other first will leave you the winnings.',
    hints: [[1, 'Pick up the strays. Leave those two to it.'], [55, 'Now go and see who is tired.']],
    secs: 130, you: 260, loose: 480, rivals: [{ flock: 260, bot: 1 }, { flock: 260, bot: 1 }],
    land: {
      w: 116, h: 65, spawns: four([14, 32], [88, 19], [88, 45]),
      walls: [[[40, 0], [42, 14], [38, 24]], [[38, 41], [42, 51], [40, 65]], [[100, 32], [116, 33]]],
      trees: [[8, 8], [25, 58], [60, 6], [108, 8], [106, 58], [58, 60]],
    },
    goal: { kind: 'most' }, stars: ['size', 750, 1050],
  }),
  level({
    id: 'before-the-water', name: 'Before the Water', place: 'The Saltings',
    teach: 'The sand is only a path until the tide comes in, so cross when it has just gone out.',
    hints: [[1, 'The water comes in soon. Stop on the middle island.'], [14, 'Anyone caught out there swims to the nearest side.']],
    secs: 110, you: 380,
    land: {
      base: 'sea', w: 116, h: 60, spawns: four([15, 18]),
      land: [blob(20, 21, 18, 15, [1, 1.03, 0.98, 1.04]), blob(60, 38, 13, 12, [1, 0.96, 1.05]), blob(97, 24, 17, 17, [1, 1.04, 0.97, 1.02])],
      paths: [{ pts: [[33, 27], [41, 33], [50, 36]], r: 2.9 }, { pts: [[70, 37], [78, 34], [84, 29]], r: 2.9 }],
      tide: { every: 28, move: 4, hold: 8 },
      trees: [[12, 11], [104, 14]],
    },
    goal: { kind: 'fold', n: 340, fold: { kind: 'circle', x: 99, y: 25, r: 12 } }, stars: ['time', 45, 34],
  }),
  level({
    id: 'cut-off', name: 'Cut Off', place: 'The Saltings',
    teach: 'A flock caught halfway by the tide is two small flocks, and small flocks are supper.',
    hints: [[1, 'Let them come to you over the sand.'], [22, 'Whoever lands before the water is on their own.']],
    secs: 130, you: 560, rivals: [{ flock: 540, bot: 1 }],
    land: {
      base: 'sea', w: 116, h: 60, spawns: four([24, 30], [92, 30]),
      land: [blob(23, 31, 20, 24, [1, 1.02, 0.98, 1.03]), blob(93, 29, 20, 24, [1, 0.98, 1.03])],
      paths: [{ pts: [[41, 34], [50, 37], [58, 30], [66, 23], [75, 26]], r: 2.9 }],
      tide: { every: 32, move: 4, hold: 8 },
      trees: [[14, 20], [103, 40]],
    },
    goal: { kind: 'turn', n: 200 }, stars: ['time', 85, 45],
  }),
  level({
    id: 'red-sky', name: 'Red Sky', place: 'Gull Head',
    teach: 'At sundown every shove counts double, so a late mess can be a good one.',
    hints: [[1, 'One minute of light, and you are behind.'], [25, 'Get round them. There is no time to be polite.']],
    secs: 60, you: 540, rivals: [{ flock: 600, bot: 1 }], params: { sundownSeconds: 60 },
    land: {
      w: 112, h: 63, spawns: four([24, 38], [86, 20]),
      water: [[[0, 63], [0, 57], [12, 56], [22, 58], [34, 55], [47, 57], [58, 53], [70, 54], [80, 50], [93, 47], [101, 41], [112, 39], [112, 63]]],
      walls: [[[42, 0], [44, 11], [37, 17]], [[100, 0], [101, 9]]],
      houses: [{ x: 63, y: 8, w: 9, h: 6.5 }],
      trees: [[9, 9], [28, 7], [84, 5], [56, 33], [9, 45]],
    },
    goal: { kind: 'most' }, stars: ['size', 650, 950],
  }),
  level({
    id: 'neap-tide', name: 'Neap Tide', place: 'Gull Head',
    teach: 'Three rivals and one tide, and you only have to be the last one it annoys.',
    hints: [[1, 'Fill up at home first.'], [38, 'Water soon. Be on grass.']],
    secs: 150, you: 200, loose: 1000, rivals: [{ flock: 80, bot: 1 }, { flock: 80, bot: 1 }, { flock: 80, bot: 0 }], params: { sundownSeconds: 40 },
    land: {
      base: 'sea', w: 120, h: 68,
      spawns: [[20, 51], [100, 17], [20, 17], [100, 51]],
      land: [blob(60, 34, 17, 14, [1, 1.05, 0.97]), blob(20, 51, 18, 14.5, [1, 1.03, 0.98]), blob(100, 17, 18, 14.5, [1, 0.97, 1.03]), blob(20, 17, 18, 14.5, [1.02, 0.98]), blob(100, 51, 18, 14.5, [1, 1.03])],
      paths: [
        { pts: [[33, 45], [40, 43], [48, 39]], r: 3.2 }, { pts: [[87, 23], [80, 25], [72, 29]], r: 3.2 },
        { pts: [[33, 23], [40, 25], [48, 29]], r: 3.2 }, { pts: [[87, 45], [80, 43], [72, 39]], r: 3.2 },
      ],
      tide: { every: 50, move: 4, hold: 8 },
    },
    goal: { kind: 'most' }, stars: ['size', 700, 1000],
  }),
  level({
    id: 'the-sea', name: 'The Sea', place: 'The Sea',
    teach: 'Bring them down to the water, all of them, whatever colour they were this morning.',
    hints: [[1, 'Gather on the way. It is a long road to arrive alone.'], [130, 'Not long now. Get to the shore.']],
    secs: 180, you: 120, loose: 1500, rivals: [{ flock: 100, bot: 3 }, { flock: 100, bot: 2 }, { flock: 100, bot: 1 }], params: { sundownSeconds: 40 },
    land: {
      w: 124, h: 70,
      spawns: [[14, 20], [58, 56], [56, 12], [92, 12]],
      water: [[[124, 0], [124, 70], [84, 70], [90, 61], [100, 57], [106, 49], [107, 40], [113, 30], [112, 20], [117, 10], [116, 0]]],
      walls: [[[34, 0], [36, 14], [30, 25]], [[29, 33], [36, 46], [34, 58]], [[63, 27], [67, 36], [61, 45]]],
      houses: [{ x: 48, y: 33, w: 9, h: 6.5 }],
      trees: [[7, 7], [22, 9], [10, 60], [24, 64], [46, 5], [76, 6], [52, 65], [18, 44]],
    },
    goal: { kind: 'fold', n: 750, fold: { kind: 'circle', x: 88.5, y: 40, r: 16 } }, stars: ['time', 150, 100],
  }),
];

/** Short words for what has to be done, for the card before a level. */
export function droveGoalText(l: DroveLevel): string {
  const g = l.goal, secs = l.config(1).params?.matchSeconds ?? 0;
  switch (g.kind) {
    case 'hold': return `Gather ${g.n} sheep.`;
    case 'turn': return `Turn ${g.n} rival sheep.`;
    case 'wipe': return 'Leave them without a sheep.';
    case 'fold': return `Bring ${g.n} sheep to the fold.`;
    case 'outlast': return `Keep ${g.n} sheep for ${secs} seconds.`;
    case 'most': return 'Have the most sheep at the end.';
  }
}

/** Sheep of one colour standing on the marked ground. */
export function inFold(sim: Sim, fold: Fold, colour: number): number {
  let n = 0;
  for (let i = 0; i < sim.n; i++) {
    if (sim.colour[i] !== colour) continue;
    const x = sim.x[i] - fold.x, y = sim.y[i] - fold.y;
    if (fold.kind === 'circle' ? x * x + y * y <= fold.r * fold.r : Math.abs(x) <= fold.w / 2 && Math.abs(y) <= fold.h / 2) n++;
  }
  return n;
}

/** How a level stands right now. Looks only at the match, so it can be asked at any time. */
export function judgeDrove(l: DroveLevel, sim: Sim): DroveVerdict {
  const g = l.goal, me = sim.rams[0].colour, mine = sim.counts[me], over = sim.phase === 'over';
  const rivals = sim.colours.filter((c) => c !== me);
  let have = 0, need = 1, text = '', atEnd = false;
  switch (g.kind) {
    case 'hold': have = mine; need = g.n; text = `${mine} of ${g.n} sheep`; break;
    case 'turn': {
      have = Math.max(0, mine - sim.history[0][me]);
      need = g.n;
      text = `${have} of ${g.n} turned`;
      break;
    }
    case 'wipe': {
      const who = g.rival === undefined ? rivals : [sim.rams[g.rival].colour];
      const count = (row: ArrayLike<number>) => who.reduce((a, c) => a + row[c], 0);
      const left = count(sim.counts);
      need = Math.max(1, count(sim.history[0]));
      have = left === 0 ? need : Math.min(need - 1, Math.max(0, need - left));
      text = `${left} left to turn`;
      break;
    }
    case 'fold': have = inFold(sim, g.fold, me); need = g.n; text = mine < g.n ? `You have ${mine}, bring ${g.n}` : `${have} of ${g.n} in the fold`; break;
    case 'outlast': have = mine; need = g.n; text = `${mine} left, keep ${g.n}`; atEnd = true; break;
    case 'most': {
      const best = Math.max(0, ...rivals.map((c) => sim.counts[c]));
      have = mine;
      need = best + 1;
      text = mine > best ? `${mine - best} ahead` : mine === best ? 'Dead level' : `${best - mine} behind`;
      atEnd = true;
      break;
    }
  }
  const progress = Math.max(0, Math.min(1, have / need));
  const alone = rivals.length > 0 && rivals.every((c) => sim.out[c] || sim.counts[c] === 0) && mine > 0;
  if (alone && (over || g.kind === 'wipe')) return { state: 'won', progress: 1, text: 'Nobody left to argue' };
  if (sim.out[me]) return { state: 'lost', progress, text: 'Not a sheep left' };
  if (have >= need && (!atEnd || over)) return { state: 'won', progress: 1, text };
  return { state: over ? 'lost' : 'playing', progress, text };
}

/** One to three stars for a level that has just been won. */
export function droveStars(l: DroveLevel, sim: Sim): 1 | 2 | 3 {
  const { by, two, three } = l.stars, mine = sim.counts[sim.rams[0].colour];
  if (by === 'time' ? sim.time <= three : mine >= three) return 3;
  return (by === 'time' ? sim.time <= two : mine >= two) ? 2 : 1;
}

/** The road starts on the hills at first light and reaches the sea in the evening. */
export function droveMood(l: DroveLevel): Mood {
  const i = DROVE.findIndex((k) => k.id === l.id);
  return i < 4 ? 'dawn' : i < 13 ? 'day' : i < 15 ? 'sea' : 'late';
}
