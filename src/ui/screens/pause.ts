import type { App, Screen } from '../app.ts';
import { deviceName } from '../../game/input.ts';
import { h, say } from '../dom.ts';
import { settingsScreen } from './settings.ts';

export interface PauseOptions { online: boolean; drove: boolean; resume: () => void; gone: () => string[] }

export function pauseScreen(app: App, o: PauseOptions): Screen {
  const item = (t: string, f: () => void, first = false) => h('button', { class: `cut${first ? ' main' : ''}`, 'data-first': first, onclick: f }, h('b', {}, t));
  const words = h('p', { role: 'status' }), draw = () => {
    const g = o.gone();
    say(words, o.online ? 'Your friends cannot be paused. Your ram is standing about.' : g.length ? `${g.map(deviceName).join(' and ')} has gone quiet. Plug it back in, or carry on with one ram short.` : 'The sheep have not noticed.');
  };
  draw();
  return {
    clear: true, key: 'pause', pads: draw,
    back: o.resume,
    el: h('main', { class: 'pause', 'aria-label': 'Paused' },
      h('div', { class: 'sheet' },
        h('h1', {}, o.online ? 'Still going' : 'Paused'),
        words,
        h('nav', {},
          item('Carry on', o.resume, true),
          o.online ? null : item('Start again', () => app.again()),
          item('Settings', () => app.show(settingsScreen(app, () => app.show(pauseScreen(app, o)))) ),
          item(o.online ? (app.lobby.isHost ? 'End it for everyone' : 'Leave the match') : o.drove ? 'Back to the road' : 'Give up the hill', () => app.leave(false))))),
  };
}
