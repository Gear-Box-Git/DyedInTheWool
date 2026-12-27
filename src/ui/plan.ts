import type { BotLevel, Driver, MapDef, MatchConfig, Seat } from '../contracts.ts';
import { FLOCKS } from '../contracts.ts';

export type Mode = 'solo' | 'sofa' | 'teams';
/** Who steers a seat: nobody, a computer ram, or a device from input.ts. */
export type Role = 'off' | 'bot0' | 'bot1' | 'bot2' | 'bot3' | string;
export const LEVELS = ['Sleepy', 'Steady', 'Sharp', 'Wily'] as const;

export interface Plan {
  mode: Mode;
  mapId: string;
  /** Four seats. In solo and sofa, seat n is flock n. In teams, 0 and 1 share the first colour, 2 and 3 the second. */
  seats: Role[];
  teamColours: [number, number];
  quick: boolean;
}
export const isBot = (r: Role) => /^bot[0-3]$/.test(r);
export const isHuman = (r: Role) => r !== 'off' && !isBot(r);

export function newPlan(mode: Mode, mapId: string, colour: number, pads: string[], touch = false): Plan {
  const seats: Role[] = ['off', 'off', 'off', 'off'];
  const devices = [...pads, ...(touch ? ['touch'] : []), 'keys1', 'keys2', 'keys3', 'keys4'];
  // Nobody holds a keyboard up to a phone. One person and computers, until something is plugged in.
  const second = touch && !pads.length ? 'bot1' : devices[1];
  let teamColours: [number, number] = [0, 1];
  // Two of the three go easy on whoever has just arrived.
  if (mode === 'solo') { seats.fill('bot0'); seats[(colour + 1) % 4] = 'bot1'; seats[colour] = 'any'; }
  else if (mode === 'sofa') { seats[0] = devices[0]; seats[1] = second; seats[2] = 'bot1'; }
  else { seats[0] = devices[0]; seats[1] = second; seats[2] = seats[3] = 'bot1'; teamColours = [colour, colour === 1 ? 0 : 1]; }
  return { mode, mapId, seats, teamColours, quick: false };
}
export const seatColour = (p: Plan, seat: number) => (p.mode === 'teams' ? p.teamColours[seat < 2 ? 0 : 1] : seat);

/** Why this cannot start yet, or an empty string. */
export function planProblem(p: Plan): string {
  const live = p.seats.map((r, i) => (r === 'off' ? -1 : i)).filter((i) => i >= 0);
  if (!live.some((i) => isHuman(p.seats[i]))) return 'Somebody has to steer.';
  if (new Set(live.map((i) => seatColour(p, i))).size < 2) return 'You need someone to play against.';
  const used = live.map((i) => p.seats[i]).filter(isHuman);
  if (new Set(used).size < used.length) return 'Two rams are on the same controls.';
  return '';
}

const near = (map: MapDef, a: number, b: number) => (map.spawns[a][0] - map.spawns[b][0]) ** 2 + (map.spawns[a][1] - map.spawns[b][1]) ** 2;

export const QUICK = { matchSeconds: 180, gatherSeconds: 40, sundownSeconds: 40 };

export function buildConfig(p: Plan, map: MapDef, seed: number): MatchConfig {
  const live = p.seats.map((_, i) => i).filter((i) => p.seats[i] !== 'off');
  // Starting places are dealt from the first ones on the map, turned round by the seed so nobody owns a corner.
  let places = live.map((_, k) => (k + (seed % live.length)) % live.length);
  if (p.mode === 'teams') {
    // Partners start side by side.
    const mate = [1, 2, 3].reduce((b, k) => (near(map, 0, k) < near(map, 0, b) ? k : b), 1);
    const rest = [1, 2, 3].filter((k) => k !== mate);
    const deal = seed % 2 ? [...rest, 0, mate] : [0, mate, ...rest];
    places = live.map((i) => deal[i]);
  }
  const seats: Seat[] = live.map((i, k) => {
    const role = p.seats[i], colour = seatColour(p, i);
    const driver: Driver = isBot(role) ? { kind: 'bot', level: +role[3] as BotLevel } : { kind: 'human', device: role };
    return { colour, spawn: places[k], driver, name: p.mode === 'solo' && !isBot(role) ? 'You' : FLOCKS[colour].name };
  });
  return { map, seats, seed, ...(p.quick ? { params: { ...QUICK } } : {}) };
}
