import type { RamInput } from '../sim/sim.ts';

/** What can steer a ram. 'any' listens to everything, for when only one person is playing. */
export type Device = 'any' | 'keys1' | 'keys2' | 'keys3' | 'keys4' | 'mouse' | 'touch' | `pad${number}`;

export interface KeyLayout { up: string[]; down: string[]; left: string[]; right: string[]; bell: string[] }
/** Physical key positions, so they sit under the same fingers on every keyboard language. */
export const KEYS: Record<string, KeyLayout> = {
  keys1: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], bell: ['Space', 'ShiftLeft'] },
  keys2: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], bell: ['Enter', 'ShiftRight'] },
  keys3: { up: ['KeyI'], down: ['KeyK'], left: ['KeyJ'], right: ['KeyL'], bell: ['KeyU', 'KeyO'] },
  keys4: { up: ['Numpad8'], down: ['Numpad5', 'Numpad2'], left: ['Numpad4'], right: ['Numpad6'], bell: ['Numpad0', 'NumpadEnter', 'NumpadAdd'] },
};
/** The bell on each set of controls, in as few letters as possible. */
const BELL_KEYS: Record<string, string> = { keys1: 'Space', keys2: 'Enter', keys3: 'U', keys4: '0', mouse: 'Click', touch: 'Second finger' };
export const deviceBell = (d: string): string => (d.startsWith('pad') ? 'Any button' : (BELL_KEYS[d] ?? ''));
export const DEVICE_NAMES: Record<string, { name: string; how: string }> = {
  keys1: { name: 'W A S D', how: 'Space rings the bell' },
  keys2: { name: 'Arrow keys', how: 'Enter or right Shift rings' },
  keys3: { name: 'I J K L', how: 'U or O rings' },
  keys4: { name: 'Number pad', how: '8 4 5 6 to walk, 0 rings' },
  mouse: { name: 'Mouse', how: 'Ram walks to the pointer, click rings' },
  touch: { name: 'Touch', how: 'Drag to walk, second finger rings' },
};
export function deviceName(d: string): string {
  return d === 'any' ? 'You' : d.startsWith('pad') ? `Gamepad ${+d.slice(3) + 1}` : (DEVICE_NAMES[d]?.name ?? d);
}
export function deviceHow(d: string): string {
  return d.startsWith('pad') ? 'Stick to walk, any face button rings' : (DEVICE_NAMES[d]?.how ?? '');
}

const MAX = 127;
/** Round a stick to whole numbers and keep it inside the circle. */
export function quantise(x: number, y: number, bell = false): RamInput {
  const l = Math.hypot(x, y), k = l > 1 ? 1 / l : 1;
  const q = (v: number) => Math.max(-MAX, Math.min(MAX, Math.round(v * k * MAX))) + 0;
  return { x: q(x), y: q(y), bell };
}
/** Ignore the slack in a worn stick, then use the whole range that is left. */
export function deadzone(x: number, y: number, dead = 0.22): [number, number] {
  const l = Math.hypot(x, y);
  if (l < dead) return [0, 0];
  const k = Math.min(1, (l - dead) / (0.92 - dead)) / l;
  return [x * k, y * k];
}

/** How far a finger has to pull for full speed, in CSS pixels. */
export const STICK_REACH = 52;
export interface TouchStick { id: number; ox: number; oy: number; x: number; y: number }

type Vec = [number, number];

/**
 * Everything the players can press, in one place. Sticks are read when a tick wants them. Bell presses are
 * latched until a tick takes them, so a quick tap between two ticks still counts.
 */
