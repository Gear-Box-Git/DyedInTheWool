import { FLOCKS, WOOL, type GameView, type Quality, type Sim, type ViewOptions } from '../contracts.ts';
import { drawMapThumb } from '../maps/thumb.ts';

// STUB: a flat top-down picture, so menus and controls can be played before the 3D view lands.
export function createGameView(canvas: HTMLCanvasElement, _quality: Quality): GameView {
  const g = canvas.getContext('2d')!;
  let sim: Sim | null = null, opts: ViewOptions = {};
  let W = 1, H = 1, pr = 1;
  let land: HTMLCanvasElement | null = null;
  const fit = () => {
    if (!sim) return { s: 1, ox: 0, oy: 0 };
    const s = opts.camera === 'menu' ? Math.max(W / sim.map.w, H / sim.map.h) : Math.min(W / sim.map.w, H / sim.map.h);
    return { s, ox: (W - sim.map.w * s) / 2, oy: (H - sim.map.h * s) / 2 };
  };
  const bake = () => {
    if (!sim) return;
    const { s } = fit();
    land = document.createElement('canvas');
    land.width = Math.max(1, sim.map.w * s * pr); land.height = Math.max(1, sim.map.h * s * pr);
    drawMapThumb(land.getContext('2d')!, sim.map, land.width, land.height);
  };
  return {
    setMatch(s, o = {}) { sim = s; opts = o; bake(); },
    render(alpha) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = sim?.map.base === 'sea' ? '#3c93ab' : '#6f9a3c';
      g.fillRect(0, 0, canvas.width, canvas.height);
      if (!sim) return;
      const { s, ox, oy } = fit();
      if (land) g.drawImage(land, ox * pr, oy * pr);
      g.setTransform(pr * s, 0, 0, pr * s, ox * pr, oy * pr);
      for (let i = 0; i < sim.n; i++) {
        const c = sim.colour[i];
        const x = sim.px[i] + (sim.x[i] - sim.px[i]) * alpha, y = sim.py[i] + (sim.y[i] - sim.py[i]) * alpha;
        g.fillStyle = c > 3 ? WOOL : sim.dye[i] < 0.5 ? '#e9c9c0' : FLOCKS[c].css;
        g.fillRect(x - 0.42, y - 0.36, 0.84, 0.72);
      }
      sim.rams.forEach((r, i) => {
        g.strokeStyle = '#fff'; g.lineWidth = opts.mine?.includes(i) ? 0.5 : 0.22;
        g.beginPath(); g.ellipse(r.x, r.y, 2.4, 2, 0, 0, 7); g.stroke();
        g.fillStyle = FLOCKS[r.colour].dark; g.beginPath(); g.arc(r.x, r.y, 1.2, 0, 7); g.fill();
        g.fillStyle = '#201a14'; g.beginPath(); g.arc(r.x + r.hx, r.y + r.hy, 0.6, 0, 7); g.fill();
      });
    },
    onTick() {},
    resize(w, h, p) { W = w; H = h; pr = p; canvas.width = w * p; canvas.height = h * p; bake(); },
    setQuality() {},
    toScreen(x, y) { const f = fit(); return { x: f.ox + x * f.s, y: f.oy + y * f.s }; },
    toWorld(x, y) { const f = fit(); return { x: (x - f.ox) / f.s, y: (y - f.oy) / f.s }; },
    dispose() { sim = null; land = null; },
  };
}
