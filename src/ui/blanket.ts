import { FLOCKS } from '../contracts.ts';
import { COLS, ROWS, stitchAt, type BlanketData } from './knit.ts';
import { DISPLAY_FONT } from './font.ts';

/** The wool colours, matched to the blanket picture. Index 4 is undyed. */
const YARN = [[222, 40, 26], [26, 104, 200], [244, 184, 78], [150, 48, 164], [240, 236, 227]];
type RGB = number[];
const css = (c: RGB, k = 1) => `rgb(${Math.min(255, (c[0] * k) | 0)},${Math.min(255, (c[1] * k) | 0)},${Math.min(255, (c[2] * k) | 0)})`;

function dice(seed: number): () => number {
  let s = (seed | 0) + 0x6d2b79f5;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type G = CanvasRenderingContext2D;
const poly = (g: G, fill: string, ...p: number[]) => {
  g.fillStyle = fill;
  g.beginPath();
  for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
  g.closePath();
  g.fill();
};

/** A lump with flat faces, lit from the upper left. */
function lump(g: G, x: number, y: number, rx: number, ry: number, col: RGB, r: () => number, sides = 10): void {
  const ring = (k: number, off: number) => Array.from({ length: sides }, (_, i) => {
    const t = ((i + off) / sides) * Math.PI * 2, m = k * (0.92 + r() * 0.14);
    return [Math.cos(t) * m, Math.sin(t) * m];
  });
  const out = ring(1, 0), mid = ring(0.58, 0.5), top = [-0.1 + r() * 0.1, -0.16];
  const face = (...p: number[][]) => {
    const mx = p.reduce((s, q) => s + q[0], 0) / p.length, my = p.reduce((s, q) => s + q[1], 0) / p.length;
    const k = 0.86 - mx * 0.2 - my * 0.42 + (r() - 0.5) * 0.09, f = css(col, k);
    g.strokeStyle = f; g.lineWidth = 0.7;
    poly(g, f, ...p.flatMap((q) => [x + q[0] * rx, y + q[1] * ry]));
    g.stroke();
  };
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    face(out[i], out[j], mid[i]);
    face(mid[i], out[j], mid[j]);
    face(mid[i], mid[j], top);
  }
}

/** Two leaning leaves make one knitted stitch. */
function stitch(g: G, x: number, y: number, w: number, h: number, col: RGB, k: number): void {
  g.fillStyle = css(col, k * 0.79);
  g.fillRect(x - 0.4, y - 0.4, w + 0.8, h + 0.8);
  poly(g, css(col, k * 1.07), x + w * 0.02, y - h * 0.08, x + w * 0.49, y + h * 0.42, x + w * 0.49, y + h * 1.02, x + w * 0.02, y + h * 0.54);
  poly(g, css(col, k * 0.96), x + w * 0.98, y - h * 0.08, x + w * 0.51, y + h * 0.42, x + w * 0.51, y + h * 1.02, x + w * 0.98, y + h * 0.54);
}

interface Layout { W: number; H: number; cx: number; bw: number; top: number; bh: number; wallTop: number; wallFoot: number; u: number }
function layout(W: number, H: number): Layout {
  const bw = Math.min(W * (W / H > 1.15 ? 0.62 : 0.84), H * 0.98);
  const bh = Math.min(H * 0.5, bw * 0.66);
  const top = Math.max(H * 0.25, Math.min(H * 0.34, H * 0.8 - bh));
  return { W, H, cx: W / 2, bw, top, bh, wallTop: top + bh * 0.13, wallFoot: top + bh * 0.86, u: Math.min(W / 1200, H / 760) };
}

