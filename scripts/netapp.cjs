/**
 * The real game, played by real browser pages through its own menus: node scripts/netapp.cjs [scenario ...]
 * Needs Playwright and a build (npx vite build). By default the pages open dist/index.html from file:// and meet through
 * scripts/netbroker.ts. With PEER=<folder in which the npm package `peer` is installed> they get the public address of the
 * game and the public address of the code service, and both are answered from here: dist and the real PeerServer.
 */
const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..'), file = pathToFileURL(path.join(root, 'dist/index.html')).href;
const HOME = 'https://gear-box-git.github.io/DyedInTheWool/';
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const port = 9200 + (process.pid % 600);
let bad = 0, browser, stop = () => {};
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) bad++; return ok; };
const pages = [];

async function open(url, o = {}) {
  const c = await browser.newContext({ viewport: o.phone ? { width: 390, height: 780 } : { width: 960, height: 540 }, ...(o.phone ? { hasTouch: true, isMobile: true } : {}) });
  const p = await c.newPage();
  p.on('pageerror', (e) => check(false, 'page error: ' + e.stack));
  p.on('console', (m) => { if (m.type() === 'error' && !/WebSocket connection|ERR_CONNECTION/.test(m.text())) check(false, 'console: ' + m.text()); });
  // A faster clock for the page: every wait and every tick shrinks alike, and all goes through the network as usual.
  if (o.fast) await p.addInitScript((k) => { const n = performance.now.bind(performance); performance.now = () => n() * k; }, o.fast);
  if (process.env.PEER) {
    await c.route(HOME + '**', (r) => r.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(root, 'dist/index.html')) }));
    await p.routeWebSocket(/^wss:\/\/0\.peerjs\.com\/peerjs\?/, (ws) => {
      const real = new WebSocket(`ws://127.0.0.1:${port}/peerjs${new URL(ws.url()).search}`), q = [];
      real.onopen = () => { for (const m of q.splice(0)) real.send(m); };
      ws.onMessage((m) => { if (real.readyState === 1) real.send(m); else q.push(m); });
      ws.onClose(() => real.close());
      real.onmessage = (e) => ws.send(e.data);
      real.onclose = () => ws.close();
    });
  }
  await p.goto(url);
  await p.waitForFunction(() => window.__game);
  await p.evaluate((draw) => {
    const g = window.__game;
    window.H = {}; window.B = []; window.info = { stalls: 0 };
    const hang = g.app.barn.hang.bind(g.app.barn);
    g.app.barn.hang = (b) => { window.B.push(JSON.stringify([[...b.rows], b.moments, b.winner, b.title, b.mapName])); hang(b); };
    if (!draw) g.app.stage.view.render = () => {};
    g.net.on('match', (m) => {
      window.H = {}; window.M = m;
      const f = m.runner.onTick;
      m.runner.onTick = (s) => { f(s); if (s.tick % 30 === 0 || s.phase === 'over') window.H[s.tick] = s.hash(); };
    });
    // Somebody at the keyboard, with a will of their own.
    const codes = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft'];
    let held = [];
    setInterval(() => {
      if (!g.app.stage.input.active || window.still) return;
      for (const c of held) dispatchEvent(new KeyboardEvent('keyup', { code: c }));
      held = codes.filter(() => Math.random() < 0.3);
      if (Math.random() < 0.15) held.push('Space');
      for (const c of held) dispatchEvent(new KeyboardEvent('keydown', { code: c }));
    }, 500);
  }, !!o.draw);
  pages.push(p);
  return p;
}
const press = async (p, words, ms = 8000) => {
  await p.waitForFunction((w) => {
    const b = [...document.querySelectorAll('.layer button')].find((e) => (e.textContent.trim() === w || e.getAttribute('aria-label') === w || e.querySelector('b')?.textContent === w) && e.getClientRects().length && e.getAttribute('aria-disabled') !== 'true');
    if (b) b.click();
    return !!b;
  }, words, { timeout: ms, polling: 50 }).catch(async () => { throw new Error(`no button "${words}" on: ${await words_(p)}`); });
};
const words_ = (p) => p.evaluate(() => document.querySelector('.layer')?.innerText.replace(/\s+/g, ' ').slice(0, 900));
const sees = async (p, re, ms = 8000) => {
  const src = re.source;
  try { await p.waitForFunction((s) => new RegExp(s, 'i').test(document.querySelector('#app').innerText), src, { timeout: ms, polling: 50 }); return check(true, `sees "${(await p.evaluate((s) => new RegExp(`[^.\\n]*(${s})[^\\n]*`, 'i').exec(document.querySelector('#app').innerText)?.[0], src))?.trim()}"`); } catch { return check(false, `should see ${re}, but: ${await words_(p)}`); }
};
const type = (p, label, text) => p.fill(`[aria-label="${label}"]`, text);
const state = (p) => p.evaluate(() => window.__game.net.state);
const report = (p) => p.evaluate(() => { const m = window.M; return m && { tick: m.runner.sim.tick, phase: m.runner.sim.phase, delay: m.lockstep.delay, lag: m.lockstep.lag, stalls: m.lockstep.stalls, resyncs: m.lockstep.resyncs, end: m.endText, gone: m.lockstep.gone.map((x) => (x === Infinity ? 0 : x)) }; });
const start = process.env.PEER ? HOME : `${file}?broker=${encodeURIComponent(`ws://localhost:${port}/peerjs`)}`;
/** The link as a friend would open it. From file:// it points at the public page, so bring it back here. */
const local = (link) => (process.env.PEER ? link : link.replace(HOME, file));

