import type { RamInput } from '../contracts.ts';
import type { OnlineMatchLike } from '../game/session.ts';
import { PARAMS } from '../sim/params.ts';
import type { LobbyModel, LobbySeat } from './online.ts';
import { QUICK } from './plan.ts';

/** The parts of src/net's Lobby that are used here, so the menus do not depend on how it works inside. */
export interface NetLobby {
  readonly state: {
    status: 'idle' | 'opening' | 'joining' | 'lobby' | 'playing';
    role: 'host' | 'guest' | null;
    code: string;
    link: string;
    players: { id: number; name: string; colour: number; ready: boolean; ping: number; host: boolean; me: boolean }[];
    settings: { map: string; seconds: number; mode: 'all' | 'teams'; bots: number; botLevel: 0 | 1 | 2 | 3 };
    notice: string;
    error: string;
    canStart: boolean;
    why: string;
  };
  read: () => RamInput;
  on(type: 'change', f: () => void): () => void;
  on(type: 'match', f: (m: OnlineMatchLike) => void): () => void;
  host(name: string): Promise<void>;
  join(code: string, name: string): Promise<void>;
  leave(): void;
  setReady(on: boolean): void;
  setColour(c: number): void;
  canWear(c: number): boolean;
  set(change: { map?: string; seconds?: number; mode?: 'all' | 'teams'; bots?: number; botLevel?: 0 | 1 | 2 | 3 }): void;
  kick(id: number): void;
  start(): boolean;
  closeMatch(): void;
  rematch(): void;
  makeInvite(name?: string): Promise<string | null>;
  acceptInvite(text: string, name: string): Promise<string | null>;
  acceptReply(text: string): Promise<boolean>;
}

/** Dress the network's lobby up as what the Online page wants. */
export function lobbyModel(net: NetLobby): LobbyModel {
  const seats = (): LobbySeat[] => {
    const s = net.state;
    return s.players.map((p) => ({
      id: String(p.id), name: p.name, colour: p.colour, who: p.me ? 'you' : 'friend', ready: p.ready || p.host,
      note: p.host ? 'Host' : p.ping ? `${p.ping} ms away` : 'Just arrived',
    }));
  };
  return {
    get state() { const s = net.state.status; return s === 'idle' ? 'closed' : s === 'opening' || s === 'joining' ? 'opening' : s === 'playing' ? 'starting' : 'open'; },
    get status() { const s = net.state, me = s.players.find((p) => p.me); if (s.role === 'guest' && me && s.notice === `${me.name} is here.`) return me.ready ? 'You are in. The host starts the match.' : 'You are in. Say when you are ready.'; return s.notice || (s.status === 'lobby' && s.role === 'host' ? s.why : ''); },
    get error() { return net.state.error; },
    get isHost() { return net.state.role === 'host'; },
    get code() { return net.state.code; },
    get link() { return net.state.link; },
    get seats() { return seats(); },
    get mapId() { return net.state.settings.map; },
    get quick() { return net.state.settings.seconds < PARAMS.matchSeconds; },
    get teams() { return net.state.settings.mode === 'teams'; },
    get computers() { return Math.min(net.state.settings.bots, 4 - net.state.players.length); },
    get level() { return net.state.settings.botLevel; },
    get canStart() { return net.state.canStart; },
    setRead: (f) => { net.read = f; },
    host: (name) => void net.host(name),
    join: (code, name) => void net.join(code, name),
    leave: () => net.leave(),
    setReady: (on) => net.setReady(on),
    setColour: (c) => net.setColour(c),
    canWear: (c) => net.canWear(c),
    kick: (id) => net.kick(+id),
    setMap: (map) => net.set({ map }),
    setQuick: (on) => net.set({ seconds: on ? QUICK.matchSeconds : PARAMS.matchSeconds }),
    setTeams: (on) => net.set({ mode: on ? 'teams' : 'all' }),
    setComputers: (bots) => net.set({ bots }),
    setLevel: (n) => net.set({ botLevel: n as 0 | 1 | 2 | 3 }),
    start: () => void net.start(),
    backToRoom: () => net.closeMatch(),
    rematch: () => net.rematch(),
    makeInvite: (name) => net.makeInvite(name),
    acceptInvite: (text, name) => net.acceptInvite(text, name),
    acceptReply: (text) => net.acceptReply(text),
    onChange: (f) => net.on('change', () => f()),
    onStart: (f) => net.on('match', f),
  };
}
