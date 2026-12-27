import { DROVE } from '../../drove/levels.ts';
import { page, type App, type Screen } from '../app.ts';
import { h } from '../dom.ts';
import { barnScreen } from './barn.ts';
import { droveScreen } from './drove.ts';
import { howScreen } from './how.ts';
import { onlineScreen } from './online.ts';
import { settingsScreen } from './settings.ts';
import { setupScreen } from './setup.ts';

export function titleScreen(app: App): Screen {
  const item = (label: string, note: string, go: (a: App) => Screen, first = false) =>
    h('button', { class: `cut${first ? ' main' : ''}`, 'data-first': first, onclick: () => app.go(go) }, h('b', {}, label), h('span', {}, note));
  const done = DROVE.filter((l) => app.droveStars[l.id]).length, hung = app.barn.all().length;
  return {
    clear: true,
    el: h('main', { class: 'title' },
      h('div', { class: 'sheet' },
        h('h1', {}, 'Dyed in the Wool'),
        h('p', {}, 'You steer one ram with a bell. Thousands of sheep pour after it like water.'),
        h('nav', { 'aria-label': 'Main menu' },
          item('Play', 'A hill, four rams, five minutes', playScreen, true),
          item('The long drove', done ? `${done} of ${DROVE.length} stops` : `${DROVE.length} stops, hills to sea`, droveScreen),
          item('The barn', hung ? `${hung} blanket${hung === 1 ? '' : 's'} hanging` : 'Where the blankets go', barnScreen),
          item('How to play', 'It is mostly standing', howScreen),
          item('Settings', 'Sound, picture, controls', (a) => settingsScreen(a))))),
  };
}

export function playScreen(app: App): Screen {
  const back = () => app.go(titleScreen);
  const mode = (tone: string, title: string, text: string, go: () => void, first = false) =>
    h('button', { class: `tile ${tone}`, 'data-first': first, onclick: go }, h('b', {}, title), h('span', {}, text));
  return {
    back,
    el: page({ title: 'Play', tone: 'wool', back, class: 'full' },
      h('div', { class: 'tiles' },
        mode('red', 'Against the computer', 'You and up to three rams who never get tired.', () => app.go((a) => setupScreen(a, 'solo')), true),
        mode('blue', 'Sofa', 'Two to four of you on this screen. Share the keyboard or plug in gamepads.', () => app.go((a) => setupScreen(a, 'sofa'))),
        mode('yel', 'Two rams, one flock', 'Teams of two share a colour. Each sheep follows whichever ram is nearer.', () => app.go((a) => setupScreen(a, 'teams'))),
        mode('plum', 'Online', 'Send a friend a link. Up to four can play.', () => app.go((a) => onlineScreen(a))))),
  };
}
