/**
 * Flock laboratory: set-pieces without a browser.
 *   node scripts/lab.ts wrap tmp/wrap.png                 nine frames over the whole piece
 *   node scripts/lab.ts wrap tmp/w.png from=4 every=5     a dense strip: twelve frames, five ticks apart, from 4 s
 *   node scripts/lab.ts motion | fights                   numbers only, for every piece of that sort
 *   node scripts/lab.ts match tmp/m.png map=old-stell levels=3,2 from=90 every=60     two computer rams on a real map
 * Add n=, cols=, crop=x0,y0,x1,y1 to shape the picture, and name=value to change a number from src/sim/params.ts.
 */
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import type { MapDef, Pt } from '../src/sim/mapdef.ts';
import { DT, PARAMS, TICK_RATE, type Params } from '../src/sim/params.ts';
import { createBot } from '../src/game/bots.ts';
import { MAPS } from '../src/maps.ts';
import type { Bot, BotLevel, MatchConfig } from '../src/contracts.ts';
import { LOOSE, Sim, type RamInput } from '../src/sim/sim.ts';

const field = (extra: Partial<MapDef> = {}): MapDef => ({
  id: 'lab', name: 'Lab', blurb: '', w: 112, h: 63, base: 'grass', loose: 0, start: 0,
  spawns: [[34, 32], [70, 32], [56, 10], [56, 53]], ...extra,
});
type Goal = [number, number, boolean?];
type Plan = (t: number, s: Sim) => Goal[];
interface Piece { kind: 'motion' | 'fight'; map: MapDef; start: number[]; loose?: number; secs: number; plan: Plan; place?: (s: Sim) => void }

/** Red packed in a ring (or part of one) round a blue disc. `open` is the share of the circle left empty. */
const ringed = (blue: number, open = 0, at: Pt = [56, 32]) => (s: Sim): void => {
  const G = 2.399963, pack = 0.52;
  const rb = pack * Math.sqrt(blue) + 0.4;
  let r = 0, b = 0, a = 0;
  for (let i = 0; i < s.n; i++) {
    if (s.colour[i] === 1) {
      const q = pack * Math.sqrt(b + 0.5), t = b++ * G;
      s.x[i] = at[0] + q * Math.cos(t); s.y[i] = at[1] + q * Math.sin(t);
    } else {
      const q = Math.sqrt(rb * rb + (pack * pack * (r + 0.5)) / (1 - open)); r++;
      a += G; a -= Math.floor(a / 6.283185) * 6.283185;
      const t = Math.PI * open + a * (1 - open);
      s.x[i] = at[0] + q * Math.cos(t); s.y[i] = at[1] + q * Math.sin(t);
    }
    s.px[i] = s.x[i]; s.py[i] = s.y[i];
  }
};
const at = (x: number, y: number) => field({ spawns: [[x, y], [56, 32], [56, 10], [56, 53]] });
const ring = (red: number, blue: number, open: number, plan: Plan, x = 57, y = 32): Piece =>
  ({ kind: 'fight', map: at(x, y), start: [red, blue], secs: 24, plan, place: ringed(blue, open) });
const still: Plan = () => [[57, 32], [56, 32]];
const gate = { walls: [[[56, 0], [56, 28]], [[56, 35], [56, 63]]] as Pt[][] };

/** Walk through and turn back after `back` seconds, with or without the bell at five. */
const through = (back: number, bell: boolean): Plan => (t) => [t < 2 ? [50, 32] : t < back ? [92, 32, bell && t >= 5 && t < 5.1] : [72, 32], [70, 32]];

