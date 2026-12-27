# Working on Dyed in the Wool

- `npm run dev` serves the game on :5180 (use `-- --port N` for your own). `npm test`, `npm run typecheck`, `npm run build`.
- `src/sim` must stay deterministic: only + - * / and Math.sqrt/floor/min/max/abs. A test enforces it. Bots run inside the
  shared match online, so the same rule applies to them.
- Write everything from scratch. Never copy code, maps, art or text from Liquid War (GPL).
- No binary assets: models, textures and sounds are made in code. The build is a single HTML file that must also work from `file://`.
- Text in the game is plain, warm and short, with a dry sense of humour. No em dashes, no exclamation-mark hype.
- The look is set by the concept pictures: chunky faceted low-poly wool, saturated dyes, soft sun from the upper left, dry stone walls.
