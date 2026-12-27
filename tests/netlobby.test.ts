import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startBroker, type Broker } from '../scripts/netbroker.ts';
import { createBot } from '../src/game/bots.ts';
import { Lobby, type LobbyState } from '../src/net/lobby.ts';
import type { RtcLink } from '../src/net/link.ts';
import { Rng } from '../src/sim/rng.ts';

/** Just enough of WebRTC to join two lobbies in one process: the "description" is a number under which the other end is found. */
class Channel {
  readyState = 'connecting';
  binaryType = '';
  bufferedAmount = 0;
  other: Channel | null = null;
  onopen = () => {};
  onclose = () => {};
  onmessage = (_: { data: unknown }) => {};
  send(d: string | Uint8Array): void {
    const data = typeof d === 'string' ? d : d.slice().buffer;
    queueMicrotask(() => { if (this.other?.readyState === 'open') this.other.onmessage({ data }); });
  }
  shut(): void { if (this.readyState !== 'closed') { this.readyState = 'closed'; queueMicrotask(() => this.onclose()); } }
}
const known = new Map<string, FakePc>();
class FakePc {
  readonly channels: Channel[] = [];
  signalingState = 'stable';
  connectionState = 'new';
  iceGatheringState = 'complete';
  localDescription: { sdp: string } | null = null;
  remoteDescription: { sdp: string } | null = null;
  onicecandidate = () => {};
  onconnectionstatechange = () => {};
  readonly name = 'sdp' + (known.size + 1);
  constructor() { known.set(this.name, this); }
  createDataChannel(): Channel { const c = new Channel(); this.channels.push(c); return c; }
  addEventListener(): void {}
  async createOffer() { return { type: 'offer', sdp: this.name }; }
  async createAnswer() { return { type: 'answer', sdp: this.name }; }
  async setLocalDescription(d: { type: string; sdp: string }) { this.localDescription = d; this.signalingState = d.type === 'offer' ? 'have-local-offer' : 'stable'; }
  async setRemoteDescription(d: { type: string; sdp: string }) {
    const o = known.get(d.sdp);
    if (!o) throw new Error('bad sdp');
    this.remoteDescription = d;
    if (d.type !== 'answer') return;
    this.signalingState = 'stable';
    setTimeout(() => this.channels.forEach((c, i) => {
      const e = o.channels[i];
      c.other = e; e.other = c; c.readyState = e.readyState = 'open'; c.onopen(); e.onopen();
    }), 1);
  }
  async addIceCandidate(c: unknown) { if (!c || typeof c !== 'object') throw new Error('bad'); }
  close(): void { for (const c of this.channels) { c.other?.shut(); c.shut(); } }
}

let broker: Broker;
const open: Lobby[] = [];
beforeEach(async () => {
  vi.stubGlobal('RTCPeerConnection', FakePc);
  vi.stubGlobal('location', { protocol: 'https:', origin: 'https://gear-box-git.github.io', pathname: '/DyedInTheWool/', search: '' });
  broker = await startBroker(0, { expire: 60 });
});
afterEach(() => { for (const l of open.splice(0)) l.leave(); broker.close(); vi.unstubAllGlobals(); });
const make = () => { const l = new Lobby({ makeBot: createBot, broker: `ws://localhost:${broker.port}/peerjs`, read: () => ({ x: 100, y: 0, bell: false }) }); open.push(l); return l; };
const nap = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const until = async (f: () => unknown, what = 'it') => { for (let i = 0; i < 600; i++) { if (f()) return; await nap(10); } throw new Error('never: ' + what + ' ' + JSON.stringify(open.map((l) => l.state))); };
const room = async (n: number) => {
  const h = make(); await h.host('Ann');
  const g: Lobby[] = [];
  for (let i = 1; i < n; i++) { const l = make(); await l.join(h.state.code, 'Guest' + i); expect(l.state.error).toBe(''); g.push(l); }
  return [h, ...g];
};
/** What the lobby keeps to itself, for playing the villain. */
type Guts = { up: { link: RtcLink } | null; members: Map<number, { conn: { link: RtcLink } }>; laying: Map<string, unknown> };
const guts = (l: Lobby) => l as unknown as Guts;
const start = async (all: Lobby[]) => { for (const g of all.slice(1)) g.setReady(true); await until(() => all[0].state.canStart, 'ready'); expect(all[0].start()).toBe(true); await until(() => all.every((l) => l.match && !l.match.over), 'match'); };

