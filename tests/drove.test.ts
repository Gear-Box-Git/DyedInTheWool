import { afterEach, describe, expect, it, vi } from 'vitest';
import { DROVE, droveGoalText, droveStars, judgeDrove, type DroveLevel } from '../src/drove/levels.ts';
import { clearDrove, droveOpen, loadDrove, saveDrove } from '../src/drove/progress.ts';
import { Sim } from '../src/sim/sim.ts';
import { SOLVE, STAY, play, winnable } from './driver.ts';

const start = (l: DroveLevel, colour = 0) => {
  const c = l.config(3, colour);
  return new Sim({ ...c, rams: c.seats.map((s) => ({ colour: s.colour, spawn: s.spawn })) });
};

describe('the long drove', () => {
  it('is twenty short levels, each with its own trick', () => {
    expect(DROVE.length).toBe(20);
    for (const k of ['id', 'name', 'teach'] as const) expect(new Set(DROVE.map((l) => l[k])).size).toBe(20);
    for (const l of DROVE) {
      const secs = l.config(1).params!.matchSeconds!;
      expect(secs).toBeGreaterThan(30); expect(secs).toBeLessThanOrEqual(180);
      for (const h of l.hints ?? []) expect(h.at).toBeLessThan(secs);
      if (l.stars.by === 'time') expect(l.stars.three < l.stars.two && l.stars.two <= secs, l.id).toBe(true);
      else expect(l.stars.three).toBeGreaterThan(l.stars.two);
      expect([l.name, l.teach, droveGoalText(l), ...(l.hints ?? []).map((h) => h.text)].join(' ')).not.toMatch(/[—–!]/);
      if (l.goal.kind === 'turn') expect(l.config(1).loose, l.id).toBe(0);
    }
  });
  it('lets you be any colour, with rivals in the others', () => {
    for (const l of DROVE) for (let c = 0; c < 4; c++) {
      const cs = l.config(1, c).seats.map((s) => s.colour);
      expect(cs[0]).toBe(c);
      expect(new Set(cs).size).toBe(cs.length);
    }
  });
  it('never starts won or lost, and is judged the same whenever it is asked', () => {
    for (const l of DROVE) {
      const s = start(l, 2), v = judgeDrove(l, s);
      expect(v.state, l.id).toBe('playing');
      expect(judgeDrove(l, s)).toEqual(v);
    }
  });
  it('judges wiping out one rival', () => {
    const l: DroveLevel = { ...DROVE.find((q) => q.id === 'let-them-argue')!, goal: { kind: 'wipe', rival: 1 } };
    const s = start(l);
    expect(judgeDrove(l, s).state).toBe('playing');
    for (let i = 0; i < s.n; i++) if (s.colour[i] === s.rams[1].colour) s.colour[i] = 0;
    s.step(s.rams.map(() => STAY));
    expect(judgeDrove(l, s).state).toBe('won');
  });
});

// The later half is in drove-late.test.ts so that the two run side by side.
describe('every level can be won with its own trick', () => {
  it.each(DROVE.slice(0, 13).map((l) => [l.id, l] as const))('%s', (_, l) => expect(winnable(l, judgeDrove)).toBe(true), 30000);
});
describe('standing still wins nothing', () => {
  const quiet = DROVE.filter((l) => l.config(1).seats.every((s) => s.driver.kind !== 'bot') && l.config(1).seats.length === 1);
  it.each(quiet.map((l) => [l.id, l] as const))('%s', (_, l) => {
    expect(play(l, judgeDrove, null).state).toBe('lost');
  });
});
it('the bell is what makes the dinner bell', () => {
  const l = DROVE.find((q) => q.id === 'dinner-bell')!, s = SOLVE['dinner-bell']();
  expect(play(l, judgeDrove, (h, t) => ({ ...s(h, t), bell: false })).state).toBe('lost');
});

it('gives stars for speed or for size', () => {
  const quick = DROVE[0], s = start(quick);
  expect(droveStars(quick, s)).toBe(3);
  s.tick = 30 * (quick.stars.two - 1);
  expect(droveStars(quick, s)).toBe(2);
  s.tick = 30 * (quick.stars.two + 1);
  expect(droveStars(quick, s)).toBe(1);
  const big = DROVE.find((q) => q.id === 'red-sky')!, b = start(big);
  expect(droveStars(big, b)).toBe(1);
  b.counts[0] = big.stars.three;
  expect(droveStars(big, b)).toBe(3);
});

describe('progress', () => {
  afterEach(() => { clearDrove(); vi.unstubAllGlobals(); });
  const shelf = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  it('keeps the best stars and opens the next level', () => {
    vi.stubGlobal('localStorage', shelf());
    expect(droveOpen()).toBe(1);
    saveDrove(DROVE[0].id, 3);
    saveDrove(DROVE[0].id, 1);
    expect(loadDrove()).toEqual({ [DROVE[0].id]: 3 });
    expect(droveOpen()).toBe(2);
  });
  it('shrugs off rubbish', () => {
    const s = shelf();
    vi.stubGlobal('localStorage', s);
    s.setItem('dyed.drove.v1', '{nope');
    expect(loadDrove()).toEqual({});
    s.setItem('dyed.drove.v1', `{"${DROVE[1].id}":9,"moon":2,"${DROVE[2].id}":2}`);
    expect(loadDrove()).toEqual({ [DROVE[2].id]: 2 });
  });
  it('still works when the browser refuses to keep anything', () => {
    const no = () => { throw new Error('no'); };
    vi.stubGlobal('localStorage', { getItem: no, setItem: no, removeItem: no });
    saveDrove(DROVE[0].id, 2);
    expect(loadDrove()).toEqual({ [DROVE[0].id]: 2 });
  });
});
