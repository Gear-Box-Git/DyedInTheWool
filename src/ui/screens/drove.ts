import { FLOCKS } from '../../contracts.ts';
import { droveGoalText, roadOf, ROADS, type Road } from '../../drove/levels.ts';
import { page, type App, type Screen } from '../app.ts';
import { cap, h, icon, stars } from '../dom.ts';
import { titleScreen } from './title.ts';

const W = 2700, H = 560;

/** Spring greens on the way down. By the way home the bracken has turned. */
const GREENS = { fell: ['#8d9a86', '#7b8a7c', '#66766d'], hill: ['#9fb35c', '#86a04b', '#6b863e'], field: '#7fa045', patch: ['#8cad4e', '#75963e', '#94b257', '#6d8f3a'], leaf: ['#4f7a2a', '#6b9a38', '#3c6220'] };
const RUSSETS: typeof GREENS = { fell: ['#a59a8c', '#8d8379', '#726a66'], hill: ['#c79a52', '#ad7f42', '#8a6236'], field: '#a39a4a', patch: ['#b5a552', '#948b40', '#bd9f4c', '#8f8a3d'], leaf: ['#b0662a', '#d18a35', '#854a22'] };

/** The country between the fells and the shore, cut from flat shapes. Going home the shore is on the left. The sun stays where it is. */
function country(home: boolean): string {
  const ink = home ? RUSSETS : GREENS, X = (x: number) => (home ? W - x : x);
  let s = 7;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const p = (fill: string, ...n: number[]) => `<polygon fill="${fill}" points="${n.map((v, i) => (i % 2 ? v : X(v)).toFixed(0)).join(' ')}"/>`;
  const out: string[] = [`<rect width="${W}" height="${H}" fill="#cfe0dc"/>`, p('#dcead9', 0, 90, W, 160, W, H, 0, H)];
  // Hills get lower as the road goes on. Each has a sunny side and a shady one.
  const hill = (x: number, y: number, w: number, hh: number, [sun, mid, shade]: string[]) => {
    const [lit, dark] = home ? [shade, sun] : [sun, shade];
    const t = x + (r() - 0.5) * w * 0.2, k = w / 2;
    out.push(p(mid, x - k, y, x - k * 0.5, y - hh * 0.62, t, y - hh, x + k * 0.55, y - hh * 0.55, x + k, y));
    out.push(p(lit, x - k, y, x - k * 0.5, y - hh * 0.62, t, y - hh, t - k * 0.16, y - hh * 0.4, x - k * 0.3, y));
    out.push(p(dark, t, y - hh, x + k * 0.55, y - hh * 0.55, x + k, y, x + k * 0.35, y, t + k * 0.14, y - hh * 0.5));
  };
  for (let x = -60; x < 1500; x += 190) hill(x + r() * 60, 330, 420, 285 - x * 0.12 + r() * 40, ink.fell);
  for (let x = 0; x < 2150; x += 230) hill(x + r() * 90, 370, 480, 215 - x * 0.065 + r() * 30, ink.hill);
  out.push(p(ink.field, 0, 320, 500, 300, 1200, 325, 1900, 345, 2420, 350, 2420, H, 0, H));
  for (let i = 0; i < 34; i++) { const x = r() * 2150, y = 350 + r() * 190, w = 120 + r() * 200; out.push(p(ink.patch[i % 4], x, y, x + w * 0.6, y - 12 - r() * 10, x + w, y + 8, x + w * 0.5, y + 22)); }
  // Sand, then the sea.
  out.push(p('#e3cf9c', 2270, 330, 2420, 318, 2480, 400, 2440, 480, 2500, H, 2240, H, 2300, 450));
  out.push(p('#2f86a6', 2400, 300, W, 288, W, H, 2470, H, 2415, 482, 2462, 400));
  out.push(p('#3c98b5', 2440, 330, W, 318, W, 372, 2478, 392), p('#3c98b5', 2450, 470, W, 440, W, 474, 2480, 505), p('#f3ead0', 2400, 300, 2412, 300, 2474, 400, 2427, 482, 2482, H, 2468, H, 2413, 482, 2460, 400));
  const wall = (...n: number[]) => out.push(`<polyline fill="none" stroke="#5a5a48" stroke-opacity=".35" stroke-width="10" points="${n.map((v, i) => (i % 2 ? v + 5 : X(v) + 2)).join(' ')}"/><polyline fill="none" stroke="#d3cebf" stroke-width="7" stroke-dasharray="13 2" points="${n.map((v, i) => (i % 2 ? v : X(v))).join(' ')}"/>`);
  wall(300, 330, 350, 420, 330, H); wall(640, 322, 760, 390, 740, 470, 800, H); wall(1560, 345, 1640, 430, 1610, H); wall(1900, 352, 2050, 420, 2040, H);
  const tree = (x: number, y: number, k: number) => out.push(`<ellipse cx="${X(x) + 16 * k}" cy="${y}" rx="${30 * k}" ry="${7 * k}" fill="#3d5522" opacity=".35"/>`, p('#5a4326', x - 4 * k, y, x - 3 * k, y - 26 * k, x + 4 * k, y - 26 * k, x + 5 * k, y),
    p(ink.leaf[0], x - 26 * k, y - 36 * k, x - 14 * k, y - 60 * k, x + 10 * k, y - 66 * k, x + 28 * k, y - 46 * k, x + 20 * k, y - 22 * k, x - 14 * k, y - 20 * k), p(ink.leaf[home ? 2 : 1], x - 26 * k, y - 36 * k, x - 14 * k, y - 60 * k, x + 10 * k, y - 66 * k, x - 2 * k, y - 42 * k), p(ink.leaf[home ? 1 : 2], x + 28 * k, y - 46 * k, x + 20 * k, y - 22 * k, x - 14 * k, y - 20 * k, x + 4 * k, y - 34 * k));
  const cot = (x: number, y: number) => out.push(`<ellipse cx="${X(x) + (home ? -24 : 34)}" cy="${y}" rx="48" ry="8" fill="#3d5522" opacity=".35"/>`, p('#efe7d4', x, y, x, y - 28, x + 58, y - 28, x + 58, y), p('#c99b5b', x - 7, y - 26, x + 6, y - 58, x + 52, y - 58, x + 65, y - 26), p('#a67d45', x + 28, y - 58, x + 52, y - 58, x + 65, y - 26, x + 34, y - 26), p('#9c958a', x + 42, y - 68, x + 52, y - 68, x + 52, y - 54, x + 42, y - 54), p('#7a4a24', x + 24, y, x + 24, y - 18, x + 35, y - 18, x + 35, y));
  for (const [x, y] of [[960, 372], [1050, 352], [1140, 376], [1240, 356], [1330, 380], [1010, 520], [1180, 530], [1300, 520], [2170, 380], [120, 540]]) cot(x, y);
  for (const [x, y, k] of [[210, 360, 1], [250, 372, 0.8], [520, 350, 1.1], [600, 540, 1.2], [860, 372, 1], [890, 540, 1.1], [1440, 366, 1.2], [1490, 380, 0.9], [1480, 540, 1.3], [1760, 366, 1.1], [1820, 380, 0.9], [1760, 548, 1.2], [1960, 540, 1.1], [2110, 545, 0.9], [420, 545, 1]]) tree(x, y, k);
  for (let i = 0; i < 70; i++) { const x = r() * 2200, y = 385 + r() * 160; out.push(`<g transform="translate(${X(x).toFixed(0)} ${y.toFixed(0)}) scale(${home ? '-1 1) scale(' : ''}${(0.6 + r() * 0.4).toFixed(2)})"><polygon fill="#fbf7ea" points="-8,-3 -4,-9 5,-9 9,-3 5,3 -5,3"/><polygon fill="#d8d2c0" points="9,-3 5,3 -5,3 0,-2"/><polygon fill="#201a14" points="-11,-6 -7,-7 -6,-2 -10,-1"/></g>`); }
  return out.join('');
}

