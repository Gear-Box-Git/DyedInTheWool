/** What travels between lobbies, and the checks on it. Nothing here touches the network, so it is easy to test. */
import type { BotLevel, MatchConfig, Seat } from '../contracts.ts';
import { MAPS } from '../maps.ts';
import type { MakeBot } from './lockstep.ts';
import { MatchRunner } from '../game/runner.ts';
import { PARAMS } from '../sim/params.ts';
import { QUICK } from '../ui/plan.ts';
import { MAX_SEATS, deflate, inflate } from './wire.ts';

// ---- codes, names, links -----------------------------------------------------------------------------------

/** No vowels, so no words; no I, L, O or U to misread. */
const LETTERS = 'BCDFGHJKMNPQRSTVWXZ';
export const CODE_LENGTH = 5;
/** Vowels are not needed to be rude. */
const RUDE = /FCK|FKK|FQ|KKK|CNT|DCK|DKH|CCK|SHT|BTCH|BSTRD|TWT|WNK|PSS|PRN|PRCK|NGR|NGG|FGG|FGT|SS|HH|SX|TTS|JZZ|CMM|GSCH|FTZ|WTF|STF|KZ/;
export function newCode(random: () => number = Math.random): string {
  for (;;) {
    let c = '';
    for (let i = 0; i < CODE_LENGTH; i++) c += LETTERS[Math.floor(random() * LETTERS.length)];
    if (!RUDE.test(c)) return c;
  }
}
/** Tidy a code as typed or pasted, even a whole link. Null if it cannot be one. */
export function readCode(s: string): string | null {
  const m = /#join=([A-Za-z]+)/.exec(s);
  const c = (m ? m[1] : s).toUpperCase().replace(/[\s.-]/g, '');
  return c.length === CODE_LENGTH && [...c].every((l) => LETTERS.includes(l)) ? c : null;
}
export const NAME_LENGTH = 16;
/** Plain visible text only: no control, invisible or direction-flipping characters, no towers of accents. */
export function cleanName(v: unknown, fallback = 'Shepherd'): string {
  if (typeof v !== 'string') return fallback;
  const s = v.slice(0, 200).normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}\u115f\u1160\u3164\uffa0\u2800]/gu, '').replace(/(\p{M}{2})\p{M}+/gu, '$1')
    .replace(/\s+/g, ' ').trim();
  return [...s].slice(0, NAME_LENGTH).join('').trim() || fallback;
}

// ---- the room ------------------------------------------------------------------------------------------------

export type Mode = 'all' | 'teams';
export interface Settings {
  /** Map id, always one of MAPS. */
  map: string;
  seconds: number;
  /** 'all': everybody for themselves. 'teams': two colours, two rams each at most. */
  mode: Mode;
  /** Computer rams wanted. Only as many join as there are empty places. */
  bots: number;
  botLevel: BotLevel;
}
export const MIN_SECONDS = 60, MAX_SECONDS = 900;
export const defaults = (): Settings => ({ map: MAPS[0].id, seconds: 300, mode: 'all', bots: 0, botLevel: 1 });

export interface Player {
  id: number;
  name: string;
  colour: number;
  ready: boolean;
  /** Round trip to the host in milliseconds; 0 for the host. */
  ping: number;
}

const whole = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
export const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

export function readSettings(v: unknown): Settings | null {
  const s = obj(v);
  if (!s || !MAPS.some((m) => m.id === s.map) || !whole(s.seconds, MIN_SECONDS, MAX_SECONDS)) return null;
  if ((s.mode !== 'all' && s.mode !== 'teams') || !whole(s.bots, 0, MAX_SEATS - 1) || !whole(s.botLevel, 0, 3)) return null;
  return { map: s.map as string, seconds: s.seconds, mode: s.mode, bots: s.bots, botLevel: s.botLevel as BotLevel };
}
export function readPlayers(v: unknown): Player[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > MAX_SEATS) return null;
  const out: Player[] = [];
  for (const q of v) {
    const p = obj(q);
    if (!p || !whole(p.id, 0, 1e6) || out.some((o) => o.id === p.id) || !whole(p.colour, 0, 3)) return null;
    out.push({ id: p.id, name: cleanName(p.name), colour: p.colour, ready: p.ready === true, ping: whole(p.ping, 0, 99999) ? p.ping : 0 });
  }
  return out;
}

