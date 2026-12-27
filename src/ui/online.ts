import type { RamInput } from '../contracts.ts';
import type { OnlineMatchLike } from '../game/session.ts';

export interface LobbySeat {
  /** Tells seats apart while people come and go. */
  id: string;
  name: string;
  colour: number;
  who: 'you' | 'friend';
  ready: boolean;
  /** Shown small under the name: "Host", "48 ms away". */
  note: string;
}
/** All that the Online page needs to know. netlobby.ts makes one from the network's own lobby. */
export interface LobbyModel {
  /** 'closed' before hosting or joining, and again after leaving. */
  readonly state: 'closed' | 'opening' | 'open' | 'starting';
  /** One line about what is going on. */
  readonly status: string;
  /** What went wrong, in plain words, or an empty string. */
  readonly error: string;
  readonly isHost: boolean;
  /** What to tell a friend, and a link that does the same. Empty if the code service is down. */
  readonly code: string;
  readonly link: string;
  readonly seats: LobbySeat[];
  readonly mapId: string;
  readonly quick: boolean;
  readonly teams: boolean;
  /** Computer rams the host has added, 0 to 3. */
  readonly computers: number;
  /** How good they are, 0 to 3. */
  readonly level: number;
  readonly canStart: boolean;
  /** Where to read this player's stick from while a match runs. */
  setRead(f: () => RamInput): void;
  host(name: string): void;
  join(code: string, name: string): void;
  leave(): void;
  setReady(on: boolean): void;
  setColour(colour: number): void;
  canWear(colour: number): boolean;
  /** The rest is for the host. */
  kick(id: string): void;
  setMap(id: string): void;
  setQuick(on: boolean): void;
  setTeams(on: boolean): void;
  setComputers(n: number): void;
  setLevel(n: number): void;
  start(): void;
  /** After a match, everyone back at the gate. */
  backToRoom(): void;
  /** The same, and ready for the next match, which starts once everyone has asked for it. */
  rematch(): void;
  /** Playing without the code service, by passing two texts back and forth. Null or false if it did not work. */
  makeInvite(name: string): Promise<string | null>;
  acceptInvite(text: string, name: string): Promise<string | null>;
  acceptReply(text: string): Promise<boolean>;
  /** Called after any change. Returns a way to stop listening. */
  onChange(f: () => void): () => void;
  /** Called on every machine when a match begins. */
  onStart(f: (m: OnlineMatchLike) => void): () => void;
}

/** A code in the address, as in …/#join=ABCDE. */
export const codeFromUrl = (hash: string): string => /[#&]join=([A-Za-z0-9-]+)/.exec(hash)?.[1] ?? '';

/** Stands in where there is no network side. Only says so. */
export function createOfflineLobby(): LobbyModel {
  const subs = new Set<() => void>();
  let error = '';
  const no = () => { error = 'Online play is not in this build.'; subs.forEach((f) => f()); };
  return {
    state: 'closed', status: '', get error() { return error; }, isHost: false, code: '', link: '', seats: [], mapId: '', quick: false, teams: false, computers: 0, level: 1, canStart: false,
    setRead() {}, host: no, join: no, leave() { error = ''; }, setReady() {}, setColour() {}, canWear: () => false, kick() {}, setMap() {}, setQuick() {}, setTeams() {}, setComputers() {}, setLevel() {}, start() {}, backToRoom() {}, rematch() {},
    async makeInvite() { no(); return null; }, async acceptInvite() { no(); return null; }, async acceptReply() { return false; },
    onChange(f) { subs.add(f); return () => { subs.delete(f); }; },
    onStart() { return () => {}; },
  };
}