/** Where stop i of n stands. The way home starts on the sand, not in the sea. */
const spot = (i: number, n: number, home: boolean): [number, number] => {
  const t = i / Math.max(1, n - 1);
  return [home ? 350 + t * 2250 : 95 + t * 2360, 438 + Math.sin(i * 1.35 + 0.4) * 58 - (1 - t) * 14];
};

export function droveScreen(app: App, at?: string, on?: Road): Screen {
  const all = (d: Road) => d.stops.filter((l) => app.droveStars[l.id]).length;
  // Whoever has finished the first road is ready for the second.
  const way = on ?? (at ? roadOf(at) : all(ROADS[0]) === ROADS[0].stops.length ? ROADS[1] : ROADS[0]), stops = way.stops;
  const got = (i: number) => app.droveStars[stops[i]?.id] ?? 0;
  const open = (i: number) => i === 0 || got(i - 1) > 0 || got(i) > 0;
  const furthest = stops.reduce((a, _, i) => (open(i) ? i : a), 0);
  let sel = Math.max(0, stops.findIndex((l) => l.id === at));
  if (!at || !open(sel)) sel = furthest;
  const back = () => app.go(titleScreen);

  const pts = stops.map((_, i) => spot(i, stops.length, way.id === 'home'));
  const road = (n: number) => pts.slice(0, n).map((p, i) => { if (!i) return `M${p[0]} ${p[1]}`; const q = pts[i - 1], m = (q[0] + p[0]) / 2; return `C${m} ${q[1]} ${m} ${p[1]} ${p[0]} ${p[1]}`; }).join('');
  const strip = h('div', { class: 'country' });
  strip.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${country(way.id === 'home')}<path d="${road(stops.length)}" fill="none" stroke="#5d6b2b" stroke-opacity=".5" stroke-width="22"/><path d="${road(stops.length)}" fill="none" stroke="#d9c592" stroke-width="15" stroke-linecap="round"/><path d="${road(furthest + 1)}" fill="none" stroke="${FLOCKS[app.settings.colour].css}" stroke-width="7" stroke-dasharray="4 14" stroke-linecap="round"/></svg>`;
  const buttons = stops.map((l, i) => {
    const b = h('button', {
      class: `stop${got(i) ? ' done' : ''}${open(i) ? '' : ' shut'}${i === furthest && !got(i) ? ' next' : ''}`, 'data-first': i === sel, 'data-quiet': true, 'aria-label': `Stop ${i + 1}, ${l.name}${open(i) ? got(i) ? `, ${got(i)} of 3 stars` : '' : ', not reached yet'}`,
      style: `left:${(pts[i][0] / W) * 100}%;top:${(pts[i][1] / H) * 100}%`,
      onclick: () => { if (sel === i && open(i)) go(); else { pick(i); app.stage.sound.ui('move'); } }, onfocus: () => pick(i),
    }, open(i) ? h('b', {}, String(i + 1)) : icon('lock'), got(i) ? stars(got(i)) : null);
    return b;
  });
  let was = '';
  stops.forEach((l, i) => { if (l.place !== was) { was = l.place; strip.append(h('span', { class: 'place', style: `left:${(pts[i][0] / W) * 100}%` }, l.place)); } });
  strip.append(...buttons);
  const scroll = h('div', { class: 'journey' }, strip), info = h('section', { class: 'about', 'aria-live': 'polite' });
  const go = () => {
    const l = stops[sel];
    app.play({ config: () => l.config((Math.random() * 1e9) | 0, app.settings.colour), level: l, from: () => droveScreen(app, l.id) });
  };
  const start = h('button', { class: 'go', onclick: () => { if (open(sel)) go(); } }, 'Walk on');
  const roads = h('div', { class: 'roads', role: 'group', 'aria-label': 'Which road' }, ROADS.map((d) =>
    h('button', { 'aria-pressed': String(d === way), 'aria-label': `${d.name}, ${all(d)} of ${d.stops.length} stops done`, onclick: () => { if (d !== way) app.show(droveScreen(app, undefined, d)); } }, d.name)));
  let first = true;
  const pick = (i: number) => {
    sel = i;
    const l = stops[i], ok = open(i);
    buttons.forEach((b, k) => b.classList.toggle('sel', k === i));
    info.replaceChildren(
      h('div', {}, h('h2', {}, `${i + 1}. ${l.name}`), h('p', {}, ok ? l.teach : 'Finish the stop before this one and the gate will be open.')),
      h('div', { class: 'aim' }, ok ? h('b', {}, droveGoalText(l)) : icon('lock'), stars(got(i))));
    start.setAttribute('aria-disabled', String(!ok));
    const x = (pts[i][0] / W) * strip.offsetWidth - scroll.clientWidth / 2;
    if (strip.offsetWidth) scroll.scrollTo({ left: x, behavior: first || app.settings.reducedMotion ? 'auto' : 'smooth' });
    first = false;
  };
  requestAnimationFrame(() => { first = true; pick(sel); });
  const total = stops.reduce((a, _, i) => a + got(i), 0);
  return {
    back,
    el: page({ title: 'The long drove', tone: 'blue', back, action: h('div', { class: 'ways' }, roads, start), class: 'full' }, scroll,
      h('div', { class: 'below' }, info, h('p', { class: 'fine' }, `${total} of ${stops.length * 3} stars. ${cap(FLOCKS[app.settings.colour].name)} is leading the way.`))),
  };
}
