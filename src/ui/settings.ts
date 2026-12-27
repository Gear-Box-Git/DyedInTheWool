import type { Quality } from '../contracts.ts';

export interface Settings {
  master: number;
  music: number;
  effects: number;
  /** 'auto' watches how fast frames come and picks for you. */
  quality: Quality | 'auto';
  patterns: boolean;
  reducedMotion: boolean;
  /** The ram you picked last. */
  colour: number;
  name: string;
}
const KEY = 'ditw.settings';

/** Storage can be full, blocked or missing. The game carries on without it. */
export const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const s = localStorage.getItem(key);
      return s ? (JSON.parse(s) as T) : fallback;
    } catch { return fallback; }
  },
  set(key: string, value: unknown): boolean {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  },
};

const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Where automatic quality starts: fewer shadows to begin with on phones. */
export const guessQuality = (): Quality => {
  if (typeof navigator === 'undefined') return 'medium';
  const small = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return small ? 'low' : (navigator.hardwareConcurrency ?? 4) >= 8 ? 'high' : 'medium';
};

export function cleanSettings(v: unknown): Settings {
  const s = (v && typeof v === 'object' ? v : {}) as Partial<Settings>;
  const vol = (n: unknown, d: number) => (typeof n === 'number' && n >= 0 && n <= 1 ? n : d);
  return {
    master: vol(s.master, 0.8), music: vol(s.music, 0.6), effects: vol(s.effects, 0.9),
    quality: s.quality === 'low' || s.quality === 'medium' || s.quality === 'high' ? s.quality : 'auto',
    patterns: s.patterns === true,
    reducedMotion: typeof s.reducedMotion === 'boolean' ? s.reducedMotion : calm(),
    colour: s.colour === 1 || s.colour === 2 || s.colour === 3 ? s.colour : 0,
    name: typeof s.name === 'string' ? s.name.slice(0, 16) : '',
  };
}
export const loadSettings = () => cleanSettings(store.get<unknown>(KEY, null));
export const saveSettings = (s: Settings) => store.set(KEY, s);