const junk = (rng: Rng): unknown => {
  const all: unknown[] = [null, true, -1, 0, 1, 2, 3, 0.5, 1e308, NaN, '', '<img src=x onerror=alert(1)>', '__proto__', 'x'.repeat(900), [], {}, [[[]]], { id: 1 }, Array(200).fill({}), 'home-hill', 'teams'];
  return all[rng.int(all.length)];
};
const HOLDS = { hello: ['v', 'print', 'name'], me: ['name', 'colour', 'ready'], quit: [], bye2: [], in: ['id'], room: ['players', 'settings', 'notice'], start: ['round', 'map', 'seconds', 'seed', 'level', 'countdown', 'seats'], stop2: [], toString: ['x'] } as Record<string, string[]>;
const nonsense = (rng: Rng, good: Record<string, unknown>[]): string => {
  const kinds = Object.keys(HOLDS), k = rng.int(10);
  if (k === 0) return '{"t":'; if (k === 1) return JSON.stringify(junk(rng)); if (k === 2) return '['.repeat(1500);
  // A proper message with one thing wrong gets further than pure noise.
  const m: Record<string, unknown> = k < 7 && good.length ? structuredClone(good[rng.int(good.length)]) : { t: kinds[rng.int(kinds.length)] };
  const keys = [...(HOLDS[String(m.t)] ?? []), ...Object.keys(m).filter((q) => q !== 't')];
  for (let i = 0; i <= rng.int(3); i++) if (keys.length) m[keys[rng.int(keys.length)]] = junk(rng);
  return JSON.stringify(m);
};
const noise = (rng: Rng, round: number): Uint8Array => {
  const b = new Uint8Array(rng.int(5) ? rng.int(60) : 13 + rng.int(9000));
  for (let i = 0; i < b.length; i++) b[i] = rng.int(256);
  if (b.length > 3 && rng.int(5)) { b[0] = 1 + rng.int(8); b[1] = round; if (rng.int(2)) b[2] = rng.int(3); if (rng.int(2)) b.fill(0, 4, Math.min(16, b.length)); }
  return b;
};

