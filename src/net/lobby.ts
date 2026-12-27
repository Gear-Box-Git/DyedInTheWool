/**
 * The room where players gather before a match. One player hosts; everyone else has one line, to the host.
 *
 *   const lobby = new Lobby({ makeBot, read: () => stick });
 *   lobby.on('change', draw);  lobby.on('match', (m) => play(m));
 *   await lobby.host('Ann');           // lobby.state.code, lobby.state.link
 *   await lobby.join('BKRTW', 'Bob');
 *
 * Methods never throw. What went wrong is in state.error, in words fit for the screen.
 */
import type { RamInput } from '../contracts.ts';
import { BrokerClient, brokerFrom, PUBLIC_BROKER, type Note } from './broker.ts';
import { Conn, RtcLink, STUN } from './link.ts';
import type { MakeBot, Wire } from './lockstep.ts';
import { OnlineMatch } from './match.ts';
import {
  cleanName, configOf, defaults, free, gamePrint, newCode, obj, openLetter, plan, readCode, readPlayers, readSettings, readStart,
  sealLetter, settle, type Player, type Settings, type Start,
} from './room.ts';
import { Ticker } from './ticker.ts';
import { MAX_SEATS, PROTOCOL } from './wire.ts';

/** Where a friend can open the game if this copy runs from a file on disk. */
export const HOME = 'https://gear-box-git.github.io/DyedInTheWool/';
const COUNTDOWN = 3000;
const BROKER_DOWN = 'No code today: the service that hands them out is not answering. Use “Invite by text instead”, or go back and try again in a minute.';
const OLD = 'You two have different versions of the game. Both reload the page, or fetch the newest file, and try again.';
const NO_ROAD = 'The two of you found each other, but your networks will not allow a direct line. If one of you switches network, say from wifi to mobile data, it often works.';
const NO_RTC = 'This browser cannot talk straight to another one, and online play needs that. Try an up to date Chrome, Edge, Firefox or Safari.';
const LINE_GONE = 'The line to the host is gone. Check your connection, then join again with the same code.';
const NO_CODE = 'That is not a room code. A code is five letters without vowels, such as BKRTW.';

export type LobbyStatus = 'idle' | 'opening' | 'joining' | 'lobby' | 'playing';
export interface LobbyState {
  status: LobbyStatus;
  role: 'host' | 'guest' | null;
  /** '' if there is none (yet). */
  code: string;
  link: string;
  /** This player's id in `players`, or -1. */
  me: number;
  players: (Player & { host: boolean; me: boolean })[];
  settings: Settings;
  /** What is going on, for example while joining. */
  notice: string;
  error: string;
  /** Host: may start() be pressed? If not, `why` says what is missing. */
  canStart: boolean;
  why: string;
}
export interface LobbyOptions {
  makeBot: MakeBot;
  /** The local stick, right now. May be replaced at any time through lobby.read. */
  read?: () => RamInput;
  /** Goes into the local seat's driver. */
  device?: string;
  broker?: string;
  ice?: RTCIceServer[];
}
interface Events { change: LobbyState; match: OnlineMatch }

interface Member { player: Player; conn: Conn }

export class Lobby {
  /** The running or just finished match, until closeMatch() or the next one. */
  match: OnlineMatch | null = null;
  read: () => RamInput;

  private readonly o: LobbyOptions;
  private readonly brokerUrl: string;
  private readonly ice: RTCIceServer[];
  private readonly listeners: { [K in keyof Events]: Set<(v: Events[K]) => void> } = { change: new Set(), match: new Set() };
  private status: LobbyStatus = 'idle';
  private role: 'host' | 'guest' | null = null;
  private code = '';
  private me = -1;
  private players: Player[] = [];
  private settings: Settings = defaults();
  private notice = '';
  private error = '';
  private name = 'Shepherd';
  private print = '';
  /** Goes up on every host, join and leave, so that late answers to an earlier attempt are ignored. */
  private era = 0;
  private broker: BrokerClient | null = null;
  private ticker: Ticker | null = null;
  private round = 0;
  private lastShare = 0;
  /** The others have not been told about the latest change yet. */
  private untold = false;
  /** Rematch was pressed: start as soon as everyone is ready (host), or say ready (guest). */
  private eager = false;
  /** Guest: has asked for a match. A start signal out of the blue is ignored. */
  private willing = false;
  // Host.
  private members = new Map<number, Member>();
  private nextId = 1;
  /** Lines still being laid, by the sender's id and connection, or by invite. */
  private readonly laying = new Map<string, RtcLink>();
  // Guest.
  private up: Conn | null = null;
  private readonly onHide = () => this.leave();