/** Where a point of the knitting hangs, and how the light falls there. */
function drape(L: Layout, u: number, v: number): { x: number; y: number; k: number } {
  // Over the top of the wall the blanket lies back, away from us.
  const over = v < 0.09 ? (v / 0.09) ** 1.5 * 0.062 : 0.062 + ((v - 0.09) / 0.91) * 0.938;
  const ph = u * 9.6 + 0.7, sway = v * v;
  const wave = Math.sin(ph) * 0.6 + Math.sin(u * 5.3 + 2.1) * 0.4;
  const edge = Math.max(0, 1 - Math.min(u, 1 - u) / 0.035);
  const x = L.cx + (u - 0.5) * L.bw * (0.975 + 0.035 * v) + Math.cos(ph) * sway * L.bw * 0.004;
  const y = L.top + over * L.bh + wave * sway * L.bh * 0.034 + Math.sin(u * 7 + 1) * L.bh * 0.006 + (v < 0.12 ? edge * edge * L.bh * 0.03 * (1 - v / 0.12) : 0);
  const fold = Math.cos(ph) * 0.6 * 9.6 + Math.cos(u * 5.3 + 2.1) * 0.4 * 5.3;
  let k = 1.0 - fold * 0.017 * (0.25 + v) - edge * 0.13;
  k *= v < 0.09 ? 1.1 - (0.09 - v) * 1.2 : v < 0.2 ? 1.1 - ((v - 0.09) / 0.11) * 0.1 : 1 - (v - 0.2) * 0.1;
  return { x, y, k };
}

function paintScene(g: G, L: Layout, winner: number, seed: number): void {
  const { W, H, u } = L, r = dice(seed);
  // Far meadow.
  const far = g.createLinearGradient(0, 0, 0, L.wallTop);
  far.addColorStop(0, '#a9b95f'); far.addColorStop(1, '#86a53f');
  g.fillStyle = far; g.fillRect(0, 0, W, L.wallTop + 10);
  for (let i = 0; i < W / u / 5; i++) {
    const x = r() * W, y = L.top * (0.18 + r() * 0.3), s = (5 + r() * 9) * u;
    poly(g, r() < 0.5 ? '#6d9133' : '#97b04e', x, y, x + s * 0.18, y - s, x + s * 0.36, y);
  }
  // Trees cut off by the top of the picture.
  const trees = Math.ceil(W / (150 * u)) + 1;
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < trees; i++) {
      const s = (row ? 1.15 : 0.8) * u, x = (i + (row ? 0.15 : 0.6) + r() * 0.4) * 165 * u - 40 * u, y = L.top * (row ? 0.12 : 0.05), foot = L.top * (row ? 0.42 : 0.27);
      g.fillStyle = 'rgba(48,74,24,.35)'; g.beginPath(); g.ellipse(x + 30 * s, foot, 62 * s, 9 * s, 0, 0, 7); g.fill();
      poly(g, '#4f3a22', x - 9 * s, y, x + 1 * s, y, x + 1 * s, foot, x - 11 * s, foot);
      poly(g, '#38290f', x + 1 * s, y, x + 10 * s, y, x + 11 * s, foot, x + 1 * s, foot);
      for (const [ox, oy, q] of [[-42, 4, 40], [40, 0, 42], [0, -22, 56], [6, 12, 40]]) lump(g, x + ox * s, y + oy * s, q * s * 1.1, q * s * 0.92, row ? [84, 124, 40] : [70, 106, 36], r, 9);
    }
  // The winners look on.
  const col = winner < 0 ? YARN[4] : [[222, 40, 28], [26, 92, 196], [244, 172, 50], [140, 44, 150]][winner];
  const y0 = L.top * 0.5, y1 = L.wallTop + 12 * u;
  for (let y = y0; y < y1;) {
    const d = (y - y0) / (y1 - y0), s = (19 + d * 36) * u;
    for (let x = -s + r() * s; x < W + s; x += s * (1.35 + r() * 0.35)) {
      const yy = y + (r() - 0.5) * s * 0.35;
      lump(g, x, yy, s * 0.98, s * 0.74, col.map((v) => v * (0.8 + d * 0.22)), r, 9);
      if (r() < 0.7) {
        const hx = x + (r() - 0.5) * s * 1.1, hy = yy - s * (0.12 + r() * 0.25), h = s * 0.25;
        poly(g, '#221d1a', hx - h * 1.7, hy - h * 0.75, hx + h * 1.7, hy - h * 0.75, hx + h * 0.6, hy - h * 0.1, hx - h * 0.6, hy - h * 0.1);
        lump(g, hx, hy, h * 0.85, h * 1.15, [52, 46, 43], r, 7);
      }
    }
    y += s * 0.7;
  }
  // Near grass, then the wall standing on it.
  const near = g.createLinearGradient(0, L.wallFoot - 20 * u, 0, H);
  near.addColorStop(0, '#7f9c37'); near.addColorStop(0.35, '#a3b954'); near.addColorStop(1, '#8dab45');
  g.fillStyle = near; g.fillRect(0, L.wallFoot - 24 * u, W, H);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(180,196,104,.1)' : 'rgba(92,122,42,.08)';
    g.beginPath(); g.ellipse(r() * W, L.wallFoot + r() * (H - L.wallFoot), (60 + r() * 150) * u, (10 + r() * 22) * u, 0, 0, 7); g.fill();
  }
  const rows = 5, rh = (L.wallFoot - L.wallTop) / rows;
  g.fillStyle = '#4b463d'; g.fillRect(0, L.wallTop + rh * 0.35, W, L.wallFoot - L.wallTop - rh * 0.35);
  for (let i = rows - 1; i >= 0; i--) {
    let x = -r() * 80 * u;
    while (x < W) {
      const w = (62 + r() * 86) * u, y = L.wallTop + i * rh + (i ? 0 : (r() - 0.6) * rh * 0.4), b = L.wallTop + (i + 1) * rh - 2 * u, t = 166 + r() * 36 - i * 6;
      const j = () => (r() - 0.5) * 13 * u, gap = 2 * u, warm: RGB = [t + 6, t, t - 13];
      const ax = x + gap + j() / 2, bx = x + w - gap + j() / 2, ay = y + 4 * u + j(), by = y + 4 * u + j(), lip = rh * (0.2 + r() * 0.16), ins = (7 + r() * 8) * u;
      poly(g, css(warm, 0.84), ax, ay, bx, by, bx - 1 * u, b + j() / 2, ax + 2 * u, b);
      poly(g, css(warm, 1.17), ax, ay, bx, by, bx - ins, by + lip, ax + ins * 0.8, ay + lip * 1.1);
      poly(g, css(warm, 0.98), ax, ay, ax + ins * 0.8, ay + lip * 1.1, ax + ins, b - 4 * u, ax + 2 * u, b);
      poly(g, css(warm, 0.66), bx, by, bx - ins, by + lip, bx - ins * 0.8, b - 3 * u, bx - 1 * u, b);
      x += w;
    }
  }
  const sh = g.createLinearGradient(0, L.wallFoot - 6 * u, 0, L.wallFoot + 40 * u);
  sh.addColorStop(0, 'rgba(38,48,14,.55)'); sh.addColorStop(1, 'rgba(38,48,14,0)');
  g.fillStyle = sh; g.fillRect(0, L.wallFoot - 6 * u, W, 46 * u);
}

