// Renders the game's sounds to WAV files so they can be measured:  node scripts/audio-measure.cjs [take ...]
// Then: python3 scripts/audio-check.py
const { buildSync } = require('esbuild'), { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'tmp', 'audio');
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const js = buildSync({ entryPoints: [path.join(__dirname, 'audio-lab.ts')], bundle: true, write: false, format: 'iife', target: 'es2022' }).outputFiles[0].text;
  const b = await chromium.launch(), p = await b.newPage();
  p.on('pageerror', (e) => console.log('page error', e.message));
  await p.addScriptTag({ content: js });
  const names = process.argv.length > 2 ? process.argv.slice(2) : await p.evaluate(() => window.takes);
  for (const n of names) {
    const r = await p.evaluate((k) => window.take(k), n);
    const l = Buffer.from(r.l, 'base64'), q = Buffer.from(r.r, 'base64'), N = l.length / 4, w = Buffer.alloc(44 + N * 8);
    w.write('RIFF', 0); w.writeUInt32LE(36 + N * 8, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(3, 20); w.writeUInt16LE(2, 22);
    w.writeUInt32LE(48000, 24); w.writeUInt32LE(48000 * 8, 28); w.writeUInt16LE(8, 32); w.writeUInt16LE(32, 34); w.write('data', 36); w.writeUInt32LE(N * 8, 40);
    for (let i = 0; i < N; i++) { l.copy(w, 44 + i * 8, i * 4, i * 4 + 4); q.copy(w, 48 + i * 8, i * 4, i * 4 + 4); }
    fs.writeFileSync(path.join(out, n + '.wav'), w);
    console.log(n.padEnd(14), `${(N / 48000).toFixed(0)} s made in ${(r.ms / 1000).toFixed(1)} s, ${r.started} sounds`);
  }
  await b.close();
})();