const pieces: Record<string, Piece> = {
  // How a flock moves.
  walk: { kind: 'motion', map: field({ spawns: [[16, 32], [110, 2]] }), start: [1000, 0], secs: 14, plan: (t) => [[t < 1 ? 16 : t < 9 ? 96 : 40, 32], [110, 2]] },
  weave: { kind: 'motion', map: field(), start: [1000, 0], secs: 20, plan: (t) => [[56 + 34 * Math.sin(t * 0.26), 32 + 20 * Math.sin(t * 0.52)], [110, 2]] },
  jink: { kind: 'motion', map: field({ spawns: [[56, 32], [110, 2]] }), start: [800, 0], secs: 16, plan: (t) => [[[80, 32], [56, 52], [32, 32], [56, 12]][Math.floor(t / 2) % 4] as Goal, [110, 2]] },
  rest: { kind: 'motion', map: field(), start: [1000, 0], secs: 12, plan: () => [[34, 32], [110, 2]] },
  gap: { kind: 'motion', map: field(gate), start: [1200, 0], secs: 20, plan: () => [[80, 32], [110, 2]] },
  wall: { kind: 'motion', map: field({ walls: [[[56, 12], [56, 63]]] }), start: [1400, 0], secs: 20, plan: (t) => [t < 4 ? [50, 4] : t < 6 ? [62, 5] : [80, 45], [110, 2]] },
  part: { kind: 'motion', map: field(), start: [900, 600], secs: 14, plan: () => [[96, 32], [70, 32]] },
  gather: { kind: 'motion', map: field(), start: [60, 60], loose: 1500, secs: 30, plan: (t) => [[34 + 3.2 * t * 0.8, 32 + 18 * Math.sin(t / 2)], [78 - t, 32 + 18 * Math.cos(t / 2)]] },
  // How it fights.
  headon: { kind: 'fight', map: field(), start: [1000, 1000], secs: 24, plan: () => [[52, 32], [58, 32]] },
  headon2: { kind: 'fight', map: field(), start: [1200, 700], secs: 24, plan: () => [[52, 32], [58, 32]] },
  wrap: { kind: 'fight', map: field(), start: [1000, 800], secs: 24, plan: (t) => [t < 2 ? [50, 32] : t < 9 ? [92, 32] : [72, 32], [70, 32]] },
  wrapeven: { kind: 'fight', map: field(), start: [800, 800], secs: 24, plan: (t) => [t < 2 ? [50, 32] : t < 9 ? [92, 32] : [72, 32], [70, 32]] },
  gate: { kind: 'fight', map: field(gate), start: [800, 1300], secs: 30, plan: (t) => [t < 3 ? [50, 32] : [38, 32], [36, 32]] },
  gaterush: { kind: 'fight', map: field(gate), start: [800, 1300], secs: 30, plan: () => [[72, 32], [70, 32]] },
  ring200: ring(700, 200, 0, still),
  ring300: ring(900, 300, 0, still),
  ring500: ring(1200, 500, 0, still),
  ringthin: ring(600, 400, 0, still),
  ringfew: ring(300, 400, 0, still),
  ringopen: ring(900, 300, 0.25, still),
  ringhalf: ring(900, 300, 0.5, still),
  ...Object.fromEntries([6.5, 7, 7.5, 8, 9, 10].flatMap((b) => [true, false].map((r) => [`${r ? 'bell' : 'walk'}${b}`, { kind: 'fight', map: field(), start: [1000, 800], secs: 20, plan: through(b, r) } as Piece]))),
  // The stand-off somebody saw: the big flock's ram waits outside the ring.
  ringout: ring(1700, 260, 0, () => [[80, 32], [56, 32]], 80, 32),
  ringoff: ring(1700, 260, 0, () => [[66, 32], [56, 32]], 66, 32),
  ringrun: ring(900, 300, 0, (t) => [[57, 32], [56 + 8 * Math.cos(t), 32 + 8 * Math.sin(t)]]),
  ringflee: ring(900, 300, 0, () => [[57, 32], [100, 32]]),
};
const steer = (r: { x: number; y: number }, g: Goal): RamInput => {
  const dx = g[0] - r.x, dy = g[1] - r.y, l = Math.hypot(dx, dy), m = Math.min(1, l / 1.5);
  return { x: l ? Math.round((dx / l) * m * 127) : 0, y: l ? Math.round((dy / l) * m * 127) : 0, bell: !!g[2] };
};

const name = process.argv[2] ?? 'wrap';
const args = process.argv.slice(3), file = args.find((a) => !a.includes('='));
const opt = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => a.split('=') as [string, string]));
const over = Object.fromEntries(Object.entries(opt).filter(([k]) => k in PARAMS).map(([k, v]) => [k, Number(v)])) as Partial<Params>;
const make = (pc: Piece): Sim => {
  const s = new Sim({ map: pc.map, rams: [{ colour: 0, spawn: 0 }, { colour: 1, spawn: 1 }], seed: Number(opt.seed ?? 7), start: pc.start, loose: pc.loose ?? 0, params: { matchSeconds: 999, gatherSeconds: 0, ...over } });
  // A lone flock would win at once, so for the motion pieces blue is not in the match at all.
  if (!pc.start[1]) s.colours.pop();
  pc.place?.(s);
  return s;
};

// ------------------------------------------------------------------ numbers

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
const pick = (v: number[], q: number) => (v.length ? [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * q))] : NaN);

