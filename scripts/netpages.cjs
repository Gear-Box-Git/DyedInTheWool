/**
 * Real browser pages playing each other through the local broker.
 *   node scripts/netpages.cjs [2|3|invite|hidden|wrong ...]
 * Starts and stops its own vite (5187) and broker (9187).
 */
const { chromium } = require('playwright');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const want = process.argv.slice(2).length ? process.argv.slice(2) : ['2', '3', 'invite', 'hidden', 'wrong'];
let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) bad++; };

(async () => {
  const { createServer } = await import(pathToFileURL(path.join(root, 'node_modules/vite/dist/node/index.js')).href);
  const { startBroker } = await import(pathToFileURL(path.join(root, 'scripts/netbroker.ts')).href);
  const vite = await createServer({ root, server: { port: 5187, strictPort: true, hmr: false }, logLevel: 'error' });
  await vite.listen();
  const broker = await startBroker(9187, { expire: 1500 });
  // MDNS=1 keeps the browser's habit of hiding local addresses, which needs multicast to work on this machine.
  const browser = await chromium.launch({ args: process.env.MDNS ? [] : ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const url = (hash = '', b = 'ws://localhost:9187/peerjs') => `http://localhost:5187/dev/net.html?auto&broker=${encodeURIComponent(b)}${hash}`;
  const open = async (u = url()) => {
    const page = await (await browser.newContext()).newPage();
    page.on('pageerror', (e) => check(false, 'page error: ' + e.message));
    await page.goto(u);
    await page.waitForFunction(() => window.lobby);
    return page;
  };
  const state = (p) => p.evaluate(() => window.lobby.state);
  const until = (p, f, arg, ms = 15000) => p.waitForFunction(f, arg, { timeout: ms }).catch(async (e) => { console.log(JSON.stringify(await state(p))); throw e; });
  const close = async (pages) => { for (const p of pages) await p.context().close(); };
  const room = async (n) => {
    const host = await open(), pages = [host];
    await host.evaluate(() => window.lobby.host('Ann'));
    const s = await state(host);
    check(/^[A-Z]{5}$/.test(s.code) && s.link.includes('#join=' + s.code), `room ${s.code} is open`);
    for (let i = 1; i < n; i++) {
      const t0 = Date.now(), g = await open(s.link.replace('?', '?auto&'));
      await g.evaluate(([c, name]) => window.lobby.join(c, name), [s.code, 'Bob' + i]);
      const q = await state(g);
      check(q.status === 'lobby', `guest ${i} is in after ${Date.now() - t0} ms, page load included ${q.error}`);
      pages.push(g);
    }
    return pages;
  };
  const begin = async (pages) => {
    for (const p of pages.slice(1)) await p.evaluate(() => window.lobby.setReady(true));
    await until(pages[0], () => window.lobby.state.canStart);
    check(await pages[0].evaluate(() => window.lobby.start()), 'the host starts the match');
  };
  const compare = async (pages, least) => {
    const all = [];
    for (const p of pages) { all.push(await p.evaluate(() => ({ ...window.hashes }))); console.log('     ' + JSON.stringify(await p.evaluate(() => window.report()))); }
    const ticks = Object.keys(all[0]).filter((t) => all.every((h) => t in h));
    check(ticks.length >= least && ticks.every((t) => all.every((h) => h[t] === all[0][t])), `${ticks.length} fingerprints, one a second, match on ${pages.length} pages`);
  };

  try {
    for (const n of want.filter((w) => w === '2' || w === '3').map(Number)) {
      console.log(`\n${n} pages`);
      const pages = await room(n);
      if (n === 3) await pages[0].evaluate(() => window.lobby.set({ bots: 1 }));
      await begin(pages);
      await wait(3000 + 20500);
      await compare(pages, 18);
      if (process.env.SHOT) await pages[1].screenshot({ path: process.env.SHOT });
      if (n === 3) {
        await pages[2].evaluate(() => window.lobby.leave());
        await wait(4000);
        const [a, b] = await Promise.all(pages.slice(0, 2).map((p) => p.evaluate(() => window.report())));
        check(a.gone[2] !== null && a.gone[2] === b.gone[2], `a player who leaves is replaced at tick ${a.gone[2]} for all`);
        await compare(pages.slice(0, 2), 20);
        console.log('     ' + (await state(pages[1])).notice);
      } else {
        await pages[0].evaluate(() => window.lobby.closeMatch());
        await until(pages[1], () => window.report().end);
        console.log('     ' + (await pages[1].evaluate(() => window.report())).end);
        await pages[1].evaluate(() => window.lobby.closeMatch());
        await begin(pages);
        await wait(7000);
        await compare(pages, 2);
        await pages[0].evaluate(() => window.lobby.leave());
        await until(pages[1], () => window.lobby.state.status === 'idle');
        check(/host has closed/.test((await state(pages[1])).error), 'the guest is told that the host has closed the room');
      }
      await close(pages);
    }
    if (want.includes('invite')) {
      console.log('\ninvitation by copy and paste, no server');
      const pages = [await open(url('', 'ws://localhost:1/none')), await open(url('', 'ws://localhost:1/none'))];
      await pages[0].evaluate(() => window.lobby.host('Ann'));
      const s = await state(pages[0]);
      check(s.status === 'lobby' && s.code === '' && s.notice !== '', 'without the broker there is a room and an explanation: ' + s.notice);
      const inv = await pages[0].evaluate(() => window.lobby.makeInvite());
      const reply = await pages[1].evaluate((t) => window.lobby.acceptInvite(t, 'Bob'), `Come and play!\n${inv.slice(0, 70)}\n${inv.slice(70)}\nBring a dog.`);
      check(!!reply, `invitation ${inv.length} letters, reply ${reply && reply.length}`);
      check(await pages[0].evaluate((t) => window.lobby.acceptReply(t), reply), 'the reply is accepted');
      await until(pages[1], () => window.lobby.state.status === 'lobby');
      await begin(pages);
      await wait(8000);
      await compare(pages, 3);
      await close(pages);
    }
    if (want.includes('hidden')) {
      console.log('\na page that stops drawing');
      const pages = await room(2);
      await pages[1].evaluate(() => { window.requestAnimationFrame = () => 0; });
      await begin(pages);
      await wait(9000);
      await compare(pages, 4);
      const r = await pages[0].evaluate(() => window.report());
      check(r.tick > 140, 'the other one plays on');
      // Spoil one copy on purpose: the host has to send its own over the real line.
      await pages[1].evaluate(() => { const m = window.lobby.match.runner.sim; for (let i = 0; i < 99; i++) m.x[i] += 0.2; });
      await until(pages[1], () => window.report().resyncs === 1);
      await wait(1000);
      for (const p of pages) await p.evaluate(() => { for (const k in window.hashes) delete window.hashes[k]; });
      await wait(4000);
      await compare(pages, 3);
      // And one whose machine locks up.
      const t = Date.now(), stuck = pages[1].evaluate(() => { const e = Date.now() + 13000; while (Date.now() < e); });
      await wait(3000);
      console.log('     ' + (await pages[0].evaluate(() => window.lobby.match.waitText)));
      await until(pages[0], () => window.report().gone[1] !== null);
      check(Math.abs(Date.now() - t - 8200) < 900, `it is replaced after ${Date.now() - t} ms: ${(await state(pages[0])).notice}`);
      const was = (await pages[0].evaluate(() => window.report())).tick;
      await wait(2000);
      check((await pages[0].evaluate(() => window.report())).tick > was + 50, 'and the match goes on');
      await stuck;
      await until(pages[1], () => window.lobby.state.status === 'idle');
      check(/silent/.test((await state(pages[1])).error), (await state(pages[1])).error + ' / ' + (await pages[1].evaluate(() => window.report())).end);
      await close(pages);
    }
    if (want.includes('wrong')) {
      console.log('\nthings that go wrong');
      const g = await open();
      await g.evaluate(() => window.lobby.join('BKRTW', 'Bob'));
      check(/Nobody answers/.test((await state(g)).error), (await state(g)).error);
      await g.evaluate(() => window.lobby.join('hello', 'Bob'));
      check(/not a room code/.test((await state(g)).error), (await state(g)).error);
      const [h, a, b, c] = await room(4);
      const s = await state(h);
      await g.evaluate((q) => window.lobby.join(q, 'Bob'), s.code);
      check(/full/.test((await state(g)).error), (await state(g)).error);
      await a.evaluate(() => window.lobby.setColour(2));
      await wait(300);
      check((await state(h)).players.map((p) => p.colour).join() === '0,1,2,3', 'a colour that is taken stays taken');
      await h.evaluate(() => window.lobby.set({ mode: 'teams' }));
      await wait(300);
      check((await state(b)).players.map((p) => p.colour).sort().join() === '0,0,1,1', 'teams are two and two');
      await h.evaluate(() => window.lobby.kick(3));
      await wait(500);
      check(/shown you out/.test((await state(c)).error), (await state(c)).error);
      await c.evaluate(() => { window.lobby.print = 'other'; });
      await c.evaluate((q) => window.lobby.join(q, 'Bob'), s.code);
      check(/different versions/.test((await state(c)).error), (await state(c)).error);
      await close([g, h, a, b, c]);
    }
  } catch (e) {
    check(false, e.stack);
  }
  await browser.close();
  broker.close();
  await vite.close();
  console.log(bad ? `\n${bad} failed` : '\nall well');
  process.exit(bad ? 1 : 0);
})();
