/** Moving round the menus with arrows, WASD or a gamepad. Tab, mouse and touch work by themselves. */
const FOCUSABLE = 'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), textarea, a[href], [tabindex="0"]';

export class Nav {
  /** The part of the page being steered. Null while playing. */
  root: HTMLElement | null = null;
  onBack: () => void = () => {};
  onMove: () => void = () => {};
  private held = '';
  private wait = 0;
  private a = true;
  private b = true;
  private s = true;

  constructor() {
    window.addEventListener('keydown', this.key);
    window.addEventListener('pointerdown', this.soft);
    window.addEventListener('pointermove', this.soft);
  }
  dispose(): void {
    window.removeEventListener('keydown', this.key);
    window.removeEventListener('pointerdown', this.soft);
    window.removeEventListener('pointermove', this.soft);
  }
  /** Strong focus marks belong to keys and gamepads, not to the mouse. */
  private soft = () => document.documentElement.classList.remove('keyed');

  private key = (e: KeyboardEvent): void => {
    if (!this.root) return;
    // Leaning on Enter must not press its way through one page after another.
    if (e.repeat && e.key === 'Enter' && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); return; }
    const field = e.target instanceof HTMLInputElement ? e.target : null, typing = field?.type === 'text' || e.target instanceof HTMLTextAreaElement, slider = field?.type === 'range';
    document.documentElement.classList.add('keyed');
    if (e.key === 'Escape' || (e.key === 'Backspace' && !typing)) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.onBack(); return; }
    const dir = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key] ?? (typing ? undefined : { KeyW: 'up', KeyA: 'left', KeyS: 'down', KeyD: 'right' }[e.code]);
    if (!dir) return;
    if ((typing || slider) && (dir === 'left' || dir === 'right')) return;
    e.preventDefault();
    this.move(dir);
  };

  /** A new page is up: buttons already held down do not count on it. */
  settle(): void { this.a = this.b = this.s = true; }

  items(): HTMLElement[] {
    return this.root ? [...this.root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => e.offsetParent !== null || e.getClientRects().length > 0) : [];
  }

  focus(el: HTMLElement | null | undefined): void {
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** Go to whatever lies nearest in that direction. */
  move(dir: string): void {
    const all = this.items(), now = document.activeElement as HTMLElement | null;
    if (!now || !all.includes(now)) { this.focus(all.find((e) => e.dataset.first !== undefined) ?? all[0]); return; }
    const f = now.getBoundingClientRect(), up = dir === 'up' || dir === 'down', s = dir === 'down' || dir === 'right' ? 1 : -1;
    let best: HTMLElement | null = null, score = Infinity;
    for (const e of all) {
      if (e === now) continue;
      const r = e.getBoundingClientRect();
      // Ahead means past our middle, and mostly past our edge.
      const [a0, a1, b0, b1] = up ? [f.top, f.bottom, r.top, r.bottom] : [f.left, f.right, r.left, r.right];
      const ahead = s > 0 ? b0 - a1 : a0 - b1;
      if (ahead < -Math.min(a1 - a0, b1 - b0) * 0.5) continue;
      const [c0, c1, d0, d1] = up ? [f.left, f.right, r.left, r.right] : [f.top, f.bottom, r.top, r.bottom];
      const aside = Math.max(0, d0 - c1, c0 - d1), mid = Math.abs((c0 + c1) / 2 - (d0 + d1) / 2);
      const v = Math.max(0, ahead) + aside * 3 + mid * 0.2;
      if (v < score) { score = v; best = e; }
    }
    if (best) { this.focus(best); this.onMove(); }
  }

  /** Gamepads. Call every frame. */
  poll(dt: number): void {
    let x = 0, y = 0, a = false, b = false, s = false;
    for (const p of navigator.getGamepads?.() ?? []) {
      if (!p?.connected) continue;
      const on = (i: number) => (p.buttons[i]?.pressed ? 1 : 0);
      x += on(15) - on(14) + (Math.abs(p.axes[0] ?? 0) > 0.55 ? Math.sign(p.axes[0]) : 0);
      y += on(13) - on(12) + (Math.abs(p.axes[1] ?? 0) > 0.55 ? Math.sign(p.axes[1]) : 0);
      a ||= !!on(0); b ||= !!on(1); s ||= !!on(9);
    }
    const dir = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y ? (y > 0 ? 'down' : 'up') : '';
    this.wait -= dt;
    const go = dir && (dir !== this.held || this.wait <= 0), pressA = a && !this.a, pressB = b && !this.b, pressS = s && !this.s;
    if (go) this.wait = dir === this.held ? 0.14 : 0.38;
    this.held = dir; this.a = a; this.b = b; this.s = s;
    if (!this.root || !(go || pressA || pressB || pressS)) return;
    document.documentElement.classList.add('keyed');
    const el = document.activeElement;
    if (go) {
      if (el instanceof HTMLInputElement && el.type === 'range' && (dir === 'left' || dir === 'right')) {
        el.value = String(+el.value + (dir === 'left' ? -1 : 1) * 10);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      } else this.move(dir);
    }
    if (pressB) this.onBack();
    // Start does the page's main thing, wherever the focus is. On the pause page that is carrying on.
    else if (pressS) (this.root.querySelector<HTMLElement>('.go:not([hidden])') ?? this.root.querySelector<HTMLElement>('[data-first]'))?.click();
    else if (pressA) { if (el instanceof HTMLElement && this.root.contains(el)) el.click(); else this.move('down'); }
  }
}
