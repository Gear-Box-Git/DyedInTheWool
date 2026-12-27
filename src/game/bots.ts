import type { Bot, MatchConfig, Sim } from '../contracts.ts';
import type { RamInput } from '../sim/sim.ts';

// STUB: wanders between fixed corners.
export function createBot(config: MatchConfig, seat: number): Bot {
  return {
    think(sim: Sim): RamInput {
      const r = sim.rams[seat], s = config.map.spawns, k = (Math.floor(sim.tick / 210) + seat * 2 + 1) % (s.length + 1);
      const [tx, ty] = k < s.length ? s[k] : [config.map.w / 2, config.map.h / 2];
      const dx = tx - r.x, dy = ty - r.y, l = Math.sqrt(dx * dx + dy * dy) || 1;
      if (l < 3) return { x: 0, y: 0, bell: false };
      return { x: Math.floor((dx / l) * 100), y: Math.floor((dy / l) * 100), bell: sim.tick % 700 === 350 };
    },
  };
}