  constructor(o: LobbyOptions) {
    this.o = o;
    this.read = o.read ?? (() => ({ x: 0, y: 0, bell: false }));
    this.brokerUrl = o.broker ?? brokerFrom(typeof location === 'undefined' ? '' : location.search);
    this.ice = o.ice ?? STUN;
  }

  on<K extends keyof Events>(type: K, f: (v: Events[K]) => void): () => void {
    this.listeners[type].add(f);
    return () => { this.listeners[type].delete(f); };
  }
  private emit<K extends keyof Events>(type: K, v: Events[K]): void {
    for (const f of [...this.listeners[type]]) f(v);
  }
  private changed(): void {
    this.emit('change', this.state);
  }

  get state(): LobbyState {
    const why = this.role === 'host' ? this.obstacle() : 'The host starts the match.';
    return {
      status: this.status, role: this.role, code: this.code, link: this.code ? this.linkFor(this.code) : '', me: this.me,
      players: this.players.map((p) => ({ ...p, host: p === this.players[0], me: p.id === this.me })),
      settings: { ...this.settings }, notice: this.notice, error: this.error, canStart: why === '', why,
    };
  }
  private linkFor(code: string): string {
    const l = location, own = l.protocol === 'http:' || l.protocol === 'https:';
    const query = this.brokerUrl === PUBLIC_BROKER ? '' : `?broker=${encodeURIComponent(this.brokerUrl)}`;
    return `${own ? l.origin + l.pathname : HOME}${query}#join=${code}`;
  }
  /** The code in an address such as ...#join=BKRTW, if any. */
  static codeIn(address: string): string | null {
    return address.includes('#join=') ? readCode(address) : null;
  }

  // ---- opening and closing -----------------------------------------------------------------------------------

  private begin(role: 'host' | 'guest', name: string, status: LobbyStatus): number {
    this.leave();
    this.role = role;
    this.status = status;
    this.error = '';
    this.name = cleanName(name);
    this.print ||= gamePrint(this.o.makeBot);
    this.ticker = new Ticker(25, () => this.pump());
    if (typeof addEventListener === 'function') addEventListener('pagehide', this.onHide);
    return this.era;
  }

  /** Open a room. If the code service is down there is still a room, only without a code: use makeInvite(). */
  async host(name: string): Promise<void> {
    const era = this.begin('host', name, 'opening');
    this.me = 0;
    this.players = [{ id: 0, name: this.name, colour: 0, ready: true, ping: 0 }];
    this.settings = defaults();
    this.notice = 'Opening the gate.';
    this.changed();
    for (let tries = 0; tries < 5; tries++) {
      const code = newCode();
      const got = await this.reach('ditw-' + code.toLowerCase(), (n) => this.hostNote(n));
      if (era !== this.era) return;
      if (got === 'taken') continue;
      this.status = 'lobby';
      this.code = got === 'ready' ? code : '';
      this.notice = got === 'ready' ? '' : BROKER_DOWN;
      this.changed();
      return;
    }
    this.status = 'lobby';
    this.notice = BROKER_DOWN;
    this.changed();
  }

  private reach(id: string, onNote: (n: Note) => void): Promise<'ready' | 'taken' | 'down'> {
    return new Promise((ok) => {
      const b = new BrokerClient(this.brokerUrl, id);
      this.broker = b;
      b.onNote = onNote;
      b.onReady = () => ok('ready');
      b.onTaken = () => ok('taken');
      b.onFail = () => ok('down');
    });
  }

