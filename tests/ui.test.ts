import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deadzone, deviceBell, Input, KEYS, quantise } from '../src/game/input.ts';
import { MAPS } from '../src/maps.ts';
import { Barn, BARN_MAX, packBlanket, unpackBlanket } from '../src/ui/barn.ts';
import { clock, num } from '../src/ui/dom.ts';
import { buildFont } from '../src/ui/font.ts';
import { findMoments, ORDER, ROWS, stitchAt, weave, type BlanketData } from '../src/ui/knit.ts';
import { buildConfig, newPlan, planProblem } from '../src/ui/plan.ts';
import { cleanSettings } from '../src/ui/settings.ts';
import { resultTitle } from '../src/game/session.ts';
import { cleanStars } from '../src/ui/app.ts';

const key = (code: string, repeat = false) => ({ code, repeat, preventDefault() {} });

describe('controls', () => {
  it('never loses a bell pressed and let go between two ticks', () => {
    const i = new Input();
    i.active = true;
    i.key(key('Space'), true); i.key(key('Space'), false);
    expect(i.take('keys1').bell).toBe(true);
    expect(i.take('keys1').bell).toBe(false);
  });
  it('rings once however long the key is held', () => {
    const i = new Input();
    i.active = true;
    i.key(key('Space'), true);
    expect(i.take('any').bell).toBe(true);
    i.key(key('Space', true), true);
    expect(i.take('any').bell).toBe(false);
  });
  it('keeps four people on one keyboard apart', () => {
    const codes = Object.values(KEYS).flatMap((k) => Object.values(k).flat());
    expect(new Set(codes).size).toBe(codes.length);
    const i = new Input();
    i.active = true;
    i.key(key('KeyW'), true); i.key(key('ArrowRight'), true); i.key(key('KeyU'), true);
    expect(i.take('keys1')).toEqual({ x: 0, y: -127, bell: false });
    expect(i.take('keys2')).toEqual({ x: 127, y: 0, bell: false });
    expect(i.take('keys3')).toEqual({ x: 0, y: 0, bell: true });
  });
  it('leaves no key stuck after a Cmd or Ctrl shortcut', () => {
    const i = new Input();
    i.active = true;
    i.key({ ...key('KeyD'), metaKey: true }, true);
    i.key({ ...key('KeyS'), ctrlKey: true }, true);
    expect(i.take('any')).toEqual({ x: 0, y: 0, bell: false });
    // Held before Cmd went down: its key up never comes on a Mac.
    i.key(key('KeyW'), true);
    i.key({ ...key('MetaLeft'), metaKey: true }, true);
    expect(i.take('any')).toEqual({ x: 0, y: 0, bell: false });
  });
  it('gives whole numbers inside the circle', () => {
    for (let k = 0; k < 200; k++) {
      const q = quantise(Math.cos(k) * (k / 60), Math.sin(k) * (k / 60));
      expect(Number.isInteger(q.x) && Number.isInteger(q.y)).toBe(true);
      expect(Math.hypot(q.x, q.y)).toBeLessThan(128);
    }
    expect(quantise(1, 1)).toEqual({ x: 90, y: 90, bell: false });
    expect(deadzone(0.1, 0.1)).toEqual([0, 0]);
    expect(Math.hypot(...deadzone(0.7, 0.7))).toBeCloseTo(1);
  });
  it('turns the stick with the field on a tall screen', () => {
    const i = new Input();
    i.active = true;
    i.turned = () => true;
    i.key({ code: 'KeyW', repeat: false, preventDefault() {} }, true);
    expect(i.take('keys1')).toMatchObject({ x: 127, y: 0 });
  });
  it('walks to the pointer and stops there', () => {
    const i = new Input();
    i.toWorld = (x, y) => ({ x, y });
    i.mouse = { x: 50, y: 10 };
    expect(i.take('any', { x: 10, y: 10 })).toEqual({ x: 127, y: 0, bell: false });
    expect(i.take('any', { x: 50, y: 10.3 })).toEqual({ x: 0, y: 0, bell: false });
  });
});

