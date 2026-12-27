import { FLOCKS, WOOL } from '../../contracts.ts';
import { page, type App, type Screen } from '../app.ts';
import { h } from '../dom.ts';
import { titleScreen } from './title.ts';

type Dot = [x: number, y: number, colour: number, fade?: number];
/** A field seen from above, with sheep as little lumps. */
function field(dots: Dot[], rams: [number, number, number][], extra = '', label = ''): HTMLElement {
  const mix = (c: number, f: number) => (c > 3 ? WOOL : f >= 1 ? FLOCKS[c].css : `color-mix(in srgb, ${FLOCKS[c].css} ${Math.round(f * 100)}%, ${WOOL})`);
  const el = h('div', { class: 'field2', role: 'img', 'aria-label': label });
  el.innerHTML = `<svg viewBox="0 0 320 170"><rect width="320" height="170" fill="#7fa045"/><polygon points="0,0 210,0 120,170 0,170" fill="#88a94c"/><polygon points="230,170 320,60 320,170" fill="#769640"/>${extra}
    ${dots.map(([x, y, c, f = 1]) => `<g transform="translate(${x} ${y})"><ellipse cx="2" cy="4" rx="6" ry="3" fill="#2c3d14" opacity=".35"/><polygon fill="${mix(c, f)}" points="-6,0 -4,-5 2,-6 6,-1 4,4 -3,4"/></g>`).join('')}
    ${rams.map(([x, y, c]) => `<g transform="translate(${x} ${y})"><ellipse rx="15" ry="11" cy="3" fill="none" stroke="#fff" stroke-width="3"/><polygon fill="${FLOCKS[c].dark}" points="-9,0 -6,-9 4,-10 10,-3 7,5 -5,5"/><polygon fill="#201a14" points="7,-9 13,-7 13,-1 8,0"/><path d="M5-10q-6-5-8 1" fill="none" stroke="#e8d6ae" stroke-width="3"/></g>`).join('')}</svg>`;
  return el;
}
const blob = (cx: number, cy: number, rx: number, ry: number, c: number, fade: (x: number, y: number) => number = () => 1): Dot[] => {
  const out: Dot[] = [];
  for (let y = -ry, k = 0; y <= ry; y += 9, k++) for (let x = -rx + (k % 2) * 5.5; x <= rx; x += 11) if ((x / rx) ** 2 + (y / ry) ** 2 <= 1) out.push([cx + x, cy + y, c, fade(cx + x, cy + y)]);
  return out;
};

export function howScreen(app: App): Screen {
  const back = () => app.go(titleScreen);
  const wall = '<polyline points="180,0 176,62" stroke="#d3cebf" stroke-width="7" fill="none"/><polyline points="172,108 176,170" stroke="#d3cebf" stroke-width="7" fill="none"/>';
  const stream: Dot[] = [...blob(80, 92, 62, 44, 0), ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((i): Dot[] => [[146 + i * 12, 88 - i * 2, 0], [150 + i * 12, 78 - i * 1.5, 0]])];
  const loose: Dot[] = [[210, 130, 4], [232, 146, 4], [262, 120, 4], [290, 138, 4], [300, 30, 4], [222, 24, 4]];
  const front = [...blob(95, 85, 80, 62, 0, (x) => (x > 142 ? 0.35 : x > 128 ? 0.7 : 1)), ...blob(232, 85, 66, 56, 1, (x) => (x < 184 ? 0.2 : x < 198 ? 0.6 : 1))];
  const inner = blob(165, 85, 34, 26, 1, (x, y) => (((x - 165) / 34) ** 2 + ((y - 85) / 26) ** 2 > 0.45 ? 0.3 : 1));
  const ring = blob(165, 85, 112, 68, 0, (x, y) => (((x - 165) / 60) ** 2 + ((y - 85) / 48) ** 2 < 1.1 ? 0.7 : 1)).filter(([x, y]) => ((x - 165) / 44) ** 2 + ((y - 85) / 35) ** 2 > 1);
  const run: Dot[] = Array.from({ length: 24 }, (_, i): Dot => [30 + i * 9.5, 96 + Math.sin(i * 1.9) * 9 - i * 0.6, 2]);
  const bit = (tone: string, title: string, text: string, pic: HTMLElement) => h('section', { class: tone }, pic, h('h2', {}, title), h('p', {}, text));
  return {
    back,
    el: page({ title: 'How to play', tone: 'red', back, action: h('button', { class: 'go', 'data-first': true, onclick: back }, 'Got it') },
      h('div', { class: 'lessons' },
        bit('wool', 'Go and stand somewhere', 'You move your ram. Every sheep takes the shortest way to it, round walls and through gates. White sheep you touch join you.', field([...stream, ...loose], [[262, 66, 0]], wall, 'A red flock pours through a gap in a wall towards its ram.')),
        bit('blue', 'A pressed sheep fades, then turns', 'Shoved sheep lose their dye. Once white, they take the colour of whoever was shoving. Friends packed close bring the colour back.', field(front, [[80, 85, 0], [250, 85, 1]], '', 'Red and blue flocks meet. The sheep between them are pale.')),
        bit('yel', 'Get around them', 'Head on, nobody gains much. Walk straight through a rival flock and yours will flow round both sides to follow. Then turn back.', field([...ring, ...inner], [[256, 85, 0], [165, 85, 1]], '', 'Red has surrounded a small blue flock.')),
        bit('plum', 'Ring the bell', 'Your flock runs at double speed for 3 seconds, then the bell needs 12 to recover. Running sheep shove at half strength, so ring it to get there first.', field(run, [[284, 76, 2]], '', 'A yellow flock strings out behind its running ram.')),
        h('section', { class: 'wide ink' }, h('h2', {}, 'A match lasts five minutes'),
          h('ol', { class: 'acts3' }, h('li', {}, h('b', {}, 'Gather'), h('span', {}, 'First minute'), 'Dye the loose white sheep.'), h('li', {}, h('b', {}, 'Shove'), h('span', {}, 'Three minutes'), 'Circle, trap, retreat and steal sheep back.'), h('li', {}, h('b', {}, 'Sundown'), h('span', {}, 'Last minute'), 'Shoving works twice as fast. No lead is safe.')),
          h('p', {}, 'Hold every sheep, or the most when the sun goes down.')))),
  };
}