/** May this player wear this colour? */
export function free(players: Player[], mode: Mode, who: number, colour: number): boolean {
  const others = players.filter((p) => p.id !== who && p.colour === colour).length;
  return mode === 'teams' ? (colour === 0 || colour === 1) && others < 2 : whole(colour, 0, 3) && others === 0;
}
/** Give everyone a colour that is allowed, changing as few as possible. */
export function settle(players: Player[], mode: Mode): void {
  players.forEach((p, i) => {
    const before = players.slice(0, i);
    if (free(before, mode, p.id, p.colour)) return;
    const sizes = [0, 1, 2, 3].map((c) => before.filter((q) => q.colour === c).length);
    const open = [0, 1, 2, 3].filter((c) => free(before, mode, p.id, c));
    p.colour = open.reduce((a, b) => (sizes[b] < sizes[a] ? b : a));
  });
}

// ---- the start signal ------------------------------------------------------------------------------------------

export interface StartSeat {
  colour: number;
  spawn: number;
  name: string;
  /** Player id, or -1 for a computer ram. */
  who: number;
}
export interface Start {
  round: number;
  map: string;
  seconds: number;
  seed: number;
  level: BotLevel;
  /** Milliseconds until the first tick. */
  countdown: number;
  seats: StartSeat[];
}
const BOT_NAMES = ['Bramble', 'Thistle', 'Nettle', 'Burdock'];

/** Decide who stands where. Returns plain words instead if the match cannot be. */
export function plan(players: Player[], s: Settings, round: number, seed: number, countdown: number): Start | string {
  const seats: StartSeat[] = players.map((p) => ({ colour: p.colour, spawn: 0, name: p.name, who: p.id }));
  for (let i = 0; i < s.bots && seats.length < MAX_SEATS; i++) {
    const n = [0, 1, 2, 3].map((c) => seats.filter((q) => q.colour === c).length);
    const c = s.mode === 'teams' ? (n[0] <= n[1] ? 0 : 1) : n.indexOf(0);
    seats.push({ colour: c, spawn: 0, name: BOT_NAMES[i], who: -1 });
  }
  if (seats.length < 2) return 'A match needs somebody to push against. Wait for a friend, or add a computer ram.';
  if (new Set(seats.map((q) => q.colour)).size < 2) return 'Everyone is on the same side. Somebody has to switch.';
  const at = MAPS.find((m) => m.id === s.map)!.spawns;
  if (s.mode === 'teams') {
    // Pair up the places that lie closest together, so that team mates start side by side.
    const d = (a: number, b: number) => Math.hypot(at[a][0] - at[b][0], at[a][1] - at[b][1]);
    const pairs = [[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2]].sort((a, b) => d(a[0], a[1]) + d(a[2], a[3]) - d(b[0], b[1]) - d(b[2], b[3]))[0];
    const side = [pairs.slice(0, 2), pairs.slice(2)];
    if (round % 2) side.reverse();
    for (const q of seats) q.spawn = side[q.colour].shift()!;
  } else seats.forEach((q, i) => { q.spawn = (i + round) % seats.length; });
  return { round, map: s.map, seconds: s.seconds, seed, level: s.botLevel, countdown, seats };
}

export function readStart(v: unknown): Start | null {
  const s = obj(v);
  if (!s || !whole(s.round, 0, 255) || !MAPS.some((m) => m.id === s.map) || !whole(s.seconds, MIN_SECONDS, MAX_SECONDS)) return null;
  if (!whole(s.seed, 0, 0x7fffffff) || !whole(s.level, 0, 3) || !whole(s.countdown, 0, 10000)) return null;
  if (!Array.isArray(s.seats) || s.seats.length < 2 || s.seats.length > MAX_SEATS) return null;
  const seats: StartSeat[] = [];
  for (const q of s.seats) {
    const p = obj(q);
    if (!p || !whole(p.colour, 0, 3) || !whole(p.spawn, 0, 3) || !whole(p.who, -1, 1e6)) return null;
    if (seats.some((o) => o.spawn === p.spawn || (p.who !== -1 && o.who === p.who))) return null;
    seats.push({ colour: p.colour, spawn: p.spawn, name: cleanName(p.name), who: p.who });
  }
  // The host always has the first seat.
  if (seats[0].who === -1) return null;
  return { round: s.round, map: s.map as string, seconds: s.seconds, seed: s.seed, level: s.level as BotLevel, countdown: s.countdown, seats };
}