function motion(id: string, pc: Piece): string {
  const s = make(pc), far: number[] = [], far95: number[] = [], speed: number[] = [], jerk: number[] = [], squash: number[] = [], through: number[] = [], delay: number[] = [];
  const wasX = new Float32Array(s.n), wasY = new Float32Array(s.n);
  let leaks = 0, turned = -1, hx = 0, hy = 0, crossed = 0;
  const side = new Uint8Array(s.n);
  for (let t = 0; t < pc.secs * TICK_RATE; t++) {
    wasX.set(s.vx); wasY.set(s.vy);
    const g = pc.plan(t / TICK_RATE, s), r = s.rams[0], q = steer(r, g[0]);
    s.step(s.rams.map((o, i) => (i ? steer(o, g[i]) : q)));
    const l = Math.hypot(q.x, q.y);
    // Did the stick just swing round? Then time how long the flock takes to answer.
    if (l > 60 && q.x / l * hx + q.y / l * hy < 0.5 && (hx || hy)) turned = t;
    if (l > 60) { hx = q.x / l; hy = q.y / l; }
    const ds: number[] = [], sp: number[] = [], jk: number[] = [];
    let along = 0, m = 0;
    for (let i = 0; i < s.n; i++) {
      if (s.colour[i] !== 0) continue;
      const v = Math.hypot(s.vx[i], s.vy[i]);
      ds.push(Math.hypot(s.x[i] - r.x, s.y[i] - r.y)); sp.push(v);
      jk.push(Math.hypot(s.vx[i] - wasX[i], s.vy[i] - wasY[i]) / DT);
      if (s.terrain.at(s.x[i], s.y[i]) < -0.05) leaks++;
      // Only those near the ram and not squeezed between it and the rest can be expected to answer at once.
      along += (s.vx[i] * s.wx[i] + s.vy[i] * s.wy[i]); m++;
      if (!side[i] && s.x[i] > 58) { side[i] = 1; crossed++; }
    }
    if (turned >= 0 && t > turned + 2 && along / m > 2.2) { delay.push((t - turned) / TICK_RATE); turned = -1; }
    if (t % TICK_RATE === 0) through.push(crossed);
    if (t > 60) { far.push(mean(ds)); far95.push(pick(ds, 0.99)); speed.push(mean(sp)); jerk.push(mean(jk)); }
    if (t % 10 === 0) {
      // The tightest quarter of neighbours: how squashed is the wool?
      const nn: number[] = [];
      for (let i = 0; i < s.n; i += 7) { let b = 99; for (let j = 0; j < s.n; j++) if (j !== i) b = Math.min(b, (s.x[i] - s.x[j]) ** 2 + (s.y[i] - s.y[j]) ** 2); nn.push(Math.sqrt(b)); }
      squash.push(pick(nn, 0.1));
    }
  }
  const tail = <T,>(v: T[]) => v.slice(-60);
  const flow = through.map((v, i) => v - (through[i - 1] ?? 0));
  return `${id.padEnd(9)} to ram ${mean(far).toFixed(1)} (99% ${mean(far95).toFixed(1)}, end ${mean(tail(far95)).toFixed(1)})  speed ${mean(speed).toFixed(2)} end ${mean(tail(speed)).toFixed(2)}  jerk ${mean(jerk).toFixed(1)} end ${mean(tail(jerk)).toFixed(1)}  tight ${mean(squash).toFixed(2)}  leaks ${leaks}`
    + (delay.length ? `  answers in ${delay.map((d) => d.toFixed(2)).join(' ')} s` : '') + (id === 'gap' ? `\n          through per second ${flow.join(' ')}` : '');
}

function fights(id: string, pc: Piece): string {
  const s = make(pc), first = [...s.counts], flips = new Int32Array(s.n);
  const when = [0.5, 0.1, 0.02].map((q) => ({ q, t: NaN })), row: string[] = [];
  let turns = 0, late = 0;
  for (let t = 0; t < pc.secs * TICK_RATE && s.phase !== 'over'; t++) {
    const g = pc.plan(t / TICK_RATE, s);
    s.step(s.rams.map((r, i) => steer(r, g[i])));
    for (const e of s.events) if (e.type === 'turn') { flips[e.id]++; turns++; if (flips[e.id] > 2) late++; }
    for (const w of when) if (Number.isNaN(w.t) && s.counts[1] <= first[1] * w.q) w.t = s.time;
    if (t % 90 === 0) row.push(`${s.counts[1]}`);
  }
  return `${id.padEnd(9)} ${first[0]} v ${first[1]} -> ${s.counts[0]} v ${s.counts[1]} at ${s.time.toFixed(1)} s   half ${when[0].t.toFixed(1)}  tenth ${when[1].t.toFixed(1)}  last ${when[2].t.toFixed(1)}   turns ${turns} (${late} by sheep on their third or more)   blue every 3 s: ${row.join(' ')}`;
}