async function host(o = {}) {
  const p = await open(o.url ?? start, o);
  await press(p, 'Pick a match'); await press(p, 'Online');
  await type(p, 'Your name', o.name ?? 'Ann');
  await press(p, 'Host a match');
  await sees(p, /Nobody else is here yet|No code today/);
  return p;
}
async function guest(link, name, o = {}) {
  const p = await open(local(link), o);
  await type(p, 'Your name', name);
  await press(p, 'Walk in');
  return p;
}
async function room(n, o = {}) {
  const h = await host(o), all = [h], { link } = await state(h);
  for (let i = 1; i < n; i++) { const g = await guest(link, ['Bob', 'Cat', 'Dan'][i - 1], o); await sees(g, /I am ready/); all.push(g); }
  return all;
}
async function go(all, first = true) {
  if (first) { for (const g of all.slice(1)) await press(g, 'I am ready'); await press(all[0], 'Start'); }
  for (const p of all) await p.waitForFunction(() => window.M && window.__game.app.stage.playing && window.M.countdown === 0 && window.M.runner.sim.tick > 0, null, { timeout: 30000 });
}
async function same(all, least, label = '') {
  const h = await Promise.all(all.map((p) => p.evaluate(() => window.H)));
  const t = Object.keys(h[0]).filter((k) => h.every((q) => k in q)), off = t.filter((k) => h.some((q) => q[k] !== h[0][k]));
  check(t.length >= least && !off.length, `${label}${t.length} fingerprints alike on ${all.length} pages${off.length ? `, but not at ${off.slice(0, 5)}` : ''}  ${JSON.stringify((await Promise.all(all.map(report))).map((r) => [r.tick, r.delay, r.stalls, r.resyncs]))}`);
  const r = await Promise.all(all.map(report));
  if (r.some((q) => q.resyncs)) check(false, 'the machines had to be put right again');
}
async function done(all, ms = 240000) {
  for (const p of all) await p.waitForFunction(() => document.querySelector('.result'), null, { timeout: ms });
}
const shut = async () => { for (const p of pages.splice(0)) await p.context().close(); };

