import type { SoundBoard } from '../contracts.ts';

// STUB: silent.
export function createSoundBoard(): SoundBoard {
  return { unlock() {}, setVolumes() {}, onTick() {}, music() {}, ui() {}, pause() {} };
}