if (name === 'motion' || name === 'fights') {
  const only = opt.only?.split(',');
  for (const [id, pc] of Object.entries(pieces)) if ((pc.kind === 'motion') === (name === 'motion') && (!only || only.includes(id))) console.log(pc.kind === 'motion' ? motion(id, pc) : fights(id, pc));
} else {
  // ---------------------------------------------------------------- pictures
  let bots: Bot[] = [];
  const duel = (): Sim => {
    const cfg: MatchConfig = {
      map: MAPS.find((m) => m.id === (opt.map ?? 'home-hill'))!, seed: Number(opt.seed ?? 7), params: over,
      seats: (opt.levels ?? '2,2').split(',').map((l, i) => ({ colour: i, spawn: i, name: '', driver: { kind: 'bot', level: Number(l) as BotLevel } })),
    };
    bots = cfg.seats.map((_, i) => createBot(cfg, i));
    return new Sim({ ...cfg, rams: cfg.seats });
  };
  const s = name === 'match' ? duel() : make(pieces[name]), pc = pieces[name] ?? { map: s.map, secs: 300, plan: () => [] }, strip = 'from' in opt, total = pc.secs * TICK_RATE;
  const shots = Number(opt.n ?? (strip ? 12 : 9)), cols = Number(opt.cols ?? (strip ? 4 : 3)), rows = Math.ceil(shots / cols);
  const from = Number(opt.from ?? 0) * TICK_RATE, every = strip ? Number(opt.every ?? 5) : total / (shots - 1);
  const [X0, Y0, X1, Y1] = (opt.crop ?? `0,0,${pc.map.w},${pc.map.h}`).split(',').map(Number);
  const Z = Number(opt.zoom ?? Math.max(4, Math.floor(1900 / cols / (X1 - X0)))), W = Math.round((X1 - X0) * Z), H = Math.round((Y1 - Y0) * Z), LINE = W * cols * 3 + 1;
  const img = Buffer.alloc(LINE * H * rows);
  const rgb = [[208, 38, 29], [24, 87, 176], [240, 170, 28], [120, 34, 130]];
  const draw = (slot: number): void => {
    const ox = (slot % cols) * W, oy = Math.floor(slot / cols) * H;
    const put = (x: number, y: number, c: number[]) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const k = (oy + y) * LINE + 1 + (ox + x) * 3;
      img[k] = c[0]; img[k + 1] = c[1]; img[k + 2] = c[2];
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, x === 0 || y === 0 ? [0, 0, 0] : s.terrain.at(X0 + x / Z, Y0 + y / Z) < 0 ? [150, 150, 145] : [98, 138, 52]);
    const disc = (cx: number, cy: number, r: number, c: number[]) => {
      cx -= X0; cy -= Y0;
      for (let y = Math.floor((cy - r) * Z); y <= (cy + r) * Z; y++)
        for (let x = Math.floor((cx - r) * Z); x <= (cx + r) * Z; x++)
          if ((x / Z - cx) ** 2 + (y / Z - cy) ** 2 < r * r) put(x, y, c);
    };
    for (let i = 0; i < s.n; i++) disc(s.x[i], s.y[i], 0.46, s.colour[i] === LOOSE ? [240, 236, 225] : rgb[s.colour[i]].map((v) => v * s.dye[i] + 240 * (1 - s.dye[i])));
    for (const r of s.rams) if (s.colours.includes(r.colour)) { disc(r.x, r.y, 1.5, [255, 255, 255]); disc(r.x, r.y, 1.1, rgb[r.colour].map((v) => v * 0.7)); }
  };
  let shot = 0, spent = 0, t = 0;
  for (; t <= total && shot < shots; t++) {
    if (t >= from + shot * every - 0.5) {
      draw(shot++);
      console.log(`t=${(t / TICK_RATE).toFixed(2)}  red ${s.counts[0]}  blue ${s.counts[1]}  loose ${s.loose}${bots.map((b) => ` ${(b as unknown as { mode: string }).mode}`).join('')}`);
    }
    const g = pc.plan(t / TICK_RATE, s), a = performance.now();
    s.step(bots.length ? bots.map((b) => b.think(s)) : s.rams.map((r, i) => steer(r, g[i])));
    spent += performance.now() - a;
  }
  console.log(`${(spent / t).toFixed(2)} ms per tick, ${s.n} sheep`);
  const chunk = (type: string, body: Buffer) => {
    const b = Buffer.concat([Buffer.from(type), body]), h = Buffer.alloc(4), c = Buffer.alloc(4);
    h.writeUInt32BE(body.length); c.writeUInt32BE(crc32(b));
    return Buffer.concat([h, b, c]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(W * cols); head.writeUInt32BE(H * rows, 4); head[8] = 8; head[9] = 2;
  writeFileSync(file ?? `tmp/${name}.png`, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(img)), chunk('IEND', Buffer.alloc(0))]));
}
