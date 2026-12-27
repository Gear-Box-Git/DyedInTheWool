import { FLOCKS, type GameView, type Lead, type MatchConfig, type Quality, type RamInput, type Sim, type SoundBoard } from '../contracts.ts';
import { droveGoalText, droveMood, droveStars, judgeDrove, type DroveLevel, type DroveVerdict } from '../drove/levels.ts';
import { MAPS } from '../maps.ts';
import { createSoundBoard } from '../audio/board.ts';
import { createGameView } from '../render/view.ts';
import { cap, h } from '../ui/dom.ts';
import { Hud } from '../ui/hud.ts';
import { findMoments, weave, type BlanketData } from '../ui/knit.ts';
import { guessQuality, store, type Settings } from '../ui/settings.ts';
import { AutoQuality } from './autoquality.ts';
import { createBot } from './bots.ts';
import { deviceBell, deviceName, Input, type Device } from './input.ts';
import { MatchRunner, STILL, type InputSource } from './runner.ts';
import { droveHint } from '../drove/words.ts';

export interface MatchResult {
  config: MatchConfig;
  sim: Sim;
  mine: number[];
  blanket: BlanketData;
  /** Did somebody on this machine win? Null when nobody here was playing. */
  won: boolean | null;
  level?: DroveLevel;
  verdict?: DroveVerdict;
  stars?: number;
  /** Why it stopped early, for a match over the network. */
  cut?: string;
}
/** A match over the network. It keeps its own clock and goes on by itself in a hidden tab. OnlineMatch in src/net fits. */
export interface OnlineMatchLike {
  readonly config: MatchConfig;
  readonly runner: MatchRunner;
  /** Seconds until the first tick. */
  readonly countdown: number;
  /** Who we are waiting for, once it is worth mentioning. */
  readonly waitText: string;
  /** Set when the match cannot go on. */
  readonly endText: string;
  /** Once per drawn frame. Returns how far we are into the next tick. */
  advance(): number;
  /** Where the local ram will be when the next stick takes effect, and where to draw it so that it answers at once. */
  foresee?(): { x: number; y: number };
  lead?(alpha: number, dt: number): Lead;
}
export interface StartOptions {
  level?: DroveLevel;
  online?: OnlineMatchLike;
  /** Told where to read the local stick, for online play. */
  setRead?: (f: () => RamInput) => void;
  onEnd: (r: MatchResult) => void;
  onPause?: () => void;
  /** Skip the count-in. For tests. */
  now?: boolean;
}
interface Match {
  runner: MatchRunner;
  opts: StartOptions;
  mine: number[];
  hud: Hud;
  countIn: number;
  /** Seconds since it was decided, or -1. */
  ending: number;
  verdict?: DroveVerdict;
  hinted: number;
  /** Local clocks for teaching the bell: when it was last looked at, and whether that is done with. */
  bellTaught: boolean;
  stars: number;
  done: boolean;
}

const COUNT_IN = 2.6;
/** How fast the rest goes by once nobody on this machine has any sheep. */
const RUSH = 4;
const TAUGHT = 'ditw.taught';
const LAST_BEAT = 2.6;
/** What automatic quality settled on last time. */
const AUTO_KEY = 'ditw.autoquality';

/** What to say about how a match went. */
export function resultTitle(sim: Sim): string {
  const w = sim.winner;
  if (w < 0) return 'Dead heat';
  const dye = cap(FLOCKS[w].dye);
  return sim.loose === 0 && sim.colours.every((c) => c === w || sim.counts[c] === 0) ? `Every sheep is ${FLOCKS[w].dye}` : `${dye} takes the hill`;
}

/** What the blanket of a level is called. A level can be won long before one flock has everything. */
export const levelTitle = (name: string, won: boolean): string => (won ? `${name}, all done` : `${name}, not this time`);