const S = {
  /** Join by link and by typed code, wrong code, full room, colours, settings seen by all. */
  async room() {
    const h = await host(), s = await state(h);
    check(s.link === (process.env.PEER ? `${HOME}#join=${s.code}` : `${HOME}?broker=${encodeURIComponent(`ws://localhost:${port}/peerjs`)}#join=${s.code}`), 'the link is ' + s.link);
    const b = await guest(s.link, 'Bob');
    await sees(b, /I am ready/); await sees(h, /Bob is here/);
    const c = await open(start);
    await press(c, 'Pick a match'); await press(c, 'Online'); await type(c, 'Your name', '<b onclick=alert(1)>Cat');
    await type(c, 'Code from your friend', 'hello'); await press(c, 'Join'); await sees(c, /not a room code/);
    await type(c, 'Code from your friend', 'BKRTW'); await press(c, 'Join'); await sees(c, /Looking for the room/); await sees(c, /Nobody answers/, 15000);
    await type(c, 'Code from your friend', s.link); await press(c, 'Join'); await sees(c, /I am ready/);
    check(await h.evaluate(() => !document.querySelector('.seats [onclick]') && document.querySelector('.seats').textContent.includes('<b onclick')), 'a name full of HTML stays text');
    for (const x of [h, b, c]) await sees(x, /Orchil|Room for one more/);
    await h.evaluate(() => { const b = document.querySelector('[aria-label="Computer rams: next"]'); b.click(); });
    for (let i = 0; i < 4; i++) { await sees(c, new RegExp(`a ${['steady', 'sharp', 'wily', 'sleepy'][i]} computer ram`)); await press(h, 'Computer skill: next'); }
    await press(h, 'Low Tide'); await press(h, '3 minutes');
    for (const x of [b, c]) { await sees(x, /Low Tide/); await sees(x, /Three minutes/); }
    // Two hands reaching for the same dye at the same moment.
    await Promise.all([b, c].map((x) => x.evaluate(() => window.__game.net.setColour(3))));
    await wait(400);
    const col = (await Promise.all([h, b, c].map(state))).map((q) => q.players.map((p) => p.colour).join());
    check(new Set(col).size === 1 && new Set(col[0].split(',')).size === 3, `both reach for plum, one gets it, all agree: ${col[0]}`);
    await press(b, 'Change your colour'); await wait(300);
    check(new Set((await state(h)).players.map((p) => p.colour)).size === 3, 'changing colour never lands on a taken one');
    const d = await guest(s.link, 'Dan'); await sees(d, /I am ready/);
    const e = await guest(s.link, 'Eve'); await sees(e, /That room is full/);
    await press(h, 'Two teams'); await wait(400);
    check((await state(d)).players.map((p) => p.colour).sort().join() === '0,0,1,1', 'teams are two and two');
    await press(h, 'Show Dan out'); await sees(d, /shown you out/); await sees(h, /Dan was shown out/);
    await press(b, 'Back'); await sees(h, /Bob has left/);
    await press(h, 'Back'); await sees(c, /host has closed the room/);
  },
  /** Every map to the end, bots of every level in the empty seats, on a clock that runs faster. */
  async maps() {
    const only = process.env.MAPS?.split(',');
    const all = await room(+(process.env.N ?? 2), { fast: +(process.env.K ?? 3) }), maps = (await all[0].evaluate(() => window.__game.maps.map((m) => m.id))).filter((m) => !only || only.includes(m));
    for (const [i, map] of maps.entries()) {
      if (i) await press(all[0], 'Back to the gate');
      await all[0].evaluate(([map, i]) => window.__game.net.set({ map, seconds: 60, bots: 3, botLevel: i % 4, mode: i % 3 === 2 ? 'teams' : 'all' }), [map, i + (+process.env.LV || 0)]);
      if (i) { for (const p of all.slice(1)) await press(p, 'Rematch'); await press(all[0], 'Start'); }
      await go(all, !i);
      await done(all); await same(all, 50, map + ': ');
      const b = await Promise.all(all.map((p) => p.evaluate(() => window.B.at(-1))));
      check(b[0] && b.every((x) => x === b[0]) && b[0].length > 500, `${map}: the same blanket on every page, "${b[0] && JSON.parse(b[0])[3]}"`);
    }
  },
  /** A full three minute match as the menus set it, then a rematch with one press each, then another map. */
  async full() {
    const all = await room(3, { fast: 3 });
    await press(all[0], '3 minutes'); await press(all[0], 'Computer rams: next'); await go(all);
    const p = await all[1].evaluate(() => { const { matchSeconds, gatherSeconds, sundownSeconds } = window.M.runner.sim.p; return [matchSeconds, gatherSeconds, sundownSeconds]; });
    console.log('     acts: ' + p);
    await done(all); await same(all, 60);
    const w = await Promise.all(all.map((q) => q.evaluate(() => window.B.at(-1)))); check(w[0] && w.every((x) => x === w[0]), 'the same blanket for all');
    for (const q of all) await press(q, 'Rematch');
    await go(all, false); await wait(6000); await same(all, 3, 'rematch: ');
    await all[0].evaluate(() => { window.__game.app.leave(); window.__game.app.lobby.leave(); }); await sees(all[1], /host has (gone|ended)/); await done([all[1]]); await sees(all[1], /Go on/);
  },
  /** Leaving at every moment, by guest and by host. */
  async leave() {
    let [h, b, c] = await room(3);
    await go([h, b, c], true); await wait(1500);
    await b.keyboard.press('Escape'); await press(b, 'Leave the match'); await sees(h, /./); await sees(b, /I am ready/);
    await wait(1500);
    check((await report(h)).gone[1] > 0 && (await report(h)).gone[1] === (await report(c)).gone[1], 'mid-match: the computer takes over at the same tick for the others');
    const t = (await report(h)).tick; await wait(1500); check((await report(h)).tick > t + 15, 'and they play on');
    await same([h, c], 2);
    await h.keyboard.press('Escape'); await press(h, 'End it for everyone'); await sees(c, /ended the match for everyone/); await sees(b, /I am ready/);
    await sees(c, /Never finished/); await wait(2500); await press(c, 'Back to the gate', 12000); await go([h, b, c]); check(true, 'the same room plays again');
    await press(h, 'Pause').catch(() => {}); await h.evaluate(() => window.__game.app.stage.playing && window.__game.net.leave());
    await sees(c, /host has (gone|closed)/); await sees(b, /host has (gone|closed)/); await done([b], 15000); await wait(2000); await press(b, 'Go on'); await sees(b, /Host a match/);
    await shut();
    // During the three seconds before the first tick.
    [h, b, c] = await room(3);
    for (const g of [b, c]) await press(g, 'I am ready'); await press(h, 'Start');
    await b.waitForFunction(() => window.M?.countdown > 0); await b.evaluate(() => window.__game.net.leave());
    await h.waitForFunction(() => window.M.runner.sim.tick > 60, null, { timeout: 20000 }); await same([h, c], 1, 'a guest left in the countdown: ');
    await c.reload(); await sees(h, /./); await h.waitForFunction(() => window.M.lockstep.gone[2] < 1e9, null, { timeout: 12000 }); check(true, 'a guest who reloads is replaced');
    await shut();
    [h, b] = await room(2); await press(b, 'I am ready'); await press(h, 'Start');
    await b.waitForFunction(() => window.M?.countdown > 0); await h.reload(); await sees(b, /It ends here|closed|gone/, 25000);
    await done([b], 15000); await wait(2000); await press(b, 'Go on'); await sees(b, /Host a match/);
  },
  /** One page draws two pictures a second and does nothing else meanwhile. The other must not feel it. */
  async slow() {
    for (const who of [1, 0]) {
      const all = await room(2);
      await all[who].evaluate(() => { window.__game.app.stage.view.render = () => { const e = Date.now() + 470; while (Date.now() < e); }; });
      await go(all); await wait(4000);
      const f = () => all[1 - who].evaluate(() => { window.W = 0; window.F = 0; const r = window.M.runner, t0 = performance.now(), k = r.sim.tick; let was = k, at = t0, worst = 0; return new Promise((ok) => { const q = () => { const n = performance.now(); if (r.sim.tick !== was) { was = r.sim.tick; at = n; } worst = Math.max(worst, n - at); if (n - t0 < 10000) setTimeout(q, 8); else ok({ perSecond: (r.sim.tick - k) / ((n - t0) / 1000), worst: Math.round(worst) }); }; q(); }); });
      const r = await f();
      check(r.perSecond > 27 && r.worst < 250, `${who ? 'guest' : 'host'} at 2 pictures a second: the other plays ${r.perSecond.toFixed(1)} ticks a second, longest halt ${r.worst} ms`);
      await same(all, 8); console.log('     ' + JSON.stringify(await Promise.all(all.map(report))));
      await shut();
    }
  },
  /** A page that is hidden, one that freezes for a moment, and one that never comes back. */
  async frozen() {
    const all = await room(3);
    // Headless pages are never really hidden: no pictures and document.hidden comes to the same for the game.
    await all[1].evaluate(() => { const g = window.__game.app.stage; Object.defineProperty(document, 'hidden', { get: () => true }); g.step = () => {}; document.dispatchEvent(new Event('visibilitychange')); });
    for (const g of all.slice(1)) await press(g, 'I am ready'); await press(all[0], 'Start');
    await all[0].waitForFunction(() => window.M?.runner.sim.tick > 150, null, { timeout: 20000 }); check(true, 'a hidden page plays along'); await same(all, 4);
    void all[2].evaluate(() => { const e = Date.now() + 4000; while (Date.now() < e); }); await sees(all[0], /Waiting for Cat/); await wait(4000);
    check(!(await report(all[0])).gone[2], 'four seconds of silence are forgiven'); await wait(1500); await same(all, 7);
    void all[2].evaluate(() => { const e = Date.now() + 15000; while (Date.now() < e); }); await wait(12000);
    check((await report(all[0])).gone[2] > 0, 'more than eight are not: ' + (await state(all[0])).notice); await same(all.slice(0, 2), 9);
    await sees(all[2], /silent for too long/, 15000);
  },
  /** No code service at all: two texts and nothing else. */
  async invite() {
    const nowhere = `${process.env.PEER ? HOME : file}?broker=ws%3A%2F%2Flocalhost%3A1%2Fnone`, h = await host({ url: nowhere }), b = await open(nowhere, { phone: true });
    await sees(h, /No code today/); await press(h, 'Invite by text instead'); await h.waitForSelector('[aria-label="Text to send"]');
    const inv = await h.inputValue('[aria-label="Text to send"]');
    await press(b, 'Pick a match'); await press(b, 'Online'); await type(b, 'Your name', 'Bob'); await press(b, 'Got a long invitation text instead?');
    await type(b, 'Got a long invitation text instead?', 'complete nonsense'); await press(b, 'Make my reply'); await sees(b, /does not look like an invitation/);
    if (!(await b.$('textarea'))) await press(b, 'Got a long invitation text instead?');
    await type(b, 'Got a long invitation text instead?', `Come and play!\n> ${inv.slice(0, 80)}\n> ${inv.slice(80)}\nBring a dog.`);
    await b.evaluate(() => [...document.querySelectorAll('.letter button')].find((x) => /Make my reply|Try again/.test(x.textContent)).click());
    await b.waitForSelector('[aria-label="Text to send"]'); const rep = await b.inputValue('[aria-label="Text to send"]');
    if (process.env.SHOT) await b.screenshot({ path: process.env.SHOT + '-reply.png' });
    console.log(`     invitation ${inv.length} letters, reply ${rep.length}`);
    await press(h, 'I have their reply'); await type(h, 'I have their reply', inv); await press(h, 'Let them in'); await sees(h, /That is an invitation, not a reply/);
    await type(h, 'I have their reply', rep); await h.evaluate(() => [...document.querySelectorAll('.letter button')].find((x) => /Let them in|Try again/.test(x.textContent)).click());
    await sees(b, /I am ready/); await go([h, b]); await wait(5000); await same([h, b], 3);
  },
  /** How long it takes from a key going down to the ram moving on the screen, and whether it ever hops back. */
  async feel() {
    const all = await room(2), g = all[1];
    await all[0].evaluate(() => { const l = window.__game.net; for (const m of l.members.values()) { const c = m.conn, s = c.send.bind(c); c.send = (b, r) => setTimeout(() => s(b, r), 60); } });
    await g.evaluate(() => { window.still = true; const c = window.__game.net.up, s = c.send.bind(c); c.send = (b, r) => setTimeout(() => s(b, r), 60); });
    await g.evaluate(() => { window.L = []; const v = window.__game.app.stage.view, r = v.render; v.render = (a, dt) => { const M = window.M, q = M.lead(a, dt), s = M.runner.sim.rams[M.seat]; window.L.push([performance.now(), q.x, q.y, s.x, s.y]); }; });
    await go(all); await wait(3000);
    const r = await g.evaluate(async () => {
      const L = window.L, out = [], sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const key = (t, code) => dispatchEvent(new KeyboardEvent(t, { code }));
      for (const c of ['KeyD', 'KeyA', 'KeyD', 'KeyA']) {
        const n = L.length, t = performance.now(), [, x, , sx] = L[n - 1]; key('keydown', c); await sleep(900); key('keyup', c);
        const a = L.slice(n).find((q) => Math.abs(q[1] - x) > 0.05), b = L.slice(n).find((q) => Math.abs(q[3] - sx) > 0.05);
        let back = 0, way = Math.sign(L[L.length - 1][1] - x); for (let i = n + 1; i < L.length; i++) back = Math.max(back, -way * (L[i][1] - L[i - 1][1]));
        out.push([a && Math.round(a[0] - t), b && Math.round(b[0] - t), +back.toFixed(3)]); await sleep(900);
      }
      return { out, delay: window.M.lockstep.delay, frame: Math.round((L.at(-1)[0] - L[0][0]) / L.length) };
    });
    check(r.out.filter((q) => q[0] < 80).length >= 3 && r.out.every((q) => q[2] < 0.02), `key to picture [drawn ms, shared match ms, largest hop back]: ${JSON.stringify(r)}`);
  },
};

(async () => {
  if (process.env.PEER) {
    const { PeerServer } = require(path.join(path.resolve(process.env.PEER), 'node_modules/peer'));
    PeerServer({ port, host: '127.0.0.1' });
  } else {
    const { startBroker } = await import(pathToFileURL(path.join(root, 'scripts/netbroker.ts')).href);
    const b = await startBroker(port, { expire: 1500 });
    stop = () => b.close();
  }
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  for (const n of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(S)) {
    console.log('\n' + n);
    try { await S[n](); } catch (e) { check(false, e.stack); }
    await shut();
  }
  await browser.close(); stop();
  console.log(bad ? `\n${bad} failed` : '\nall well');
  process.exit(bad ? 1 : 0);
})();
