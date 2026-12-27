// Draws icon.png from the ram in the game's own index.html, so there is no picture to keep in the repository.
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { Resvg } = require('@resvg/resvg-js');

const page = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const svg = decodeURIComponent(/href="data:image\/svg\+xml,([^"]+)"/.exec(page)[1]);
writeFileSync(join(__dirname, 'icon.png'), new Resvg(svg, { fitTo: { mode: 'width', value: 512 } }).render().asPng());
