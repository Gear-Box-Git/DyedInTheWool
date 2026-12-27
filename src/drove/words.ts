const WALK = { touch: 'Drag anywhere to walk.', mouse: 'Point, and your ram walks there.', pad: 'Use the stick to walk.', keys: 'Arrows or W A S D to walk, or point with the mouse.' };
const BELL = { touch: 'Tap the bell', mouse: 'Click', pad: 'Press any face button', keys: 'Press Space' };

/** A level's hint in the words of whatever is steering. */
export function droveHint(text: string, by: keyof typeof WALK): string {
  return text.replace('{walk}', WALK[by]).replace('{bell}', BELL[by]);
}
