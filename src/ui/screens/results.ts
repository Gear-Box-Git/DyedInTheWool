import { FLOCKS } from '../../contracts.ts';
import { deviceName } from '../../game/input.ts';
import { DROVE } from '../../drove/levels.ts';
import type { MatchResult } from '../../game/session.ts';
import type { App, Screen } from '../app.ts';
import { saveBlanket } from '../blanket.ts';
import { h, num, stars } from '../dom.ts';
import { blanketCanvas } from './barn.ts';
import { droveScreen } from './drove.ts';
import { titleScreen } from './title.ts';

/** One dry line about how it went. */
export function remark(r: MatchResult): string {
  const { sim } = r, w = sim.winner;
  if (r.level) return r.won ? (r.stars === 3 ? 'Nobody could have done it better. Nobody was watching either.' : r.stars === 2 ? 'Neatly done.' : 'It counts.') : (r.verdict?.text ? `${r.verdict.text}. The sheep are happy to try again.` : 'The sheep are happy to try again.');
  if (r.cut) return r.cut;
  if (w < 0) return 'The sheep are as surprised as you are.';
  const total = sim.n || 1, share = sim.counts[w] / total;
  const second = Math.max(0, ...sim.colours.filter((c) => c !== w).map((c) => sim.counts[c]));
  if (sim.loose === 0 && second === 0) return 'Not one left over.';
  if (second === 0) return sim.loose > total * 0.12 ? `Nobody else has any. ${num(sim.loose)} were never asked.` : `Nobody else has any. ${num(sim.loose)} ${sim.loose === 1 ? 'has' : 'have'} yet to notice.`;
  if (share > 0.97) return 'Hardly any left over.';
  if (sim.counts[w] - second < total * 0.03) return `By ${num(sim.counts[w] - second)} sheep. Somebody will want that again.`;
  if (sim.loose > total * 0.12) return `${num(sim.loose)} sheep were never asked.`;
  return `${num(sim.counts[w])} sheep, ${num(second)} for whoever came next.`;
}

export function resultsScreen(app: App, r: MatchResult): Screen {
  const born = performance.now(), calm = app.settings.reducedMotion;
  const pic = blanketCanvas(r.blanket, !calm);
  const w = r.blanket.winner, next = r.level && r.won ? DROVE[DROVE.findIndex((l) => l.id === r.level!.id) + 1] : undefined;
  const title = r.level ? (r.won ? `${r.level.name}: done` : 'Not this time') : r.mine.length === 1 && r.won ? (r.blanket.title.startsWith('Every') ? r.blanket.title : 'The hill is yours') : r.blanket.title;
  const board = [...r.sim.colours].sort((a, b) => r.sim.counts[b] - r.sim.counts[a]);
  // Whose was which, for anyone who has already forgotten.
  const whose = (c: number) => {
    const at = r.mine.filter((i) => r.sim.rams[i].colour === c).map((i) => r.config.seats[i].driver);
    return at.length ? h('small', {}, r.mine.length === 1 ? 'you' : at.map((d) => (d.kind === 'human' ? deviceName(d.device) : 'you')).join(' and ')) : null;
  };
  const save = h('button', { onclick: async () => { save.textContent = (await saveBlanket(r.blanket)) ? 'Saved' : 'Could not save it'; } }, 'Save picture');
  const hang = r.level ? h('button', { onclick: () => { app.barn.hang(r.blanket); hang!.textContent = 'Hung in the barn'; hang!.setAttribute('aria-disabled', 'true'); } }, 'Hang in the barn') : null;
  const again = app.canPlayAgain ? h('button', { class: next ? '' : 'go', 'data-first': !next, onclick: () => app.again() }, r.level ? 'Try again' : 'Rematch') : null;
  // Online the next match starts once everyone has pressed this.
  const more = app.canPlayAgain || app.lobby.state === 'closed' ? null : h('button', { class: 'go', 'data-first': true, onclick: () => app.leave(true) }, 'Rematch');
  const gate = h('button', { 'data-first': !again && !next && !more, onclick: () => app.leave() }, r.level ? 'Back to the road' : app.canPlayAgain ? 'Change the hill' : more ? 'Back to the gate' : 'Go on');
  const off = app.lobby.onChange(() => { if (more && app.lobby.state === 'closed') { more.hidden = true; gate.textContent = 'Go on'; } });
  return {
    // People are still ringing their bells when this turns up.
    hold: 900,
    back: () => { if (performance.now() - born > 900) app.leave(); }, gone: () => { off(); pic.stop(); }, frame: pic.frame,
    el: h('main', { class: 'result', 'aria-label': 'Result' }, pic.el,
      h('div', { class: 'talk' },
        h('h1', { class: w >= 0 ? `t${w}` : '' }, title),
        r.level && r.won ? stars(r.stars ?? 1) : null,
        h('p', {}, remark(r)),
        r.level ? null : h('ol', { class: 'board' }, board.map((c) => h('li', { class: `c${c}` }, h('b', {}, FLOCKS[c].name, whose(c)), h('span', {}, num(r.sim.counts[c])))), r.sim.loose ? h('li', { class: 'c4' }, h('b', {}, 'Undyed'), h('span', {}, num(r.sim.loose))) : null),
        h('div', { class: 'acts' },
          next ? h('button', { class: 'go', 'data-first': true, onclick: () => app.play({ config: () => next.config((Math.random() * 1e9) | 0, app.settings.colour), level: next, from: () => droveScreen(app, next.id) }) }, 'Next stop') : null,
          again, more, gate,
          save, hang,
          h('button', { onclick: () => { if (!app.canPlayAgain) app.lobby.leave(); app.go(titleScreen); } }, 'Home')),
        r.level ? null : h('p', { class: 'fine' }, 'Read it from the top. The wider a colour, the more sheep it held.' + (r.cut ? '' : ' It is hanging in your barn.')))),
  };
}