  /** Enter somebody's room. Settles when inside, or when it has failed (state.error). */
  async join(code: string, name: string): Promise<void> {
    const tidy = readCode(code), era = this.begin('guest', name, 'joining');
    if (!tidy) { this.fail(NO_CODE); return; }
    this.code = tidy;
    this.notice = 'Looking for the room.';
    this.changed();
    const host = 'ditw-' + tidy.toLowerCase(), line = 'dc_' + Math.random().toString(36).slice(2);
    const link = this.newLink();
    if (!link) { this.fail('This browser cannot open a direct line. Online play needs WebRTC.'); return; }
    this.laying.set(line, link);
    const got = await this.reach('ditw-g-' + Math.random().toString(36).slice(2, 12), (n) => {
      if (n.src !== host || this.up?.link.open) return;
      const p = obj(n.payload);
      if (n.type === 'EXPIRE') this.fail('Nobody answers to that code. Check the letters, or ask your friend whether the room is still open.');
      else if (n.type === 'ANSWER' && p?.connectionId === line) {
        const sdp = obj(p.sdp)?.sdp;
        if (typeof sdp !== 'string' || link.pc.signalingState !== 'have-local-offer') return;
        this.notice = 'Found it. Laying a line.';
        this.changed();
        link.accept(sdp).catch(() => { if (era === this.era) this.fail(NO_ROAD); });
      } else if (n.type === 'CANDIDATE' && p?.connectionId === line && obj(p.candidate)) link.candidate(p.candidate as RTCIceCandidateInit);
    });
    if (era !== this.era) return;
    if (got !== 'ready') {
      this.fail('The service that looks up codes is not answering. Try again in a minute, or ask your friend for an invitation text and paste it below.');
      return;
    }
    // The host can only place a candidate once it has the offer, so none may go out before it.
    let early: RTCIceCandidateInit[] | null = [];
    const pass = (c: RTCIceCandidateInit) => this.broker?.send('CANDIDATE', host, { candidate: c, type: 'data', connectionId: line });
    link.onCandidate = (c) => { if (early) early.push(c); else pass(c); };
    const done = this.greet(link, era, 25000);
    try {
      const sdp = await link.offer();
      if (era !== this.era) return;
      this.broker?.send('OFFER', host, { sdp: { type: 'offer', sdp }, type: 'data', connectionId: line, label: line, serialization: 'raw', reliable: true });
      early.forEach(pass);
      early = null;
    } catch {
      if (era === this.era) this.fail(NO_RTC);
    }
    await done;
  }

  /** Null where the browser has no WebRTC, or has it switched off. */
  private newLink(): RtcLink | null {
    try { return new RtcLink(this.ice); } catch { return null; }
  }
  /** Guest: once the line is open say hello, and wait to be let in. */
  private greet(link: RtcLink, era: number, ms: number): Promise<void> {
    return new Promise((ok) => {
      const conn = new Conn(link), stop = this.on('change', () => { if (this.era !== era || this.status !== 'joining') { stop(); clearTimeout(t); ok(); } });
      const t = setTimeout(() => { if (this.era === era && this.status === 'joining') this.fail(link.pc.remoteDescription ? NO_ROAD : 'The room does not answer. Ask your friend whether it is still open, then try again.'); }, ms);
      link.onOpen = () => {
        if (this.era !== era) { link.close(); return; }
        this.up = conn;
        conn.onText = (s) => this.guestText(s);
        conn.onBytes = (b) => this.match?.lockstep.receive(0, b);
        conn.text(JSON.stringify({ t: 'hello', v: PROTOCOL, print: this.print, name: this.name }));
      };
      conn.onClose = () => {
        if (this.era !== era) return;
        const was = this.status;
        this.match?.lockstep.hostLeft();
        this.fail(was === 'joining' ? NO_ROAD : LINE_GONE);
      };
    });
  }

  private fail(text: string): void {
    this.shut();
    this.error = text;
    this.changed();
  }

  /** Leave the room, or close it if it is yours. A running match goes on for the others if you are a guest. */
  leave(): void {
    const had = this.role;
    const bye = JSON.stringify({ t: 'bye' });
    this.up?.text(bye);
    for (const m of this.members.values()) m.conn.text(bye);
    this.shut();
    if (had) this.changed();
  }
  private shut(): void {
    this.era++;
    this.broker?.close();
    this.broker = null;
    this.ticker?.stop();
    this.ticker = null;
    if (typeof removeEventListener === 'function') removeEventListener('pagehide', this.onHide);
    const lines = [...this.members.values()].map((m) => m.conn);
    if (this.up) lines.push(this.up);
    for (const l of this.laying.values()) l.close();
    this.laying.clear();
    // Give the goodbye a moment to get out of the door.
    for (const c of lines) { c.onText = c.onBytes = c.onClose = () => {}; setTimeout(() => c.close(), 200); }
    this.members.clear();
    this.up = null;
    this.match?.stop('You have left the match.');
    this.role = null;
    this.status = 'idle';
    this.code = this.notice = this.error = '';
    this.me = -1;
    this.players = [];
    this.eager = this.willing = this.untold = false;
  }

