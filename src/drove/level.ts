/** What a stop on the long drove is, and the short way of writing one down. */
import { FLOCKS, type BotLevel, type Driver, type MatchConfig, type Seat } from '../contracts.ts';
import type { Fold, MapDef, Pt } from '../sim/mapdef.ts';
import type { Params } from '../sim/params.ts';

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

export function level(p: Plan): DroveLevel {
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

/** Every map needs four places to start, even if fewer rams use them. */
export const four = (a: Pt, b: Pt = a, c: Pt = b, d: Pt = c): Pt[] => [a, b, c, d];
export const house = (x: number, y: number) => ({ x, y, w: 10, h: 7 });
