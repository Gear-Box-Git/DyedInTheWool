/** Script of dev/net.html: online play with no menus and a flat picture. Arrow keys steer, space rings. */
import type { Bot, MatchConfig, RamInput } from '../src/contracts.ts';
import { Lobby, type OnlineMatch } from '../src/net/index.ts';
import { Rng } from '../src/sim/rng.ts';
import { LOOSE, type Sim } from '../src/sim/sim.ts';

class Rover implements Bot {
  private readonly rng: Rng;
  private q: RamInput = { x: 0, y: 0, bell: false };
  constructor(seed: number) { this.rng = new Rng(seed); }
  think(sim: Sim): RamInput {
    if (sim.tick % 20 === 0) this.q = { x: this.rng.int(255) - 127, y: this.rng.int(255) - 127, bell: this.rng.int(9) === 0 };
    return this.q;
  }
}
const makeBot = (c: MatchConfig, seat: number) => new Rover(c.seed + seat);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const keys = new Set<string>();
addEventListener('keydown', (e) => keys.add(e.key));
addEventListener('keyup', (e) => keys.delete(e.key));

const auto = new URLSearchParams(location.search).has('auto') ? new Rng(Math.floor(Math.random() * 1e9)) : null;
let robot: RamInput = { x: 0, y: 0, bell: false }, reads = 0;
const lobby = new Lobby({
  makeBot,
  read: () => {
    if (auto) {
      if (reads++ % 15 === 0) robot = { x: auto.int(255) - 127, y: auto.int(255) - 127, bell: auto.int(12) === 0 };
      return robot;
    }
    const on = (k: string) => (keys.has(k) ? 127 : 0);
    return { x: on('ArrowRight') - on('ArrowLeft'), y: on('ArrowDown') - on('ArrowUp'), bell: keys.has(' ') };
  },
});
const hashes: Record<number, number> = {};
let match: OnlineMatch | null = null, waits = 0, worst = 0, spent = 0;
const delays = new Set<number>();
lobby.on('match', (m) => {
  match = m;
  for (const k of Object.keys(hashes)) delete hashes[Number(k)];
  waits = worst = spent = 0;
  delays.clear();
  m.runner.onTick = (s) => { if (s.tick % 30 === 0) hashes[s.tick] = s.hash(); delays.add(m.lockstep.delay); };
});
const say = () => {
  const s = lobby.state, m = match;
  $('out').textContent = JSON.stringify(s, null, 1) + (m ? `\ntick ${m.runner.sim.tick} delay ${m.lockstep.delay} waits ${m.lockstep.stalls} resyncs ${m.lockstep.resyncs} ${m.waitText} ${m.endText}` : '');
};
lobby.on('change', say);
const name = () => $<HTMLInputElement>('name').value, text = $<HTMLTextAreaElement>('text');
$('host').onclick = () => void lobby.host(name());
$('join').onclick = () => void lobby.join($<HTMLInputElement>('code').value, name());
$('ready').onclick = () => lobby.setReady(true);
$('bot').onclick = () => lobby.set({ bots: lobby.state.settings.bots + 1 });
$('start').onclick = () => lobby.start();
$('leave').onclick = () => lobby.leave();
$('invite').onclick = async () => { text.value = (await lobby.makeInvite(name())) ?? ''; };
$('accept').onclick = async () => {
  if (lobby.state.role === 'host') await lobby.acceptReply(text.value);
  else text.value = (await lobby.acceptInvite(text.value, name())) ?? '';
};
const code = Lobby.codeIn(location.href);
if (code) $<HTMLInputElement>('code').value = code;

const g = $<HTMLCanvasElement>('c').getContext('2d')!, dyes = ['#d0261d', '#1857b0', '#f0aa1c', '#7a2482'];
let frame = 0;
const loop = () => {
  requestAnimationFrame(loop);
  if (!match) return;
  const t0 = performance.now();
  match.advance();
  spent += performance.now() - t0;
  if (match.runner.waiting) waits++;
  worst = Math.max(worst, match.lockstep.waited);
  if (frame++ % 4) return;
  const s = match.runner.sim;
  g.fillStyle = '#628a34'; g.fillRect(0, 0, 896, 504);
  for (let i = 0; i < s.n; i++) { g.fillStyle = s.colour[i] === LOOSE ? '#f6f1e3' : dyes[s.colour[i]]; g.fillRect(s.x[i] * 8 - 3, s.y[i] * 8 - 3, 6, 6); }
  for (const r of s.rams) { g.fillStyle = '#fff'; g.fillRect(r.x * 8 - 8, r.y * 8 - 8, 16, 16); g.fillStyle = dyes[r.colour]; g.fillRect(r.x * 8 - 6, r.y * 8 - 6, 12, 12); }
  if (frame % 20 === 1) say();
};
loop();

Object.assign(window, {
  lobby, hashes,
  report: () => match && {
    tick: match.runner.sim.tick, delay: match.lockstep.delay, delayMs: match.delayMs, delays: [...delays], rtt: lobby.state.players.map((p) => p.ping),
    stalls: match.lockstep.stalls, worst: Math.round(worst), resyncs: match.lockstep.resyncs, gone: match.lockstep.gone.map((x) => (x === Infinity ? null : x)),
    msPerTick: +(spent / Math.max(1, match.runner.sim.tick)).toFixed(2), sheep: match.runner.sim.n, over: match.over, end: match.endText, n: Object.keys(hashes).length,
  },
});
