import { build } from 'vite';
import { describe, expect, it } from 'vitest';

describe('the built page', () => {
  it('is one file that needs nothing else, and carries the notice of three.js', async () => {
    const made = await build({ logLevel: 'silent', build: { write: false } });
    const out = (Array.isArray(made) ? made : [made]).flatMap((m) => ('output' in m ? m.output : []));
    expect(out.map((f) => f.fileName)).toEqual(['index.html']);
    const page = out[0].type === 'asset' ? String(out[0].source) : '';
    expect(page.slice(0, 3000)).toMatch(/three\.js authors[\s\S]*Permission is hereby granted[\s\S]*WITHOUT WARRANTY/);
    expect(page).not.toMatch(/<script[^>]*\ssrc=|<link[^>]*\shref="(?!data:)/);
  });
});
