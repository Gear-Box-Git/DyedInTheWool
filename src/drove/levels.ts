import type { MatchConfig, Sim } from '../contracts.ts';
import { MAPS } from '../maps.ts';

// STUB: the real journey is built elsewhere.
export interface DroveLevel {
  id: string;
  name: string;
  place: string;
  teach: string;
  hints?: { at: number; text: string }[];
  config: (seed: number, colour: number) => MatchConfig;
  goal: { kind: string; n?: number };
}
export interface DroveVerdict { state: 'playing' | 'won' | 'lost'; progress: number; text: string }

const PLACES = ['The high fells', 'The upper dale', 'The market towns', 'The low meadows', 'The shore'];
export const DROVE: DroveLevel[] = Array.from({ length: 20 }, (_, i) => ({
  id: `stop-${i + 1}`,
  name: ['First Light', 'Loose Ends', 'The Gap', 'Round the Back', 'Two Gates'][i % 5] + (i > 4 ? ` ${1 + Math.floor(i / 5)}` : ''),
  place: PLACES[Math.floor(i / 4)],
  teach: 'Sheep take the shortest way to your ram. Walk past them and they follow.',
  hints: [{ at: 1, text: 'Walk near white sheep to dye them.' }, { at: 9, text: 'Ring the bell and they run.' }],
  goal: { kind: 'hold', n: 300 },
  config: (seed, colour) => ({
    map: MAPS[0], seed, loose: 700, start: 40, params: { matchSeconds: 90, gatherSeconds: 60, sundownSeconds: 20 },
    seats: [
      { colour, spawn: 0, driver: { kind: 'human', device: 'any' }, name: 'You' },
      { colour: (colour + 1) % 4, spawn: 1, driver: { kind: 'bot', level: 0 }, name: 'Rival' },
    ],
  }),
}));
export function judgeDrove(_level: DroveLevel, sim: Sim): DroveVerdict {
  const n = sim.counts[sim.rams[0].colour], p = Math.min(1, n / 300);
  if (n >= 300) return { state: 'won', progress: 1, text: `${n} of 300 dyed` };
  return { state: sim.phase === 'over' ? 'lost' : 'playing', progress: p, text: `${n} of 300 dyed` };
}
export const droveGoalText = (_l: DroveLevel): string => 'Hold 300 sheep at once.';
export const droveStars = (_l: DroveLevel, sim: Sim): 1 | 2 | 3 => (sim.time < 25 ? 3 : sim.time < 50 ? 2 : 1);
