/**
 * Headless tournament: many matches between computer rams, to see whether the game is fair and worth playing.
 *   node scripts/tourney.ts ladder 24            each level against the one below, 24 matches a step
 *   node scripts/tourney.ts equal 40             level 2 against itself: fairness, comebacks, length
 *   node scripts/tourney.ts bell 40              the same ram with and without its bell
 *   node scripts/tourney.ts three 20 | four 20 | teams 20   three or four rams, or two pairs
 * It plays on the real maps. Add map=ford,town to choose the land, seed=5000 for a fresh set of matches, and name=value to change a number from src/sim/params.ts.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import type { BotLevel, MatchConfig } from '../src/contracts.ts';
import { createBot } from '../src/game/bots.ts';
import type { Params } from '../src/sim/params.ts';
import { Sim } from '../src/sim/sim.ts';
import { LAND } from './testland.ts';
import { MAPS } from '../src/maps.ts';

interface Job { map: string; seed: number; levels: BotLevel[]; colours: number[]; spawns: number[]; mute: boolean[]; params: Partial<Params> }
interface Result {
  job: Job; winner: number; length: number; counts: number[]; loose: number; history: number[][]; bells: number[];
  /** Change in a flock's share in the 10 s after each ring, by phase. */
  after: number[]; ms: number; think: number; error?: string;
}

function play(job: Job): Result {
  const cfg: MatchConfig = {
    map: LAND[job.map], seed: job.seed, params: job.params,
    seats: job.levels.map((level, i) => ({ colour: job.colours[i], spawn: job.spawns[i], driver: { kind: 'bot', level }, name: `${i}` })),
  };
  const sim = new Sim({ ...cfg, rams: cfg.seats.map((s) => ({ colour: s.colour, spawn: s.spawn })) });
  const bots = cfg.seats.map((_, i) => createBot(cfg, i));
  const bells = cfg.seats.map(() => 0), rung: [number, number][] = [];
  let ms = 0, think = 0;
  while (sim.phase !== 'over') {
    const a = performance.now();
    const input = bots.map((b, i) => { const q = b.think(sim); return job.mute[i] ? { ...q, bell: false } : q; });
    const b = performance.now();
    sim.step(input);
    ms += performance.now() - b; think += b - a;
    for (const e of sim.events) if (e.type === 'bell') { bells[e.ram]++; if (sim.time > 60) rung.push([Math.floor(sim.time), e.colour]); }
  }
  const share = (t: number, c: number) => { const h = sim.history[Math.min(t, sim.history.length - 1)]; return h[c] / Math.max(1, h[0] + h[1] + h[2] + h[3]); };
  return {
    job, winner: sim.winner, length: sim.time, counts: [...sim.counts], loose: sim.loose, history: sim.history.map((h) => [...h]), bells,
    after: rung.map(([t, c]) => share(t + 10, c) - share(t, c)), ms: ms / sim.tick, think: think / sim.tick / bots.length,
  };
}

