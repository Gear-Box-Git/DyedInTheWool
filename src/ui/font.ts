/**
 * The hand-cut lettering. Every letter is a few strokes, snipped into straight-sided shapes with a slightly
 * unsteady hand and packed into a small TrueType font in memory. Headings stay real, selectable text and
 * nothing is downloaded, so it works from file:// too.
 */
export const DISPLAY_FONT = 'Hand Cut';

type P = [number, number];
type Contour = P[];
type Stroke = { pts: P[]; w: number; ring?: boolean };

/** A straight snip. */
const l = (x1: number, y1: number, x2: number, y2: number, w = 122): Stroke => ({ pts: [[x1, y1], [x2, y2]], w });
/** A bent strip. */
const c = (w: number, ...pts: P[]): Stroke => ({ pts, w });
/** Points along part of an oval, in degrees, 0 to the right and 90 up. */
const a = (cx: number, cy: number, rx: number, ry: number, d0: number, d1: number, n = Math.max(3, Math.round(Math.abs(d1 - d0) / 30))): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = ((d0 + ((d1 - d0) * i) / n) * Math.PI) / 180;
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)] as P;
  });
/** A whole oval with a hole in it. */
const o = (cx: number, cy: number, rx: number, ry: number, w = 118): Stroke => ({ pts: a(cx, cy, rx, ry, 8, 368, 11).slice(0, 11), w, ring: true });
/** A dot. */
const dot = (x: number, y: number, r = 78): Stroke => ({ pts: a(x, y, r, r, 20, 380, 6).slice(0, 6), w: 0 });

