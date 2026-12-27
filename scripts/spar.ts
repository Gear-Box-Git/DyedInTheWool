/**
 * Spar: does one change to a computer ram make it better? Plays it against the plain one, places swapped, on the real maps.
 *   node scripts/spar.ts 36 a=3 b=2                     level 3 against level 2
 *   node scripts/spar.ts 36 a=2 b=2 wary=0 hold=0.4     level 2 with a change, against level 2
 * The share column is the first ram's mean share of the dyed sheep from 1:00 on (the winner's 100% counted to the end),
 * which settles much sooner than wins do. Add shoveRate=... and so on for the sim's own numbers, seed= for fresh matches.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import type { BotLevel, MatchConfig } from '../src/contracts.ts';
import { createBot, type Skill } from '../src/game/bots.ts';
import { MAPS } from '../src/maps.ts';
import { PARAMS } from '../src/sim/params.ts';
import { Sim } from '../src/sim/sim.ts';

interface Job { i: number; seed: number; levels: BotLevel[]; tweak: Record<string, unknown>; params: Record<string, number> }
interface Result { i: number; won: number; share: number; length: number; spawn: number; modes: Record<string, [number, number]> }
function play(j: Job): Result {
  const swap = j.i % 2, map = MAPS[(j.i >> 1) % MAPS.length];
  const cfg: MatchConfig = { map, seed: j.seed + (j.i >> 1) * 7, params: j.params, seats: j.levels.map((level, c) => ({ colour: c, spawn: c ^ swap, name: '', driver: { kind: 'bot', level } })) };
  const sim = new Sim({ ...cfg, rams: cfg.seats }), bots = cfg.seats.map((_, c) => createBot(cfg, c, c ? undefined : (j.tweak as Partial<Skill>)));
  const seen: string[] = [];
  while (sim.phase !== 'over') {
    sim.step(bots.map((b) => b.think(sim)));
    if (sim.tick % 30 === 0) seen.push((bots[0] as unknown as { mode: string }).mode);
  }
  const modes: Result['modes'] = {};
  const h = sim.history;
  for (let t = 60; t + 5 < h.length; t++) { const e = (modes[seen[t]] ??= [0, 0]); e[0]++; e[1] += ((h[t + 4][0] - h[t][0]) - (h[t + 4][1] - h[t][1])) / 8; }
  let s = 0, n = 0;
  for (let t = 60; t <= sim.p.matchSeconds; t++) { const r = h[Math.min(t, h.length - 1)]; s += r[0] / Math.max(1, r[0] + r[1]); n++; }
  return { i: j.i, won: sim.winner === 0 ? 1 : 0, share: s / n, length: sim.time, spawn: sim.winner < 0 ? -1 : sim.winner ^ swap, modes };
}
if (!isMainThread) {
  void workerData;
  parentPort!.on('message', (j: Job) => parentPort!.postMessage(play(j)));
} else {
  const args = process.argv.slice(2), n = Number(args[0] ?? 24), opt = Object.fromEntries(args.slice(1).map((a) => a.split('=') as [string, string]));
  const params: Record<string, number> = {}, tweak: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(opt)) {
    if (['a', 'b', 'seed', 'j'].includes(k)) continue;
    if (k in PARAMS) params[k] = Number(v); else tweak[k] = v === 'true' ? true : v === 'false' ? false : Number(v);
  }
  const levels = [Number(opt.a ?? 2), Number(opt.b ?? 2)] as BotLevel[], done: Result[] = [];
  let at = 0;
  await Promise.all(Array.from({ length: Number(opt.j ?? 2) }, () => new Promise<void>((ok) => {
    const w = new Worker(new URL(import.meta.url));
    const feed = () => { if (at < n) w.postMessage({ i: at++, seed: Number(opt.seed ?? 5000), levels, tweak, params }); else { void w.terminate(); ok(); } };
    w.on('message', (r: Result) => { done.push(r); feed(); });
    w.on('error', (e) => { console.log(e); ok(); });
    feed();
  })));
  const m = done.reduce((a, d) => a + d.share, 0) / n, sd = Math.sqrt(done.reduce((a, d) => a + (d.share - m) ** 2, 0) / n / n);
  const modes: Record<string, [number, number]> = {};
  for (const d of done) for (const [k, v] of Object.entries(d.modes)) { const e = (modes[k] ??= [0, 0]); e[0] += v[0]; e[1] += v[1]; }
  console.log(`${args.slice(1).join(' ')}: won ${done.reduce((a, d) => a + d.won, 0)} of ${n}, share ${(100 * m).toFixed(0)}% (+-${(100 * sd).toFixed(0)}), past 3:30 ${done.filter((d) => d.length > 210).length}, sundown ${done.filter((d) => d.length >= 299.9).length}, first start won ${done.filter((d) => d.spawn === 0).length}`);
  console.log('   ' + Object.entries(modes).sort((a, b) => b[1][0] - a[1][0]).map(([k, v]) => `${k} ${v[0]} s ${(v[1] / v[0]).toFixed(1)}/s`).join('   '));
}