if (!isMainThread) {
  const port = parentPort!;
  void workerData;
  port.on('message', (job: Job) => {
    try { port.postMessage(play(job)); } catch (e) { port.postMessage({ job, error: String((e as Error).stack) }); }
  });
} else {
  const args = process.argv.slice(2), suite = args[0] ?? 'ladder', n = Number(args[1] ?? 24);
  const opt = Object.fromEntries(args.slice(2).map((a) => a.split('=') as [string, string]));
  const maps = (opt.map ?? MAPS.map((m) => m.id).join(',')).split(',');
  const level = Number(opt.level ?? 2) as BotLevel;
  const params: Record<string, number> = {};
  for (const [k, v] of Object.entries(opt)) if (!['map', 'level', 'steps', 'seed'].includes(k)) params[k] = Number(v);
  const jobs: (Job & { tag: string })[] = [];
  const add = (tag: string, i: number, levels: number[], colours: number[], spawns: number[], mute: boolean[] = []) =>
    jobs.push({ tag, map: maps[(i >> 1) % maps.length], seed: Number(opt.seed ?? 1000) + (i >> 1) * 7, levels: levels as BotLevel[], colours, spawns, mute, params });
  for (let i = 0; i < n; i++) {
    // Every pairing is played twice with the starting places swapped.
    const sw = i % 2 ? [1, 0] : [0, 1];
    if (suite === 'ladder') for (const s of (opt.steps ?? '1,2,3').split(',').map(Number)) add(`${s} v ${s - 1}`, i, [s, s - 1], [0, 1], sw);
    if (suite === 'equal') add(`${level} v ${level}`, i, [level, level], [0, 1], sw);
    if (suite === 'bell') add('bell v none', i, [level, level], [0, 1], sw, [false, true]);
    if (suite === 'three') add('three', i, [level, level, level], [0, 1, 2], [0, 1, 2].map((k) => (k + i) % 4));
    if (suite === 'four') add('four', i, [level, level, level, level], [0, 1, 2, 3], [0, 1, 2, 3].map((k) => (k + i) % 4));
    if (suite === 'mixed') add('mixed', i, [0, 1, 2, 3], [0, 1, 2, 3], [0, 1, 2, 3].map((k) => (k + i) % 4));
    if (suite === 'teams') add('teams', i, [level, level, Math.max(0, level - 1), Math.max(0, level - 1)], [0, 0, 1, 1], i % 2 ? [1, 3, 0, 2] : [0, 2, 1, 3]);
  }
  const done: (Result & { tag: string })[] = [];
  let at = 0;
  await Promise.all([0, 1].map(() => new Promise<void>((ok) => {
    const w = new Worker(new URL(import.meta.url));
    const feed = () => { if (at < jobs.length) w.postMessage(jobs[at++]); else { void w.terminate(); ok(); } };
    w.on('message', (r: Result & { job: { tag: string } }) => {
      if (r.error) console.log('FAILED', r.job, r.error); else done.push({ ...r, tag: r.job.tag });
      feed();
    });
    w.on('error', (e) => { console.log('worker died', e); ok(); });
    feed();
  })));
  const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '-');
  const med = (v: number[]) => (v.length ? [...v].sort((a, b) => a - b)[v.length >> 1] : NaN);
  const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);
  for (const tag of [...new Set(done.map((d) => d.tag))]) {
    const g = done.filter((d) => d.tag === tag), colours = [...new Set(g[0].job.colours)];
    console.log(`\n== ${tag}  ${g.length} matches  ${Object.entries(params).map((e) => e.join('=')).join(' ')}`);
    console.log('wins by seat       ', colours.map((c) => `${c}: ${g.filter((d) => d.winner === c).length}`).join('  '), `  (first: ${pct(g.filter((d) => d.winner === colours[0]).length, g.length)})`);
    const sp: Record<number, number> = {};
    for (const d of g) if (d.winner >= 0) { const s = d.job.spawns[d.job.colours.indexOf(d.winner)]; sp[s] = (sp[s] ?? 0) + 1; }
    console.log('wins by start      ', JSON.stringify(sp));
    console.log('wins by map        ', maps.map((m) => {
      const q = g.filter((d) => d.job.map === m), at = [0, 1, 2, 3].map((k) => q.filter((d) => d.winner >= 0 && d.job.spawns[d.job.colours.indexOf(d.winner)] === k).length);
      return `${m} ${q.filter((d) => d.winner === colours[0]).length}/${q.length} by start ${at.join(',')} length ${Math.round(med(q.map((d) => d.length)))}`;
    }).join('\n                    '));
    const lead = (h: number[]) => { let b = -1; for (const c of colours) if (b < 0 || h[c] > h[b]) b = c; return b; };
    const at120 = g.filter((d) => d.history.length > 121);
    const behind = (t: number) => { const q = g.filter((d) => d.history.length > t + 1); return `${pct(q.filter((d) => lead(d.history[t]) !== d.winner).length, q.length)} of ${q.length}`; };
    console.log('leader then lost   ', [60, 120, 180, 240].map((t) => `${t}s ${behind(t)}`).join('  '));
    const gap = (lo: number, hi: number) => { const q = at120.filter((d) => { const h = d.history[120], b = lead(h), tot = h[0] + h[1] + h[2] + h[3]; const s = h[b] / tot; return s >= lo && s < hi; }); return `${pct(q.filter((d) => lead(d.history[120]) !== d.winner).length, q.length)} of ${q.length}`; };
    console.log('  by lead at 2:00  ', `under 60% share: ${gap(0, 0.6)}   60-75%: ${gap(0.6, 0.75)}   over 75%: ${gap(0.75, 1.1)}`);
    console.log('lead changes       ', avg(g.map((d) => { let c = 0, l = -1; for (let t = 30; t < d.history.length; t++) { const b = lead(d.history[t]); if (l >= 0 && b !== l) c++; l = b; } return c; })).toFixed(1));
    console.log('led for good from  ', `median ${med(g.map((d) => { let t = d.history.length - 1; while (t > 0 && lead(d.history[t]) === d.winner) t--; return t; }))} s`);
    const out = g.filter((d) => d.length < (params.matchSeconds ?? 300) - 0.1);
    console.log('still going at     ', [120, 150, 180, 210, 240].map((t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} ${pct(g.filter((d) => d.length > t).length, g.length)}`).join('  '), `  smallest share that still won: ${Math.round(100 * Math.min(...g.map((d) => { let low = 1; for (let t = 60; t < d.history.length; t++) { const h = d.history[t]; if (d.winner >= 0) low = Math.min(low, h[d.winner] / Math.max(1, h[0] + h[1] + h[2] + h[3])); } return low; })))}%`);
    console.log('ended by           ', `wiped out ${pct(out.length, g.length)} (median ${Math.round(med(out.map((d) => d.length)))} s), sundown ${pct(g.length - out.length, g.length)} (winner's share ${Math.round(100 * avg(g.filter((d) => !out.includes(d)).map((d) => Math.max(...d.counts) / d.counts.reduce((a, b) => a + b, 0))))}%, within 60%: ${g.filter((d) => !out.includes(d) && Math.max(...d.counts) < 0.6 * d.counts.reduce((a, b) => a + b, 0)).length})`);
    console.log('loose left         ', [60, 120, 180].map((t) => `${t}s ${Math.round(100 * avg(g.filter((d) => d.history.length > t).map((d) => d.history[t][4] / d.history[0].reduce((a, b) => a + b, 0))))}%`).join('  '), `  dyed at 60s: ${Math.round(avg(g.map((d) => (d.history[60] ?? d.history[d.history.length - 1]).slice(0, 4).reduce((a, b) => a + b, 0))))}`);
    const af = g.flatMap((d) => d.after);
    console.log('bell               ', `${avg(g.flatMap((d) => d.bells)).toFixed(1)} rings per ram; share 10 s later ${(100 * avg(af)).toFixed(1)} points (gained ${pct(af.filter((v) => v > 0.005).length, af.length)}, lost ${pct(af.filter((v) => v < -0.005).length, af.length)})`);
    console.log('cost               ', `${avg(g.map((d) => d.ms)).toFixed(2)} ms per tick, bot ${avg(g.map((d) => d.think)).toFixed(3)} ms`);
  }
}