function tufts(g: G, L: Layout, seed: number): void {
  const { W, H, u } = L, r = dice(seed + 9), hem = L.top + L.bh;
  const n = Math.max(7, Math.round(W / (105 * u)));
  for (let i = 0; i < n; i++) {
    const back = i % 2 === 0, x = ((i + 0.2 + r() * 0.6) / n) * W, y = back ? hem + (12 + r() * 30) * u : hem + (0.42 + r() * 0.7) * (H - hem), s = (back ? 0.75 : 1.2) * u;
    const m = 4 + Math.floor(r() * 4);
    for (let k = 0; k < m; k++) {
      const bx = x + (r() - 0.5) * 38 * s, lean = (r() - 0.5) * 62 * s, h = (44 + r() * 62) * s, w = (3.4 + r() * 2.4) * s;
      poly(g, 'rgba(48,66,18,.22)', bx - w, y, bx + w, y, bx + h * 0.75, y + h * 0.22);
      poly(g, '#8bb03c', bx - w, y, bx, y, bx + lean, y - h);
      poly(g, '#5f8527', bx, y, bx + w, y, bx + lean, y - h);
    }
  }
}

export interface PictureOptions {
  /** Canvas pixels per CSS pixel, so labels stay readable on a phone. */
  scale?: number;
  labels?: boolean;
  /** A line for the bottom corner, for pictures that leave the game. */
  caption?: string;
}

/** The finished blanket on its wall. Rows are drawn once each, so it can knit itself in without redoing any work. */
export class BlanketPicture {
  private readonly work = document.createElement('canvas');
  private readonly L: Layout;
  private readonly seed: number;
  private done = 0;
  private readonly canvas: HTMLCanvasElement;
  private readonly data: BlanketData;
  private readonly opts: PictureOptions;

