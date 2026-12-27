import { afterEach, describe, expect, it, vi } from 'vitest';
import { startBroker, type Broker } from '../scripts/netbroker.ts';
import { BrokerClient, PUBLIC_BROKER, brokerFrom, type Note } from '../src/net/broker.ts';
import { Conn, type Link } from '../src/net/link.ts';
import { cleanName, configOf, defaults, free, gamePrint, newCode, openLetter, plan, readCode, readPlayers, readSettings, readStart, sealLetter, settle, type Player, type Start } from '../src/net/room.ts';
import { Lobby } from '../src/net/lobby.ts';
import { inflate, deflate } from '../src/net/wire.ts';

const people = (...colours: number[]): Player[] => colours.map((colour, id) => ({ id, name: 'P' + id, colour, ready: true, ping: 0 }));

describe('codes and names', () => {
  it('makes codes that are easy to read and never words', () => {
    for (let i = 0; i < 3000; i++) { const c = newCode(); expect(c).toMatch(/^[B-DF-HJKMNP-TV-XZ]{5}$/); expect(readCode(c)).toBe(c); }
  });
  it('reads codes however they are typed', () => {
    expect(readCode(' bk-rtw ')).toBe('BKRTW');
    expect(readCode('https://x.io/g/?a=1#join=BKRTW')).toBe('BKRTW');
    for (const s of ['', 'BKRT', 'BKRTWW', 'BKRT1', 'HELLO', 'ditw-bkrtw']) expect(readCode(s)).toBeNull();
  });
  it('keeps names short and harmless', () => {
    expect(cleanName('  Ann \n of\tthe  Hill ')).toBe('Ann ofthe Hill');
    expect(cleanName('\u202eevil\u200b\u0000')).toBe('evil');
    expect(cleanName('a'.repeat(5000))).toHaveLength(16);
    expect([...cleanName('🐑'.repeat(40))]).toHaveLength(16);
    expect(cleanName('Z' + '\u0351'.repeat(100)).length).toBeLessThan(5);
    for (const v of [null, 5, {}, '', '   ', '\u200b', '\u3164']) expect(cleanName(v)).toBe('Shepherd');
  });
});

describe('the room', () => {
  it('lets no two wear the same dye, unless in teams', () => {
    const p = people(0, 0, 0, 3);
    settle(p, 'all');
    expect(new Set(p.map((q) => q.colour)).size).toBe(4);
    expect(free(p, 'all', 0, p[1].colour)).toBe(false);
    settle(p, 'teams');
    expect(p.map((q) => q.colour).sort()).toEqual([0, 0, 1, 1]);
    expect(free(p.slice(0, 3), 'teams', 9, 2)).toBe(false);
  });
  it('plans seats, computer rams and starting places, and survives the post', () => {
    for (const mode of ['all', 'teams'] as const) for (let n = 1; n <= 4; n++) for (let round = 0; round < 5; round++) {
      const p = people(0, 1, 2, 3).slice(0, n), s = { ...defaults(), mode, bots: 3 };
      settle(p, mode);
      const st = plan(p, s, round, 5, 3000) as Start;
      expect(st.seats).toHaveLength(4);
      expect(new Set(st.seats.map((q) => q.spawn)).size).toBe(4);
      for (const c of mode === 'all' ? [0, 1, 2, 3] : [0, 1]) expect(st.seats.filter((q) => q.colour === c)).toHaveLength(mode === 'all' ? 1 : 2);
      expect(readStart(JSON.parse(JSON.stringify({ t: 'start', ...st })))).toEqual(st);
      const a = configOf(st, 0, 'keys'), b = configOf(st, n - 1, 'keys');
      expect(a.map).toBe(b.map);
      expect(a.seats[0].driver.kind).toBe('human');
      if (n > 1) expect(b.seats[0].driver).toEqual({ kind: 'remote', peer: '0' });
    }
    expect(plan(people(0), defaults(), 1, 1, 0)).toMatch(/somebody/);
    expect(plan(people(0, 0), { ...defaults(), mode: 'teams' }, 1, 1, 0)).toMatch(/same side/);
  });
  it('refuses nonsense from strangers', () => {
    const good = plan(people(0, 1), defaults(), 1, 5, 3000) as Start;
    expect(readStart(good)).not.toBeNull();
    const bad: unknown[] = [null, 5, [], 'x', { ...good, map: 'atlantis' }, { ...good, map: { w: 1e9 } }, { ...good, seconds: 1e9 }, { ...good, seed: 0.5 }, { ...good, seed: '5' },
      { ...good, seats: [good.seats[0]] }, { ...good, seats: Array(500).fill(good.seats[0]) }, { ...good, seats: [good.seats[0], { ...good.seats[1], colour: 77 }] },
      { ...good, seats: [good.seats[0], { ...good.seats[1], spawn: good.seats[0].spawn }] }, { ...good, level: 9 }, { ...good, countdown: 1e12 }, { ...good, round: -1 }];
    for (const b of bad) expect(readStart(b)).toBeNull();
    for (const b of [null, {}, { ...defaults(), map: '__proto__' }, { ...defaults(), bots: 99 }, { ...defaults(), mode: 'x' }, { ...defaults(), seconds: NaN }]) expect(readSettings(b)).toBeNull();
    for (const b of [null, [], [{}], people(0, 1, 2, 3).concat(people(0)), [{ ...people(0)[0], colour: -1 }], [people(0)[0], people(0)[0]]]) expect(readPlayers(b)).toBeNull();
    expect(readPlayers([{ id: 1, name: '<b>\u202e' + 'x'.repeat(99), colour: 2, ready: 'yes', ping: -4, extra: 1 }])).toEqual([{ id: 1, name: '<b>xxxxxxxxxxxxx', colour: 2, ready: false, ping: 0 }]);
  });
  it('knows two different games apart', () => {
    const still = () => ({ think: () => ({ x: 0, y: 0, bell: false }) }), keen = () => ({ think: () => ({ x: 90, y: 0, bell: true }) });
    expect(gamePrint(still)).toBe(gamePrint(still));
    expect(gamePrint(still)).not.toBe(gamePrint(keen));
  });
});

