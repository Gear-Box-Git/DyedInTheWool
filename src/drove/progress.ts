import { DROVE } from './levels.ts';

/** Best stars for each level by id. A level that is missing has not been won. */
export type DroveProgress = Record<string, 1 | 2 | 3>;
const KEY = 'dyed.drove.v1';

/** Used when the browser will not let us keep anything, so a visit still remembers itself. */
let memory: DroveProgress = {};

export function loadDrove(): DroveProgress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return { ...memory };
    const got: unknown = JSON.parse(raw), clean: DroveProgress = {};
    if (got && typeof got === 'object')
      for (const l of DROVE) {
        const v = (got as Record<string, unknown>)[l.id];
        if (v === 1 || v === 2 || v === 3) clean[l.id] = v;
      }
    return clean;
  } catch {
    return { ...memory };
  }
}
/** Remember a win. Keeps the better of the old and new stars, and returns the whole record. */
export function saveDrove(id: string, stars: 1 | 2 | 3): DroveProgress {
  const all = loadDrove();
  if (!(all[id] >= stars)) all[id] = stars;
  memory = { ...all };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* Private window or full. The memory copy will do. */ }
  return all;
}
export function clearDrove(): void {
  memory = {};
  try {
    localStorage.removeItem(KEY);
  } catch { /* Nothing was kept, so nothing to forget. */ }
}
/** Levels open one after another: how many can be played now, counting from the first. */
export function droveOpen(p: DroveProgress = loadDrove()): number {
  let n = 0;
  while (n < DROVE.length && p[DROVE[n].id]) n++;
  return Math.min(DROVE.length, n + 1);
}