  constructor(canvas: HTMLCanvasElement, data: BlanketData, opts: PictureOptions = {}) {
    this.canvas = canvas; this.data = data; this.opts = opts;
    this.work.width = canvas.width; this.work.height = canvas.height;
    this.L = layout(canvas.width, canvas.height);
    this.seed = (data.when / 1000) | 0;
    paintScene(this.work.getContext('2d')!, this.L, data.winner, this.seed);
  }

  /** Knit down to `progress`, 0 to 1, and show it. */
  draw(progress: number): void {
    const { L } = this, w = this.work.getContext('2d')!, g = this.canvas.getContext('2d')!;
    const want = Math.max(0, Math.min(ROWS, Math.floor(progress * ROWS + 0.0001)));
    for (; this.done < want; this.done++) this.row(w, this.done);
    g.drawImage(this.work, 0, 0);
    if (want > 0) this.shade(g, want / ROWS);
    if (want > 0 && want < ROWS) this.needles(g, want, progress);
    tufts(g, L, this.seed);
    if (this.opts.labels !== false) this.labels(g, progress);
    if (this.opts.caption) this.caption(g, this.opts.caption);
  }

  private caption(g: G, text: string): void {
    const { L } = this, k = L.u * 24;
    g.font = `${k}px "${DISPLAY_FONT}", Georgia, serif`;
    g.textBaseline = 'middle';
    const w = g.measureText(text).width + k * 1.6, h = k * 2, x = k, y = L.H - k - h;
    poly(g, '#f6f1e3', x, y + h * 0.05, x + w * 0.4, y, x + w, y + h * 0.06, x + w - k * 0.14, y + h, x + w * 0.55, y + h * 0.95, x + k * 0.1, y + h);
    g.fillStyle = '#201a14';
    g.fillText(text, x + k * 0.8, y + h / 2 + k * 0.04);
  }

  private row(g: G, row: number): void {
    const { L, data } = this, r = dice(row * 977 + this.seed), h = L.bh / ROWS, w = L.bw / COLS;
    for (let c = 0; c < COLS; c++) {
      const p = drape(L, c / COLS, row / ROWS), q = drape(L, c / COLS, (row + 1) / ROWS);
      stitch(g, p.x, p.y, w * 1.02, Math.max(h * 0.5, q.y - p.y), YARN[stitchAt(data.rows, row, c)], p.k * (0.955 + r() * 0.09));
    }
  }

  /** The shadow just under the hem, on whatever is behind it. */
  private shade(g: G, v: number): void {
    const { L } = this, d = 13 * L.u;
    g.fillStyle = 'rgba(24,26,10,.46)';
    g.beginPath();
    for (let i = 0; i <= 40; i++) { const p = drape(L, i / 40, v); g.lineTo(p.x, p.y - 0.5); }
    for (let i = 40; i >= 0; i--) { const p = drape(L, i / 40, v); g.lineTo(p.x + d * 0.8, p.y + d * (0.55 + 0.45 * Math.sin(i / 5))); }
    g.fill();
  }

  private needles(g: G, row: number, t: number): void {
    const { L } = this, v = row / ROWS, u = L.u, at = drape(L, (t * 9) % 1, v), a = drape(L, 0, v), b = drape(L, 1, v);
    g.lineCap = 'round';
    const stick = (x1: number, y1: number, x2: number, y2: number) => {
      for (const [w, c, o] of [[9, 'rgba(30,20,8,.35)', 5], [8, '#a8763a', 0], [3, '#dcae6c', -1.5]] as const) {
        g.strokeStyle = c; g.lineWidth = w * u; g.beginPath(); g.moveTo(x1, y1 + o * u); g.lineTo(x2, y2 + o * u); g.stroke();
      }
      g.fillStyle = '#8a2a1c'; g.beginPath(); g.arc(x1, y1, 10 * u, 0, 7); g.fill();
    };
    const wag = Math.sin(t * 260) * 7 * u;
    stick(a.x - 74 * u, a.y - 10 * u, at.x + 26 * u, at.y + 5 * u + wag);
    stick(b.x + 74 * u, b.y - 10 * u, at.x - 26 * u, at.y + 5 * u - wag);
  }