export class Input {
  private readonly down = new Set<string>();
  private readonly rung = new Set<string>();
  private readonly pads = new Map<number, { v: Vec; bell: boolean; start: boolean }>();
  private el: HTMLElement | null = null;
  private off: (() => void)[] = [];
  /** Pointer in CSS pixels inside the play area. */
  mouse: { x: number; y: number } | null = null;
  stick: TouchStick | null = null;
  /** What was touched last, so prompts can show the right buttons. */
  last: 'keys' | 'mouse' | 'touch' | 'pad' = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
  /** Turns a pointer position into a place on the field. The session fills this in. */
  toWorld: ((x: number, y: number) => { x: number; y: number }) | null = null;
  /** The field is laid on its side on this screen, so up on the stick is right on the map. */
  turned: () => boolean = () => false;
  /** False while menus are open: keys then belong to the menus. */
  active = false;
  /** Escape, P or a gamepad's start button. */
  onPause: () => void = () => {};
  onPads: () => void = () => {};

  attach(el: HTMLElement): void {
    this.detach();
    this.el = el;
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o);
      this.off.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    on(window, 'keydown', (e) => this.key(e, true));
    on(window, 'keyup', (e) => this.key(e, false));
    on(window, 'blur', () => this.clear());
    on(window, 'gamepadconnected', () => { this.poll(); this.onPads(); });
    on(window, 'gamepaddisconnected', () => { this.poll(); this.onPads(); });
    on(el, 'pointerdown', (e) => this.pointer(e, 'down'));
    on(el, 'pointermove', (e) => this.pointer(e, 'move'));
    on(window, 'pointerup', (e) => this.pointer(e, 'up'));
    on(window, 'pointercancel', (e) => this.pointer(e, 'up'));
    on(el, 'contextmenu', (e) => { if (this.active) e.preventDefault(); });
  }

  detach(): void {
    for (const f of this.off) f();
    this.off = [];
    this.el = null;
    this.clear();
  }

  /** Let go of everything. */
  clear(): void {
    this.down.clear();
    this.rung.clear();
    this.stick = null;
    this.mouse = null;
  }

  /** Forget bells that nobody was listening for. */
  clearBells(): void { this.rung.clear(); }

  /** Press a bell from elsewhere, such as the button on a phone. */
  ring(device: Device = 'touch'): void { this.rung.add(device); }

  key(e: Pick<KeyboardEvent, 'code' | 'repeat' | 'preventDefault'> & { metaKey?: boolean; ctrlKey?: boolean; stopImmediatePropagation?: () => void }, down: boolean): void {
    if (!down) { this.down.delete(e.code); return; }
    if (!this.active) { this.last = 'keys'; return; }
    // Shortcuts belong to the browser. A Mac also never says when a letter is let go while Cmd is down.
    if (e.metaKey) this.down.clear();
    if (e.metaKey || e.ctrlKey) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      // The page that opens must not see the same key press and close again.
      e.preventDefault(); e.stopImmediatePropagation?.();
      if (!e.repeat) this.onPause();
      return;
    }
    for (const [d, k] of Object.entries(KEYS)) {
      const bell = k.bell.includes(e.code);
      if (!bell && ![k.up, k.down, k.left, k.right].some((s) => s.includes(e.code))) continue;
      e.preventDefault();
      this.last = 'keys';
      // The pointer has to move again before it takes the ram back.
      this.mouse = null;
      if (bell && !e.repeat && !this.down.has(e.code)) this.rung.add(d);
      this.down.add(e.code);
    }
  }

  private pointer(e: PointerEvent, what: 'down' | 'move' | 'up'): void {
    const box = this.el?.getBoundingClientRect();
    if (!box) return;
    const x = e.clientX - box.left, y = e.clientY - box.top;
    // Counts in the menus too, so a match starts with the right words on it.
    if (what === 'down') this.last = e.pointerType === 'mouse' ? 'mouse' : 'touch';
    if (e.pointerType === 'mouse') {
      if (!this.active) return;
      if (what === 'move' || what === 'down') { this.mouse = { x, y }; this.last = 'mouse'; }
      if (what === 'down') this.rung.add('mouse');
      return;
    }
    if (what === 'up') { if (this.stick?.id === e.pointerId) this.stick = null; return; }
    if (!this.active) return;
    this.last = 'touch';
    if (what === 'down') {
      if (this.stick) this.rung.add('touch');
      else this.stick = { id: e.pointerId, ox: x, oy: y, x, y };
      return;
    }
    const s = this.stick;
    if (!s || s.id !== e.pointerId) return;
    s.x = x; s.y = y;
    // The base of the stick trails after the finger, so turning round is always one thumb's width away.
    const dx = x - s.ox, dy = y - s.oy, l = Math.hypot(dx, dy);
    if (l > STICK_REACH) { s.ox = x - (dx / l) * STICK_REACH; s.oy = y - (dy / l) * STICK_REACH; }
  }

  /** Look at the gamepads. Call once per frame. */
  poll(): void {
    const list = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const seen = new Set<number>();
    for (const p of list) {
      if (!p || !p.connected) continue;
      seen.add(p.index);
      const b = (i: number) => !!p.buttons[i]?.pressed;
      const was = this.pads.get(p.index);
      let v = deadzone(p.axes[0] ?? 0, p.axes[1] ?? 0);
      const dx = +b(15) - +b(14), dy = +b(13) - +b(12);
      if (dx || dy) v = [dx, dy];
      const bell = b(0) || b(1) || b(2) || b(3) || b(4) || b(5) || b(6) || b(7), start = b(9);
      if (this.active) {
        if (bell && was && !was.bell) this.rung.add(`pad${p.index}`);
        if (start && was && !was.start) this.onPause();
      }
      if (bell || v[0] || v[1]) this.last = 'pad';
      this.pads.set(p.index, { v, bell, start });
    }
    for (const k of this.pads.keys()) if (!seen.has(k)) this.pads.delete(k);
  }
  /** Gamepads plugged in now. */
  padList(): Device[] { return [...this.pads.keys()].sort((a, b) => a - b).map((i) => `pad${i}` as Device); }

  private vec(d: Device, ram?: { x: number; y: number }): Vec {
    const v = this.raw(d, ram);
    // The pointer is already a place on the map.
    return d !== 'mouse' && this.turned() ? [0 - v[1], v[0]] : v;
  }
  private raw(d: Device, ram?: { x: number; y: number }): Vec {
    const k = KEYS[d];
    if (k) {
      const h = (s: string[]) => (s.some((c) => this.down.has(c)) ? 1 : 0);
      return [h(k.right) - h(k.left), h(k.down) - h(k.up)];
    }
    if (d === 'mouse') {
      if (!this.mouse || !this.toWorld || !ram) return [0, 0];
      const w = this.toWorld(this.mouse.x, this.mouse.y), dx = w.x - ram.x, dy = w.y - ram.y, l = Math.hypot(dx, dy);
      if (!(l > 0.7)) return [0, 0];
      const m = Math.min(1, (l - 0.4) / 2.6);
      return [(dx / l) * m, (dy / l) * m];
    }
    if (d === 'touch') {
      const s = this.stick;
      return s ? deadzone((s.x - s.ox) / STICK_REACH, (s.y - s.oy) / STICK_REACH, 0.14) : [0, 0];
    }
    return this.pads.get(+d.slice(3))?.v ?? [0, 0];
  }

  /** Where this device points right now. Does not use up the bell. */
  look(device: Device, ram?: { x: number; y: number }): Vec {
    if (device !== 'any') return this.vec(device, ram);
    for (const d of [...Object.keys(KEYS), ...this.padList(), 'touch', 'mouse'] as Device[]) {
      const v = this.vec(d, ram);
      if (v[0] || v[1]) return v;
    }
    return [0, 0];
  }

  /** The stick and bell for one tick. This uses up a waiting bell press. */
  take(device: Device, ram?: { x: number; y: number }): RamInput {
    const v = this.look(device, ram);
    let bell = false;
    if (device === 'any') { bell = this.rung.size > 0; this.rung.clear(); }
    else bell = this.rung.delete(device);
    return quantise(v[0], v[1], bell);
  }
}
