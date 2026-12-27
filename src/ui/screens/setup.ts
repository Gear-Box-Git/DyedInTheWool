import { FLOCKS } from '../../contracts.ts';
import { deviceHow, deviceName, KEYS, type Device } from '../../game/input.ts';
import { MAPS } from '../../maps.ts';
import { page, type App, type Screen } from '../app.ts';
import { cap, h } from '../dom.ts';
import { buildConfig, isBot, isHuman, LEVELS, newPlan, planProblem, seatColour, type Mode, type Plan, type Role } from '../plan.ts';
import { playScreen } from './title.ts';

const TITLES: Record<Mode, string> = { solo: 'Against the computer', sofa: 'Sofa', teams: 'Two rams, one flock' };
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** A list of maps with one big picture. Used here and for online games. */
export function mapPicker(app: App, get: () => string, set: (id: string) => void): { el: HTMLElement; refresh: () => void } {
  const big = h('div', { class: 'land' }), strip = h('div', { class: 'lands', role: 'group', 'aria-label': 'Choose the land' });
  const refresh = () => {
    const m = MAPS.find((x) => x.id === get()) ?? MAPS[0];
    big.replaceChildren(app.thumb(m, 800, 450), h('div', {}, h('h3', {}, m.name), h('p', {}, m.blurb)));
    for (const b of strip.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === m.id));
  };
  for (const m of MAPS) strip.append(h('button', { 'data-id': m.id, 'aria-label': m.name, title: m.name, onclick: () => { set(m.id); refresh(); } }, app.thumb(m, 200, 112), h('span', {}, m.name)));
  refresh();
  return { el: h('section', { class: 'lander' }, big, strip), refresh };
}

/** ‹ something › */
export function stepper(label: string, text: string, step: (d: number) => void): HTMLElement {
  return h('div', { class: 'step', role: 'group', 'aria-label': label },
    h('button', { 'aria-label': `${label}: previous`, 'data-k': `${label}-`, onclick: () => step(-1) }, '‹'),
    h('span', { 'aria-live': 'polite' }, text),
    h('button', { 'aria-label': `${label}: next`, 'data-k': `${label}+`, onclick: () => step(1) }, '›'));
}

export function choice<T>(label: string, options: [T, string][], get: () => T, set: (v: T) => void): HTMLElement {
  const el = h('div', { class: 'choice', role: 'group', 'aria-label': label });
  const mark = () => [...el.children].forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === get())));
  for (const [v, t] of options) el.append(h('button', { onclick: () => { set(v); mark(); } }, t));
  mark();
  return el;
}

const planFor = (app: App, mode: Mode): Plan => (app.plans[mode] ??= newPlan(mode, MAPS[0].id, app.settings.colour, app.stage.input.padList(), coarse()));
export const soloPlan = (app: App): Plan => planFor(app, 'solo');
export function startPlan(app: App, mode: Mode, from: () => Screen): void {
  const plan = planFor(app, mode);
  if (planProblem(plan)) return;
  app.play({ config: () => buildConfig(plan, MAPS.find((m) => m.id === plan.mapId) ?? MAPS[0], (Math.random() * 1e9) | 0), from });
}

