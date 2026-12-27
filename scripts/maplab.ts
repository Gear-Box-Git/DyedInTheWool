/**
 * Four (or two, or three) even computer rams on every battle map: who gets how many sheep by which start, who wins,
 * and whether anything is left standing somewhere it cannot get out of.
 *   node scripts/maplab.ts [map id or all] [rams] [seeds] [seconds]
 */
import type { MatchConfig } from '../src/contracts.ts';
import { createBot } from '../src/game/bots.ts';
import { MAPS } from '../src/maps.ts';
import { FlowField } from '../src/sim/flow.ts';
import { LOOSE, Sim } from '../src/sim/sim.ts';

const [which = 'all', rams = '4', seeds = '4', secs = '120'] = process.argv.slice(2), n = +rams;
for (const map of MAPS.filter((m) => which === 'all' || m.id === which)) {
  const at60 = new Array<number>(n).fill(0), first = new Array<number>(n).fill(0);
  let stuck = 0, left = 0, where = '';
  for (let k = 0; k < +seeds; k++) {
    const seats = Array.from({ length: n }, (_, i) => ({ colour: (i + k) % 4, spawn: i, driver: { kind: 'bot' as const, level: 2 as const }, name: '' }));
    const config: MatchConfig = { map, seats, seed: 100 + k }, s = new Sim({ ...config, rams: seats }), bots = seats.map((_, i) => createBot(config, i));
    let ox = s.x.slice(), oy = s.y.slice(), stay = new Uint8Array(s.n);
    while (s.time < +secs && s.phase !== 'over') {
      s.step(bots.map((b) => b.think(s)));
      if (s.tick === 60 * 30) seats.forEach((q, i) => { at60[i] += (s.counts[q.colour] / s.n) * 100 / +seeds; });
      if (s.tick % 150 === 0) {
        // Five seconds without a step while the ram is far off and nobody is shoving: stranded.
        for (let i = 0; i < s.n; i++) {
          const c = s.colour[i], f = c === LOOSE ? null : s.flow[c]!, still = Math.abs(s.x[i] - ox[i]) + Math.abs(s.y[i] - oy[i]) < 0.6;
          stay[i] = still && f && s.calm[i] > 5 && s.friends[i] < 3 && f.distAt(s.x[i], s.y[i]) > 30 ? stay[i] + 1 : 0;
          if (stay[i] === 2) { stuck++; where += ` ${s.x[i].toFixed(0)},${s.y[i].toFixed(0)}`; }
        }
        ox = s.x.slice(); oy = s.y.slice();
      }
    }
    left += s.loose / +seeds;
    let b = 0;
    seats.forEach((q, i) => { if (s.counts[q.colour] > s.counts[seats[b].colour]) b = i; });
    first[b]++;
  }
  // Ground a ram can stand on but not walk to.
  const s = new Sim({ map, rams: [{ colour: 0, spawn: 0 }], seed: 1, loose: 0 }), f = new FlowField(s.terrain), t = s.terrain;
  f.solve(new Float32Array(t.solid.length).fill(1).map((_, k) => (t.at((k % t.gw) + 0.5, Math.floor(k / t.gw) + 0.5) < 0.8 ? 1e6 : 1)), map.spawns[0]);
  let shut = 0;
  for (let y = 0; y < t.gh; y++) for (let x = 0; x < t.gw; x++) if (t.at(x + 0.5, y + 0.5) >= 0.8 && !(f.dist[y * t.gw + x] < 1e5)) shut++;
  console.log(`${map.id.padEnd(12)} ${n} rams  share at 60s ${at60.map((v) => v.toFixed(0)).join('/')}  ahead at ${secs}s ${first.join('/')}  loose left ${left.toFixed(0)}  stranded ${stuck}${where.slice(0, 60)}  shut-off ground ${shut}`);
}