/** How long the three acts last. The two lengths in the menus are the very same as in a match on one machine. */
export function actsOf(seconds: number): Pick<MatchConfig, 'params'> {
  if (seconds === PARAMS.matchSeconds) return {};
  if (seconds === QUICK.matchSeconds) return { params: { ...QUICK } };
  const act = Math.min(PARAMS.gatherSeconds, Math.round(seconds / 5));
  return { params: { matchSeconds: seconds, gatherSeconds: act, sundownSeconds: act } };
}

export function configOf(s: Start, me: number, device: string): MatchConfig {
  return {
    map: MAPS.find((m) => m.id === s.map)!, seed: s.seed,
    ...actsOf(s.seconds),
    seats: s.seats.map((q): Seat => ({
      colour: q.colour, spawn: q.spawn, name: q.name,
      driver: q.who === -1 ? { kind: 'bot', level: s.level } : q.who === me ? { kind: 'human', device } : { kind: 'remote', peer: String(q.who) },
    })),
  };
}

// ---- same game? ------------------------------------------------------------------------------------------------

/**
 * A fingerprint of the rules, the maps and the computer rams, got by playing a small match of a few seconds. Two
 * copies of the game that differ in any of them would drift apart within a minute, so they are told so at the door.
 */
export function gamePrint(makeBot: MakeBot): string {
  let h = 7;
  for (const c of JSON.stringify([MAPS, PARAMS, QUICK])) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  const seats = [0, 1, 2, 3].map((i): Seat => ({ colour: i, spawn: i, name: '', driver: { kind: 'bot', level: i as BotLevel } }));
  const run = new MatchRunner({ map: MAPS[0], seats, seed: 11, loose: 150, start: 30, params: { matchSeconds: 4, gatherSeconds: 1, sundownSeconds: 1 } }, { take: () => [] }, makeBot);
  while (run.sim.phase !== 'over') run.tickOnce();
  return (h >>> 0).toString(36) + '-' + run.sim.hash().toString(36);
}

// ---- invites by copy and paste -----------------------------------------------------------------------------------

export interface Letter {
  /** 'o' is an invitation, 'a' the reply to one. */
  kind: 'o' | 'a';
  v: number;
  print: string;
  id: string;
  sdp: string;
}
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function sealLetter(l: Letter): Promise<string> {
  // Candidates for TCP are never used by a data channel between two browsers and only make the text longer.
  const sdp = l.sdp.split('\r\n').filter((s) => !/^a=candidate:.* tcptype /i.test(s)).join('\r\n');
  return `DITW1${l.kind}${b64(await deflate(new TextEncoder().encode(JSON.stringify([l.v, l.print, l.id, sdp]))))}.`;
}
/** Finds the letter in whatever was pasted, line breaks, greetings and all. */
export async function openLetter(text: string): Promise<Letter | null> {
  const m = /DITW1([oa])([A-Za-z0-9_-]{20,20000})\./.exec(text.slice(0, 50000).replace(/[\s>]+/g, ''));
  if (!m) return null;
  try {
    const raw = Uint8Array.from(atob(m[2].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const b = await inflate(raw, 30000);
    const a: unknown = b && JSON.parse(new TextDecoder().decode(b));
    if (!Array.isArray(a) || typeof a[0] !== 'number' || typeof a[1] !== 'string' || typeof a[2] !== 'string' || typeof a[3] !== 'string') return null;
    if (a[1].length > 40 || a[2].length > 20) return null;
    return { kind: m[1] as 'o' | 'a', v: a[0], print: a[1], id: a[2], sdp: a[3] };
  } catch {
    return null;
  }
}
