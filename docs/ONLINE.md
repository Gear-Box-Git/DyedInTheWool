# Online play

Two to four players, each on their own machine. There is no game server: the browsers talk to each other directly.

## For players

- **Room code.** One player hosts and gets five letters and a link. The others open the
  link and press one button, or type the letters.
- **Another match.** Everyone presses Rematch on the result page and it starts. The host can go back to the room first
  and change the land.
- **Invitation text.** If the code service is down, the host makes an invitation text and sends it by any messenger. The
  friend pastes it in and sends back the reply that comes out. The host pastes that. One text per friend. Use it within a
  few minutes, because routers forget.
- **If a line cannot be laid.** The game has no relay server (TURN). Two players who both sit behind strict networks
  (some offices, schools and mobile providers) cannot reach each other, and nothing in the game can change that. Another
  network usually helps. Everyone connects only to the host, so the one with the plainest home connection
  and the quickest machine should host.
- **What others can see.** A direct line means that the host and each guest learn each other's internet address, as with
  any call between two browsers. Only play with people you would call. The code service and Google's STUN servers (which
  tell a browser its own public address) see that a connection is being made, but never the match.
- **Somebody vanishes.** After about eight seconds of waiting a computer ram takes over. If they leave on purpose it
  does so at once, and they stay in the room. If the host leaves, or closes the page, the match ends. There is no way back
  into a running match, and no pause. Reloading the page counts as leaving; the same link leads back in once the match is over.

## How it works

`src/sim` plays out the same everywhere from the same inputs, so only stick positions travel, about 1 kB a second for
two players. Computer rams run on every machine.

| File | Job |
| --- | --- |
| `lobby.ts` | The room: hosting, joining, colours, settings, start, rematch. The only thing the menus need. |
| `match.ts` | One online match: `runner`, `advance()`, countdown, waiting text. |
| `lockstep.ts` | Who pressed what at which tick. Implements `InputSource`. |
| `link.ts` | Two WebRTC data channels, one reliable, one quick, with a running ping. |
| `broker.ts` | Client for the PeerJS signalling protocol. |
| `room.ts` | Codes, names, invitations, and the checks on everything a stranger may send. |
| `wire.ts` | Binary packets. |
| `ticker.ts` | A beat from a small worker, which keeps a hidden tab playing. |

**Delay.** A stick read at tick *t* is used at tick *t + delay* on every machine. The host picks the delay from measured
ping: the longest road (guest to host, or guest to guest by way of the host), plus wobble, plus one tick. It goes up at
once, and down one tick after five calm seconds. Packets that arrive too late push it up as well. It stays between 3 and
9 ticks. Measured with pretend roads and with real pages on one machine:

| Road | Delay |
| --- | --- |
| same room (also real pages, 2 and 3 players) | 3 ticks, 100 ms |
| 2 players, 60 ms ping, 2% loss | 3 ticks, 100 ms |
| 3 players, pings 35 and 110 ms, up to 5% loss | 4 ticks, 133 ms |
| 4 players, pings 50, 130 and 180 ms, up to 15% loss | 7 ticks, 233 ms |

**The local ram.** `lockstep.path()` works out where the local ram will be once the sticks already sent have been played.
It is exact, apart from a tide moving underfoot. `OnlineMatch.lead()` turns that into a place to draw it (`ViewOptions.lead`),
and mouse steering aims from there. With 120 ms ping the drawn ram moved about 30 ms after the key, the shared match after
about 400 ms on a busy test machine, and it never hopped back. The rest of the field, the sound of the bell and the sheep
still follow the shared match.

**Slow machines.** A machine that is busy for a tenth of a second or more at a stretch files its sticks that much further
ahead (`lockstep.lag`, up to 18 ticks) and makes up missed ticks in one go. Only its own player feels it. In pretend time
(`tests/netmatch.test.ts`) a guest who draws twice a second costs the other player no halt longer than 33 ms; if it is the host,
50 ms with two players. Guests hear each other through the host, so with three or more a slow host is felt by all.

**Loss.** Sticks go over the quick channel, and every packet repeats all that the other side has not confirmed.

**Agreement.** Every two seconds guests send a fingerprint of their match. If one differs, the host sends its whole state
and everyone takes it over. Computer rams are built afresh at that moment, so a `Bot` must take everything from the
config and the sim, and must not care whether another seat is 'human' or 'remote'.

**Versions.** At the door both sides compare a protocol number and a fingerprint of rules, maps and computer rams.
Raise `PROTOCOL` in `wire.ts` when packets or lobby messages change.

**New state in Sim** must be added to `stateArrays()` or `snapshot()`; `tests/netsnapshot.test.ts` notices if it was forgotten.

**Strangers.** Whatever comes in is checked in `room.ts` and `wire.ts`. A line that sends more than 1500 packets or 120 words
a second is cut. A match can only be started for somebody who said ready. A host is trusted with the match itself: it can
spoil it, but not the page.

## What has been tried, and what has not

Tried with real Chromium pages through the game's own menus (`scripts/netapp.cjs`), page opened from `file://`:

- joining by link and by code, wrong code, full room, two people reaching for one colour, teams, computer rams of all four
  levels, map and length seen by all, being shown out
- whole one minute matches on all six maps, and a three minute one, on a clock running up to three times as fast: every
  fingerprint and every blanket alike, no repairs needed
- leaving in the room, in the count-in and mid-match, reloading, a hidden page, a page frozen for 4 and for 15 seconds, a
  page drawing twice a second, rematch
- the invitation by text with no code service at all
- the same against the real PeerServer (npm `peer` 1.0.2) with the public addresses of the game and of the code service
  answered on the test machine. The client was also read side by side with the source of `peer` 1.0.2 and `peerjs` 1.5.5.

Tried in one process (`tests/netlobby.test.ts`, `tests/netsnapshot.test.ts`): rubbish of every message kind, to host and to guest.

Not tried: the public code service itself (it cannot be reached from the test machine, and it may be busy, limited or run a
changed version), real routers and STUN, two different kinds of processor in one match, Firefox and Safari, real phones.

## Trying it out

`npx vite build`, then `node scripts/netapp.cjs [room maps full leave slow frozen invite feel]` (needs Playwright).
`PEER=<folder with npm package peer installed>` uses the real PeerServer.

`node scripts/netpages.cjs` plays real browser pages against each other through a local stand-in for the code service
(needs Playwright). By hand: `node scripts/netbroker.ts 9187`, `npm run dev`, then open
`/dev/net.html?broker=ws://localhost:9187/peerjs` twice. `?broker=wss://...` points the game at your own PeerJS server.
