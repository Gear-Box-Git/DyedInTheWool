/** The seams between the parts of the game. Each part lives in its own folder and talks through these. */
import type { MapDef } from './sim/mapdef.ts';
import type { Params } from './sim/params.ts';
import type { RamInput, Sim } from './sim/sim.ts';

export type { MapDef, RamInput, Sim };

export const FLOCKS = [
  { name: 'Madder', dye: 'red', css: '#d0261d', dark: '#b3201a', line: 'Straw hat. Thinks every gate is open.' },
  { name: 'Woad', dye: 'blue', css: '#1857b0', dark: '#12468f', line: 'Enormous horns. Has never used them.' },
  { name: 'Weld', dye: 'yellow', css: '#f0aa1c', dark: '#f5b91f', line: 'Flower crown. Eats a bit of it each match.' },
  { name: 'Orchil', dye: 'plum', css: '#7a2482', dark: '#6b1f73', line: 'Wool beads. Always arrives last, on purpose.' },
] as const;
export const WOOL = '#f6f1e3';
export const INK = '#201a14';

/** Who steers one ram. */
export type Driver =
  | { kind: 'human'; device: string }
  | { kind: 'bot'; level: BotLevel }
  /** Somebody at the other end of an online match. */
  | { kind: 'remote'; peer: string }
  /** Stands still. Used by lessons. */
  | { kind: 'idle' };
/** 0 sleepy, 1 steady, 2 sharp, 3 wily. */
export type BotLevel = 0 | 1 | 2 | 3;

export interface Seat {
  colour: number;
  spawn: number;
  driver: Driver;
  name: string;
}

/** Everything needed to start a match. Plain data, so it can be sent to another player. */
export interface MatchConfig {
  map: MapDef;
  seats: Seat[];
  seed: number;
  params?: Partial<Params>;
  loose?: number;
  start?: number | number[];
}

/** Bots run inside the shared simulation, so they obey the same determinism rules as Sim. */
export interface Bot {
  /** Survey the land before the first tick, so that the first tick is no slower than the rest. Optional: think does it if need be. */
  ready?(sim: Sim): void;
  think(sim: Sim): RamInput;
}

export type Quality = 'low' | 'medium' | 'high';
/** The light of a place: cool early hills, plain day, the bright coast, or late afternoon. Every match with a sundown ends at dusk. */
export type Mood = 'dawn' | 'day' | 'sea' | 'late' | 'dusk';

/** The 3D picture of a match. */
export interface GameView {
  /** Build the land and flocks for a match. Call again for a new one; the old one is freed. */
  setMatch(sim: Sim, opts?: ViewOptions): void;
  /** alpha is how far we are between the last tick and the next, 0 to 1. dt is real seconds. */
  render(alpha: number, dt: number): void;
  /** Hand over the events of every tick, right after it runs. */
  onTick(sim: Sim): void;
  /** `top` is how many CSS pixels at the top are covered by the score card. */
  resize(width: number, height: number, pixelRatio: number, top?: number): void;
  /** True while the field is laid on its side to fill a tall screen: the left of the map is then at the bottom. */
  readonly turned: boolean;
  setQuality(q: Quality): void;
  /** World point to CSS pixels inside the canvas. */
  toScreen(x: number, y: number): { x: number; y: number };
  /** CSS pixels to the world point on the ground beneath. */
  toWorld(sx: number, sy: number): { x: number; y: number };
  dispose(): void;
}
/** Where to draw a ram that must answer at once although the shared match is a few ticks behind. */
export interface Lead {
  ram: number;
  x: number;
  y: number;
  hx: number;
  hy: number;
  /** Its bell was rung just now. */
  rang: boolean;
}
export interface ViewOptions {
  /** Asked once per frame, online only. */
  lead?: (alpha: number, dt: number) => Lead;
  /** 'match' frames the whole map. 'menu' drifts slowly for the title screen. */
  camera?: 'match' | 'menu';
  /** Ram indexes to mark as "you" with a stronger ring. */
  mine?: number[];
  reducedMotion?: boolean;
  /** Extra marks on the wool for players who find the dyes hard to tell apart. */
  patterns?: boolean;
  mood?: Mood;
}

export interface SoundBoard {
  /** Must be called from a click or key press before anything can be heard. */
  unlock(): void;
  setVolumes(v: { master: number; music: number; effects: number }): void;
  /** Call once per tick during a match. `mine` are the ram indexes on this machine. */
  onTick(sim: Sim, mine: number[]): void;
  music(track: 'menu' | 'match' | 'sundown' | 'blanket' | 'none'): void;
  ui(kind: 'move' | 'pick' | 'back' | 'start' | 'win' | 'lose' | 'star'): void;
  pause(on: boolean): void;
}
