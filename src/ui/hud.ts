import { FLOCKS, type MatchConfig, type Sim } from '../contracts.ts';
import type { Input } from '../game/input.ts';
import { STICK_REACH } from '../game/input.ts';
import { tideLevel, tideWarning } from '../sim/mapdef.ts';
import { cap, clock, h, icon, num, say } from './dom.ts';
import { ORDER } from './knit.ts';

/** Marked ground a drove level asks you to fill. */
type Fold = { kind: 'circle'; x: number; y: number; r: number } | { kind: 'rect'; x: number; y: number; w: number; h: number };

export interface HudOptions {
  sim: Sim;
  config: MatchConfig;
  /** Seats steered on this machine. */
  mine: number[];
  input: Input;
  toScreen: (x: number, y: number) => { x: number; y: number };
  onPause: () => void;
  /** Short words for a drove goal. */
  goal?: string;
  /** A match over the network, which cannot be hurried. */
  online?: boolean;
}

const NUDGE = 'Sheep walk to your ram. Go and stand somewhere.';

/** The score card and everything else laid over the field. */
export class Hud {
  readonly el: HTMLElement;
  private readonly o: HudOptions;
  private readonly left = h('span');
  private readonly right = h('span');
  private readonly bar = h('p', { class: 'share' });
  private readonly parts: HTMLElement[];
  private readonly bells: { ram: number; el: HTMLElement; ready: boolean | null }[] = [];
  /** Who steers what, held under the rams themselves until everybody has found theirs. */
  private readonly names = h('div', { class: 'names' });
  private readonly tags = new Map<number, HTMLElement>();
  private namesUntil = 7;
  private readonly notes = h('div', { class: 'notes', role: 'status' });
  private readonly call = h('div', { class: 'call', role: 'status' });
  private readonly tide = h('div', { class: 'tag tide', hidden: true });
  private readonly wait = h('div', { class: 'tag waiting', role: 'status', hidden: true });
  private readonly goal = h('div', { class: 'tag goal', hidden: true });
  private readonly goalText = h('span');
  private readonly goalBar = h('i');
  private readonly bigBell: HTMLButtonElement;
  private lesson: HTMLElement | null = null;
  private readonly stick = h('div', { class: 'stick', hidden: true }, h('i'));
  private readonly mark: SVGSVGElement;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private leader = -1;
  private leadSince = 0;
  private said = 0;
  private since = 9;
  private markAt = '';

