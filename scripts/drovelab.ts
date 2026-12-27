/**
 * Plays the long drove against the real computer rams, with three kinds of person at the stick.
 *   node scripts/drovelab.ts [levels, e.g. 1-5,9] [seeds] [novice,trick,still]
 * novice: walks to the goal, to white sheep, or straight at the rival. trick: does what the level teaches.
 * Both see things a quarter of a second late, change their mind a few times a second, and point a bit wide.
 */
import { DROVE, droveStars, judgeDrove } from '../src/drove/levels.ts';
import { human, naive, play, realBot, SOLVE } from '../tests/driver.ts';

const [which = '1-20', seeds = '5', who = 'novice,trick,still'] = process.argv.slice(2);
const picked = which.split(',').flatMap((p) => { const [a, b = a] = p.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });
for (const n of picked) {
  const l = DROVE[n - 1], line = [`${String(n).padStart(2)} ${l.id.padEnd(18)}`];
  for (const w of who.split(',')) {
    let won = 0;
    const each: string[] = [];
    for (let s = 1; s <= +seeds; s++) {
      const seed = s * 7919, hands = w === 'still' ? null : human(w === 'novice' ? naive(l) : SOLVE[l.id](), seed);
      const r = play(l, judgeDrove, hands, seed, 0, realBot(l, seed));
      if (r.state === 'won') won++;
      each.push(r.state === 'won' ? `${Math.round(l.stars.by === 'time' ? r.sim.time : r.sim.counts[0])}${'*'.repeat(droveStars(l, r.sim))}` : `x${Math.round(r.progress * 100)}`);
    }
    line.push(`${w} ${won}/${seeds} [${each.join(' ')}]`);
  }
  console.log(line.join('  '));
}