  private labels(g: G, progress: number): void {
    const { L, data } = this, k = Math.max(L.u * 21, 12.5 * (this.opts.scale ?? 1));
    g.font = `${k}px "${DISPLAY_FONT}", Georgia, serif`;
    g.textBaseline = 'middle';
    const floor = [-1e9, -1e9];
    data.moments.forEach((m, i) => {
      const y0 = drape(L, 0, m.at).y;
      // Close to its own colour's side of the blanket, and never on top of another label.
      const side = m.colour === 0 ? 0 : m.colour === 4 ? i % 2 : 1, h = k * 1.75;
      const y = Math.max(floor[side], Math.min(y0, L.top + L.bh));
      floor[side] = y + h * 1.12;
      if (progress < Math.min(1, m.at + 0.015)) return;
      const w = g.measureText(m.text).width + k * 1.3, tab = k * 0.7;
      const edge = side ? L.cx + L.bw / 2 - tab * 0.4 : L.cx - L.bw / 2 + tab * 0.4;
      const x = side ? Math.min(L.W - w - k * 0.35, edge + tab) : Math.max(k * 0.35, edge - tab - w);
      const c = m.colour === 4 ? '#f6f1e3' : FLOCKS[m.colour].dark, ink = m.colour === 4 || m.colour === 2 ? '#201a14' : '#fff';
      const tip = side ? Math.min(edge, x - tab) : Math.max(edge, x + w + tab);
      g.save();
      g.shadowColor = 'rgba(20,14,6,.4)'; g.shadowBlur = k * 0.4; g.shadowOffsetY = k * 0.12;
      // Snipped by hand, so not quite square.
      if (side) poly(g, c, tip, y0, x, y - h * 0.3, x + 2, y - h / 2, x + w, y - h * 0.46, x + w - k * 0.12, y + h / 2, x + 3, y + h * 0.46, x, y + h * 0.3);
      else poly(g, c, tip, y0, x + w, y + h * 0.3, x + w - 2, y + h / 2, x, y + h * 0.46, x + k * 0.12, y - h / 2, x + w - 3, y - h * 0.46, x + w, y - h * 0.3);
      g.restore();
      g.fillStyle = ink;
      g.fillText(m.text, x + k * 0.65, y + k * 0.04);
    });
  }
}

/** A small folded-flat blanket, for the barn and for lists. */
export function drawSwatch(canvas: HTMLCanvasElement, rows: Uint8Array): void {
  const g = canvas.getContext('2d')!, W = canvas.width, H = canvas.height, nr = 30, nc = 34;
  g.clearRect(0, 0, W, H);
  const w = W / nc, sag = H * 0.05, h = (H - sag * 2) / nr, r = dice(rows[60] + rows[200] * 256);
  for (let j = 0; j < nr; j++)
    for (let i = 0; i < nc; i++) {
      const u = i / nc, v = j / nr, wave = Math.sin(u * 11 + 0.6), y = j * h + sag * (1 + wave * v * v * 0.8) * (0.2 + v * 0.8);
      stitch(g, i * w, y, w, h * 1.06, YARN[stitchAt(rows, Math.floor((v + 0.5 / nr) * ROWS), i, nc)], (1.02 - Math.cos(u * 11 + 0.6) * 0.1 * (0.3 + v) - v * 0.06) * (0.96 + r() * 0.08));
    }
}

/** A picture to keep, at a fixed good size whatever the screen. */
export function blanketPng(data: BlanketData): Promise<Blob | null> {
  const c = document.createElement('canvas');
  c.width = 1600; c.height = 1200;
  new BlanketPicture(c, data, { caption: `${data.title}. ${data.mapName}, ${new Date(data.when).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` }).draw(1);
  return new Promise((ok) => { try { c.toBlob(ok, 'image/png'); } catch { ok(null); } });
}
export async function saveBlanket(data: BlanketData): Promise<boolean> {
  const blob = await blanketPng(data);
  if (!blob) return false;
  const a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url;
  a.download = `blanket-${data.mapName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${new Date(data.when).toISOString().slice(0, 10)}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}
