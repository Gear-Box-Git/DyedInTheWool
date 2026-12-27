import { FLOCKS } from '../../contracts.ts';
import { page, type App, type Screen } from '../app.ts';
import { BlanketPicture, drawSwatch, saveBlanket } from '../blanket.ts';
import { h } from '../dom.ts';
import type { BlanketData } from '../knit.ts';
import { titleScreen } from './title.ts';

export const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** A canvas that fills its box at the screen's own sharpness, up to a sensible size. Knits itself in if asked. */
export function blanketCanvas(data: BlanketData, knit: boolean, done?: () => void): { el: HTMLElement; stop: () => void; frame: (dt: number) => void } {
  const c = h('canvas', { role: 'img', 'aria-label': `A knitted blanket on a stone wall. ${data.title}. ${data.moments.map((m) => m.text).join('. ')}` });
  const box = h('div', { class: 'blanket' }, c);
  let pic: BlanketPicture | null = null, t = knit ? 0 : 1, told = !knit, timer: ReturnType<typeof setTimeout> | null = null;
  const make = () => {
    const w = box.clientWidth, hh = box.clientHeight;
    if (!w || !hh) return;
    const k = Math.min(devicePixelRatio || 1, 2, 1920 / w);
    c.width = Math.round(w * k); c.height = Math.round(hh * k);
    pic = new BlanketPicture(c, data, { scale: k });
    pic.draw(t);
  };
  const ro = new ResizeObserver(() => { if (timer) clearTimeout(timer); if (!pic) make(); else timer = setTimeout(make, 150); });
  ro.observe(box);
  // A press hurries it along.
  box.addEventListener('pointerdown', () => { if (t < 1) t = 0.9999; });
  return {
    el: box,
    stop: () => { ro.disconnect(); if (timer) clearTimeout(timer); pic = null; },
    frame: (dt) => {
      if (!pic || told) return;
      t = Math.min(1, t + dt / 5.5);
      pic.draw(t);
      if (t >= 1) { told = true; done?.(); }
    },
  };
}

export function barnScreen(app: App): Screen {
  const back = () => app.go(titleScreen), all = app.barn.all();
  const peg = (b: BlanketData, i: number) => {
    const c = h('canvas', { width: 170, height: 190, 'aria-hidden': 'true' });
    drawSwatch(c, b.rows);
    return h('button', { class: 'peg', 'data-first': i === 0, 'aria-label': `${b.title}, ${b.mapName}, ${day(b.when)}`, onclick: () => app.go((a) => hungScreen(a, b)) },
      c, h('span', { class: b.winner >= 0 ? `c${b.winner}` : 'c4' }, b.mapName));
  };
  return {
    back, key: 'barn',
    el: page({ title: 'The barn', tone: 'yel', back, class: 'barn' },
      all.length
        ? h('div', { class: 'pegs' }, all.map(peg))
        : h('div', { class: 'empty' }, h('h2', {}, 'Bare beams'), h('p', {}, 'Every match is knitted into a blanket and hung here. So far it is just beams and a swallow.')),
      app.barn.saved ? null : h('p', { class: 'fine' }, 'This browser will not let the barn keep things, so blankets last until you close the page.')),
  };
}

function hungScreen(app: App, b: BlanketData): Screen {
  const back = () => app.go(barnScreen), pic = blanketCanvas(b, false);
  const save = h('button', { onclick: async () => { save.textContent = (await saveBlanket(b)) ? 'Saved' : 'Could not save it'; } }, 'Save picture');
  const down = h('button', { onclick: () => {
    if (down.dataset.sure) { app.barn.remove(b); back(); return; }
    down.dataset.sure = '1'; down.textContent = 'Really take it down?';
  } }, 'Take it down');
  return {
    back, gone: pic.stop,
    el: h('main', { class: 'result' }, pic.el,
      h('div', { class: 'talk' },
        h('h1', { class: b.winner >= 0 ? `t${b.winner}` : '' }, b.title),
        h('p', {}, `${b.mapName}, ${day(b.when)}. ${b.winner >= 0 ? `Won by ${FLOCKS[b.winner].name}.` : 'Nobody won.'}`),
        h('div', { class: 'acts' },
          h('button', { class: 'back', 'data-first': true, onclick: back }, 'Back to the barn'),
          save, down))),
  };
}
