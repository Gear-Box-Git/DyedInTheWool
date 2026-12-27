# Balance

What the numbers in `src/sim/params.ts` are based on. All of it comes from computer rams playing each other on the
real maps (`scripts/tourney.ts`, `scripts/spar.ts`) and from set-pieces (`scripts/lab.ts`). No person has been measured
yet. Samples are small: with 36 matches, a win rate is good to about 8 points either way.

## Does a match last?

| Match | Still going at 3:30 | Reach sundown | Lead changes |
| --- | --- | --- | --- |
| Two rams, steady (level 1) | 27 of 36 | 10 | |
| Two rams, sharp (level 2) | 27 of 36 | 10 | |
| Two rams, wily (level 3) | 20 of 36 | 12 | |
| Three sharp rams | 28 of 36 | 13 | 4.0 |
| Four sharp rams | 25 of 36 | 14 | 5.3 |

Before this, 14 of 24 sharp pairs passed 3:30 and 5 reached sundown, and that was already with slower shoving. In three and four
ram matches whoever leads at 2:00 goes on to lose about 35% of the time, and at 4:00 still about 30%. At sundown the
winner usually holds 70 to 80%, so the last minute decides something.

Rings are quick and matches are long because losing a ring is no longer the end. What does it:

- **The smaller flock** walks up to a fifth faster (`swift`), heals up to two and a half times as fast (`mend`), fades up
  to a fifth slower (`grit`) and shoves harder (`underdog`). It can get away and come back.
- **Computer rams that are far behind keep away** (`wary`) and nibble at whatever has strayed, instead of walking into the
  big flock because there was nothing else to do.
- Turning those four numbers down (1, 0.12, 1 and 0.1) sent only 19 of 36 matches past 3:30 and 5 to sundown.
  The price of keeping them up is that the better ram wins less often. See the ladder.

## Is surrounding decisive?

Yes. Two rules changed:

- **Shoving back holds a shove off** (`resist`). Even shoves wear both sheep pale (`worn`) and turn nobody. Before, sheep
  on a front flipped back and forth for ever: 1,000 against 1,000 made 1,088 turns in 24 s for a net change of 18. Now it is 161.
- **Depth is measured further out and round walls** (`depthReach`), so a pocket knows it is a pocket.

| Ring, both rams standing in the middle | Half | Nine tenths | All |
| --- | --- | --- | --- |
| 700 round 200 | 1.7 s | 3.3 s | 4.2 s |
| 900 round 300 | 2.3 s | 4.4 s | 5.3 s |
| 1,200 round 500 | 3.3 s | 6.1 s | 7.4 s |
| 300 round 400 | 3.4 s | 6.2 s | 7.3 s |
| 900 round 300, a quarter of the ring missing | 2.9 s | 5.6 s | 7.5 s |
| 900 round 300, half of it missing | 4.6 s | 16.7 s | 20 s |
| 1,700 round 260, the ram ten away from the middle | 4.2 s | 7.1 s | 8.5 s |
| 1,700 round 260, the ram outside the ring | 5.9 s | 13.7 s | 20 s |

The last row is slow on purpose. The ring opens on the side away from its ram. Stand in the middle.
Walking through 800 with 1,000 and closing the ring now finishes at 22 s. It used to stick with 198 left.
Head on stays even: 1,031 to 969 after 24 s.

**The gate**, 800 against 1,300: waiting behind it for 30 s leaves 981, pushing through it leaves 442.

## How a flock moves

Sheep with room to run go faster than sheep in the thick of it (`pour`), so a moving flock draws out to a point and
sends two arms round a rival. No sheep got into a wall in any set-piece. The first sheep answer a turn of the ram within
0.1 s; the far side of a flock of 1,000 takes over a second, because the ram has to pass it first.

## Is the bell worth having?

A choice with a right and a wrong moment. Walking 1,000 through 800 and turning back, blue sheep left at 20 s:

| Turned back at | 6.5 s | 7 s | 7.5 s | 8 s | 9 s | 10 s |
| --- | --- | --- | --- | --- | --- | --- |
| Bell at 5 s | 0 | 5 | 221 | 301 | 435 | 532 |
| No bell | 549 | 468 | 399 | 367 | 52 | 145 |

It buys two seconds, if you use them. For wily computer rams it is worth little: 21 wins of 36 over the same ram without
one. Ringing it to cross the hill for loose sheep, or every time they ran away, did not help, so they no longer do.

## Computer rams

| Match | Higher level wins |
| --- | --- |
| Steady v sleepy | 23 of 36 (64%) |
| Sharp v steady | 22 of 36 (61%) |
| Wily v sharp | 45 of 72 (63%) |

- **This is short of the 75% aimed for.** The steps are made mostly of how fast the ram walks, how often it looks and how
  well it aims. Cleverer ideas for the wily ram were tried and dropped because they won nothing: closing the ring by
  counting its open sides, going for stray pieces first, keeping a ring shut while it pays.
- A fight that has gone nowhere for eight seconds (fourteen for the steady ram) is given up for loose sheep, or tried again
  from the side with fewest of its own. Before this two rams could stand on one spot for the best part of a minute.
- Starting places: over 108 even pairs the first start won 51. With four rams the starts won 11, 10, 6 and 9 of 36, with
  three 10, 7, 8 and 11. No map stands out, but there are only six matches a map in each.

## Are there enough sheep?

After one minute 15 to 20% are still white, after two about 3%.

## Cost

3,300 sheep in four flocks, desktop, four cores shared: about 3 ms a tick, down from 4.2. Path finding halved. A computer ram
takes 0.04 to 0.08 ms a tick on average, 2 to 3 ms on its worst tick in a hundred. It now looks over the land while
the match is being built (14 to 40 ms), not on the first tick. No phone has been measured.
