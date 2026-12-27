// Starts the built program, begins a match, walks the ram and rings the bell. Fails if any of that does not happen.
// Usage: node play.cjs <exe> [picture.png]
const { spawn } = require('node:child_process');
const { resolve } = require('node:path');
const { chromium } = require('playwright-core');

const PORT = 9377;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      return await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    } catch {
      await wait(2000);
    }
  }
  throw new Error('the program never opened a window');
}

(async () => {
  const game = spawn(resolve(process.argv[2]), [`--remote-debugging-port=${PORT}`], { stdio: 'inherit' });
  game.on('exit', (code) => console.log('program closed, code', code));
  const browser = await connect();
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? (await context.waitForEvent('page'));
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const look = () =>
    page.evaluate(() => {
      const { time, rams, counts } = window.__game.sim;
      return { time, x: rams[0].x, y: rams[0].y, bell: rams[0].cool, counts: [...counts] };
    });

  await page.waitForSelector('text=Pick a match', { timeout: 60_000 });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game?.sim?.time > 0.2, null, { timeout: 60_000 });
  const before = await look();
  await page.keyboard.down('KeyD');
  await page.waitForFunction((x) => window.__game.sim.rams[0].x > x + 4, before.x, { timeout: 60_000 });
  await page.keyboard.up('KeyD');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__game.sim.rams[0].cool > 0, null, { timeout: 60_000 });
  const after = await look();
  console.log('window', await page.evaluate(() => `${innerWidth}x${innerHeight} ${navigator.userAgent}`));
  console.log('before', JSON.stringify(before));
  console.log('after ', JSON.stringify(after));
  if (process.argv[3]) await page.screenshot({ path: process.argv[3], timeout: 60_000 });
  await page.close();
  await wait(3000);
  if (errors.length) throw new Error(errors.join('\n'));
  if (game.exitCode === null) throw new Error('the program did not close with its window');
  console.log('played and closed cleanly');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
