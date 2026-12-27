# Plan

The source of truth is the concept: one ram each, thousands of sheep that pour after it like liquid,
and a surrounded flock that fades to white and turns.

## Shape of the code

| Folder | Job |
| --- | --- |
| `src/sim` | The match itself. No graphics, no clock, no randomness of its own. Same inputs, same result, everywhere. |
| `src/render` | The 3D picture (three.js, all models built in code). |
| `src/game` | Running a match in real time, computer rams, controls. |
| `src/maps.ts`, `src/drove` | The land, and the 20-map solo journey. |
| `src/ui` | Menus, the score bar, the blanket and the barn. |
| `src/audio` | Every sound, synthesised. |
| `src/net` | Online play: stick positions only, over a direct browser-to-browser link. |

`src/contracts.ts` holds the interfaces between them.

## How the flock works

1. **Way-finding.** Each colour solves one shortest-way field from its ram(s) by fast marching. Ground where
   rivals stand costs more, so a flock pours round a rival instead of only leaning on it.
2. **Liquid.** Each sheep steers down its field, then a few passes push overlapping sheep apart. A sheep that is
   getting nowhere leans instead of sprinting, which lets a packed flock settle.
3. **Shoving.** Touching rivals shove according to how directly each is pushing at the other, and the flock that
   stands deeper just there shoves harder. Walls count: a crowd behind a gate lends nothing to the few in front of it.
   An even shove only wears both sheep pale. What one side has over the other is what turns them, so a straight front
   holds, and a ring wins because everyone in it pushes inwards while the trapped flock pushes towards its own ram.
4. **Healing.** Sheep nobody has shoved for half a second regain dye, faster with friends packed round them.
5. **The smaller flock** is quicker on its feet, heals faster and shoves harder, so being behind is not being beaten.

`node scripts/lab.ts wrap` runs a set-piece without a browser and draws a contact sheet, `lab.ts motion` and
`lab.ts fights` print measurements, and `lab.ts match` draws two computer rams at it.

## Order of work

1. Flock and fight, with tests for the behaviours above.
2. In parallel: land and light, sheep and rams, maps and drove, computer rams and balance, menus and controls,
   sound, online play.
3. Join up, then rounds of playtesting, comparison with the concept pictures, and fixes.
4. Release.
