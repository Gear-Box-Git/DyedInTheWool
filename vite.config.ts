import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** three.js is MIT: its notice has to travel with every copy, and minifying drops it. */
const notices = {
  name: 'notices',
  apply: 'build' as const,
  transformIndexHtml: (html: string) => html.replace('<head>', () => `<head>\n<!--\nThis page contains three.js, https://threejs.org\n\n${readFileSync(new URL('./node_modules/three/LICENSE', import.meta.url), 'utf8').trim()}\n-->`),
};

// The build is one self-contained index.html, so the game can be hosted anywhere or simply double-clicked.
export default defineConfig({
  base: './',
  plugins: [notices, viteSingleFile()],
  build: { target: 'es2022', assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 4000 },
  server: { port: 5180 },
  test: { testTimeout: 40_000, include: ['tests/**/*.test.ts'] },
});
