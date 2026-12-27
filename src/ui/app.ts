import type { MatchConfig, MapDef, RamInput } from '../contracts.ts';
import type { DroveLevel } from '../drove/levels.ts';
import { Stage, type MatchResult, type OnlineMatchLike } from '../game/session.ts';
import { MAPS } from '../maps.ts';
import { drawMapThumb } from '../maps/thumb.ts';
import { createPortraits } from '../render/portrait.ts';
import { Barn } from './barn.ts';
import { h } from './dom.ts';
import { Nav } from './nav.ts';
import { createOfflineLobby, type LobbyModel } from './online.ts';
import type { Plan } from './plan.ts';
import { loadSettings, saveSettings, store, type Settings } from './settings.ts';
import { onlineScreen } from './screens/online.ts';
import { pauseScreen } from './screens/pause.ts';
import { resultsScreen } from './screens/results.ts';
import { titleScreen } from './screens/title.ts';

export interface Screen {
  el: HTMLElement;
  /** What to do on Escape or B. */
  back?: () => void;
  /** Called when the screen is taken away. */
  gone?: () => void;
  /** Called when a gamepad comes or goes. */
  pads?: () => void;
  /** Once per frame while it is up. */
  frame?: (dt: number) => void;
  /** The field shows through, so keep drawing it. */
  clear?: boolean;
  /** Coming back to a page with the same key puts the focus on the button it was left by. */
  key?: string;
  /** Milliseconds during which presses do nothing, for pages that turn up while people are still pressing things. */
  hold?: number;
}
/** Same button on a page that has been made again. */
const label = (b: Element): string => b.getAttribute('aria-label') ?? b.querySelector('b')?.textContent ?? b.textContent ?? '';
/** How a match was started, so it can be started again. */
export interface Launch {
  config: () => MatchConfig;
  level?: DroveLevel;
  online?: OnlineMatchLike;
  /** Where "change" goes afterwards. */
  from: () => Screen;
}

const DROVE_KEY = 'ditw.drove';

/** Best stars per stop, with anything that is not 1 to 3 stars left out. */
export function cleanStars(v: unknown): Record<string, number> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([, n]) => n === 1 || n === 2 || n === 3));
}

export class App {
  readonly root: HTMLElement;
  readonly settings: Settings = loadSettings();
  readonly stage: Stage;
  readonly nav = new Nav();
  readonly barn = new Barn();
  lobby: LobbyModel;
  /** Best stars per drove stop. */
  readonly droveStars: Record<string, number>;
  /** The last set-up of each kind, for as long as the page is open. */
  readonly plans: Partial<Record<Plan['mode'], Plan>> = {};
  private screen: Screen | null = null;
  private launch: Launch | null = null;
  private warmed = false;
  private shownAt = 0;
  private holdUntil = 0;
  private pads = 0;
  private readonly left = new Map<string, string>();
  private portraits: ReturnType<typeof createPortraits> | null = null;
  private readonly thumbs = new Map<string, HTMLCanvasElement>();
  private readonly layer = h('div', { class: 'layer' });

  constructor(root: HTMLElement, lobby: LobbyModel = createOfflineLobby()) {
    this.root = root;
    this.lobby = lobby;
    this.stage = new Stage(root, this.settings);
    root.append(this.layer);
    this.droveStars = cleanStars(store.get<unknown>(DROVE_KEY, {}));
    this.nav.onBack = () => { if (this.screen?.back) { this.stage.sound.ui('back'); this.screen.back(); } };
    this.nav.onMove = () => this.stage.sound.ui('move');
    this.stage.onFrame = (dt) => { this.nav.poll(dt); this.screen?.frame?.(dt); };
    this.stage.input.onPads = () => this.padsChanged();
    // Sound may only start from a real press.
    const wake = () => this.stage.sound.unlock();
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    // A press meant for the last page must not land on this one: the second half of a double click, or a bell rung at the final whistle.
    this.layer.addEventListener('click', (e) => {
      const now = performance.now(), age = now - this.shownAt;
      // Somebody still hammering a button gets a little longer, but not for ever.
      const held = now < this.holdUntil;
      if (held) this.holdUntil = Math.min(this.shownAt + 4000, Math.max(this.holdUntil, now + 500));
      if (held || (e.detail > 1 && age < 450)) { e.preventDefault(); e.stopPropagation(); return; }
      const b = (e.target as Element).closest('button');
      if (b && this.screen?.key) this.left.set(this.screen.key, label(b));
    }, true);
    this.layer.addEventListener('click', (e) => {
      const b = (e.target as Element).closest('button');
      if (b && !b.dataset.quiet) this.stage.sound.ui(b.classList.contains('back') ? 'back' : 'pick');
    });
    lobby.onStart((online) => this.play({ config: () => online.config, online, from: () => onlineScreen(this, '') }));
    this.applySettings();
    // The words first. The field behind them takes longer to build, so it waits until they are on the screen.
    this.show(titleScreen(this));
    requestAnimationFrame(() => setTimeout(() => { if (!this.stage.playing) this.stage.menu(); }));
  }

