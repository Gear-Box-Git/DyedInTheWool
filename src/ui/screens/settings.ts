import { DEVICE_NAMES } from '../../game/input.ts';
import type { Quality } from '../../contracts.ts';
import { page, type App, type Screen } from '../app.ts';
import { h } from '../dom.ts';
import { choice } from './setup.ts';
import { titleScreen } from './title.ts';

export function settingsScreen(app: App, done?: () => void): Screen {
  const s = app.settings, back = done ?? (() => app.go(titleScreen));
  const slide = (label: string, key: 'master' | 'music' | 'effects', first = false) => {
    const out = h('output', {}, `${Math.round(s[key] * 100)}`);
    const el = h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(s[key] * 100), 'aria-label': label, 'data-first': first });
    const fill = () => el.style.setProperty('--at', `${el.value}%`);
    fill();
    el.addEventListener('input', () => { s[key] = +el.value / 100; out.textContent = el.value; fill(); app.applySettings(); });
    el.addEventListener('change', () => app.stage.sound.ui('pick'));
    return h('label', { class: 'line' }, h('span', {}, label), el, out);
  };
  const pick = <T,>(label: string, note: string, options: [T, string][], get: () => T, set: (v: T) => void) =>
    h('div', { class: 'line' }, h('span', {}, label, note ? h('small', {}, note) : null), choice(label, options, get, (v) => { set(v); app.applySettings(); }));
  const onOff: [boolean, string][] = [[true, 'On'], [false, 'Off']];
  return {
    back,
    el: page({ title: 'Settings', tone: 'plum', back },
      h('div', { class: 'cols' },
        h('section', {}, h('h2', {}, 'Sound'), slide('Everything', 'master', true), slide('Music', 'music'), slide('Sheep and bells', 'effects')),
        h('section', {}, h('h2', {}, 'Picture'),
          pick<Quality | 'auto'>('Quality', 'Lower it if the flock stutters', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], () => s.quality, (v) => { s.quality = v; }),
          pick('Patterns on the wool', 'If the dyes look alike to you', onOff, () => s.patterns, (v) => { s.patterns = v; }),
          pick('Less movement', 'Calmer menus and camera', onOff, () => s.reducedMotion, (v) => { s.reducedMotion = v; }),
          done ? h('p', { class: 'fine' }, 'Patterns and movement change from the next match.') : null),
        h('section', { class: 'wide' }, h('h2', {}, 'Controls'),
          h('p', {}, 'When you play alone, use whatever is nearest. On a sofa, give each ram its own.'),
          h('dl', { class: 'keys' }, Object.values(DEVICE_NAMES).concat({ name: 'Gamepad', how: 'Stick to walk, any face button rings' }).map((d) => h('div', {}, h('dt', {}, d.name), h('dd', {}, d.how))),
            h('div', {}, h('dt', {}, 'Pause'), h('dd', {}, 'Escape, P or Start')))))),
  };
}
