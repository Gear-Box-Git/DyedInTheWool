import type { App, Screen } from '../app.ts';
import { h } from '../dom.ts';
import { settingsScreen } from './settings.ts';

export interface PauseOptions { online: boolean; drove: boolean; resume: () => void }

export function pauseScreen(app: App, o: PauseOptions): Screen {
  const item = (t: string, f: () => void, first = false) => h('button', { class: `cut${first ? ' main' : ''}`, 'data-first': first, onclick: f }, h('b', {}, t));
  return {
    clear: true,
    back: o.resume,
    el: h('main', { class: 'pause', 'aria-label': 'Paused' },
      h('div', { class: 'sheet' },
        h('h1', {}, o.online ? 'Still going' : 'Paused'),
        h('p', {}, o.online ? 'Your friends cannot be paused. Your ram is standing about.' : 'The sheep have not noticed.'),
        h('nav', {},
          item('Carry on', o.resume, true),
          o.online ? null : item('Start again', () => app.again()),
          item('Settings', () => app.show(settingsScreen(app, () => app.show(pauseScreen(app, o)))) ),
          item(o.online ? (app.lobby.isHost ? 'End it for everyone' : 'Leave the match') : o.drove ? 'Back to the road' : 'Give up the hill', () => app.leave(false))))),
  };
}
