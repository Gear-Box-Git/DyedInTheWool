import type { MatchConfig } from '../contracts.ts';
import type { OnlineLink } from '../game/session.ts';

export interface LobbySeat {
  /** Tells seats apart while people come and go. */
  id: string;
  name: string;
  colour: number;
  who: 'you' | 'friend' | 'computer';
  ready: boolean;
  /** Shown small under the name: "Host", "Connecting", "48 ms". */
  note?: string;
}
/** All that the Online screen needs to know. The network side provides one of these. */
export interface LobbyModel {
  /** 'closed' before hosting or joining, and again after leaving. */
  readonly state: 'closed' | 'opening' | 'open' | 'starting';
  /** One line about what is going on. */
  readonly status: string;
  /** What went wrong, in plain words, or an empty string. */
  readonly error: string;
  readonly isHost: boolean;
  /** What to tell a friend, and a link that does the same. */
  readonly code: string;
  readonly link: string;
  readonly seats: LobbySeat[];
  readonly mapId: string;
  readonly quick: boolean;
  /** Computer rams the host has added, 0 to 3. */
  readonly computers: number;
  readonly canStart: boolean;
  host(name: string): void;
  join(code: string, name: string): void;
  leave(): void;
  setReady(on: boolean): void;
  setColour(colour: number): void;
  /** Host only. */
  setMap(id: string): void;
  setQuick(on: boolean): void;
  setComputers(n: number): void;
  start(): void;
  /** Called after any change. Returns a way to stop listening. */
  onChange(f: () => void): () => void;
  /** Called on every machine when a match begins. */
  onStart(f: (config: MatchConfig, link: OnlineLink) => void): () => void;
}

/** A code in the address, as in …/#join=ABCD. */
export const codeFromUrl = (hash: string): string => /[#&]join=([A-Za-z0-9-]+)/.exec(hash)?.[1] ?? '';

/** STUB: stands in until the network side is joined up. Only says so. */
export function createOfflineLobby(): LobbyModel {
  const subs = new Set<() => void>();
  const m = {
    state: 'closed', status: '', error: '', isHost: false, code: '', link: '', seats: [], mapId: '', quick: false, computers: 0, canStart: false,
    host() { m.error = 'Online play is not in this build.'; subs.forEach((f) => f()); },
    join() { m.host(''); },
    leave() { m.error = ''; }, setReady() {}, setColour() {}, setMap() {}, setQuick() {}, setComputers() {}, start() {},
    onChange(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
    onStart() { return () => {}; },
  } as { -readonly [K in keyof LobbyModel]: LobbyModel[K] };
  return m;
}
