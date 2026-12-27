import { FLOCKS } from '../../contracts.ts';
import { page, type App, type Screen } from '../app.ts';
import { h, icon } from '../dom.ts';
import { codeFromUrl } from '../online.ts';
import { choice, mapPicker, stepper } from './setup.ts';
import { playScreen } from './title.ts';

/** A view over LobbyModel and nothing more. */
export function onlineScreen(app: App, code = codeFromUrl(location.hash)): Screen {
  const { lobby } = app, s = app.settings;
  const back = () => { lobby.leave(); if (codeFromUrl(location.hash)) history.replaceState(null, '', location.pathname + location.search); app.go(playScreen); };
  const body = h('div', { class: 'online' });
  const start = h('button', { class: 'go', hidden: true, onclick: () => { if (start.getAttribute('aria-disabled') !== 'true') lobby.start(); } }, 'Start');
  const name = h('input', { type: 'text', maxlength: 16, value: s.name, placeholder: 'Your name', 'aria-label': 'Your name', autocomplete: 'nickname', spellcheck: 'false' });
  const codeBox = h('input', { type: 'text', maxlength: 12, value: code, placeholder: 'Code', 'aria-label': 'Code from your friend', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
  const who = () => { s.name = name.value.trim().slice(0, 16); app.applySettings(); return s.name || 'Shepherd'; };
  const join = () => { if (codeBox.value.trim()) lobby.join(codeBox.value.trim(), who()); else codeBox.focus(); };
  codeBox.addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
  const oops = h('p', { class: 'why bad', role: 'alert' }), status = h('p', { class: 'status', role: 'status' });

  const door = h('div', { class: 'cols' },
    h('section', { class: 'wide' }, h('h2', {}, 'Who are you'), name),
    h('section', {}, h('h2', {}, 'Open a gate'), h('p', {}, 'You get a link to send. Friends who open it turn up here.'),
      h('button', { class: 'go', 'data-first': !code, onclick: () => lobby.host(who()) }, 'Host a match')),
    h('section', {}, h('h2', {}, 'Walk through one'), h('p', {}, 'Type the code a friend sent you.'),
      h('div', { class: 'row' }, codeBox, h('button', { class: 'go', 'data-first': !!code, onclick: join }, 'Join'))),
    h('section', { class: 'wide' }, letterBox('No code? Paste an invitation text', 'Paste the whole invitation here', 'Make the reply', 'Send this reply back, then wait here', (t) => lobby.acceptInvite(t, who()))));

  const share = h('button', { onclick: async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(lobby.link); ok = true; } catch { linkBox.hidden = false; linkBox.select(); }
    share.lastChild!.textContent = ok ? 'Copied' : 'Copy it from here';
    setTimeout(() => { share.lastChild!.textContent = 'Copy link'; }, 2200);
  } }, icon('copy'), h('span', {}, 'Copy link'));
  const linkBox = h('input', { type: 'text', readonly: true, hidden: true, 'aria-label': 'Link' });
  const codeText = h('strong', { class: 'code' }), seats = h('ul', { class: 'seats' }), hostBox = h('div', { class: 'hostbox' }), guestLand = h('div', { class: 'land' });
  const ready = h('button', { class: 'go', onclick: () => lobby.setReady(!me()?.ready) });
  const me = () => lobby.seats.find((x) => x.who === 'you');
  const land = mapPicker(app, () => lobby.mapId, (id) => lobby.setMap(id));
  const invite = h('div', { class: 'letter' });
  const letters = () => invite.replaceChildren(h('button', { class: 'plain', onclick: async () => {
    invite.replaceChildren(h('p', {}, 'Writing it out.'));
    const text = await lobby.makeInvite(who());
    if (!text) { letters(); return; }
    invite.replaceChildren(h('p', {}, 'Send this to one friend. They send a reply back. Use it within a few minutes.'), copyBox(text),
      letterBox('Their reply', 'Paste the reply here', 'Let them in', '', async (t) => ((await lobby.acceptReply(t)) ? '' : null)), h('button', { class: 'plain', onclick: letters }, 'Put it away'));
  } }, 'Invite by text instead'));
  letters();
  const room = h('div', { class: 'setup' },
    h('section', { class: 'lander' }, land.el, guestLand),
    h('section', { class: 'flocks' }, h('div', { class: 'gate' }, h('span', {}, 'Code'), codeText, share, linkBox), seats, hostBox, ready, invite));

  let shown: HTMLElement | null = null;
  const draw = () => {
    const open = lobby.state !== 'closed' && lobby.state !== 'opening', view = open ? room : door;
    if (view !== shown) { shown = view; body.replaceChildren(oops, status, view); if (open) queueMicrotask(() => app.nav.focus(lobby.isHost ? share : ready)); }
    oops.textContent = lobby.error; oops.hidden = !lobby.error;
    status.textContent = lobby.status; status.hidden = !lobby.status;
    door.classList.toggle('busy', lobby.state === 'opening');
    start.hidden = !(open && lobby.isHost);
    start.setAttribute('aria-disabled', String(!lobby.canStart));
    if (!open) return;
    codeText.textContent = lobby.code || 'None today'; share.hidden = !lobby.link; invite.hidden = !lobby.isHost; linkBox.value = lobby.link;
    const mine = me();
    ready.hidden = lobby.isHost;
    ready.textContent = mine?.ready ? 'Ready. Waiting for the host' : 'I am ready';
    ready.setAttribute('aria-pressed', String(!!mine?.ready));
    land.el.hidden = !lobby.isHost; guestLand.hidden = lobby.isHost;
    land.refresh();
    if (!lobby.isHost) guestLand.replaceChildren(...[...land.el.querySelector('.land')!.childNodes].map((n) => (n instanceof HTMLCanvasElement ? copyOf(n) : n.cloneNode(true))));
    const k = (document.activeElement as HTMLElement | null)?.dataset?.k;
    seats.replaceChildren(...lobby.seats.map((x) => h('li', { class: `c${x.colour}` },
      h('img', { src: app.portrait(x.colour), alt: '' }), h('span', {}, h('b', {}, x.name, x.who === 'you' ? ' (you)' : ''), h('small', {}, `${FLOCKS[x.colour].name}. ${x.note}`)),
      x.who === 'you'
        ? h('button', { 'data-k': 'colour', 'aria-label': 'Change your colour', onclick: () => { for (let i = 1; i < 4; i++) { const c = (x.colour + i) % 4; if (lobby.canWear(c)) { lobby.setColour(c); return; } } } }, 'Change')
        : [h('i', {}, x.ready ? 'Ready' : 'Not yet'), lobby.isHost ? h('button', { 'aria-label': `Show ${x.name} out`, onclick: () => lobby.kick(x.id) }, '×') : null])),
    ...Array.from({ length: Math.max(0, 4 - lobby.seats.length) }, (_, i) => h('li', { class: 'open' }, i < lobby.computers ? 'A computer ram' : 'Room for one more')));
    hostBox.replaceChildren(...(lobby.isHost ? [
      h('div', { class: 'row' }, h('b', {}, 'Computer rams'), stepper('Computer rams', String(lobby.computers), (d) => lobby.setComputers(Math.max(0, Math.min(4 - lobby.seats.length, lobby.computers + d))))),
      h('div', { class: 'row' }, h('b', {}, 'Flocks'), choice('Flocks', [[false, 'One each'], [true, 'Two teams']], () => lobby.teams, (v) => lobby.setTeams(v))),
      h('div', { class: 'row' }, h('b', {}, 'How long'), choice('How long', [[false, '5 minutes'], [true, '3 minutes']], () => lobby.quick, (v) => lobby.setQuick(v))),
    ] : [h('p', {}, `${lobby.quick ? 'Three' : 'Five'} minutes${lobby.teams ? ', two teams' : ''}. The host picks the land.`)]));
    if (k) body.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`)?.focus();
  };
  const off = lobby.onChange(draw);
  draw();
  return { back, gone: off, el: page({ title: 'Online', tone: 'plum', back, action: start }, body) };
}
/** A text to pass on, with a button that copies it. */
function copyBox(text: string): HTMLElement {
  const t = h('textarea', { readonly: true, 'aria-label': 'Text to send' }, text);
  const b = h('button', { onclick: async () => { try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { t.select(); b.textContent = 'Copy it from the box'; } } }, 'Copy text');
  return h('div', { class: 'letter' }, t, b);
}
/** A box to paste a text into. `send` gives back a text to pass on, '' for done, or null if it was no good. */
function letterBox(title: string, hint: string, action: string, after: string, send: (t: string) => Promise<string | null>): HTMLElement {
  const t = h('textarea', { placeholder: hint, 'aria-label': title, spellcheck: 'false' }), box = h('div', { class: 'letter' });
  const go = h('button', { onclick: async () => {
    if (!t.value.trim()) { t.focus(); return; }
    const r = await send(t.value);
    if (r) box.replaceChildren(h('p', {}, after), copyBox(r));
    else { go.textContent = r === null ? 'That was not it. Try again' : 'Letting them in'; if (r === '') t.value = ''; }
  } }, action);
  box.append(h('button', { class: 'plain', onclick: () => { box.replaceChildren(h('b', {}, title), t, go); t.focus(); } }, title));
  return box;
}
function copyOf(c: HTMLCanvasElement): HTMLCanvasElement {
  const d = h('canvas', { width: c.width, height: c.height });
  d.getContext('2d')!.drawImage(c, 0, 0);
  return d;
}