  // ---- invites without any server ------------------------------------------------------------------------------

  /** Host: a text to send to one friend by any messenger. Opens a room first if there is none. Null on failure. */
  async makeInvite(name = this.name): Promise<string | null> {
    if (this.role !== 'host') {
      this.begin('host', name, 'lobby');
      this.me = 0;
      this.players = [{ id: 0, name: this.name, colour: 0, ready: true, ping: 0 }];
      this.settings = defaults();
    }
    const era = this.era, open = [...this.laying.keys()].filter((k) => k.startsWith('i:'));
    if (open.length >= 6) { this.laying.get(open[0])!.close(); this.laying.delete(open[0]); }
    const id = Math.random().toString(36).slice(2, 10), link = this.newLink();
    if (!link) { this.error = 'This browser cannot open a direct line. Online play needs WebRTC.'; this.changed(); return null; }
    this.laying.set('i:' + id, link);
    this.receive(link, 'i:' + id);
    try {
      await link.offer();
      const sdp = await link.gathered();
      if (era !== this.era) return null;
      this.changed();
      return await sealLetter({ kind: 'o', v: PROTOCOL, print: this.print, id, sdp });
    } catch {
      this.error = NO_RTC;
      this.changed();
      return null;
    }
  }
  /** Guest: hand in the invitation, get back the reply to send to the host. Then wait: state turns to 'lobby'. */
  async acceptInvite(text: string, name: string): Promise<string | null> {
    const era = this.begin('guest', name, 'joining');
    this.notice = 'Reading the invitation.';
    this.changed();
    const l = await openLetter(text);
    if (era !== this.era) return null;
    if (l?.kind !== 'o') { this.fail(l ? 'That is a reply. It goes to whoever sent the invitation.' : 'That does not look like an invitation. Copy the whole text, full stop and all.'); return null; }
    if (l.v !== PROTOCOL || l.print !== this.print) { this.fail(OLD); return null; }
    const link = this.newLink();
    if (!link) { this.fail('This browser cannot open a direct line. Online play needs WebRTC.'); return null; }
    this.laying.set('up', link);
    // People take their time with copying and pasting.
    void this.greet(link, era, 15 * 60000);
    try {
      await link.answer(l.sdp);
      const sdp = await link.gathered();
      if (era !== this.era) return null;
      this.notice = 'Send the reply back and wait here.';
      this.changed();
      return await sealLetter({ kind: 'a', v: PROTOCOL, print: this.print, id: l.id, sdp });
    } catch {
      if (era === this.era) this.fail('That invitation is damaged. Ask for a new one.');
      return null;
    }
  }
  /** Host: hand in a friend's reply. True if it fits an open invitation; they appear in the room shortly after. */
  async acceptReply(text: string): Promise<boolean> {
    const era = this.era, l = await openLetter(text), link = l && this.laying.get('i:' + l.id);
    if (era !== this.era || this.role !== 'host') return false;
    this.error = !l ? 'That does not look like a reply. Copy the whole text, full stop and all.'
      : l.kind !== 'a' ? 'That is an invitation, not a reply. Your friend pastes it into their game and sends back what comes out.'
        : l.v !== PROTOCOL || l.print !== this.print ? OLD
          : !link || link.pc.signalingState !== 'have-local-offer' ? 'That reply belongs to an older invitation. Send a new one.' : '';
    if (!this.error) await link!.accept(l!.sdp).catch(() => { this.error = 'That reply is damaged. Ask for it again.'; });
    if (era !== this.era) return false;
    if (!this.error) {
      const key = 'i:' + l!.id;
      setTimeout(() => {
        if (this.era !== era || this.laying.get(key) !== link) return;
        this.laying.delete(key);
        link!.close();
        this.error = NO_ROAD;
        this.changed();
      }, 25000);
    }
    this.changed();
    return this.error === '';
  }

  // ---- host: letting people in -----------------------------------------------------------------------------------

