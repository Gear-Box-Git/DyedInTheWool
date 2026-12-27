export type Pt = [number, number];

/** Everything here is plain data. x goes right, y goes down (towards the camera). Origin is the top left. */
export interface MapDef {
  id: string;
  name: string;
  /** One sentence shown in the menus. */
  blurb: string;
  w: number;
  h: number;
  /** 'grass': everything is land except the shapes below. 'sea': everything is water except `land`. */
  base: 'grass' | 'sea';
  /** Dry stone walls: polylines. */
  walls?: Pt[][];
  /** Water on a grass map: each is a closed polygon. */
  water?: Pt[][];
  /** Solid woods: closed polygons, drawn full of trees. */
  woods?: Pt[][];
  /** Cottages, axis aligned. x,y is the centre. */
  houses?: { x: number; y: number; w: number; h: number }[];
  /** Single trees standing on the field. Only the trunk blocks. */
  trees?: Pt[];
  /** Land on a sea map. Closed polygons. */
  land?: Pt[][];
  /** Sand paths that flood: polylines with a half width. */
  paths?: { pts: Pt[]; r: number }[];
  tide?: TideDef;
  /** Marked ground to bring sheep to. It blocks nobody. */
  fold?: Fold;
  /** Where each ram starts, at least 4. */
  spawns: Pt[];
  /** Undyed sheep at the start for a full match. */
  loose: number;
  /** Dyed sheep each flock starts with. */
  start: number;
}

/** x,y is the centre. */
export type Fold = { kind: 'circle'; x: number; y: number; r: number } | { kind: 'rect'; x: number; y: number; w: number; h: number };

export interface TideDef {
  /** Seconds between floods starting. */
  every: number;
  /** Seconds the water takes to rise, and again to fall. */
  move: number;
  /** Seconds the paths stay under. */
  hold: number;
}

/** 0 = low water (paths dry), 1 = paths fully under. The flood ends each cycle, so a match opens dry. */
export function tideLevel(t: TideDef, time: number): number {
  const c = time - Math.floor(time / t.every) * t.every;
  const start = t.every - t.hold - 2 * t.move;
  if (c < start) return 0;
  if (c < start + t.move) return (c - start) / t.move;
  if (c < start + t.move + t.hold) return 1;
  return 1 - (c - start - t.move - t.hold) / t.move;
}
/** Seconds until the water next starts to rise; 0 while the paths are not dry. */
export function tideWarning(t: TideDef, time: number): number {
  const c = time - Math.floor(time / t.every) * t.every;
  const start = t.every - t.hold - 2 * t.move;
  return c < start ? start - c : 0;
}

/** Half the thickness of a dry stone wall. */
export const WALL_HALF = 0.55;
