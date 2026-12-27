import type { Sim, SoundBoard } from '../contracts.ts';
import { bake, type Clip } from './bank.ts';
import { Engine } from './engine.ts';

type UiKind = Parameters<SoundBoard['ui']>[0];
/** The clip each interface sound waits for, if it is asked for before the sounds are ready. */
const NEEDS: Record<UiKind, string> = { move: 'wood1', pick: 'fuff0', back: 'wood1', start: 'baa3', win: 'baa6', lose: 'baa9', star: 'chime' };
/** Longest stretch of sound-making between two chances for the page to draw, in ms. */
const SLICE = 5;

const context = (): typeof AudioContext | undefined =>
  (globalThis as { AudioContext?: typeof AudioContext }).AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

/** All the sound in the game. Safe to make and call anywhere: with no audio available it just stays quiet. */
export function createSoundBoard(): SoundBoard {
  const Ctx = context();
  if (!Ctx) return { unlock() {}, setVolumes() {}, onTick() {}, music() {}, ui() {}, pause() {} };

  let ctx: AudioContext | null = null, engine: Engine | null = null, broken = false, paused = false, hidden = false;
  let vols = { master: 1, music: 1, effects: 1 }, track: Parameters<SoundBoard['music']>[0] = 'none';
  let waiting: { kind: UiKind; until: number } | null = null;
  const early: [string, Clip][] = [];

  // Start making the sounds straight away, a few milliseconds at a time, so they are ready by the first click.
  const work = bake((name, clip) => { if (engine) engine.put(name, clip); else early.push([name, clip]); });
  const chew = () => {
    const end = performance.now() + SLICE;
    do if (work.next().done) return; while (performance.now() < end);
    setTimeout(chew, 4);
  };
  setTimeout(chew, 30);

  const running = () => ctx?.state === 'running';
  const wake = () => { if (ctx && !hidden && !running()) ctx.resume().catch(() => {}); };
  const beat = () => {
    if (!engine || !running()) return;
    engine.pump();
    if (waiting && engine.has(NEEDS[waiting.kind])) {
      if (performance.now() < waiting.until) engine.ui(waiting.kind);
      waiting = null;
    }
  };

  return {
    unlock() {
      if (broken) return;
      if (ctx) { wake(); return; }
      try {
        ctx = new Ctx({ latencyHint: 'interactive' });
        engine = new Engine(ctx);
      } catch {
        // No sound card, or too many contexts open. Play on in silence.
        broken = true;
        ctx?.close().catch(() => {});
        ctx = engine = null;
        return;
      }
      engine.volumes(vols);
      engine.music(track);
      if (paused) engine.pause(true);
      // Copying the finished clips over is quick, but there are a lot of them: a few at a time, in order.
      const hand = () => {
        const end = performance.now() + SLICE;
        while (early.length) {
          engine!.put(...early.shift()!);
          if (performance.now() > end) { setTimeout(hand, 0); return; }
        }
      };
      hand();
      wake();
      setInterval(beat, 60);
      document.addEventListener('visibilitychange', () => {
        hidden = document.hidden;
        if (hidden) ctx!.suspend().catch(() => {}); else wake();
      });
      // Phones take the sound away for calls and alarms. The next touch brings it back.
      for (const t of ['pointerdown', 'keydown', 'touchend']) addEventListener(t, wake, { passive: true, capture: true });
    },
    setVolumes(v) { vols = { ...v }; engine?.volumes(vols); },
    onTick(sim: Sim, mine: number[]) { if (engine && running() && !paused) engine.tick(sim, mine); },
    music(t) { track = t; engine?.music(t); },
    ui(kind) {
      if (!engine) return;
      if (running() && engine.has(NEEDS[kind])) engine.ui(kind);
      else waiting = { kind, until: performance.now() + 600 };
    },
    pause(on) { paused = on; engine?.pause(on); },
  };
}
