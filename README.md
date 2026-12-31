# Dyed in the Wool

You steer one ram with a bell. Thousands of sheep pour after it like water. Surround a rival flock and it turns your colour.

**[Play it in your browser](https://gear-box-git.github.io/DyedInTheWool/)**, or [download it](https://github.com/Gear-Box-Git/DyedInTheWool/archive/refs/heads/gh-pages.zip), unzip, and double-click `index.html`. Nothing to install. It works offline, apart from online play.

![Red's ram walks through the blue flock, the red sheep pour round both sides, and the ring closes](docs/pictures/surround.webp)

## How to play

- **Move your ram.** Every sheep of your colour takes the shortest way to it, round walls and through gates.
- **Touch white sheep** and they join you.
- **Get behind a rival flock.** Head on, nobody wins. From every side, it fades to white and turns.
- **Ring the bell** and your flock runs at double speed for 3 seconds, shoving at half strength. Then it rests for 12.
- After five minutes the sun goes down. The biggest flock wins, and the match is knitted into a blanket.

| | Steer | Bell |
| --- | --- | --- |
| On your own | WASD, arrows, mouse, gamepad or a finger | Space, click, any face button, or the bell on the screen |
| Sofa | WASD, arrows, IJKL and number pad, or gamepads | Shown next to each player before you start |

## What is in it

| | |
| --- | --- |
| ![Gathering](docs/pictures/gather.jpg) **Home Hill.** Every match opens on a hillside of undyed sheep. | ![Three Fords](docs/pictures/fords.jpg) **Three Fords.** Hold a crossing and you hold back a bigger flock. |
| ![Low Tide](docs/pictures/tide.jpg) **Low Tide.** The sand paths flood every minute and cut flocks in two. | ![Market Day](docs/pictures/market.jpg) **Market Day.** Streets split your flock into streams. |
| ![Round Wood](docs/pictures/wood.jpg) **Round Wood.** One big wood, two ways round. | ![Sundown](docs/pictures/sundown.jpg) **Sundown.** In the last minute shoving works twice as fast. |
| ![The Long Drove](docs/pictures/drove.jpg) **The Long Drove.** Two roads, to the sea and home again. Forty stops, each with its own land and its own trick. | ![A blanket](docs/pictures/blanket.jpg) **The blanket.** Read the match from top to bottom, then hang it in your barn. |

- Against one to three computer rams, at four levels.
- Sofa play for two to four on one screen.
- Two rams, one flock: teams of two share a colour.
- Online play for two to four with a five-letter code or a link. See [how it works and what it needs](docs/ONLINE.md).
- A sixth map, The Old Stell, that was not in the concept.
- Marks on the wool, different ears and flags for players who find the dyes hard to tell apart.

## The Windows program

`DyedInTheWool.exe` is the same game in its own window, for Windows 10 and 11. F11 fills the screen. It is not signed, so Windows will warn you the first time: choose *More info*, then *Run anyway*. To build it yourself:

```
npm install && npm run build
cd desktop && npm install && npm run exe
```

## What is missing or unproven

- **It has been tested by software, not yet by people.** Computer rams and scripted players have played every map and level to the end. Difficulty and fun need human opinions.
- **Frame rate is not measured on a real graphics card or phone.** The game picks its own picture quality from what it sees, and you can fix it in Settings.
- **Only Chromium was tested.** Firefox and Safari should work but have not been tried. Real gamepads have not been tried either.
- **Online play has not been tried across two real homes.** It uses the free public PeerJS service to introduce players. A few strict networks will refuse a direct connection, and there is no relay to fall back on. You cannot rejoin a match you dropped out of.
- **The sound was measured, not heard.**
- Many matches between good computer rams end in a wipe-out before the five minutes are up.
- The bell helps when it is well timed. For computer rams it is only a small advantage.
- Matches have 1,740 to 2,880 sheep, depending on the map. The busiest concept picture has 3,300.

## Working on it

```
git clone https://github.com/Gear-Box-Git/DyedInTheWool.git
cd DyedInTheWool
npm install
npm start
```

`npm test` runs the tests and `npm run build` makes the single file in `dist/`. The [plan](docs/PLAN.md) explains how the flock works and how the code is laid out, and the [balance notes](docs/BALANCE.md) have the measurements behind the numbers.

## Credits

The idea of an army that follows a cursor like liquid is from Liquid War, conceived by Thomas Colcombet in 1995 and built by Christian Mauduit. This game shares the idea and nothing else: all code, art, maps, music and text here are its own. The picture is drawn with [three.js](https://threejs.org) (MIT). Dyed in the Wool is under the [MIT licence](LICENSE).
