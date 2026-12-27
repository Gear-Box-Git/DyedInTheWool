# Balance

What the numbers in `src/sim/params.ts` are based on. All of it comes from computer rams playing each other
(`node scripts/tourney.ts`) and from set-pieces (`node scripts/lab.ts`). No person has been measured yet.
Samples are small: with 32 matches, a win rate is good to about 9 points either way.

## Can the loser come back?

Yes. Level 2 against itself, 80 matches on six kinds of land:

- The flock behind at 2:00 went on to win 26% of the matches still running. With the leader under a 60% share it was
  9 of 22. Above 75% it is nearly always over (1 in 30).
- About three lead changes a match. The winner takes the lead for good at about 1:10 (median).
- Three in four matches end with somebody wiped out, usually at two and a quarter to three minutes. The rest reach sundown, where the
  winner holds about two thirds. **So a five minute match is usually a three minute match.** Pairs go the
  distance far more often (three in four reach sundown).

An early, fiercer setting (`shoveRate` 1.6, `underdog` 0.45) was much worse: median end 1:54, lead settled by 0:41.

What changed it: slower shoving (`shoveRate` 1.3 to 1.15), a stronger small flock (`underdog` 0.45 to 1),
faster healing (0.06 to 0.09), and half-strength shoving in the first minute while there is still plenty to gather.
If matches feel too short to people, lower `shoveRate` and `depth` first: 1.1 and 0.5 sent 10 of 12
matches to sundown, in an early test with weaker computer rams.

## Is surrounding decisive?

The old rule stalled: with 1,000 round 800, some 170 sheep sat in a pocket and never turned. Now the flock that is
deeper around a contact shoves harder (`depth`), and also sideways (`pocket`). A straight front is still even: 1,000
against 1,000 stands at 1,018 to 982 after 24 s.

Time from closing the ring to half the trapped flock gone, then to nine tenths gone:

| Ring | Half | Nine tenths |
| --- | --- | --- |
| 700 round 300 | 1.5 to 2.5 s | 3 to 5 s |
| 1,000 round 400 | 3.3 s | 8 to 13 s |
| 1,000 round 800 | does not finish | some 430 to 500 are left |

The last row is a ring that never quite closes. If both rams then stand still it settles into a new front.
You have to move to finish it.

## Is the bell worth having?

Only just, for computer rams. The same ram with and without its bell:

- As first specified it was a trap. Rams that rang it in a fight lost more than those that never touched it.
- Three changes: the ram hurries too (`bellRam`), runners take less from a glancing blow (`bellGuard`), and a runner that has been
  stopped gets its feet back.
- With those, rung only from far off, to cross the hill, or to get away: 24 wins of 40 on fresh seeds. That is
  suggestive, not proof. Rung close to a rival it still loses.
- Timing is where the value is. In the walk-through set-piece (1,000 against 800, `lab.ts wrap` with the bell rung at 5 s), blue sheep
  left at 24 s, by when red turned back:

| Turned back at | 6.5 s | 7 s | 7.5 s | 8 s | 9 s | 10 s |
| --- | --- | --- | --- | --- | --- | --- |
| Bell | 261 | 0 | 14 | 263 | 369 | 480 |
| No bell | 625 | 460 | 407 | 323 | 198 | 168 |

So it is a choice with a right and a wrong moment. Watch people use it before deciding to keep it.

## Are there enough sheep?

1,800 loose plus 60 each. After one minute 10 to 20% are still white, after two about 3%. Four rams clear the hill
sooner than two. It fits the one minute gathering.

## Computer rams

| Match | Higher level wins |
| --- | --- |
| Steady v sleepy | 24 of 24, and 15 of 16 on Home Hill |
| Sharp v steady | 17 of 24 (71%) |
| Wily v sharp | 23 of 32 (72%) |
| Sharp pair v steady pair | 21 of 32 (66%) |

The third and fourth rows were played before the last change to the two lowest levels, which only affects the fourth.

- Starting place: 33 to 47 over 80 even matches. That could be luck, but check it again with the real maps.
- With four rams the starts won 9, 1, 4 and 2 of 16. Too few to judge.
- Walking through and closing the ring is what wins. A wily ram that seldom did it won 3 of 24 against sharp ones.
- The six kinds of land are stand-ins in `scripts/testland.ts`, not the real maps.

## Cost

3,300 sheep in four flocks: 3.5 ms a tick on average, 4.2 ms at the 95th percentile, on a shared 4-core machine.
A computer ram takes 0.06 to 0.1 ms a tick on average. The tick on which it looks around costs about 1.5 ms, 2.6 ms
at worst in a hundred, and the first tick of a match 10 to 25 ms.
