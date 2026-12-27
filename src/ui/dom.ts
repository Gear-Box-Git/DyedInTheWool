type Attrs = Record<string, unknown>;
type Kid = Node | string | null | undefined | false | Kid[];

/** Make an element. `on…` keys are listeners, `class` and aria names are attributes, null or false leaves one out. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'style') el.style.cssText = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  add(el, kids);
  return el;
}
export function add(el: Element, kids: Kid[]): void {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) add(el, k); else el.append(k);
  }
}
/** Only touches the page when the text is different. */
export function say(el: HTMLElement, text: string): void { if (el.textContent !== text) el.textContent = text; }

export const num = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+$)/g, ',');
export const clock = (s: number) => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const PATHS = {
  // All cut from a 24 by 24 square with straight snips.
  bell: 'M11 1h3v3l4 2 1 8 3 4-1 2H3l-1-2 3-4 1-8 4-2zM9 21h6l-1 2h-3z',
  star: 'M12 1l3 7 8 1-6 5 2 9-7-5-7 5 2-9-6-5 8-1z',
  lock: 'M6 10V6l3-4h6l3 4v4h2l1 12-18 1 1-13zM9 10h6V6l-1-2h-4L9 6z',
  pause: 'M5 3l5-.5.4 19-5.2.5zM14 3l5 .3-.3 18.700-5-.3z',
  tide: 'M1 9l4-3 4 3 4-3 4 3 5-3v4l-5 3-4-3-4 3-4-3-4 3zM1 17l4-3 4 3 4-3 4 3 5-3v4l-5 3-4-3-4 3-4-3-4 3z',
  copy: 'M3 7h12v15H3zM8 2h13v15h-4V5H8z',
} as const;
export function icon(name: keyof typeof PATHS, label?: string): HTMLElement {
  const s = h('span', { class: `icon i-${name}`, ...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' }) });
  s.innerHTML = `<svg viewBox="0 0 24 24"><path fill-rule="evenodd" d="${PATHS[name]}"/></svg>`;
  return s;
}
export function stars(n: number): HTMLElement {
  return h('span', { class: 'stars', role: 'img', 'aria-label': `${n} of 3 stars` }, [0, 1, 2].map((i) => { const s = icon('star'); if (i < n) s.classList.add('on'); return s; }));
}