/** Owns the picture, the sound and the clock for as long as the page is open. Matches come and go on it. */
export class Stage {
  readonly input = new Input();
  readonly sound: SoundBoard;
  readonly view: GameView;
  readonly root: HTMLElement;
  /** Runs once per frame whatever is going on. */
  onFrame: (dt: number) => void = () => {};
  /** Nothing is drawn while a full page covers the field. */
  covered = false;
  private settings: Settings;
  private auto: AutoQuality;
  private readonly canvas = h('canvas', { class: 'field', 'aria-hidden': 'true' });
  private match: Match | null = null;
  private back: MatchRunner | null = null;
  private backs = 0;
  private taught = false;
  private bellTaught = store.get<unknown>(TAUGHT, false) === true;
  private raf = 0;
  private last = 0;
  private readonly ro: ResizeObserver;

  constructor(root: HTMLElement, settings: Settings) {
    this.root = root;
    this.settings = settings;
    const was = store.get<{ now?: Quality; top?: Quality } | null>(AUTO_KEY, null), known = (q: unknown): q is Quality => q === 'low' || q === 'medium' || q === 'high';
    this.auto = new AutoQuality(known(was?.now) ? was.now : guessQuality(), known(was?.top) ? was.top : 'high');
    root.append(this.canvas);
    this.view = createGameView(this.canvas, this.quality);
    this.sound = createSoundBoard();
    this.input.attach(root);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(root);
    document.addEventListener('visibilitychange', this.onVisible);
    this.applySettings(settings);
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  get sim(): Sim | null { return this.match?.runner.sim ?? this.back?.sim ?? null; }
  get runner(): MatchRunner | null { return this.match?.runner ?? null; }
  get playing(): boolean { return this.match !== null; }
  get paused(): boolean { return this.match?.runner.paused ?? false; }

  private get quality(): Quality { return this.settings.quality === 'auto' ? this.auto.now : this.settings.quality; }
  private setAuto(q: Quality | null): void {
    if (!q || this.settings.quality !== 'auto') return;
    this.view.setQuality(q);
    store.set(AUTO_KEY, { now: q, top: this.auto.best });
  }

  private resize(): void {
    const w = Math.max(1, this.root.clientWidth), hh = Math.max(1, this.root.clientHeight);
    const card = this.match?.hud.el.querySelector('.card')?.getBoundingClientRect();
    this.view.resize(w, hh, devicePixelRatio || 1, card ? card.bottom - this.root.getBoundingClientRect().top + 4 : 0);
  }

  applySettings(s: Settings): void {
    const was = this.quality;
    this.settings = s;
    this.sound.setVolumes({ master: s.master, music: s.music, effects: s.effects });
    if (this.quality !== was) { this.view.setQuality(this.quality); this.auto.settle(); }
  }

  /** Computer rams playing to themselves behind the menus. */
  menu(): void {
    this.end();
    if (this.back) return;
    const map = MAPS[this.backs++ % MAPS.length], seed = (Math.random() * 1e9) | 0;
    const config: MatchConfig = {
      map, seed, loose: Math.round(map.loose * 0.55), start: Math.max(150, map.start),
      seats: FLOCKS.map((f, i) => ({ colour: i, spawn: i, driver: { kind: 'bot', level: 2 }, name: f.name })),
      params: { matchSeconds: 150, gatherSeconds: 20, sundownSeconds: 30 },
    };
    this.back = new MatchRunner(config, { take: () => config.seats.map(() => STILL) }, createBot);
    this.back.onTick = (s) => this.view.onTick(s);
    this.setAuto(this.auto.raise());
    this.view.setMatch(this.back.sim, this.viewOpts('menu', []));
    this.auto.settle();
    this.resize();
    this.sound.music('menu');
  }
  private viewOpts(camera: 'menu' | 'match', mine: number[]) {
    return { camera, mine, reducedMotion: this.settings.reducedMotion, patterns: this.settings.patterns };
  }

  start(config: MatchConfig, opts: StartOptions): void {
    this.end();
    this.back = null;
    this.covered = false;
    const { input } = this;
    const mine = config.seats.map((s, i) => (s.driver.kind === 'human' ? i : -1)).filter((i) => i >= 0);
    const device = (i: number): Device => { const d = config.seats[i].driver; return mine.length <= 1 ? 'any' : d.kind === 'human' ? (d.device as Device) : 'any'; };
    let runner: MatchRunner;
    const read = (seat: number) => input.take(device(seat), opts.online?.foresee?.() ?? runner.sim.rams[seat]);
    const source: InputSource = { take: () => config.seats.map((_, i) => (mine.includes(i) ? read(i) : STILL)) };
    runner = opts.online?.runner ?? new MatchRunner(config, source, createBot);
    opts.setRead?.(() => (this.match?.runner === runner && input.active ? read(mine[0]) : STILL));
    input.clear();
    input.active = true;
    input.toWorld = (x, y) => this.view.toWorld(x, y);
    input.turned = () => this.view.turned;
    input.onPause = () => opts.onPause?.();
    const net = opts.online;
    this.setAuto(this.auto.raise());
    this.auto.settle();
    this.view.setMatch(runner.sim, { ...this.viewOpts('match', mine), ...(net?.lead ? { lead: (a: number, dt: number) => net.lead!(a, dt) } : {}), ...(opts.level ? { mood: droveMood(opts.level) } : {}) });
    const hud = new Hud({ sim: runner.sim, config, mine, input, toScreen: (x, y) => this.view.toScreen(x, y), onPause: () => opts.onPause?.(), online: !!opts.online, ...(opts.level ? { goal: droveGoalText(opts.level) } : {}) });
    for (const [i, s] of config.seats.entries()) {
      if (!mine.includes(i)) { if (s.driver.kind === 'remote') hud.name(i, s.name); }
      else if (mine.length === 1 || s.driver.kind !== 'human') hud.name(i, 'You');
      else hud.name(i, deviceName(s.driver.device), deviceBell(s.driver.device));
    }
    hud.el.classList.toggle('patterns', this.settings.patterns);
    this.root.append(hud.el);
    this.resize();
    const m: Match = (this.match = { runner, opts, mine, hud, countIn: opts.now ? 0 : COUNT_IN, ending: -1, hinted: 0, bellTaught: this.bellTaught || !!opts.level || mine.length !== 1, stars: 0, done: false });
    runner.onTick = (sim) => this.tick(m, sim);
    const c = mine.length === 1 ? runner.sim.rams[mine[0]].colour : -1;
    if (!opts.now) hud.shout(c >= 0 ? `You are ${FLOCKS[c].dye}` : 'Find your ram', opts.level ? droveGoalText(opts.level) : 'Touch a white sheep and it is yours.', c, 0);
    this.sound.ui('start');
    this.sound.music('match');
    if (opts.level) hud.setGoal('', 0);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }

  private tick(m: Match, sim: Sim): void {
    this.view.onTick(sim);
    this.sound.onTick(sim, m.mine);
    m.hud.onTick(sim);
    if (!this.taught && sim.tick === 20 && m.mine.length === 1) {
      // Once per visit is enough. Levels have their own words.
      this.taught = true;
      const how = { touch: innerHeight > innerWidth ? 'Drag anywhere to walk. Turn the phone sideways for a bigger hill.' : 'Drag anywhere to walk.', mouse: 'Your ram walks to the pointer. Arrow keys work too.', pad: 'Use the stick to walk.', keys: 'Arrows or W A S D to walk. The mouse works too.' }[this.input.last];
      if (!m.opts.level) m.hud.note(how, -1, 5500);
    }
    if (!m.bellTaught && sim.tick % 15 === 0) this.teachBell(m, sim);
    for (const e of sim.events) if (e.type === 'phase' && e.phase === 'sundown') this.sound.music('sundown');
    const { level } = m.opts;
    if (level) {
      const hint = level.hints?.[m.hinted];
      if (hint && sim.time >= hint.at) { m.hinted++; m.hud.note(droveHint(hint.text, this.input.last), -1, 6500); }
      if (m.ending < 0 && (sim.tick % 6 === 0 || sim.phase === 'over')) {
        const v = judgeDrove(level, sim);
        m.hud.setGoal(v.text, v.progress);
        if (v.state !== 'playing') { m.verdict = v; m.stars = v.state === 'won' ? droveStars(level, sim) : 0; this.decide(m, v.state === 'won' ? 'Well herded' : 'Not this time', sim.rams[m.mine[0] ?? 0].colour, v.state === 'won'); }
      }
    } else if (sim.phase === 'over' && m.ending < 0) {
      this.decide(m, resultTitle(sim), sim.winner, this.won(m));
    }
  }
  /** The one button, explained once, at a moment when it would help: the ram has got well ahead of its flock. */
  private teachBell(m: Match, sim: Sim): void {
    const r = sim.rams[m.mine[0]], done = () => { m.bellTaught = this.bellTaught = true; store.set(TAUGHT, true); };
    if (r.cool > 0) { done(); return; }
    if (sim.time < 9 || !sim.counts[r.colour] || sim.phase === 'over') return;
    let x = 0, y = 0;
    for (let i = 0; i < sim.n; i++) if (sim.colour[i] === r.colour) { x += sim.x[i]; y += sim.y[i]; }
    const k = sim.counts[r.colour], far = Math.hypot(x / k - r.x, y / k - r.y);
    if (far < 12 && sim.time < 30) return;
    done();
    m.hud.teachBell({ touch: 'Tap your bell', mouse: 'Click to ring your bell', pad: 'Press a button to ring your bell', keys: 'Press Space to ring your bell' }[this.input.last]);
  }
  /** Everybody here has lost their whole flock, and there is no way back. */
  private spent(m: Match): boolean {
    const s = m.runner.sim;
    return m.mine.length > 0 && !m.opts.level && !m.opts.online && m.mine.every((i) => s.out[s.rams[i].colour]);
  }
  /** Gamepads that somebody in this match was using and that have gone. */
  missingPads(): string[] {
    const m = this.match;
    if (!m || m.opts.online) return [];
    const now = this.input.padList();
    return m.mine.map((i) => m.runner.config.seats[i].driver).flatMap((d) => (m.mine.length > 1 && d.kind === 'human' && d.device.startsWith('pad') && !now.includes(d.device as Device) ? [d.device] : []));
  }
  /** Hand seats whose gamepad has gone to gamepads nobody is using. */
  mendPads(): void {
    const m = this.match;
    if (!m) return;
    const gone = this.missingPads();
    for (const i of m.mine) {
      const d = m.runner.config.seats[i].driver;
      if (d.kind !== 'human' || !gone.includes(d.device)) continue;
      const spare = this.input.padList().find((p) => !m.mine.some((k) => { const o = m.runner.config.seats[k].driver; return o.kind === 'human' && o.device === p; }));
      if (spare) { d.device = spare; m.hud.name(i, deviceName(spare), deviceBell(spare)); }
    }
  }
  private won(m: Match): boolean | null {
    if (m.verdict) return m.verdict.state === 'won';
    if (!m.mine.length) return null;
    return m.mine.some((i) => m.runner.sim.rams[i].colour === m.runner.sim.winner);
  }
  private decide(m: Match, words: string, colour: number, won: boolean | null, sub = ''): void {
    m.ending = 0;
    m.hud.el.classList.add('over');
    m.hud.shout(words, sub, colour, 0);
    this.sound.ui(won === false || sub ? 'lose' : 'win');
  }

  private result(m: Match): MatchResult {
    const { sim, config } = m.runner, { level } = m.opts;
    const history = [...sim.history];
    const last = [...sim.counts, sim.loose];
    if (sim.phase !== 'over') history.push(last);
    const won = this.won(m), winner = sim.phase === 'over' ? sim.winner : won ? sim.rams[m.mine[0] ?? 0].colour : sim.colours.reduce((a, c) => (sim.counts[c] > sim.counts[a] ? c : a), sim.colours[0]);
    const cut = sim.phase !== 'over' ? m.opts.online?.endText : '';
    const sundown = level ? -1 : Math.round(sim.p.matchSeconds - sim.p.sundownSeconds);
    return {
      config, sim, mine: m.mine, won,
      blanket: { rows: weave(history), moments: findMoments(history, sundown), winner: cut ? -1 : winner, mapName: config.map.name, when: Date.now(), title: cut ? 'Never finished' : level ? levelTitle(level.name, !!won) : resultTitle(sim) },
      ...(cut ? { cut } : {}),
      ...(level ? { level, verdict: m.verdict!, stars: m.stars } : {}),
    };
  }

  pause(on: boolean): void {
    const m = this.match;
    if (!m) return;
    this.input.active = !on;
    m.hud.el.classList.toggle('halt', on);
    if (!on) m.hud.remind();
    this.input.clear();
    // The others will not wait for you online.
    if (!m.opts.online) { m.runner.paused = on; this.sound.pause(on); }
  }

  /** Take down the match, if there is one. */
  end(): void {
    const m = this.match;
    if (!m) return;
    this.match = null;
    this.input.active = false;
    this.input.clear();
    this.input.toWorld = null;
    m.hud.dispose();
    m.runner.onTick = () => {};
    this.sound.pause(false);
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const real = Math.max(0, (now - this.last) / 1000), dt = Math.min(0.1, real);
    if (this.settings.quality === 'auto' && this.sim && !this.covered && !this.paused) this.setAuto(this.auto.frame(now - this.last));
    this.last = now;
    this.input.poll();
    this.step(dt, true, Math.min(0.5, real));
    this.onFrame(dt);
  };

  private step(dt: number, draw: boolean, real = dt): void {
    const m = this.match;
    if (m?.done) return;
    if (m) {
      let alpha = 1;
      const net = m.opts.online;
      if (net) {
        alpha = net.advance();
        m.hud.setWait(net.waitText);
        if (net.countdown > 0) this.input.clearBells();
        if (net.endText && m.ending < 0) this.decide(m, 'It ends here', -1, null, net.endText);
      } else if (m.countIn > 0) {
        if (!m.runner.paused) m.countIn -= real;
        this.input.clearBells();
      } else if (m.ending < 0 || (m.opts.level && m.runner.sim.phase !== 'over')) {
        // Once a level is won the flock carries on at half speed while the words sink in.
        alpha = m.runner.advance(dt * (m.ending >= 0 ? 0.5 : this.spent(m) ? RUSH : 1));
      }
      if (m.ending >= 0 && !m.runner.paused) {
        m.ending += real;
        if (m.ending > LAST_BEAT) { const r = this.result(m); m.done = true; m.hud.el.hidden = true; this.input.active = false; m.opts.onEnd(r); return; }
      }
      if (draw && !this.covered) { this.view.render(alpha, m.runner.paused ? 0 : dt); m.hud.update(dt); }
    } else if (this.back && !this.covered) {
      const alpha = this.back.advance(dt);
      if (draw) this.view.render(alpha, dt);
      if (this.back.sim.phase === 'over') { this.back = null; this.menu(); }
    }
  }

  private onVisible = (): void => {
    const m = this.match;
    // Online the others will not wait, and the match looks after itself.
    if (m && !m.opts.online && document.hidden && m.ending < 0 && !m.runner.paused) m.opts.onPause?.();
  };

  /** Run the match on without waiting for the clock. For playtests. */
  skip(seconds: number): void {
    const m = this.match;
    if (!m) return;
    m.countIn = 0;
    for (let i = 0; i < seconds * 30 && m.ending < 0; i++) if (!m.runner.tickOnce()) break;
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.end();
    this.back = null;
    document.removeEventListener('visibilitychange', this.onVisible);
    this.ro.disconnect();
    this.input.detach();
    this.view.dispose();
    this.sound.music('none');
    this.canvas.remove();
  }
}
