import { DROVE } from '../../drove/levels.ts';
import { page, type App, type Screen } from '../app.ts';
import { h } from '../dom.ts';
import { barnScreen } from './barn.ts';
import { droveScreen } from './drove.ts';
import { howScreen } from './how.ts';
import { onlineScreen } from './online.ts';
import { settingsScreen } from './settings.ts';
import { soloPlan, setupScreen, startPlan } from './setup.ts';
import { FLOCKS } from '../../contracts.ts';
import { MAPS } from '../../maps.ts';

export function titleScreen(app: App): Screen {
  const item = (label: string, note: string, go: (a: App) => Screen) =>
    h('button', { class: 'cut', onclick: () => app.go(go) }, h('b', {}, label), h('span', {}, note));
  const done = DROVE.filter((l) => app.droveStars[l.id]).length, hung = app.barn.all().length;
  const plan = soloPlan(app), me = plan.seats.indexOf('any'), map = MAPS.find((m) => m.id === plan.mapId) ?? MAPS[0];
  return {
    clear: true, key: 'title',
    el: h('main', { class: 'title' },
      h('div', { class: 'sheet' },
        h('h1', {}, 'Dyed in the Wool'),
        h('p', {}, 'You steer one ram with a bell. Thousands of sheep pour after it like water.'),
        h('nav', { 'aria-label': 'Main menu' },
          // One press from here to steering a ram.
          h('button', { class: 'cut main', 'data-first': true, 'data-quiet': true, onclick: () => startPlan(app, 'solo', () => titleScreen(app)) },
            h('b', {}, 'Play'), h('span', {}, `As ${FLOCKS[Math.max(0, me)].name}, on ${/^the /i.test(map.name) ? map.name.replace(/^The/, 'the') : map.name}`)),
          item('Pick a match', 'Friends, teams, other hills', playScreen),
          item('The long drove', done ? `${done} of ${DROVE.length} stops` : `${DROVE.length} stops, to the sea and back`, droveScreen),
          item('The barn', hung ? `${hung} blanket${hung === 1 ? '' : 's'} hanging` : 'Where the blankets go', barnScreen),
          item('How to play', 'It is mostly standing', howScreen),
          item('Settings', 'Sound, picture, controls', (a) => settingsScreen(a))))),
  };
}

export function playScreen(app: App): Screen {
  const back = () => app.go(titleScreen);
  app.warm();
  const mode = (tone: string, title: string, text: string, go: () => void, first = false) =>
    h('button', { class: `tile ${tone}`, 'data-first': first, onclick: go }, h('b', {}, title), h('span', {}, text));
  return {
    back, key: 'play',
    el: page({ title: 'Pick a match', tone: 'wool', back, class: 'full' },
      h('div', { class: 'tiles' },
        mode('red', 'Against the computer', 'You and up to three rams who never get tired.', () => app.go((a) => setupScreen(a, 'solo')), true),
        mode('blue', 'Sofa', 'Two to four of you on this screen. Share the keyboard or plug in gamepads.', () => app.go((a) => setupScreen(a, 'sofa'))),
        mode('yel', 'Two rams, one flock', 'Teams of two share a colour. Each sheep follows whichever ram is nearer.', () => app.go((a) => setupScreen(a, 'teams'))),
        mode('plum', 'Online', 'Send a friend a link. Up to four can play.', () => app.go((a) => onlineScreen(a))))),
  };
}