const W = 118;
const GLYPHS: Record<string, Stroke[]> = {
  A: [l(70, 0, 262, 700), l(478, 0, 282, 700), l(130, 210, 420, 222, 98)],
  B: [l(80, 0, 72, 700), c(108, [70, 646], ...a(230, 516, 150, 130, 80, -90), [80, 384]), c(112, [80, 388], ...a(240, 222, 180, 166, 90, -90), [76, 56])],
  C: [c(W, ...a(330, 350, 252, 294, 48, 312))],
  D: [l(80, 0, 72, 700), c(W, [70, 642], ...a(190, 350, 270, 292, 84, -84), [76, 58])],
  E: [l(80, 0, 72, 700), l(70, 642, 420, 652, 108), l(76, 356, 370, 362, 100), l(78, 56, 436, 62, 110)],
  F: [l(84, -6, 72, 700), l(70, 642, 424, 654, 108), l(76, 340, 366, 350, 100)],
  G: [c(W, ...a(330, 350, 252, 294, 52, 330)), l(338, 316, 590, 322, 104), l(546, 350, 540, 60, 108)],
  H: [l(80, 0, 72, 700), l(470, 0, 462, 700), l(80, 350, 462, 362, 104)],
  I: [l(80, 0, 74, 700, 128)],
  J: [c(W, [318, 700], [320, 250], ...a(188, 190, 132, 136, 0, -150))],
  K: [l(80, 0, 72, 700), l(104, 330, 430, 690, 112), l(196, 420, 460, 0, 118)],
  L: [l(72, 700, 80, 0), l(78, 58, 410, 64, 112)],
  M: [l(74, 0, 104, 700, 114), l(110, 660, 330, 190, 108), l(550, 660, 334, 190, 108), l(596, 0, 556, 700, 116)],
  N: [l(80, 0, 74, 700, 114), l(90, 670, 456, 40, 116), l(470, 0, 462, 700, 112)],
  O: [o(340, 350, 266, 296)],
  P: [l(84, -4, 72, 700), c(112, [70, 644], ...a(236, 476, 180, 168, 80, -90), [80, 306])],
  Q: [o(340, 350, 266, 296), l(370, 210, 560, -60, 106)],
  R: [l(84, 0, 72, 700), c(112, [70, 644], ...a(230, 486, 172, 158, 80, -90), [80, 326]), l(230, 330, 450, -4, 118)],
  S: [c(112, ...a(250, 494, 172, 152, 28, 230, 6), [270, 356], ...a(250, 208, 186, 154, 58, -150, 7))],
  T: [l(270, 0, 262, 690), l(20, 640, 514, 650, 114)],
  U: [c(W, [74, 700], [80, 280], ...a(280, 250, 200, 194, 180, 360), [482, 280], [476, 700])],
  V: [l(58, 700, 262, 10, 120), l(476, 700, 286, 10, 116)],
  W: [l(52, 700, 190, 10, 112), l(350, 560, 206, 10, 104), l(350, 560, 500, 10, 104), l(660, 700, 516, 10, 112)],
  X: [l(60, 700, 466, 0, 122), l(460, 700, 56, 0, 112)],
  Y: [l(52, 700, 270, 330, 116), l(486, 700, 270, 330, 112), l(268, 370, 274, 0, 122)],
  Z: [l(66, 644, 450, 650, 110), l(436, 640, 84, 60, 116), l(66, 56, 476, 62, 112)],
  a: [o(236, 238, 170, 184, 108), l(424, 480, 430, 0, 112)],
  b: [l(76, 716, 80, 0, 114), o(272, 238, 178, 186, 110)],
  c: [c(110, ...a(252, 240, 178, 186, 50, 312))],
  d: [l(440, 716, 440, 0, 114), o(242, 238, 176, 186, 110)],
  e: [c(108, [96, 236], [420, 252], ...a(252, 242, 176, 184, 12, 312, 9))],
  f: [c(110, ...a(262, 560, 124, 112, 50, 180), [142, 300], [146, 0]), l(22, 420, 330, 430, 92)],
  g: [o(236, 246, 170, 178, 108), c(110, [424, 482], [426, 0], ...a(256, -20, 170, 140, -6, -148, 5))],
  h: [l(76, 716, 80, 0, 114), c(112, [84, 260], ...a(256, 268, 168, 160, 160, 0), [426, 0])],
  i: [l(80, 484, 84, 0, 118), dot(80, 632, 76)],
  j: [c(112, [196, 484], [198, 10], ...a(66, -10, 132, 124, 0, -120, 4)), dot(196, 632, 76)],
  k: [l(76, 716, 80, 0, 114), l(110, 210, 370, 478, 104), l(200, 300, 398, 0, 112)],
  l: [c(118, [76, 716], [78, 130], [110, 58], [206, 54])],
  m: [l(76, 484, 80, 0, 112), c(106, [84, 270], ...a(214, 286, 128, 142, 160, 0), [344, 0]), c(106, [346, 270], ...a(478, 286, 128, 142, 160, 0), [608, 0])],
  n: [l(76, 484, 80, 0, 114), c(110, [84, 260], ...a(250, 270, 164, 158, 160, 0), [416, 0])],
  o: [o(258, 240, 186, 188, 112)],
  p: [l(76, 484, 82, -190, 114), o(272, 242, 178, 186, 110)],
  q: [l(432, 484, 436, -190, 114), o(240, 242, 174, 186, 110)],
  r: [l(76, 484, 80, 0, 116), c(110, [84, 250], ...a(230, 280, 146, 148, 165, 52, 4))],
  s: [c(100, ...a(206, 336, 128, 96, 30, 226, 5), [220, 246], ...a(200, 148, 142, 98, 62, -150, 6))],
  t: [c(112, [146, 630], [144, 160], ...a(244, 150, 100, 98, 190, 290, 4)), l(24, 426, 318, 436, 92)],
  u: [c(112, [74, 484], [78, 220], ...a(238, 208, 162, 156, 180, 350), [400, 240]), l(414, 484, 420, 0, 112)],
  v: [l(50, 484, 212, 8, 112), l(384, 484, 232, 8, 108)],
  w: [l(46, 484, 158, 8, 106), l(294, 400, 176, 8, 98), l(294, 400, 420, 8, 98), l(548, 484, 436, 8, 106)],
  x: [l(54, 484, 382, 0, 114), l(378, 484, 48, 0, 106)],
  y: [l(50, 484, 226, 20, 110), c(108, [404, 484], [236, 40], [160, -130], [44, -136])],
  z: [l(56, 432, 366, 438, 102), l(352, 430, 76, 56, 106), l(56, 52, 386, 58, 104)],
  0: [o(268, 350, 196, 296, 118)],
  1: [l(190, 700, 196, 0, 126), l(184, 640, 40, 530, 104)],
  2: [c(116, ...a(230, 486, 174, 160, 160, -30, 6), [250, 230], [84, 62]), l(62, 58, 446, 64, 112)],
  3: [c(110, ...a(220, 506, 160, 140, 150, -80, 7)), c(114, ...a(214, 206, 188, 152, 84, -150, 7)), l(170, 366, 270, 366, 100)],
  4: [l(330, 0, 326, 700, 120), l(300, 680, 60, 220, 108), l(40, 200, 470, 208, 108)],
  5: [l(112, 640, 416, 648, 108), l(120, 660, 96, 350, 108), c(116, [96, 360], ...a(224, 214, 184, 160, 84, -150, 7))],
  6: [o(258, 216, 178, 164, 114), c(114, [350, 660], [190, 560], [96, 400], [80, 220])],
  7: [l(40, 642, 440, 650, 112), l(414, 640, 180, 0, 120)],
  8: [o(250, 510, 154, 138, 106), o(254, 204, 186, 150, 112)],
  9: [o(252, 484, 176, 164, 114), c(114, [430, 480], [416, 300], [320, 120], [150, 36])],
  '.': [dot(80, 62, 80)],
  ',': [dot(90, 62, 78), l(110, 50, 50, -120, 78)],
  ':': [dot(80, 86, 76), dot(80, 376, 76)],
  ';': [dot(90, 376, 76), dot(90, 86, 74), l(110, 60, 52, -110, 76)],
  '!': [l(84, 700, 90, 230, 122), dot(90, 62, 80)],
  '?': [c(112, ...a(210, 520, 156, 130, 160, -70, 6), [226, 330], [226, 220]), dot(228, 62, 78)],
  "'": [l(70, 710, 60, 500, 100)],
  '’': [dot(84, 650, 68), l(110, 640, 54, 490, 76)],
  '-': [l(40, 254, 300, 262, 104)],
  '+': [l(40, 300, 430, 308, 104), l(236, 500, 232, 108, 106)],
  '/': [l(40, -40, 330, 740, 100)],
  '(': [c(100, [210, 760], [92, 560], [70, 340], [100, 120], [214, -80])],
  ')': [c(100, [50, 760], [168, 560], [190, 340], [160, 120], [46, -80])],
  '&': [c(104, [500, 0], [160, 440], ...a(256, 540, 116, 110, 200, -30, 6), [240, 370], ...a(236, 196, 178, 146, 120, 290, 5), [430, 160], [500, 330])],
  '%': [o(150, 540, 100, 116, 80), o(500, 160, 100, 116, 80), l(150, 0, 500, 700, 84)],
  '×': [l(50, 130, 370, 440, 98), l(366, 134, 54, 446, 98)],
  '←': [l(70, 280, 560, 288, 110), l(80, 280, 280, 480, 106), l(80, 280, 280, 84, 106)],
};