describe('the lobby', () => {
  it('gives out a link that leads back here, and takes a rematch from everyone before it starts one', async () => {
    const [h, g] = await room(2);
    expect(h.state.link).toBe(`https://gear-box-git.github.io/DyedInTheWool/?broker=${encodeURIComponent(`ws://localhost:${broker.port}/peerjs`)}#join=${h.state.code}`);
    h.set({ seconds: 60, bots: 1 });
    await start([h, g]);
    h.closeMatch();
    await until(() => g.match?.over, 'stop');
    expect(g.match!.endText).toMatch(/ended the match for everyone/);
    const was = h.match;
    h.rematch(); await nap(200);
    expect(h.match).toBe(was);
    g.rematch();
    await until(() => h.match !== was && !h.match!.over && !g.match!.over, 'rematch');
    expect(h.match!.round).toBe(g.match!.round);
  }, 20000);

  it('a guest who gives up the match stays in the room, and the others play on', async () => {
    const [h, a, b] = await room(3);
    await start([h, a, b]);
    a.closeMatch();
    await until(() => h.match!.lockstep.gone[1] < Infinity, 'hand-over');
    expect(a.state.status).toBe('lobby');
    expect(h.state.players).toHaveLength(3);
    expect(h.match!.over || b.match!.over).toBe(false);
  }, 20000);

  it('says what is wrong, each time with something to do about it', async () => {
    const g = make();
    await g.join('hello', 'Bob'); expect(g.state.error).toMatch(/five letters/);
    await g.join('BKRTW', 'Bob'); expect(g.state.error).toMatch(/Check the letters/);
    const [h] = await room(4);
    await g.join(h.state.code, 'Bob'); expect(g.state.error).toMatch(/full/);
    broker.close(); await nap(50);
    await g.join(h.state.code, 'Bob'); expect(g.state.error).toMatch(/invitation text/);
    const lone = make(); await lone.host('Zoe');
    expect(lone.state).toMatchObject({ status: 'lobby', code: '', link: '' });
    expect(lone.state.notice).toMatch(/Invite by text/);
  }, 20000);

  const sane = (s: LobbyState) => {
    expect(s.players.length).toBeLessThanOrEqual(4);
    for (const p of s.players) { expect(p.name.length).toBeLessThanOrEqual(32); expect([0, 1, 2, 3]).toContain(p.colour); expect(typeof p.ready).toBe('boolean'); }
    expect(s.notice.length + s.error.length).toBeLessThan(400);
    expect(['all', 'teams']).toContain(s.settings.mode);
  };
  it.each([1, 2, 3])('host and good guest live through a guest who sends rubbish (%i)', async (seed) => {
    const [h, good, bad] = await room(3), rng = new Rng(seed * 77), { link } = guts(bad).up!;
    const fine = [{ t: 'me', name: 'x', colour: 2, ready: true }, { t: 'hello', v: 2, print: 'x', name: 'y' }];
    for (let k = 0; k < 60; k++) { link.send(nonsense(rng, fine), true); if (k % 6 === 0) await nap(12); sane(h.state); }
    if (guts(bad).up) { bad.setReady(true); }
    good.setReady(true);
    await until(() => h.state.canStart, 'ready after rubbish');
    h.start();
    await until(() => (h.match?.runner.sim.tick ?? 0) > 5 && good.match, 'under way');
    for (let k = 0; k < 900; k++) { link.send(noise(rng, h.match!.round), k % 2 === 0); if (k % 30 === 0) await nap(40); if (k % 60 === 0) link.send(nonsense(rng, fine), true); }
    await nap(1200);
    const t = good.match!.runner.sim.tick; await nap(1000);
    sane(h.state); sane(good.state);
    expect(h.match!.endText + good.match!.endText).toBe('');
    expect(good.match!.runner.sim.tick).toBeGreaterThan(t + 10);
  }, 40000);

  it.each([4, 5, 6])('a guest lives through a host who sends rubbish (%i)', async (seed) => {
    const [h, g] = await room(2), rng = new Rng(seed * 31), { link } = [...guts(h).members.values()][0].conn;
    const matches: unknown[] = [];
    g.on('match', (m) => matches.push(m));
    const roomy = { t: 'room', players: h.state.players, settings: h.state.settings, notice: '' };
    const startish = { t: 'start', round: 1, map: 'home-hill', seconds: 60, seed: 5, level: 1, countdown: 0, seats: [{ colour: 0, spawn: 0, name: 'a', who: 0 }, { colour: 1, spawn: 1, name: 'b', who: g.state.me }] };
    for (let k = 0; k < 40; k++) link.send(JSON.stringify(startish), true);
    await nap(50);
    expect(matches).toHaveLength(0);
    g.setReady(true); await nap(150);
    for (let k = 0; k < 40; k++) link.send(JSON.stringify(startish), true);
    await nap(50);
    expect(matches).toHaveLength(1);
    await nap(1100);
    for (let k = 0; k < 70; k++) { link.send(nonsense(rng, [roomy, startish]), true); if (k % 7 === 0) await nap(12); sane(g.state); }
    await nap(1100);
    for (let k = 0; k < 900; k++) { link.send(noise(rng, 1), true); if (k % 40 === 0) await nap(30); }
    await nap(300);
    sane(g.state);
    expect(matches.length).toBeLessThan(4);
  }, 40000);

  it('hangs up on somebody who shouts, and shuts the door on a crowd that says nothing', async () => {
    const [h, bad] = await room(2);
    for (let k = 0; k < 400; k++) guts(bad).up!.link.send('{"t":"me","ready":true}', true);
    await until(() => h.state.players.length === 1, 'hung up');
    for (let k = 0; k < 100; k++) (h as unknown as { hostNote(n: unknown): void }).hostNote({ type: 'OFFER', src: 'x' + k, payload: { connectionId: 'c' + k, sdp: { sdp: 'nothing' } } });
    expect(guts(h).laying.size).toBeLessThanOrEqual(16);
    for (const p of [null, 5, [], { connectionId: {} }, { connectionId: 'q', candidate: 7 }, { connectionId: 'q', sdp: 'x' }]) for (const type of ['OFFER', 'ANSWER', 'CANDIDATE', 'EXPIRE', 'LEAVE'])
      (h as unknown as { hostNote(n: unknown): void }).hostNote({ type, src: 'z', payload: p });
    await until(() => guts(h).laying.size === 0, 'cleared');
  }, 20000);
});
