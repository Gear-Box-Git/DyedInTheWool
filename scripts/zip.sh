#!/usr/bin/env bash
# Packs the built game as DyedInTheWool.zip in the current folder. Run after npm run build.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
box="$(mktemp -d)"
mkdir "$box/DyedInTheWool"
cp "$root/dist/index.html" "$root/LICENSE" "$box/DyedInTheWool/"
cat > "$box/DyedInTheWool/READ ME.txt" <<'T'
DYED IN THE WOOL

Double-click index.html. It opens in your web browser and that is the whole game.
It works without the internet, apart from online play.

Move your ram with WASD, the arrow keys, a mouse, a finger or a gamepad.
Ring the bell with Space. The sheep will do the rest, or not.
T
rm -f DyedInTheWool.zip
out="$PWD/DyedInTheWool.zip"
(cd "$box" && zip -qr "$out" DyedInTheWool)
rm -r "$box"
