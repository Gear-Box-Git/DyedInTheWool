# Online play

Two to four players, each on their own machine. There is no game server: the browsers talk to each other directly.

## For players

- **Room code.** One player hosts and gets five letters and a link. The others type the letters or open the link.
- **Invitation text.** If the code service is down, the host makes an invitation text and sends it by any messenger. The
  friend pastes it in and sends back the reply that comes out. The host pastes that. One text per friend. Use it within a
  few minutes, because routers forget.
- **If a line cannot be laid.** The game has no relay server (TURN). Two players who both sit behind strict networks
  (some offices, schools and mobile providers) cannot reach each other, and nothing in the game can change that. Another
  network usually helps. Everyone connects only to the host, so the one with the plainest home connection should host.
- **What others can see.** A direct line means that the host and each guest learn each other's internet address, as with
  any call between two browsers. Only play with people you would call. The code service and Google's STUN servers (which
  tell a browser its own public address) see that a connection is being made, but never the match.
- **Somebody vanishes.** After about eight seconds of waiting a computer ram takes over. If they leave on purpose it
  does so at once. If the host leaves, the match ends. There is no way back into a running match, and no pause.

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

`lockstep.foresee()` gives the place where the local ram will be once the sticks already sent have been played. It is
exact, apart from a tide moving underfoot, so drawing the local ram there makes it answer at once.

**Loss.** Sticks go over the quick channel, and every packet repeats all that the other side has not confirmed.

**Agreement.** Every two seconds guests send a fingerprint of their match. If one differs, the host sends its whole state
and everyone takes it over. Computer rams are built afresh at that moment, so a `Bot` must take everything from the
config and the sim, and must not care whether another seat is 'human' or 'remote'.

**Versions.** At the door both sides compare a protocol number and a fingerprint of rules, maps and computer rams.
Raise `PROTOCOL` in `wire.ts` when packets or lobby messages change.

**New state in Sim** must be added to `stateArrays()` or `snapshot()`; `tests/netsnapshot.test.ts` notices if it was forgotten.

## Trying it out

`node scripts/netpages.cjs` plays real browser pages against each other through a local stand-in for the code service
(needs Playwright). By hand: `node scripts/netbroker.ts 9187`, `npm run dev`, then open
`/dev/net.html?broker=ws://localhost:9187/peerjs` twice. `?broker=wss://...` points the game at your own PeerJS server.
The real public service, real routers between players, and browsers other than Chromium have not been tried yet.