  constructor(o: HudOptions) {
    this.o = o;
    const { sim } = o;
    this.parts = ORDER.map((c) => h('i', { class: `c${c}` }));
    this.bar.append(...this.parts);
    const pause = h('button', { class: 'hudbtn pausebtn', 'aria-label': 'Pause', tabindex: -1, onclick: () => o.onPause() }, icon('pause'));
    this.bigBell = h('button', { class: 'bigbell', 'aria-label': 'Ring the bell', tabindex: -1, hidden: true }, icon('bell'));
    // Answer the finger going down, not coming up.
    this.bigBell.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); o.input.last = 'touch'; o.input.ring('touch'); });
    const bells = h('div', { class: 'bells' });
    for (const i of o.mine) {
      const c = sim.rams[i].colour;
      const el = h('div', { class: `bell c${c}` }, icon('bell'));
      this.bells.push({ ram: i, el, ready: null });
      bells.append(el);
    }
    if (o.goal) { this.goal.hidden = false; this.goal.append(h('b', {}, o.goal), h('p', {}, this.goalBar), this.goalText); }
    this.mark = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.mark.setAttribute('class', 'mark');
    this.mark.setAttribute('aria-hidden', 'true');
    this.el = h('div', { class: 'hud' },
      h('div', { class: 'top' }, h('div', { class: 'card' }, h('div', {}, this.left, this.right), this.bar), h('div', { class: 'under' }, bells, this.goal, this.tide)),
      this.call, this.notes, this.wait, this.stick, pause, this.bigBell);
    this.el.prepend(this.mark, this.names);
    this.refresh();
  }

  /** Hang a name under a ram, and beside its bell if there is more than one bell. */
  name(ram: number, name: string, bell = ''): void {
    this.tags.get(ram)?.remove();
    const el = h('div', { class: `c${this.o.sim.rams[ram].colour}${this.o.mine.includes(ram) ? '' : ' far'}` }, h('b', {}, name), bell ? h('small', {}, icon('bell'), bell) : null);
    this.tags.set(ram, el);
    this.names.append(el);
    const b = this.o.mine.length > 1 ? this.bells.find((x) => x.ram === ram) : undefined;
    if (b) b.el.replaceChildren(icon('bell'), h('b', {}, name));
  }
  /** Show the names again for a moment. */
  remind(): void { this.namesUntil = Math.max(this.namesUntil, this.o.sim.time + 3); }

  /** What the bell does, in words, with the bell itself waving. */
  teachBell(how: string): void {
    this.lesson = this.note(`${how} to ring your bell. The flock runs for three seconds.`, -1, 9000);
    this.el.classList.add('teach');
    this.later(9000, () => this.el.classList.remove('teach'));
  }

  private later(ms: number, f: () => void): void {
    const t = setTimeout(() => { this.timers.delete(t); f(); }, ms);
    this.timers.add(t);
  }

  /** Big hand-cut words across the field, for a moment. */
  shout(text: string, sub = '', colour = -1, ms = 1700): void {
    const el = h('div', { class: colour >= 0 ? `c${colour}` : '' }, h('strong', {}, text), sub ? h('span', {}, sub) : null);
    this.call.replaceChildren(el);
    if (ms) this.later(ms, () => this.drop(el));
  }
  /** A small line at the bottom. */
  note(text: string, colour = -1, ms = 4200): HTMLElement {
    const el = h('div', { class: `tag${colour >= 0 ? ` c${colour}` : ''}` }, text);
    while (this.notes.childElementCount > 1) this.notes.firstElementChild!.remove();
    this.notes.append(el);
    if (ms) this.later(ms, () => this.drop(el));
    return el;
  }

  private drop(el: Element | null): void { if (el) { el.classList.add('bye'); this.later(400, () => el.remove()); } }

  /** Once per tick. */
  onTick(sim: Sim): void {
    const { mine, goal } = this.o, me = mine.length === 1 ? sim.rams[mine[0]].colour : -1;
    // The words from the count-in have done their job.
    if (sim.tick === 1) this.drop(this.call.firstElementChild);
    for (const e of sim.events) {
      if (e.type === 'bell' && this.lesson && mine.includes(e.ram)) { this.drop(this.lesson); this.lesson = null; this.el.classList.remove('teach'); }
      if (e.type === 'phase' && !goal) {
        if (e.phase === 'shove') this.shout('Shove', me >= 0 ? 'Go round them, not at them.' : 'Go round, not at.');
        if (e.phase === 'sundown') this.shout('Sundown', 'Shoving works twice as fast.');
      } else if (e.type === 'out') {
        const over = !goal && mine.length > 0 && mine.every((i) => sim.out[sim.rams[i].colour]);
        // Nobody here can do anything more, so the session hurries the rest along.
        if (over && mine.some((i) => sim.rams[i].colour === e.colour) && sim.phase !== 'over') this.note(this.o.online ? 'No sheep left. You can still watch.' : 'No sheep left. The others will be quick about it.', e.colour, 0);
        else this.note(e.colour === me ? 'You have no sheep left' : `${FLOCKS[e.colour].name} has no sheep left`, e.colour, 5000);
      }
    }
    // Who is in front, once it has settled for a moment.
    if (sim.tick % 15 === 0 && !goal && sim.phase !== 'over') {
      let best = -1, top = 0, second = 0;
      for (const c of sim.colours) { const v = sim.counts[c]; if (v > top) { second = top; top = v; best = c; } else if (v > second) second = v; }
      if (top - second < Math.max(6, top * 0.04)) best = -1;
      if (best < 0 || best === this.leader) this.leadSince = sim.time;
      else if (sim.time - this.leadSince > 3) {
        if (this.leader >= 0 && sim.time - this.said > 8) { this.note(best === me ? 'You take the lead' : `${cap(FLOCKS[best].dye)} takes the lead`, best, 3000); this.said = sim.time; }
        this.leader = best;
      }
    }
    // Nobody has touched anything yet: say what the game is.
    if (sim.tick === 240 && mine.length === 1 && !goal) {
      const r = sim.rams[mine[0]], s = sim.map.spawns[this.o.config.seats[mine[0]].spawn];
      if (Math.hypot(r.x - s[0], r.y - s[1]) < 2) this.note(NUDGE, -1, 6000);
    }
  }

  /** Why nothing is moving, online. */
  setWait(text: string): void {
    this.wait.hidden = !text;
    if (text) say(this.wait, text);
  }

  setGoal(text: string, progress: number): void {
    say(this.goalText, text);
    this.goalBar.style.width = `${Math.round(progress * 100)}%`;
  }

  /** Once per frame. Words and bars change a few times a second, the bell and stick every frame. */
  update(dt: number): void {
    this.since += dt;
    if (this.since > 0.12) { this.since = 0; this.refresh(); }
    this.placeNames();
    const s = this.o.input.stick;
    this.stick.hidden = !s;
    if (s) {
      this.stick.style.transform = `translate(${s.ox}px,${s.oy}px)`;
      (this.stick.firstElementChild as HTMLElement).style.transform = `translate(${Math.max(-1, Math.min(1, (s.x - s.ox) / STICK_REACH)) * 34}px,${Math.max(-1, Math.min(1, (s.y - s.oy) / STICK_REACH)) * 34}px)`;
    }
  }

  private placeNames(): void {
    const { sim, toScreen } = this.o, on = sim.time < this.namesUntil && sim.phase !== 'over';
    this.names.classList.toggle('bye', !on);
    if (!on) return;
    const wide = this.el.clientWidth;
    for (const [i, el] of this.tags) {
      const r = sim.rams[i], a = toScreen(r.x, r.y), b = toScreen(r.x + 2.6, r.y);
      el.style.transform = `translate(${Math.max(44, Math.min(wide - 44, a.x)).toFixed(1)}px,${(a.y + (b.x - a.x)).toFixed(1)}px) translateX(-50%)`;
    }
  }

  private refresh(): void {
    const { sim, mine, input } = this.o, colours = new Set(mine.map((i) => sim.rams[i].colour));
    let text: string;
    const gather = sim.phase === 'gather' && sim.loose > 0;
    if (sim.phase === 'sundown') text = colours.size === 1 ? `Sundown: ${num(sim.counts[[...colours][0]])} ${FLOCKS[[...colours][0]].dye}` : 'Sundown';
    else if (gather && !this.o.goal) text = `${num(sim.loose)} still to dye`;
    else if (colours.size === 1) { const c = [...colours][0]; text = sim.out[c] ? `No ${FLOCKS[c].dye} sheep left` : `You are ${FLOCKS[c].dye}: ${num(sim.counts[c])} sheep`; }
    else {
      const best = sim.colours.reduce((a, c) => (sim.counts[c] > sim.counts[a] ? c : a), sim.colours[0]);
      text = `${cap(FLOCKS[best].dye)} leads: ${num(sim.counts[best])} sheep`;
    }
    say(this.left, text);
    say(this.right, `${clock(sim.timeLeft)} left`);
    this.el.classList.toggle('dusk', sim.phase === 'sundown');
    ORDER.forEach((c, i) => { this.parts[i].style.width = `${((c === 4 ? sim.loose : sim.counts[c]) / Math.max(1, sim.n)) * 100}%`; });
    const full = sim.p.bellSeconds + sim.p.bellCooldown;
    for (const b of this.bells) {
      const r = sim.rams[b.ram], ready = r.cool <= 0;
      b.el.style.setProperty('--fill', `${Math.round((1 - r.cool / full) * 100)}%`);
      b.el.classList.toggle('spent', !!sim.out[r.colour]);
      if (ready !== b.ready) {
        b.el.classList.toggle('ready', ready);
        if (b.ready !== null) b.el.title = ready ? 'Bell ready' : 'Bell resting';
        b.ready = ready;
      }
    }
    const touch = input.last === 'touch';
    this.bigBell.hidden = !touch;
    this.el.classList.toggle('thumbs', touch && this.bells.length === 1);
    if (touch && this.bells[0]) {
      // Never hide the ram behind its own bell.
      const r = sim.rams[this.bells[0].ram], at = this.o.toScreen(r.x, r.y), b = this.bigBell, near = b.offsetWidth * 0.85;
      b.classList.toggle('thin', Math.abs(at.x - b.offsetLeft - b.offsetWidth / 2) < near && Math.abs(at.y - b.offsetTop - b.offsetHeight / 2) < near);
      this.bigBell.style.setProperty('--fill', this.bells[0].el.style.getPropertyValue('--fill'));
      this.bigBell.classList.toggle('ready', !!this.bells[0].ready);
    }
    const t = sim.map.tide;
    if (t) {
      const w = tideWarning(t, sim.time), lv = tideLevel(t, sim.time);
      const s = w > 0 && w <= 10 ? `Tide in ${Math.ceil(w)}` : lv > 0 ? 'The paths are flooding' : '';
      this.tide.hidden = !s;
      if (s && this.tide.dataset.s !== s) { this.tide.dataset.s = s; this.tide.replaceChildren(icon('tide'), s); }
    }
    this.drawMark();
  }

  /** A chalk line round the ground a level asks you to fill. */
  private drawMark(): void {
    const f = (this.o.sim.map as { fold?: Fold }).fold;
    if (!f) return;
    const pts: [number, number][] = [];
    if (f.kind === 'circle') for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; pts.push([f.x + Math.cos(a) * f.r, f.y + Math.sin(a) * f.r]); }
    else pts.push([f.x - f.w / 2, f.y - f.h / 2], [f.x + f.w / 2, f.y - f.h / 2], [f.x + f.w / 2, f.y + f.h / 2], [f.x - f.w / 2, f.y + f.h / 2]);
    const d = pts.map(([x, y]) => { const p = this.o.toScreen(x, y); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(' ');
    if (d !== this.markAt) { this.markAt = d; this.mark.innerHTML = `<polygon points="${d}"/>`; }
  }

  dispose(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.el.remove();
  }
}