describe('invitations', () => {
  const letter = { kind: 'o' as const, v: 1, print: 'abc', id: 'q1', sdp: 'v=0\r\na=candidate:1 1 udp 5 1.2.3.4 5 typ host\r\na=candidate:2 1 tcp 5 1.2.3.4 9 typ host tcptype active\r\n' };
  it('survive messengers', async () => {
    const t = await sealLetter(letter), want = { ...letter, sdp: letter.sdp.replace(/a=candidate:2.*\r\n/, '') };
    expect(await openLetter(t)).toEqual(want);
    expect(await openLetter(`Hi!\n> ${t.slice(0, 30)}\n ${t.slice(30)} see you`)).toEqual(want);
  });
  it('are refused if damaged, or made to burst', async () => {
    const t = await sealLetter(letter);
    for (const b of ['', 'hello', t.slice(0, 40), t.slice(0, 50) + '.', t.replace('DITW1o', 'DITW1x')]) expect(await openLetter(b)).toBeNull();
    const bomb = await deflate(new Uint8Array(5e6));
    expect(await inflate(bomb, 30000)).toBeNull();
    expect((await inflate(bomb, 5e6))!.length).toBe(5e6);
  });
});

describe('a line', () => {
  it('hangs up on a flood', () => {
    for (const [thing, fine] of [[new Uint8Array([9, 9]), 1400], ['x', 110]] as const) {
      let shut = false;
      const link: Link = { open: true, send: () => {}, close: () => { shut = true; }, onOpen: () => {}, onMessage: () => {}, onClose: () => {} };
      new Conn(link, () => 5);
      for (let i = 0; i < fine; i++) link.onMessage(thing);
      expect(shut).toBe(false);
      for (let i = 0; i < 200; i++) link.onMessage(thing);
      expect(shut).toBe(true);
    }
  });
});

describe('the code service', () => {
  let broker: Broker | null = null;
  const open: BrokerClient[] = [];
  afterEach(() => { open.splice(0).forEach((c) => c.close()); broker?.close(); broker = null; });
  const reach = (port: number, id: string) => {
    const c = new BrokerClient(`ws://localhost:${port}/peerjs`, id), notes: Note[] = [];
    open.push(c);
    c.onNote = (n) => notes.push(n);
    return { c, notes, how: new Promise<string>((ok) => { c.onReady = () => ok('ready'); c.onTaken = () => ok('taken'); c.onFail = () => ok('fail'); }) };
  };
  const soon = async (f: () => boolean) => { for (let i = 0; i < 400 && !f(); i++) await new Promise((ok) => setTimeout(ok, 10)); expect(f()).toBe(true); };

  it('passes notes, says when an id is taken, and when nobody is there', async () => {
    broker = await startBroker(0, { expire: 50 });
    const a = reach(broker.port, 'ditw-aaaaa'), b = reach(broker.port, 'ditw-g-1');
    expect(await a.how).toBe('ready'); expect(await b.how).toBe('ready');
    expect(await reach(broker.port, 'ditw-aaaaa').how).toBe('taken');
    b.c.send('OFFER', 'ditw-aaaaa', { sdp: 'é'.repeat(2000) });
    await soon(() => a.notes.length === 1);
    expect(a.notes[0]).toEqual({ type: 'OFFER', src: 'ditw-g-1', payload: { sdp: 'é'.repeat(2000) } });
    b.c.send('OFFER', 'ditw-zzzzz', {});
    await soon(() => b.notes.length === 1);
    expect(b.notes[0]).toMatchObject({ type: 'EXPIRE', src: 'ditw-zzzzz' });
  });
  it('comes back by itself after a break, and gives up at once if never there', async () => {
    broker = await startBroker(0);
    const { port } = broker, a = reach(port, 'ditw-aaaaa');
    await a.how;
    broker.close();
    await soon(() => !a.c.ready);
    broker = await startBroker(port);
    await soon(() => a.c.ready);
    expect(broker.ids()).toEqual(['ditw-aaaaa']);
    expect(await reach(1, 'ditw-b').how).toBe('fail');
  });
  it('can be swapped by the address bar, but not for just anything', () => {
    expect(brokerFrom('')).toBe(PUBLIC_BROKER);
    expect(brokerFrom('?broker=ws://localhost:9/peerjs')).toBe('ws://localhost:9/peerjs');
    expect(brokerFrom('?broker=wss://my.host/peerjs')).toBe('wss://my.host/peerjs');
    for (const b of ['ws://evil.example/peerjs', 'javascript:alert(1)', 'nonsense']) expect(brokerFrom('?broker=' + b)).toBe(PUBLIC_BROKER);
  });
});

describe('a browser without WebRTC', () => {
  it('is told so instead of being left waiting', async () => {
    expect(typeof RTCPeerConnection).toBe('undefined');
    vi.stubGlobal('location', new URL('https://example.test/'));
    const l = new Lobby({ makeBot: () => ({ think: () => ({ x: 0, y: 0, bell: false }) }) });
    await l.join('BKRTW', 'Ann');
    expect([l.state.status, l.state.error]).toEqual(['idle', expect.stringMatching(/WebRTC|browser/)]);
    expect(await l.makeInvite('Ann')).toBeNull();
    expect(l.state.error).not.toBe('');
    l.leave();
    vi.unstubAllGlobals();
  });
});