it('knows what is in people\'s hands before a match begins', () => {
  const i = new Input();
  const down = (pointerType: string) => (i as unknown as { pointer(e: unknown, w: string): void; el: unknown }).pointer({ pointerType, clientX: 5, clientY: 5, pointerId: 1 }, 'down');
  (i as unknown as { el: unknown }).el = { getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  down('touch');
  expect(i.last).toBe('touch');
  // It was only a menu, so nothing walks and nothing rings.
  expect(i.stick).toBeNull();
  expect(i.take('any').bell).toBe(false);
  down('mouse');
  expect(i.last).toBe('mouse');
  i.key(key('KeyW'), true);
  expect(i.last).toBe('keys');
  for (const d of [...Object.keys(KEYS), 'mouse', 'touch', 'pad1']) expect(deviceBell(d)).not.toBe('');
});
it('only says every sheep when it is every sheep', () => {
  const sim = (loose: number) => ({ winner: 1, colours: [0, 1], counts: [0, 900], loose }) as unknown as Parameters<typeof resultTitle>[0];
  expect(resultTitle(sim(0))).toBe('Every sheep is blue');
  expect(resultTitle(sim(48))).toBe('Blue takes the hill');
});
it('throws away nonsense where the drove stars should be', () => {
  expect(cleanStars({ a: 3, b: 'lots', c: null, d: 9, e: 1 })).toEqual({ a: 3, e: 1 });
  for (const bad of [null, 4, 'x', [1]]) expect(cleanStars(bad)).toEqual({});
});

const history = () => Array.from({ length: 301 }, (_, t) => [60 + t * 4, Math.max(0, 700 - t * 4), t < 200 ? 300 : 0, 100, Math.max(0, 900 - t * 9)]);
const blanket = (when = 5): BlanketData => ({ rows: weave(history()), moments: findMoments(history(), 240), winner: 0, mapName: 'Home Hill', when, title: 'Red takes the hill' });

describe('the blanket', () => {
  it('ends on the final count and keeps its colours in order', () => {
    const h = history(), rows = weave(h), last = h[300], total = last.reduce((a, b) => a + b, 0);
    let run = 0;
    for (let k = 0; k < 4; k++) { run += last[ORDER[k]]; expect(rows[(ROWS - 1) * 4 + k]).toBe(Math.round((run / total) * 255)); }
    for (let r = 0; r < ROWS; r++) for (let k = 1; k < 4; k++) expect(rows[r * 4 + k]).toBeGreaterThanOrEqual(rows[r * 4 + k - 1]);
    expect(stitchAt(rows, 0, 0)).toBe(0);
  });
  it('copes with a very short match', () => {
    expect(weave([[60, 60, 0, 0, 10]])).toHaveLength(ROWS * 4);
    expect(findMoments([[60, 60, 0, 0, 10]], 240)).toEqual([]);
  });
  it('notices the lead changing, a flock dying out and sundown', () => {
    const m = findMoments(history(), 240);
    expect(m.map((x) => x.text)).toEqual(expect.arrayContaining(['Red takes the lead', 'Yellow is wiped out', 'Sundown']));
    expect(m.find((x) => x.text === 'Yellow is wiped out')!.at).toBeCloseTo(200 / 300);
    expect(m.length).toBeLessThanOrEqual(5);
  });
});

describe('the barn', () => {
  let shelf: Map<string, string>, room = Infinity;
  beforeEach(() => {
    shelf = new Map(); room = Infinity;
    vi.stubGlobal('localStorage', { getItem: (k: string) => shelf.get(k) ?? null, setItem: (k: string, v: string) => { if (v.length > room) throw new Error('full'); shelf.set(k, v); } });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('packs a blanket small and gets the same one back', () => {
    const b = blanket(), s = JSON.stringify(packBlanket(b));
    expect(s.length).toBeLessThan(700);
    expect(unpackBlanket(JSON.parse(s))!.rows).toEqual(b.rows);
    for (const bad of [null, 3, {}, { r: '!!' }, { r: 'AAAA', t: 1 }]) expect(unpackBlanket(bad)).toBeNull();
  });
  it('keeps the newest sixty', () => {
    const b = new Barn();
    for (let i = 0; i < 70; i++) b.hang(blanket(i));
    const again = new Barn().all();
    expect(again).toHaveLength(BARN_MAX);
    expect(again[0].when).toBe(69);
  });
  it('keeps what another tab has hung, and does not bring back what was taken down', () => {
    const a = new Barn(), b = new Barn();
    a.all(); b.all();
    a.hang(blanket(1)); b.hang(blanket(2)); a.hang(blanket(3));
    expect(new Barn().all().map((x) => x.when)).toEqual([3, 2, 1]);
    a.remove(a.all()[1]);
    a.hang(blanket(4));
    expect(new Barn().all().map((x) => x.when)).toEqual([4, 3, 1]);
  });
  it('drops the oldest when the browser is short of room, and lives without storage', () => {
    room = 4000;
    const b = new Barn();
    for (let i = 0; i < 20; i++) b.hang(blanket(i));
    expect(b.saved).toBe(true);
    expect(b.all()).toHaveLength(20);
    const kept = new Barn().all();
    expect(kept.length).toBeGreaterThan(2);
    expect(kept[0].when).toBe(19);
    vi.stubGlobal('localStorage', undefined);
    const c = new Barn();
    c.hang(blanket());
    expect(c.saved).toBe(false);
    expect(c.all()).toHaveLength(1);
    c.remove(c.all()[0]);
    expect(c.all()).toHaveLength(0);
  });
});

describe('setting up a match', () => {
  it('alone: you on the ram you picked, three computers', () => {
    const c = buildConfig(newPlan('solo', 'home-hill', 2, []), MAPS[0], 5);
    expect(c.seats.map((s) => s.driver.kind)).toEqual(['bot', 'bot', 'human', 'bot']);
    expect(new Set(c.seats.map((s) => s.spawn)).size).toBe(4);
  });
  it('teams: partners share a colour and start side by side', () => {
    for (const seed of [2, 3]) {
      const c = buildConfig(newPlan('teams', 'home-hill', 0, ['pad0']), MAPS[0], seed), s = c.seats;
      expect(s[0].colour).toBe(s[1].colour);
      expect(s[2].colour).toBe(s[3].colour);
      expect(new Set(s.map((x) => x.spawn)).size).toBe(4);
      const d = (a: number, b: number) => Math.hypot(MAPS[0].spawns[a][0] - MAPS[0].spawns[b][0], MAPS[0].spawns[a][1] - MAPS[0].spawns[b][1]);
      expect(d(s[0].spawn, s[1].spawn)).toBeLessThan(d(s[0].spawn, s[2].spawn));
    }
  });
  it('does not hand a keyboard to somebody holding a phone', () => {
    expect(newPlan('sofa', 'home-hill', 0, [], true).seats.slice(0, 2)).toEqual(['touch', 'bot1']);
    expect(newPlan('sofa', 'home-hill', 0, ['pad0'], true).seats.slice(0, 2)).toEqual(['pad0', 'touch']);
    expect(newPlan('sofa', 'home-hill', 0, []).seats.slice(0, 2)).toEqual(['keys1', 'keys2']);
  });
  it('says what is missing', () => {
    const p = newPlan('sofa', 'home-hill', 0, []);
    expect(planProblem(p)).toBe('');
    expect(planProblem({ ...p, seats: ['keys1', 'off', 'off', 'off'] })).not.toBe('');
    expect(planProblem({ ...p, seats: ['bot1', 'bot1', 'off', 'off'] })).not.toBe('');
    expect(planProblem({ ...p, seats: ['keys1', 'keys1', 'off', 'off'] })).not.toBe('');
  });
});

it('mends broken settings', () => {
  const s = cleanSettings({ master: 7, music: 0.3, quality: 'ultra', colour: 9, name: 5 });
  expect(s.master).toBe(0.8); expect(s.music).toBe(0.3); expect(s.colour).toBe(0); expect(s.name).toBe('');
  expect(s.quality).toBe('auto');
  expect(cleanSettings({ quality: 'low' }).quality).toBe('low');
  expect(cleanSettings(null).effects).toBe(0.9);
});
it('writes numbers and clocks the way people do', () => {
  expect(num(1732)).toBe('1,732'); expect(num(12)).toBe('12'); expect(num(1234567)).toBe('1,234,567');
  expect(clock(134)).toBe('2:14'); expect(clock(18.2)).toBe('0:19'); expect(clock(-1)).toBe('0:00');
});
it('builds a font file', () => {
  const d = new DataView(buildFont());
  expect(d.getUint32(0)).toBe(0x10000);
  expect(d.byteLength).toBeGreaterThan(8000);
});