  private hostNote(n: Note): void {
    const p = obj(n.payload), line = p?.connectionId;
    if (typeof line !== 'string' || line.length > 64) return;
    const key = `b:${n.src}/${line}`, link = this.laying.get(key);
    if (n.type === 'CANDIDATE') { if (link && obj(p!.candidate)) link.candidate(p!.candidate as RTCIceCandidateInit); return; }
    const sdp = obj(p!.sdp)?.sdp;
    if (n.type !== 'OFFER' || link || typeof sdp !== 'string' || this.laying.size >= 16) return;
    const l = this.newLink();
    if (!l) return;
    this.laying.set(key, l);
    this.receive(l, key);
    l.onCandidate = (c) => this.broker?.send('CANDIDATE', n.src, { candidate: c, type: 'data', connectionId: line });
    setTimeout(() => { if (this.laying.get(key) === l) { this.laying.delete(key); l.close(); } }, 25000);
    l.answer(sdp).then(
      (a) => this.broker?.send('ANSWER', n.src, { sdp: { type: 'answer', sdp: a }, type: 'data', connectionId: line }),
      () => { this.laying.delete(key); l.close(); },
    );
  }

  /** Somebody is at the door. They get in once they have said a proper hello. */
  private receive(link: RtcLink, key: string): void {
    const conn = new Conn(link), era = this.era;
    let member: Member | null = null;
    link.onOpen = () => {
      // Out of `laying` from here on; whoever says nothing useful for ten seconds is shown out.
      this.laying.delete(key);
      if (this.era !== era) { link.close(); return; }
      setTimeout(() => { if (!member) conn.close(); }, 10000);
    };
    conn.onText = (s) => {
      if (this.era !== era) return;
      const m = parse(s, 2000);
      if (!m) return;
      if (member) { this.hostText(member, m); return; }
      if (m.t !== 'hello') return;
      const no = m.v !== PROTOCOL || m.print !== this.print ? 'version' : this.players.length >= MAX_SEATS ? 'full' : this.match && !this.match.over ? 'busy' : '';
      if (no) {
        conn.text(JSON.stringify({ t: 'no', why: no }));
        setTimeout(() => conn.close(), 500);
        return;
      }
      const player: Player = { id: this.nextId++, name: cleanName(m.name), colour: this.players.length, ready: false, ping: 0 };
      member = { player, conn };
      this.members.set(player.id, member);
      this.players.push(player);
      settle(this.players, this.settings.mode);
      conn.onBytes = (b) => {
        const seat = this.seatOf(player.id);
        if (seat > 0) this.match!.lockstep.receive(seat, b);
      };
      conn.text(JSON.stringify({ t: 'in', id: player.id }));
      this.error = '';
      this.notice = `${player.name} is here.`;
      this.share();
    };
    conn.onClose = () => { this.laying.delete(key); if (member && this.era === era) this.lose(member, `${member.player.name} has gone.`); };
  }
  private seatOf(id: number): number {
    return this.match ? this.match.config.seats.findIndex((s) => s.driver.kind === 'remote' && s.driver.peer === String(id)) : -1;
  }

  private hostText(m: Member, q: Record<string, unknown>): void {
    const p = m.player;
    if (q.t === 'bye') { this.lose(m, `${p.name} has left.`); return; }
    if (q.t === 'quit') {
      // Out of the match, still in the room.
      const seat = this.seatOf(p.id);
      if (seat > 0 && this.match && !this.match.over) { this.match.lockstep.drop(seat); this.notice = `${p.name} has left the match. A computer ram has the flock.`; this.share(); }
    } else if (q.t === 'me') {
      if (typeof q.name === 'string') p.name = cleanName(q.name);
      if (typeof q.colour === 'number' && free(this.players, this.settings.mode, p.id, q.colour)) p.colour = q.colour;
      if (typeof q.ready === 'boolean') p.ready = q.ready;
      this.share();
    }
  }
  private lose(m: Member, text: string): void {
    if (!this.members.delete(m.player.id)) return;
    const seat = this.seatOf(m.player.id);
    this.players = this.players.filter((p) => p !== m.player);
    m.conn.onText = m.conn.onBytes = m.conn.onClose = () => {};
    setTimeout(() => m.conn.close(), 200);
    if (seat > 0 && this.match && !this.match.over) {
      this.match.lockstep.drop(seat);
      text += ' A computer ram has the flock now.';
    }
    this.notice = text;
    this.share();
  }
  /** Host: tell everyone how the room looks now. */
  private share(): void {
    this.untold = true;
    if (performance.now() - this.lastShare > 80) this.tellAll();
    this.changed();
  }
  private tellAll(): void {
    this.untold = false;
    this.lastShare = performance.now();
    const s = JSON.stringify({ t: 'room', players: this.players, settings: this.settings, notice: this.notice });
    for (const m of this.members.values()) m.conn.text(s);
  }