  /** Draw the rams and lands for the set-up pages, one piece at a time, while a page that does not move is up. */
  warm(): void {
    if (this.warmed) return;
    this.warmed = true;
    const jobs = [() => { this.portrait(0); }, ...MAPS.flatMap((m, i) => [() => { this.thumb(m, 200, 112); }, ...(i ? [] : [() => { this.thumb(m, 800, 450); }])])];
    const next = () => { jobs.shift()?.(); if (jobs.length) setTimeout(next, 16); };
    setTimeout(next, 60);
  }

  applySettings(): void {
    saveSettings(this.settings);
    this.stage.applySettings(this.settings);
    document.documentElement.classList.toggle('calm', this.settings.reducedMotion);
  }

  /** Put a screen up in place of whatever is there. */
  show(s: Screen): void {
    const was = this.screen;
    this.screen = s;
    was?.gone?.();
    this.layer.replaceChildren(s.el);
    this.stage.covered = !s.clear;
    this.nav.root = s.el;
    this.nav.settle();
    this.shownAt = performance.now();
    this.holdUntil = this.shownAt + (s.hold ?? 0);
    const from = s.key ? this.left.get(s.key) : undefined, items = this.nav.items();
    this.nav.focus((from && items.find((b) => label(b) === from)) || (s.el.querySelector<HTMLElement>('[data-first]') ?? items[0]));
  }
  private clear(): void {
    this.screen?.gone?.();
    this.screen = null;
    this.layer.replaceChildren();
    this.stage.covered = false;
    this.nav.root = null;
  }

  home(): void { this.stage.menu(); this.show(titleScreen(this)); }
  /** To a menu page. If a match was on, it is over. */
  go(make: (app: App) => Screen): void { this.stage.menu(); this.show(make(this)); }

  play(l: Launch): void {
    this.launch = l;
    this.clear();
    this.stage.start(l.config(), {
      ...(l.level ? { level: l.level } : {}), ...(l.online ? { online: l.online, setRead: (f: () => RamInput) => this.lobby.setRead(f) } : {}),
      onEnd: (r) => this.finish(r),
      onPause: () => this.pause(),
    });
  }
  again(): void { if (this.launch) this.play(this.launch); }
  get canPlayAgain(): boolean { return !!this.launch && !this.launch.online; }

  pause(): void {
    if (this.screen || !this.stage.playing) return;
    this.stage.pause(true);
    this.left.delete('pause');
    this.show(pauseScreen(this, {
      gone: () => this.stage.missingPads(),
      online: !!this.launch?.online,
      drove: !!this.launch?.level,
      resume: () => { this.clear(); this.stage.pause(false); },
    }));
  }
  private padsChanged(): void {
    const had = this.pads;
    this.pads = this.stage.input.padList().length;
    this.stage.mendPads();
    // Somebody's gamepad has died in the middle of a match. Wait for them.
    if (this.pads < had && this.stage.playing && !this.launch?.online && (this.stage.missingPads().length || this.stage.input.last === 'pad')) this.pause();
    this.screen?.pads?.();
  }
  /** Leave the match for the page it was set up on. Online that is the room, `again` meaning ready for the next match. */
  leave(again = false): void {
    if (this.launch?.online) { if (again) this.lobby.rematch(); else this.lobby.backToRoom(); }
    const from = this.launch?.from;
    this.stage.menu();
    this.show(from ? from() : titleScreen(this));
  }

  private finish(r: MatchResult): void {
    if (r.level && r.won) {
      // Another tab may have got further in the meantime.
      for (const [id, n] of Object.entries(cleanStars(store.get<unknown>(DROVE_KEY, {})))) this.droveStars[id] = Math.max(this.droveStars[id] ?? 0, n);
      this.droveStars[r.level.id] = Math.max(this.droveStars[r.level.id] ?? 0, r.stars ?? 1);
      store.set(DROVE_KEY, this.droveStars);
    } else if (!r.level && !r.cut) this.barn.hang(r.blanket);
    this.stage.sound.music('blanket');
    this.show(resultsScreen(this, r));
  }

  portrait(colour: number): string {
    this.portraits ??= createPortraits(256);
    return this.portraits.get(colour);
  }
  /** A picture of a map. Drawn once and copied. */
  thumb(map: MapDef, w: number, hh: number): HTMLCanvasElement {
    const key = `${map.id}-${w}`;
    let c = this.thumbs.get(key);
    if (!c) {
      c = h('canvas', { width: w, height: hh, 'aria-hidden': 'true' });
      drawMapThumb(c.getContext('2d')!, map, w, hh);
      this.thumbs.set(key, c);
    }
    const copy = h('canvas', { width: w, height: hh, 'aria-hidden': 'true' });
    copy.getContext('2d')!.drawImage(c, 0, 0);
    return copy;
  }
}

/** A full page with a coloured strip across the top: back, a heading, and room for one main button. */
export function page(o: { title: string; tone: string; back: () => void; action?: HTMLElement | null; class?: string }, ...body: (Node | string | null)[]): HTMLElement {
  return h('main', { class: `page ${o.class ?? ''}`, 'aria-label': o.title },
    h('header', { class: `strip ${o.tone}` },
      h('button', { class: 'back', 'aria-label': 'Back', onclick: o.back }, '←'),
      h('h1', {}, o.title), o.action),
    h('div', { class: 'body' }, ...body.filter((b): b is Node | string => b !== null)));
}