export function setupScreen(app: App, mode: Mode): Screen {
  const { input } = app.stage, plan = planFor(app, mode);
  const back = () => app.go(playScreen);
  const rams = h('div', { class: `rams ${mode}` }), why = h('p', { class: 'why', role: 'status' });
  const go = h('button', { class: 'go', 'data-first': true, 'data-quiet': true, onclick: () => startPlan(app, mode, () => setupScreen(app, mode)) }, 'Start');

  const devices = (): string[] => [...input.padList(), 'keys1', 'keys2', 'keys3', 'keys4', 'mouse', ...(coarse() ? ['touch'] : [])];
  const roles = (): Role[] => [...(mode === 'solo' ? [] : devices()), 'bot0', 'bot1', 'bot2', 'bot3', 'off'];
  const roleName = (r: Role) => (r === 'off' ? 'Nobody' : isBot(r) ? `${LEVELS[+r[3]]} computer` : mode === 'solo' ? 'You' : deviceName(r));
  const step = (seat: number, d: number) => {
    const all = roles(), taken = plan.seats.filter((r, i) => i !== seat && isHuman(r));
    let k = Math.max(0, all.indexOf(plan.seats[seat]));
    do k = (k + d + all.length) % all.length; while (taken.includes(all[k]));
    plan.seats[seat] = all[k];
    draw();
  };

  const card = (seat: number): HTMLElement => {
    const c = seatColour(plan, seat), role = plan.seats[seat], f = FLOCKS[c], you = mode === 'solo' && isHuman(role);
    const face = h('img', { src: app.portrait(c), alt: '', draggable: 'false' });
    const head = [face, h('span', { class: 'who' }, h('b', {}, f.name), h('small', {}, f.line))];
    // Alone, picking a ram makes it yours and gives your old one to a computer.
    const top = mode === 'solo'
      ? h('button', { class: 'face', 'data-k': `ram${seat}`, 'aria-pressed': String(you), 'aria-label': `Be ${f.name}, the ${f.dye} ram. ${f.line}`, onclick: () => {
        const old = plan.seats.indexOf('any');
        if (old === seat) return;
        plan.seats[old] = isBot(role) ? role : 'bot1';
        plan.seats[seat] = 'any';
        app.settings.colour = seat; app.applySettings();
        draw();
      } }, ...head, you ? h('em', {}, 'You') : null)
      : h('div', { class: 'face' }, ...head);
    return h('div', { class: `ram c${c}${role === 'off' ? ' off' : ''}`, 'data-seat': seat }, top,
      you ? h('p', { class: 'step still' }, coarse() ? 'Drag anywhere' : 'Any keys, mouse or gamepad') : stepper(mode === 'teams' ? `Ram ${seat + 1}` : f.name, roleName(role), (d) => step(seat, d)),
      mode !== 'solo' && isHuman(role) ? h('p', { class: 'how' }, deviceHow(role)) : null);
  };
  const teamPick = (t: 0 | 1) => stepper(`Flock ${t + 1}`, `${cap(FLOCKS[plan.teamColours[t]].dye)} flock`, (d) => {
    let c = plan.teamColours[t];
    do c = (c + d + 4) % 4; while (c === plan.teamColours[1 - t]);
    plan.teamColours[t] = c;
    draw();
  });

  const draw = () => {
    const at = (document.activeElement as HTMLElement | null)?.dataset?.k;
    if (mode === 'teams') rams.replaceChildren(...([0, 1] as const).map((t) => h('div', { class: `team c${plan.teamColours[t]}` }, teamPick(t), h('div', {}, card(t * 2), card(t * 2 + 1)))));
    else rams.replaceChildren(...[0, 1, 2, 3].map(card));
    if (at) rams.querySelector<HTMLElement>(`[data-k="${CSS.escape(at)}"]`)?.focus();
    const p = planProblem(plan);
    why.textContent = p || (mode === 'solo' ? 'All four play exactly the same. The only edge is how you steer.' : coarse() && plan.seats.filter(isHuman).length < 2 ? 'One screen, one thumb. Plug in a gamepad or a keyboard and somebody else can join.' : 'Try your keys or stick. Your ram will nod.');
    why.classList.toggle('bad', !!p);
    go.setAttribute('aria-disabled', String(!!p));
  };
  const dropped = () => {
    const now = input.padList();
    for (const [i, r] of plan.seats.entries()) if (r.startsWith('pad') && !now.includes(r as Device)) plan.seats[i] = ['keys1', 'keys2', 'keys3', 'keys4'].find((k) => !plan.seats.includes(k)) ?? 'bot1';
  };
  // It may have gone while this page was away.
  dropped();
  draw();

  const land = mapPicker(app, () => plan.mapId, (id) => { plan.mapId = id; });
  const known = new Set(input.padList());
  // Let people find out which ram is theirs before it matters.
  const seen = (e: KeyboardEvent) => { nod(plan.seats.findIndex((r) => r.startsWith('keys') && keyBelongs(r, e.code))); };
  const nod = (seat: number) => { const el = seat >= 0 ? rams.querySelector<HTMLElement>(`[data-seat="${seat}"] img`) : null; if (el && !el.classList.contains('nod')) { el.classList.add('nod'); setTimeout(() => el.classList.remove('nod'), 450); } };
  if (mode !== 'solo') window.addEventListener('keydown', seen);
  return {
    back,
    gone: () => window.removeEventListener('keydown', seen),
    pads: () => {
      if (mode === 'solo') return;
      const now = input.padList();
      // A new gamepad takes over from somebody on the keyboard, one that has gone gives its seat back.
      for (const p of now) if (!known.has(p) && !plan.seats.includes(p)) {
        const s = plan.seats.findIndex((r) => r.startsWith('keys'));
        if (s >= 0) plan.seats[s] = p; else { const b = plan.seats.findIndex((r) => !isHuman(r)); if (b >= 0) plan.seats[b] = p; }
      }
      dropped();
      known.clear();
      for (const p of now) known.add(p);
      draw();
    },
    frame: () => { if (mode !== 'solo') plan.seats.forEach((r, i) => { if (r.startsWith('pad')) { const v = input.look(r as Device); if (v[0] || v[1]) nod(i); } }); },
    el: page({ title: TITLES[mode], tone: { solo: 'red', sofa: 'blue', teams: 'yel' }[mode], back, action: go },
      h('div', { class: 'setup' }, land.el,
        h('section', { class: 'flocks' }, rams, why,
          h('div', { class: 'row' }, h('b', {}, 'How long'), choice('How long', [[false, '5 minutes'], [true, '3 minutes']], () => plan.quick, (v) => { plan.quick = v; }))))),
  };
}
function keyBelongs(role: string, code: string): boolean {
  const k = KEYS[role];
  return !!k && Object.values(k).some((s: string[]) => s.includes(code));
}