  // ---- what players can do ------------------------------------------------------------------------------------------

  private tell(change: { name?: string; colour?: number; ready?: boolean }): void {
    const p = this.players.find((q) => q.id === this.me);
    if (!p) return;
    if (this.role === 'guest') { this.up?.text(JSON.stringify({ t: 'me', ...change })); return; }
    if (change.name !== undefined) p.name = change.name;
    if (change.colour !== undefined && free(this.players, this.settings.mode, p.id, change.colour)) p.colour = change.colour;
    this.share();
  }
  setName(name: string): void { this.name = cleanName(name); this.tell({ name: this.name }); }
  /** Nothing happens if somebody else has that colour. In a team match 0 and 1 are the teams, two rams each at most. */
  setColour(colour: number): void { this.tell({ colour }); }
  /** For guests. The host is ready by definition. */
  setReady(ready: boolean): void { this.willing = ready; this.tell({ ready }); }
  /** After a match: back to the room, and on to the next one as soon as everybody wants it. */
  rematch(): void {
    this.closeMatch();
    if (this.role === 'guest') this.setReady(true);
    else { this.eager = true; this.changed(); }
  }
  /** Is this colour free for me? */
  canWear(colour: number): boolean { return free(this.players, this.settings.mode, this.me, colour); }

  /** Host: change the map, length, mode or computer rams. Values that make no sense are ignored. */
  set(change: Partial<Settings>): void {
    const s = readSettings({ ...this.settings, ...change });
    if (this.role !== 'host' || !s) return;
    this.eager = false;
    this.settings = s;
    settle(this.players, s.mode);
    this.share();
  }
  /** Host: show somebody out. */
  kick(id: number): void {
    const m = this.members.get(id);
    if (!m) return;
    m.conn.text(JSON.stringify({ t: 'no', why: 'kicked' }));
    this.lose(m, `${m.player.name} was shown out.`);
  }

  private obstacle(): string {
    if (this.status === 'opening') return 'Just a moment.';
    if (this.match && !this.match.over) return 'A match is on.';
    if (this.members.size === 0) return this.code ? 'Nobody else is here yet. Send a friend the link.' : 'Nobody else is here yet.';
    const slow = this.players.filter((p) => p !== this.players[0] && !p.ready).map((p) => p.name);
    if (slow.length) return `Waiting for ${slow.join(' and ')} to be ready.`;
    const p = plan(this.players, this.settings, 0, 1, 0);
    return typeof p === 'string' ? p : '';
  }
  /** Host: begin, or begin again after a match. Everybody gets a 'match' event with a three second countdown. */
  start(): boolean {
    if (this.role !== 'host' || this.obstacle()) return false;
    this.eager = false;
    this.round = (this.round + 1) & 255;
    const s = plan(this.players, this.settings, this.round, 1 + Math.floor(Math.random() * 0x7ffffffe), COUNTDOWN) as Start;
    const wires = new Map<number, Wire>();
    s.seats.forEach((q, i) => {
      const m = this.members.get(q.who);
      if (!m) return;
      wires.set(i, m.conn);
      m.conn.text(JSON.stringify({ t: 'start', ...s }));
    });
    this.play(s, wires);
    for (const p of this.players) p.ready = p === this.players[0];
    this.share();
    return true;
  }
  private play(s: Start, wires: Map<number, Wire>): void {
    const host = this.role === 'host', seat = s.seats.findIndex((q) => q.who === this.me);
    if (this.match) this.match.onEnd = () => {};
    const m = (this.match = new OnlineMatch({
      config: configOf(s, this.me, this.o.device ?? 'online'), seat, wires, host, round: s.round, read: () => this.read(), makeBot: this.o.makeBot,
      startIn: Math.max(0, s.countdown - (host ? 0 : this.up!.rtt / 2)),
    }));
    this.status = 'playing';
    this.notice = '';
    m.lockstep.onDrop = (gone) => {
      const d = m.config.seats[gone].driver, who = d.kind === 'remote' ? this.members.get(Number(d.peer)) : undefined;
      if (!who) return;
      who.conn.text(JSON.stringify({ t: 'no', why: 'silent' }));
      this.lose(who, `${who.player.name} went silent.`);
    };
    this.emit('match', m);
    this.changed();
  }
  /** Back to the room. In the middle of a match: a guest hands the ram to the computer, a host ends it for all. */
  closeMatch(): void {
    const m = this.match;
    if (!m) return;
    if (!m.over) {
      if (this.role === 'guest') this.up?.text('{"t":"quit"}');
      else for (const q of this.members.values()) q.conn.text('{"t":"stop"}');
      m.onEnd = () => {};
      m.stop('You have left the match.');
    }
    // The host's sticks for the last few ticks may still be on their way to the others, so the beat goes on a little.
    if (this.role) this.status = 'lobby';
    this.changed();
  }