function rng(seed: number): () => number {
  let s = seed * 2654435761;
  return () => {
    s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9;
    return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
  };
}
const area = (p: Contour) => p.reduce((s, q, i) => { const n = p[(i + 1) % p.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0);
/** TrueType fills clockwise shapes and cuts anticlockwise ones. */
const wind = (p: Contour, clockwise: boolean) => (area(p) < 0 === clockwise ? p : [...p].reverse());

function cut(s: Stroke, r: () => number): Contour[] {
  const n = s.pts.length, h = s.w * 0.56;
  const jig = (p: P, m = 6): P => [p[0] + (r() - 0.5) * 2 * m, p[1] + (r() - 0.5) * 2 * m];
  if (!s.w) return [wind(s.pts.map((p) => jig(p, 5)), true)];
  const left: P[] = [], right: P[] = [];
  for (let i = 0; i < n; i++) {
    const p = s.pts[i], prev = s.ring ? s.pts[(i + n - 1) % n] : s.pts[Math.max(0, i - 1)], next = s.ring ? s.pts[(i + 1) % n] : s.pts[Math.min(n - 1, i + 1)];
    const u = [p[0] - prev[0], p[1] - prev[1]], v = [next[0] - p[0], next[1] - p[1]];
    const ul = Math.hypot(u[0], u[1]) || 1, vl = Math.hypot(v[0], v[1]) || 1;
    let nx = -(u[1] / ul + v[1] / vl), ny = u[0] / ul + v[0] / vl;
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl; ny /= nl;
    // Keep the strip an even width round a bend.
    const cos = Math.max(0.6, i > 0 && i < n - 1 ? (nx * -v[1] + ny * v[0]) / vl : 1);
    // Ends flare a touch, the way scissors leave them.
    const end = !s.ring && (i === 0 || i === n - 1);
    const k = (h * (end ? 1.09 : n === 2 ? 1 : 0.98)) / cos;
    const tilt = end ? (r() - 0.5) * 0.22 : 0;
    const tx = n > 1 ? ny * tilt * h : 0, ty = n > 1 ? -nx * tilt * h : 0;
    left.push(jig([p[0] + nx * k + tx, p[1] + ny * k + ty], 5));
    right.push(jig([p[0] - nx * k - tx, p[1] - ny * k - ty], 5));
  }
  if (s.ring) {
    const [out, hole] = Math.abs(area(left)) > Math.abs(area(right)) ? [left, right] : [right, left];
    return [wind(out, true), wind(hole, false)];
  }
  if (n === 2) {
    // A waist in the middle of straight strokes.
    const mid = (p: P, q: P, m: P): P => [(p[0] + q[0]) / 2 + (m[0] - (p[0] + q[0]) / 2) * 0.08, (p[1] + q[1]) / 2 + (m[1] - (p[1] + q[1]) / 2) * 0.08];
    const m: P = [(s.pts[0][0] + s.pts[1][0]) / 2, (s.pts[0][1] + s.pts[1][1]) / 2];
    left.splice(1, 0, mid(left[0], left[1], m));
    right.splice(1, 0, mid(right[0], right[1], m));
  }
  return [wind([...left, ...right.reverse()], true)];
}

/** Outlines of one letter, already nudged and given room on both sides. */
function shape(ch: string): { contours: Contour[]; adv: number } {
  const r = rng(ch.charCodeAt(0) + 7);
  const cs = GLYPHS[ch].flatMap((s) => cut(s, r));
  const turn = (r() - 0.5) * 0.045, lift = (r() - 0.5) * 16;
  let lo = 1e9, hi = -1e9;
  for (const k of cs) for (const p of k) {
    const x = p[0] - p[1] * turn, y = p[1] + (p[0] - 250) * turn + lift;
    p[0] = x; p[1] = y;
    lo = Math.min(lo, x); hi = Math.max(hi, x);
  }
  const side = 27;
  for (const k of cs) for (const p of k) { p[0] = Math.round(p[0] - lo + side); p[1] = Math.round(p[1]); }
  return { contours: cs, adv: Math.round(hi - lo + side * 2) };
}

/** The bytes of a TrueType font holding all the letters above. */
export function buildFont(): ArrayBuffer {
  const chars = Object.keys(GLYPHS).sort((p, q) => p.charCodeAt(0) - q.charCodeAt(0));
  const made = [{ contours: [] as Contour[], adv: 400 }, { contours: [] as Contour[], adv: 230 }, ...chars.map(shape)];
  // Glyph 0 is "missing", 1 is the space, the rest follow in code order.
  const codes: [number, number][] = [[32, 1], ...chars.map((k, i) => [k.charCodeAt(0), i + 2] as [number, number])];
  class Out {
    b: number[] = [];
    u8(v: number) { this.b.push(v & 255); return this; }
    u16(...v: number[]) { for (const n of v) this.b.push((n >> 8) & 255, n & 255); return this; }
    u32(...v: number[]) { for (const n of v) this.u16(Math.floor(n / 65536) & 65535, n & 65535); return this; }
    str(s: string) { for (const k of s) this.u8(k.charCodeAt(0)); return this; }
    pad(n = 4) { while (this.b.length % n) this.b.push(0); return this; }
  }
  const glyf = new Out(), loca = new Out(), hmtx = new Out();
  let maxP = 0, maxC = 0, xMin = 0, yMin = 0, xMax = 0, yMax = 0, advMax = 0;
  for (const g of made) {
    loca.u32(glyf.b.length);
    const pts = g.contours.flat();
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const box = pts.length ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] : [0, 0, 0, 0];
    hmtx.u16(g.adv, box[0]);
    advMax = Math.max(advMax, g.adv);
    if (!pts.length) continue;
    xMin = Math.min(xMin, box[0]); yMin = Math.min(yMin, box[1]); xMax = Math.max(xMax, box[2]); yMax = Math.max(yMax, box[3]);
    maxP = Math.max(maxP, pts.length); maxC = Math.max(maxC, g.contours.length);
    glyf.u16(g.contours.length, ...box);
    let e = -1;
    for (const k of g.contours) glyf.u16((e += k.length));
    glyf.u16(0);
    // Every point is on the outline; bit 6 on the first one says the shapes overlap.
    pts.forEach((_, i) => glyf.u8(i === 0 ? 0x41 : 0x01));
    let q = 0;
    for (const x of xs) { glyf.u16(x - q); q = x; }
    q = 0;
    for (const y of ys) { glyf.u16(y - q); q = y; }
    glyf.pad();
  }
  loca.u32(glyf.b.length);

  // One run per group of neighbouring codes.
  const runs: [number, number, number][] = [];
  for (const [code, id] of codes) {
    const r = runs[runs.length - 1];
    if (r && code === r[1] + 1 && id === r[2] + (code - r[0])) r[1] = code; else runs.push([code, code, id]);
  }
  runs.push([0xffff, 0xffff, 0]);
  const sc = runs.length, p2 = 2 ** Math.floor(Math.log2(sc));
  const cmap = new Out().u16(0, 1, 3, 1).u32(12);
  cmap.u16(4, 16 + sc * 8, 0, sc * 2, p2 * 2, Math.log2(p2), sc * 2 - p2 * 2);
  cmap.u16(...runs.map((r) => r[1]), 0, ...runs.map((r) => r[0]), ...runs.map((r) => (r[0] === 0xffff ? 1 : r[2] - r[0])), ...runs.map(() => 0));

  const asc = 860, desc = -240;
  const names: [number, string][] = [[1, DISPLAY_FONT], [2, 'Regular'], [3, 'HandCut-1'], [4, DISPLAY_FONT], [5, 'Version 1.0'], [6, 'HandCut-Regular']];
  const name = new Out().u16(0, names.length, 6 + names.length * 12);
  const text = new Out();
  for (const [id, s] of names) { name.u16(3, 1, 0x409, id, s.length * 2, text.b.length); for (const k of s) text.u16(k.charCodeAt(0)); }
  name.b.push(...text.b);
  const last = codes[codes.length - 1][0];
  const os2 = new Out().u16(4, 480, 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 280, 0);
  for (let i = 0; i < 10; i++) os2.u8(0);
  os2.u32(3, 0, 0, 0).str('NONE').u16(0x40, 32, last, asc, desc, 60, asc, -desc).u32(1, 0).u16(485, 700, 0, 32, 2);
  const tables: Record<string, Out> = {
    'OS/2': os2, cmap, glyf,
    head: new Out().u32(0x10000, 0x10000, 0, 0x5f0f3cf5).u16(0x000b, 1000).u32(0, 0, 0, 0).u16(xMin, yMin, xMax, yMax, 0, 8, 2, 1, 0),
    hhea: new Out().u32(0x10000).u16(asc, desc, 60, advMax, 0, 0, xMax, 1, 0, 0, 0, 0, 0, 0, 0, made.length),
    hmtx, loca,
    maxp: new Out().u32(0x10000).u16(made.length, maxP, maxC, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0),
    name,
    post: new Out().u32(0x30000, 0).u16(-100, 50).u32(0, 0, 0, 0, 0),
  };
  const tags = Object.keys(tables).sort((p, q) => (p < q ? -1 : 1));
  const sum = (b: number[]) => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + (((b[i] << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0)) >>> 0; return s; };
  const t2 = 2 ** Math.floor(Math.log2(tags.length));
  const file = new Out().u32(0x10000).u16(tags.length, t2 * 16, Math.log2(t2), tags.length * 16 - t2 * 16);
  const body = new Out();
  let headAt = 0;
  for (const t of tags) {
    const b = tables[t].b, len = b.length;
    if (t === 'head') headAt = 12 + tags.length * 16 + body.b.length;
    file.str(t).u32(sum(b), 12 + tags.length * 16 + body.b.length, len);
    for (const v of b) body.b.push(v);
    body.pad();
  }
  for (const v of body.b) file.b.push(v);
  const adjust = (0xb1b0afba - sum(file.b)) >>> 0;
  for (let i = 0; i < 4; i++) file.b[headAt + 8 + i] = (adjust >>> (24 - i * 8)) & 255;
  return new Uint8Array(file.b).buffer;
}

/** Make the lettering available to CSS and canvas. Falls back to a system face if the browser will not take it. */
export async function installFont(): Promise<void> {
  try {
    const face = new FontFace(DISPLAY_FONT, buildFont());
    await face.load();
    document.fonts.add(face);
  } catch (e) {
    console.warn('Hand-cut lettering not available', e);
  }
}