  // ---- guest: hearing from the host -----------------------------------------------------------------------------------

  private guestText(s: string): void {
    const m = parse(s, 6000);
    if (!m) return;
    if (m.t === 'in' && typeof m.id === 'number' && this.me < 0) this.me = m.id;
    else if (m.t === 'no') {
      const why: Record<string, string> = {
        version: OLD, full: 'That room is full. Four rams is the limit, so somebody has to leave first.', busy: 'They are in the middle of a match. Try again when it is over.',
        kicked: 'The host has shown you out of the room.', silent: 'Your line was silent for too long. A computer ram has your flock now. You can join again with the same code after this match.',
      };
      const text = why[String(m.why)] ?? 'The host would not let you in.';
      this.match?.stop(text);
      this.fail(text);
    } else if (m.t === 'bye') {
      this.match?.lockstep.hostLeft();
      this.fail('The host has closed the room. Ask for a new link if you want to go on.');
    } else if (this.me < 0) return;
    else if (m.t === 'room') {
      const players = readPlayers(m.players), settings = readSettings(m.settings);
      if (!players || !settings || !players.some((p) => p.id === this.me)) return;
      this.players = players;
      this.settings = settings;
      this.notice = m.notice === '' ? '' : cleanNotice(m.notice);
      if (this.status === 'joining') this.status = 'lobby';
      // The code service has done its part.
      this.broker?.close();
      this.broker = null;
      this.laying.clear();
      this.changed();
    } else if (m.t === 'start') {
      const start = readStart(m);
      // Building a field is hard work, so nobody may order one who was not asked to.
      if (!start || !this.up || !this.willing || !start.seats.some((q) => q.who === this.me)) return;
      this.willing = false;
      this.play(start, new Map([[0, this.up]]));
    } else if (m.t === 'stop') {
      this.match?.stop('The host has ended the match for everyone.');
      this.changed();
    }
  }

  private pump(): void {
    const now = performance.now();
    this.broker?.pump(now);
    this.up?.pump();
    for (const m of this.members.values()) m.conn.pump();
    const was = this.match?.over;
    this.match?.pump();
    if (this.match && !was && this.match.over) this.changed();
    if (this.role === 'host' && this.eager && this.status === 'lobby' && !this.obstacle()) this.start();
    if (this.untold && now - this.lastShare > 80) this.tellAll();
    if (this.role === 'host' && now - this.lastShare > 2000 && this.members.size) {
      let news = false;
      for (const m of this.members.values()) {
        const ping = Math.round(m.conn.rtt);
        if (Math.abs(ping - m.player.ping) > 4) { m.player.ping = ping; news = true; }
        // Nothing at all for this long, not even a ping: the line is dead though nobody has said so.
        if (now - m.conn.heard > 20000) { this.lose(m, `${m.player.name} went silent.`); return; }
      }
      if (news && this.status === 'lobby') this.share();
      else this.lastShare = now;
    }
    if (this.up && this.status !== 'joining' && now - this.up.heard > 20000) { this.match?.lockstep.hostLeft(); this.fail(LINE_GONE); }
  }
}

function parse(s: string, limit: number): Record<string, unknown> | null {
  if (s.length > limit) return null;
  try { return obj(JSON.parse(s)); } catch { return null; }
}
/** The host's words are a stranger's words: keep them short and plain. */
function cleanNotice(v: unknown): string {
  return typeof v === 'string' ? v.slice(0, 120).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '') : '';
}
